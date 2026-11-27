use std::sync::{Arc, RwLock};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::models::{
    AgentSession, ApprovalRequest, DetectedAgent, ExecutionEventRecord, MissionStatus,
    RecoveryReport, TaskState, WorktreeRecord,
};
use crate::permission_engine::SecretRedactor;
use crate::persistence::Database;

pub trait EventSink: Send + Sync {
    fn emit(&self, event: &NexusEvent);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum NexusEvent {
    MissionStatusChanged {
        mission_id: String,
        mission_run_id: Option<String>,
        status: MissionStatus,
        timestamp: DateTime<Utc>,
    },
    TaskStateChanged {
        mission_id: String,
        task_id: String,
        previous_state: TaskState,
        new_state: TaskState,
        reason: Option<String>,
        timestamp: DateTime<Utc>,
    },
    AgentDetectionUpdated {
        agents: Vec<DetectedAgent>,
        timestamp: DateTime<Utc>,
    },
    AgentSessionStarted {
        session: AgentSession,
    },
    AgentSessionEvent {
        session_id: String,
        mission_id: Option<String>,
        task_id: Option<String>,
        kind: String,
        message: String,
        payload: Value,
        timestamp: DateTime<Utc>,
    },
    AgentSessionEnded {
        session: AgentSession,
    },
    WorktreeCreated {
        worktree: WorktreeRecord,
    },
    WorktreeUpdated {
        worktree: WorktreeRecord,
    },
    WorktreeCleaned {
        worktree_id: String,
        workspace_id: String,
        timestamp: DateTime<Utc>,
    },
    TerminalOutput {
        terminal_id: String,
        data: String,
        timestamp: DateTime<Utc>,
    },
    TerminalExited {
        terminal_id: String,
        exit_code: Option<i32>,
        timestamp: DateTime<Utc>,
    },
    ApprovalRequested {
        approval: ApprovalRequest,
    },
    ApprovalResolved {
        approval: ApprovalRequest,
    },
    RecoveryDetected {
        report: RecoveryReport,
        timestamp: DateTime<Utc>,
    },
    SystemNotification {
        level: String,
        title: String,
        message: String,
        timestamp: DateTime<Utc>,
    },
}

pub struct EventBus {
    tx: broadcast::Sender<NexusEvent>,
    db: Database,
    redactor: Arc<SecretRedactor>,
    sinks: RwLock<Vec<Arc<dyn EventSink>>>,
}

impl EventBus {
    pub fn new(db: Database, redactor: Arc<SecretRedactor>) -> Self {
        let (tx, _) = broadcast::channel(2048);
        Self {
            tx,
            db,
            redactor,
            sinks: RwLock::new(Vec::new()),
        }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<NexusEvent> {
        self.tx.subscribe()
    }

    pub fn register_sink(&self, sink: Arc<dyn EventSink>) {
        if let Ok(mut guard) = self.sinks.write() {
            guard.push(sink);
        }
    }

    pub fn publish(&self, event: NexusEvent) {
        let redacted = self.redact_event(event);

        // Persist durable non-high-frequency events to SQLite
        if let Some(record) = self.to_execution_record(&redacted) {
            if let Err(err) = self.db.insert_execution_event(&record) {
                tracing::warn!("failed to persist execution event: {err}");
            }
        }

        let _ = self.tx.send(redacted.clone());
        if let Ok(sinks) = self.sinks.read() {
            for sink in sinks.iter() {
                sink.emit(&redacted);
            }
        }
    }

    fn redact_event(&self, event: NexusEvent) -> NexusEvent {
        match event {
            NexusEvent::AgentSessionEvent {
                session_id,
                mission_id,
                task_id,
                kind,
                message,
                payload,
                timestamp,
            } => NexusEvent::AgentSessionEvent {
                session_id,
                mission_id,
                task_id,
                kind,
                message: self.redactor.redact_str(&message),
                payload: self.redactor.redact_json(&payload),
                timestamp,
            },
            NexusEvent::TerminalOutput {
                terminal_id,
                data,
                timestamp,
            } => NexusEvent::TerminalOutput {
                terminal_id,
                data: self.redactor.redact_str(&data),
                timestamp,
            },
            NexusEvent::TaskStateChanged {
                mission_id,
                task_id,
                previous_state,
                new_state,
                reason,
                timestamp,
            } => NexusEvent::TaskStateChanged {
                mission_id,
                task_id,
                previous_state,
                new_state,
                reason: reason.map(|r| self.redactor.redact_str(&r)),
                timestamp,
            },
            NexusEvent::SystemNotification {
                level,
                title,
                message,
                timestamp,
            } => NexusEvent::SystemNotification {
                level,
                title: self.redactor.redact_str(&title),
                message: self.redactor.redact_str(&message),
                timestamp,
            },
            other => other,
        }
    }

    fn to_execution_record(&self, event: &NexusEvent) -> Option<ExecutionEventRecord> {
        let event_id = Uuid::new_v4().to_string();
        match event {
            NexusEvent::TerminalOutput { .. } => None, // Kept in terminal ring buffer, not SQLite
            NexusEvent::MissionStatusChanged {
                mission_id,
                mission_run_id,
                status,
                timestamp,
            } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: *timestamp,
                category: "mission".into(),
                level: "info".into(),
                workspace_id: None,
                mission_id: Some(mission_id.clone()),
                mission_run_id: mission_run_id.clone(),
                task_id: None,
                session_id: None,
                kind: "mission_status_changed".into(),
                message: format!("Mission transitioned to {}", status.as_str()),
                payload: json!({ "status": status }),
            }),
            NexusEvent::TaskStateChanged {
                mission_id,
                task_id,
                previous_state,
                new_state,
                reason,
                timestamp,
            } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: *timestamp,
                category: "task".into(),
                level: if *new_state == TaskState::Failed {
                    "error".into()
                } else {
                    "info".into()
                },
                workspace_id: None,
                mission_id: Some(mission_id.clone()),
                mission_run_id: None,
                task_id: Some(task_id.clone()),
                session_id: None,
                kind: "task_state_changed".into(),
                message: match reason {
                    Some(r) => format!(
                        "Task {} -> {}: {}",
                        previous_state.as_str(),
                        new_state.as_str(),
                        r
                    ),
                    None => format!(
                        "Task {} -> {}",
                        previous_state.as_str(),
                        new_state.as_str()
                    ),
                },
                payload: json!({
                    "previous_state": previous_state,
                    "new_state": new_state,
                    "reason": reason
                }),
            }),
            NexusEvent::AgentSessionStarted { session } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: session.started_at,
                category: "session".into(),
                level: "info".into(),
                workspace_id: Some(session.workspace_id.clone()),
                mission_id: session.mission_id.clone(),
                mission_run_id: session.mission_run_id.clone(),
                task_id: session.task_id.clone(),
                session_id: Some(session.id.clone()),
                kind: "session_started".into(),
                message: format!(
                    "Started {} session (PID: {:?})",
                    session.provider.as_str(),
                    session.pid
                ),
                payload: json!({
                    "provider": session.provider,
                    "transport": session.transport,
                    "model": session.model,
                    "worktree_path": session.worktree_path
                }),
            }),
            NexusEvent::AgentSessionEvent {
                session_id,
                mission_id,
                task_id,
                kind,
                message,
                payload,
                timestamp,
            } => {
                // Skip ultra-fine streaming partial token chunks from SQLite while keeping them live
                if kind == "assistant_delta" {
                    return None;
                }
                Some(ExecutionEventRecord {
                    id: 0,
                    event_id,
                    timestamp: *timestamp,
                    category: "agent".into(),
                    level: if kind == "error" || kind == "stderr" {
                        "warn".into()
                    } else {
                        "info".into()
                    },
                    workspace_id: None,
                    mission_id: mission_id.clone(),
                    mission_run_id: None,
                    task_id: task_id.clone(),
                    session_id: Some(session_id.clone()),
                    kind: kind.clone(),
                    message: message.clone(),
                    payload: payload.clone(),
                })
            }
            NexusEvent::AgentSessionEnded { session } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: session.ended_at.unwrap_or_else(Utc::now),
                category: "session".into(),
                level: if session.exit_code.unwrap_or(0) == 0 {
                    "info".into()
                } else {
                    "error".into()
                },
                workspace_id: Some(session.workspace_id.clone()),
                mission_id: session.mission_id.clone(),
                mission_run_id: session.mission_run_id.clone(),
                task_id: session.task_id.clone(),
                session_id: Some(session.id.clone()),
                kind: "session_ended".into(),
                message: format!(
                    "Session ended with state {} (exit {:?})",
                    session.runtime_state.as_str(),
                    session.exit_code
                ),
                payload: json!({
                    "runtime_state": session.runtime_state,
                    "exit_code": session.exit_code,
                    "error_message": session.error_message,
                    "metrics": session.metrics
                }),
            }),
            NexusEvent::WorktreeCreated { worktree } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: worktree.created_at,
                category: "git".into(),
                level: "info".into(),
                workspace_id: Some(worktree.workspace_id.clone()),
                mission_id: worktree.mission_id.clone(),
                mission_run_id: None,
                task_id: worktree.task_id.clone(),
                session_id: None,
                kind: "worktree_created".into(),
                message: format!(
                    "Provisioned worktree on branch {} at {}",
                    worktree.branch_name, worktree.path
                ),
                payload: json!({
                    "worktree_id": worktree.id,
                    "branch_name": worktree.branch_name,
                    "base_commit": worktree.base_commit
                }),
            }),
            NexusEvent::WorktreeCleaned {
                worktree_id,
                workspace_id,
                timestamp,
            } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: *timestamp,
                category: "git".into(),
                level: "info".into(),
                workspace_id: Some(workspace_id.clone()),
                mission_id: None,
                mission_run_id: None,
                task_id: None,
                session_id: None,
                kind: "worktree_cleaned".into(),
                message: format!("Cleaned up worktree {worktree_id}"),
                payload: json!({ "worktree_id": worktree_id }),
            }),
            NexusEvent::ApprovalRequested { approval } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: approval.created_at,
                category: "security".into(),
                level: "warn".into(),
                workspace_id: Some(approval.workspace_id.clone()),
                mission_id: approval.mission_id.clone(),
                mission_run_id: None,
                task_id: approval.task_id.clone(),
                session_id: approval.session_id.clone(),
                kind: "approval_requested".into(),
                message: format!("Approval required: {}", approval.title),
                payload: json!({ "approval_id": approval.id, "kind": approval.kind }),
            }),
            NexusEvent::ApprovalResolved { approval } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: approval.decided_at.unwrap_or_else(Utc::now),
                category: "security".into(),
                level: "info".into(),
                workspace_id: Some(approval.workspace_id.clone()),
                mission_id: approval.mission_id.clone(),
                mission_run_id: None,
                task_id: approval.task_id.clone(),
                session_id: approval.session_id.clone(),
                kind: "approval_resolved".into(),
                message: format!(
                    "Approval {} marked {}",
                    approval.title,
                    approval.status.as_str()
                ),
                payload: json!({
                    "approval_id": approval.id,
                    "status": approval.status,
                    "scope": approval.decision_scope
                }),
            }),
            NexusEvent::RecoveryDetected { report, timestamp } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: *timestamp,
                category: "recovery".into(),
                level: "warn".into(),
                workspace_id: None,
                mission_id: report.interrupted_mission_ids.first().cloned(),
                mission_run_id: None,
                task_id: None,
                session_id: None,
                kind: "recovery_detected".into(),
                message: format!(
                    "Recovered {} interrupted mission(s), {} task(s), {} preserved worktree(s)",
                    report.interrupted_mission_ids.len(),
                    report.interrupted_task_ids.len(),
                    report.preserved_worktrees
                ),
                payload: serde_json::to_value(report).unwrap_or(Value::Null),
            }),
            NexusEvent::SystemNotification {
                level,
                title,
                message,
                timestamp,
            } => Some(ExecutionEventRecord {
                id: 0,
                event_id,
                timestamp: *timestamp,
                category: "system".into(),
                level: level.clone(),
                workspace_id: None,
                mission_id: None,
                mission_run_id: None,
                task_id: None,
                session_id: None,
                kind: "system_notification".into(),
                message: format!("{title}: {message}"),
                payload: json!({ "title": title }),
            }),
            NexusEvent::AgentDetectionUpdated { .. }
            | NexusEvent::WorktreeUpdated { .. }
            | NexusEvent::TerminalExited { .. } => None,
        }
    }
}
