use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use chrono::Utc;
use serde_json::json;
use tokio::sync::{oneshot, Mutex};
use uuid::Uuid;

use crate::agent_adapters::{AgentLaunchRequest, AgentRegistry};
use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, NexusEvent};
use crate::models::{AgentSession, SessionMetrics, SessionRuntimeState};
use crate::persistence::Database;
use crate::process_manager::{ManagedProcessHandle, ProcessManager, ProcessOutput, ProcessSpawnSpec};

pub struct SessionCompletion {
    pub session: AgentSession,
    pub succeeded: bool,
    pub cancelled: bool,
}

struct LiveSessionControl {
    handle: Arc<ManagedProcessHandle>,
    cancelled: Arc<std::sync::atomic::AtomicBool>,
}

pub struct AgentRuntime {
    db: Database,
    events: Arc<EventBus>,
    registry: Arc<AgentRegistry>,
    processes: Arc<ProcessManager>,
    live: Arc<Mutex<HashMap<String, LiveSessionControl>>>,
}

impl AgentRuntime {
    pub fn new(
        db: Database,
        events: Arc<EventBus>,
        registry: Arc<AgentRegistry>,
        processes: Arc<ProcessManager>,
    ) -> Self {
        Self {
            db,
            events,
            registry,
            processes,
            live: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn launch_session(
        &self,
        workspace_id: String,
        mission_id: Option<String>,
        mission_run_id: Option<String>,
        task_id: Option<String>,
        worktree_id: Option<String>,
        working_dir: PathBuf,
        agent_profile_id: String,
        prompt: String,
        model_override: Option<String>,
        permission_mode: String,
        resume_external_session_id: Option<String>,
        timeout_secs: Option<u64>,
    ) -> NexusResult<(AgentSession, oneshot::Receiver<SessionCompletion>)> {
        let profile = self.db.get_agent_profile(&agent_profile_id)?;
        if !profile.enabled {
            return Err(NexusError::AgentUnavailable(format!(
                "agent profile '{}' is disabled",
                profile.display_name
            )));
        }

        let adapter = self.registry.adapter_for(profile.provider)?;
        let detected = adapter.detect(&profile).await;
        let exe_path = detected.executable_path.ok_or_else(|| {
            NexusError::AgentUnavailable(
                detected
                    .detection_error
                    .unwrap_or_else(|| format!("agent '{}' is not installed", profile.display_name)),
            )
        })?;

        let launch_req = AgentLaunchRequest {
            profile: profile.clone(),
            executable: PathBuf::from(&exe_path),
            working_dir: working_dir.clone(),
            prompt,
            model: model_override.clone(),
            permission_mode,
            resume_session_id: resume_external_session_id.clone(),
            mission_id: mission_id.clone(),
            task_id: task_id.clone(),
        };

        let spec = adapter.build_launch_spec(&launch_req)?;
        let session_id = Uuid::new_v4().to_string();

        let (proc_handle, mut out_rx) = self
            .processes
            .spawn_piped(
                session_id.clone(),
                ProcessSpawnSpec {
                    program: spec.program,
                    args: spec.args,
                    cwd: spec.cwd,
                    env: spec.env,
                    clear_sensitive_env: true,
                },
            )
            .await?;

        if let Some(stdin_payload) = spec.initial_stdin {
            let _ = proc_handle.write_line(&stdin_payload).await;
        }
        if spec.close_stdin_immediately {
            proc_handle.close_stdin().await;
        }

        let session = AgentSession {
            id: session_id.clone(),
            mission_run_id,
            mission_id: mission_id.clone(),
            task_id: task_id.clone(),
            workspace_id,
            worktree_id,
            worktree_path: Some(working_dir.to_string_lossy().to_string()),
            agent_profile_id: profile.id.clone(),
            provider: profile.provider,
            external_session_id: resume_external_session_id,
            transport: spec.transport,
            runtime_state: SessionRuntimeState::Running,
            pid: proc_handle.pid,
            model: model_override.or(profile.default_model),
            started_at: Utc::now(),
            ended_at: None,
            exit_code: None,
            error_message: None,
            metrics: SessionMetrics::default(),
        };

        self.db.insert_session(&session)?;
        self.events.publish(NexusEvent::AgentSessionStarted {
            session: session.clone(),
        });

        let cancelled_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
        {
            let mut live_map = self.live.lock().await;
            live_map.insert(
                session_id.clone(),
                LiveSessionControl {
                    handle: Arc::clone(&proc_handle),
                    cancelled: Arc::clone(&cancelled_flag),
                },
            );
        }

        let (done_tx, done_rx) = oneshot::channel();
        let db = self.db.clone();
        let events = Arc::clone(&self.events);
        let live_ref = Arc::clone(&self.live);
        let mut tracked_session = session.clone();

        tokio::spawn(async move {
            let timeout_fut = async {
                if let Some(secs) = timeout_secs {
                    tokio::time::sleep(std::time::Duration::from_secs(secs)).await;
                } else {
                    std::future::pending::<()>().await;
                }
            };
            tokio::pin!(timeout_fut);

            let mut exit_code: Option<i32> = None;
            let mut saw_error_event = false;
            let mut last_error_msg: Option<String> = None;
            let mut timed_out = false;

            loop {
                tokio::select! {
                    _ = &mut timeout_fut => {
                        timed_out = true;
                        last_error_msg = Some(format!("Session timed out after {}s", timeout_secs.unwrap_or(0)));
                        proc_handle.terminate().await;
                        break;
                    }
                    maybe_out = out_rx.recv() => {
                        let Some(out) = maybe_out else {
                            break;
                        };
                        match out {
                            ProcessOutput::StdoutLine(line) => {
                                if let Some(parsed) = adapter.parse_structured_line(&line) {
                                    if let Some(ext_id) = parsed.external_session_id {
                                        tracked_session.external_session_id = Some(ext_id);
                                    }
                                    if let Some(delta) = parsed.metrics_delta {
                                        if let Some(v) = delta.input_tokens {
                                            tracked_session.metrics.input_tokens = v;
                                        }
                                        if let Some(v) = delta.output_tokens {
                                            tracked_session.metrics.output_tokens = v;
                                        }
                                        if let Some(v) = delta.cost_usd {
                                            tracked_session.metrics.cost_usd = v;
                                        }
                                        if let Some(v) = delta.duration_ms {
                                            tracked_session.metrics.duration_ms = v;
                                        }
                                        tracked_session.metrics.tool_calls += delta.tool_calls_inc;
                                        tracked_session.metrics.turns += delta.turns_inc;
                                    }
                                    if parsed.is_error {
                                        saw_error_event = true;
                                        last_error_msg = Some(parsed.message.clone());
                                    }
                                    events.publish(NexusEvent::AgentSessionEvent {
                                        session_id: tracked_session.id.clone(),
                                        mission_id: tracked_session.mission_id.clone(),
                                        task_id: tracked_session.task_id.clone(),
                                        kind: parsed.kind,
                                        message: parsed.message,
                                        payload: parsed.payload,
                                        timestamp: Utc::now(),
                                    });
                                }
                            }
                            ProcessOutput::StderrLine(line) => {
                                let trimmed = line.trim();
                                if !trimmed.is_empty() {
                                    if last_error_msg.is_none() {
                                        last_error_msg = Some(trimmed.to_string());
                                    }
                                    events.publish(NexusEvent::AgentSessionEvent {
                                        session_id: tracked_session.id.clone(),
                                        mission_id: tracked_session.mission_id.clone(),
                                        task_id: tracked_session.task_id.clone(),
                                        kind: "stderr".into(),
                                        message: trimmed.to_string(),
                                        payload: json!({ "line": trimmed }),
                                        timestamp: Utc::now(),
                                    });
                                }
                            }
                            ProcessOutput::Exited(code) => {
                                exit_code = code;
                                break;
                            }
                        }
                    }
                }
            }

            {
                let mut live_map = live_ref.lock().await;
                live_map.remove(&tracked_session.id);
            }

            let was_cancelled = cancelled_flag.load(std::sync::atomic::Ordering::SeqCst);
            let ended_at = Utc::now();
            tracked_session.ended_at = Some(ended_at);
            tracked_session.exit_code = exit_code;
            if tracked_session.metrics.duration_ms == 0 {
                let dur = (ended_at - tracked_session.started_at)
                    .num_milliseconds()
                    .max(0) as u64;
                tracked_session.metrics.duration_ms = dur;
            }

            let succeeded = !was_cancelled && !timed_out && exit_code == Some(0) && !saw_error_event;
            tracked_session.runtime_state = if was_cancelled {
                SessionRuntimeState::Cancelled
            } else if succeeded {
                SessionRuntimeState::Completed
            } else {
                SessionRuntimeState::Failed
            };

            if !succeeded && !was_cancelled {
                tracked_session.error_message = last_error_msg.or_else(|| {
                    Some(format!("Agent process exited with code {:?}", exit_code))
                });
            }

            if let Err(err) = db.update_session(&tracked_session) {
                tracing::warn!("failed to persist ended session {}: {err}", tracked_session.id);
            }
            events.publish(NexusEvent::AgentSessionEnded {
                session: tracked_session.clone(),
            });

            let _ = done_tx.send(SessionCompletion {
                session: tracked_session,
                succeeded,
                cancelled: was_cancelled,
            });
        });

        Ok((session, done_rx))
    }

    pub async fn send_instruction(&self, session_id: &str, text: &str) -> NexusResult<()> {
        let handle = {
            let map = self.live.lock().await;
            map.get(session_id).map(|c| Arc::clone(&c.handle))
        };
        if let Some(h) = handle {
            return h.write_line(text).await;
        }
        Err(NexusError::Conflict(format!(
            "session {session_id} is not actively accepting stdin; use resume_session instead"
        )))
    }

    pub async fn terminate_session(&self, session_id: &str) -> NexusResult<()> {
        let control = {
            let map = self.live.lock().await;
            map.get(session_id)
                .map(|c| (Arc::clone(&c.handle), Arc::clone(&c.cancelled)))
        };
        if let Some((handle, flag)) = control {
            flag.store(true, std::sync::atomic::Ordering::SeqCst);
            handle.terminate().await;
        }
        Ok(())
    }

    pub async fn resume_session(
        &self,
        previous_session_id: &str,
        follow_up_prompt: String,
        permission_mode: String,
    ) -> NexusResult<AgentSession> {
        let prev = self.db.get_session(previous_session_id)?;
        let adapter = self.registry.adapter_for(prev.provider)?;
        if !adapter.capabilities().supports_resume {
            return Err(NexusError::Validation(format!(
                "provider {:?} does not support session resumption",
                prev.provider
            )));
        }
        let ext_id = prev.external_session_id.ok_or_else(|| {
            NexusError::Validation(
                "previous session did not report a resumable external session ID".to_string(),
            )
        })?;
        let cwd = prev
            .worktree_path
            .map(PathBuf::from)
            .ok_or_else(|| NexusError::Validation("previous session has no working directory".into()))?;

        let (new_session, _rx) = self
            .launch_session(
                prev.workspace_id,
                prev.mission_id,
                prev.mission_run_id,
                prev.task_id,
                prev.worktree_id,
                cwd,
                prev.agent_profile_id,
                follow_up_prompt,
                prev.model,
                permission_mode,
                Some(ext_id),
                None,
            )
            .await?;
        Ok(new_session)
    }

    pub async fn terminate_all(&self) {
        let controls: Vec<(Arc<ManagedProcessHandle>, Arc<std::sync::atomic::AtomicBool>)> = {
            let map = self.live.lock().await;
            map.values()
                .map(|c| (Arc::clone(&c.handle), Arc::clone(&c.cancelled)))
                .collect()
        };
        for (h, flag) in controls {
            flag.store(true, std::sync::atomic::Ordering::SeqCst);
            h.terminate().await;
        }
        self.processes.terminate_all().await;
    }
}
