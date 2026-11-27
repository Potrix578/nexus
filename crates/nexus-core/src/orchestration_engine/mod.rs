use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use chrono::Utc;
use serde_json::json;
use tokio::sync::{mpsc, oneshot, Mutex};

use crate::agent_runtime::AgentRuntime;
use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, NexusEvent};
use crate::git_manager::GitManager;
use crate::models::{
    ApprovalDecisionScope, ApprovalKind, MissionRun, MissionStatus, Task, TaskExecutionMode,
    TaskState,
};
use crate::permission_engine::{PermissionDecision, PermissionEngine};
use crate::persistence::Database;
use crate::settings::SettingsManager;
use crate::task_scheduler::{DagScheduler, StateTransition};

enum RunnerControl {
    PauseMission,
    ResumeMission,
    StopMission,
    PauseTask(String),
    ResumeTask(String),
    RetryTask(String),
    CancelTask(String),
}

enum WorkerOutcome {
    Succeeded { task_id: String },
    Failed { task_id: String, error: String },
    Cancelled { task_id: String, reason: String },
    RetryReady { task_id: String },
}

pub struct OrchestrationEngine {
    db: Database,
    settings: Arc<SettingsManager>,
    events: Arc<EventBus>,
    permissions: Arc<PermissionEngine>,
    git: Arc<GitManager>,
    runtime: Arc<AgentRuntime>,
    active_runners: Arc<Mutex<HashMap<String, mpsc::Sender<RunnerControl>>>>,
}

impl OrchestrationEngine {
    pub fn new(
        db: Database,
        settings: Arc<SettingsManager>,
        events: Arc<EventBus>,
        permissions: Arc<PermissionEngine>,
        git: Arc<GitManager>,
        runtime: Arc<AgentRuntime>,
    ) -> Self {
        Self {
            db,
            settings,
            events,
            permissions,
            git,
            runtime,
            active_runners: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn start_mission(&self, mission_id: &str) -> NexusResult<MissionRun> {
        self.launch_mission_internal(mission_id, false).await
    }

    /// Resumes an interrupted or partially failed mission while preserving already-succeeded tasks.
    pub async fn recover_mission(&self, mission_id: &str) -> NexusResult<MissionRun> {
        self.launch_mission_internal(mission_id, true).await
    }

    async fn launch_mission_internal(
        &self,
        mission_id: &str,
        preserve_succeeded: bool,
    ) -> NexusResult<MissionRun> {
        {
            let map = self.active_runners.lock().await;
            if map.contains_key(mission_id) {
                return Err(NexusError::Conflict(format!(
                    "mission {mission_id} is already running"
                )));
            }
        }

        let mission = self.db.get_mission(mission_id)?;
        let workspace = self.db.get_workspace(&mission.workspace_id)?;
        let mut tasks = self.db.list_tasks_for_mission(mission_id)?;
        let deps = self.db.list_dependencies_for_mission(mission_id)?;

        if tasks.is_empty() {
            return Err(NexusError::Validation(
                "add at least one task before starting a mission".to_string(),
            ));
        }

        // Validate DAG and task readiness before creating a run
        let _ = DagScheduler::from_mission_tasks(&tasks, &deps)?;

        for t in &tasks {
            if preserve_succeeded && t.state == TaskState::Succeeded {
                continue;
            }
            if t.agent_profile_id.is_none() {
                return Err(NexusError::Validation(format!(
                    "task '{}' has no assigned agent",
                    t.title
                )));
            }
            if t.prompt.trim().is_empty() {
                return Err(NexusError::Validation(format!(
                    "task '{}' has an empty prompt/instruction",
                    t.title
                )));
            }
        }

        // Reset task states cleanly for the new run
        for t in &mut tasks {
            if preserve_succeeded && t.state == TaskState::Succeeded {
                continue;
            }
            let prev = t.state;
            t.state = TaskState::Pending;
            t.retry_count = 0;
            t.last_error = None;
            t.paused = false;
            t.updated_at = Utc::now();
            self.db.update_task(t)?;
            if prev != TaskState::Pending {
                self.events.publish(NexusEvent::TaskStateChanged {
                    mission_id: mission.id.clone(),
                    task_id: t.id.clone(),
                    previous_state: prev,
                    new_state: TaskState::Pending,
                    reason: Some("Prepared for mission run".into()),
                    timestamp: Utc::now(),
                });
            }
        }

        let run = self.db.create_mission_run(&mission.id, tasks.len())?;
        self.db.set_mission_status(&mission.id, MissionStatus::Running)?;
        self.events.publish(NexusEvent::MissionStatusChanged {
            mission_id: mission.id.clone(),
            mission_run_id: Some(run.id.clone()),
            status: MissionStatus::Running,
            timestamp: Utc::now(),
        });

        let (ctrl_tx, ctrl_rx) = mpsc::channel::<RunnerControl>(64);
        {
            let mut map = self.active_runners.lock().await;
            map.insert(mission.id.clone(), ctrl_tx);
        }

        let ctx = MissionRunnerContext {
            db: self.db.clone(),
            settings: Arc::clone(&self.settings),
            events: Arc::clone(&self.events),
            permissions: Arc::clone(&self.permissions),
            git: Arc::clone(&self.git),
            runtime: Arc::clone(&self.runtime),
            active_runners: Arc::clone(&self.active_runners),
            workspace,
            mission,
            run: run.clone(),
        };

        tokio::spawn(async move {
            run_mission_loop(ctx, tasks, deps, ctrl_rx).await;
        });

        Ok(run)
    }

    pub async fn pause_mission(&self, mission_id: &str) -> NexusResult<()> {
        self.send_control(mission_id, RunnerControl::PauseMission)
            .await
    }

    pub async fn resume_mission(&self, mission_id: &str) -> NexusResult<()> {
        self.send_control(mission_id, RunnerControl::ResumeMission)
            .await
    }

    pub async fn stop_mission(&self, mission_id: &str) -> NexusResult<()> {
        self.send_control(mission_id, RunnerControl::StopMission)
            .await
    }

    pub async fn pause_task(&self, task_id: &str) -> NexusResult<()> {
        let mut task = self.db.get_task(task_id)?;
        if self
            .try_send_control(&task.mission_id, RunnerControl::PauseTask(task.id.clone()))
            .await
        {
            return Ok(());
        }
        task.paused = true;
        task.updated_at = Utc::now();
        self.db.update_task(&task)?;
        Ok(())
    }

    pub async fn resume_task(&self, task_id: &str) -> NexusResult<()> {
        let mut task = self.db.get_task(task_id)?;
        if self
            .try_send_control(&task.mission_id, RunnerControl::ResumeTask(task.id.clone()))
            .await
        {
            return Ok(());
        }
        task.paused = false;
        task.updated_at = Utc::now();
        self.db.update_task(&task)?;
        Ok(())
    }

    pub async fn retry_task(&self, task_id: &str) -> NexusResult<()> {
        let mut task = self.db.get_task(task_id)?;
        if !matches!(task.state, TaskState::Failed | TaskState::Cancelled) {
            return Err(NexusError::Conflict(format!(
                "only failed or cancelled tasks can be retried (current state: {})",
                task.state.as_str()
            )));
        }

        if self
            .try_send_control(&task.mission_id, RunnerControl::RetryTask(task.id.clone()))
            .await
        {
            return Ok(());
        }

        // Mission is not actively running: reset this task & recover the mission preserving succeeded tasks
        let prev = task.state;
        task.state = TaskState::Pending;
        task.retry_count = 0;
        task.last_error = None;
        task.paused = false;
        task.updated_at = Utc::now();
        self.db.update_task(&task)?;
        self.events.publish(NexusEvent::TaskStateChanged {
            mission_id: task.mission_id.clone(),
            task_id: task.id.clone(),
            previous_state: prev,
            new_state: TaskState::Pending,
            reason: Some("Manual task retry triggered".into()),
            timestamp: Utc::now(),
        });
        let _ = self.recover_mission(&task.mission_id).await?;
        Ok(())
    }

    pub async fn cancel_task(&self, task_id: &str) -> NexusResult<()> {
        let mut task = self.db.get_task(task_id)?;
        if self
            .try_send_control(&task.mission_id, RunnerControl::CancelTask(task.id.clone()))
            .await
        {
            return Ok(());
        }
        let prev = task.state;
        if !prev.is_terminal() {
            task.state = TaskState::Cancelled;
            task.updated_at = Utc::now();
            self.db.update_task(&task)?;
            let _ = self.permissions.cancel_pending_for_task(&task.id);
            self.events.publish(NexusEvent::TaskStateChanged {
                mission_id: task.mission_id.clone(),
                task_id: task.id.clone(),
                previous_state: prev,
                new_state: TaskState::Cancelled,
                reason: Some("Cancelled by user".into()),
                timestamp: Utc::now(),
            });
        }
        Ok(())
    }

    pub async fn stop_all_missions(&self) {
        let senders: Vec<mpsc::Sender<RunnerControl>> = {
            let map = self.active_runners.lock().await;
            map.values().cloned().collect()
        };
        for tx in senders {
            let _ = tx.send(RunnerControl::StopMission).await;
        }
    }

    async fn send_control(&self, mission_id: &str, cmd: RunnerControl) -> NexusResult<()> {
        if self.try_send_control(mission_id, cmd).await {
            Ok(())
        } else {
            Err(NexusError::Conflict(format!(
                "mission {mission_id} is not currently active"
            )))
        }
    }

    async fn try_send_control(&self, mission_id: &str, cmd: RunnerControl) -> bool {
        let sender = {
            let map = self.active_runners.lock().await;
            map.get(mission_id).cloned()
        };
        if let Some(tx) = sender {
            tx.send(cmd).await.is_ok()
        } else {
            false
        }
    }
}

struct MissionRunnerContext {
    db: Database,
    settings: Arc<SettingsManager>,
    events: Arc<EventBus>,
    permissions: Arc<PermissionEngine>,
    git: Arc<GitManager>,
    runtime: Arc<AgentRuntime>,
    active_runners: Arc<Mutex<HashMap<String, mpsc::Sender<RunnerControl>>>>,
    workspace: crate::models::Workspace,
    mission: crate::models::Mission,
    run: MissionRun,
}

async fn run_mission_loop(
    ctx: MissionRunnerContext,
    initial_tasks: Vec<Task>,
    deps: Vec<crate::models::TaskDependency>,
    mut ctrl_rx: mpsc::Receiver<RunnerControl>,
) {
    let Ok(mut scheduler) = DagScheduler::from_mission_tasks(&initial_tasks, &deps) else {
        let _ = ctx
            .db
            .set_mission_status(&ctx.mission.id, MissionStatus::Failed);
        cleanup_runner(&ctx).await;
        return;
    };

    let mut task_map: HashMap<String, Task> = initial_tasks
        .into_iter()
        .map(|t| (t.id.clone(), t))
        .collect();
    let mut task_cancels: HashMap<String, oneshot::Sender<()>> = HashMap::new();
    let (outcome_tx, mut outcome_rx) = mpsc::channel::<WorkerOutcome>(128);
    let mut mission_paused = false;
    let mut stopping = false;

    // Initial reconciliation & dispatch
    apply_transitions(&ctx, &mut task_map, scheduler.reconcile_states());
    dispatch_eligible(
        &ctx,
        &mut scheduler,
        &mut task_map,
        &mut task_cancels,
        &outcome_tx,
        mission_paused,
    )
    .await;

    loop {
        if let Some(final_status) = scheduler.terminal_mission_status(mission_paused) {
            let status = if stopping {
                MissionStatus::Cancelled
            } else {
                final_status
            };
            let (_, succeeded, failed, cancelled) = scheduler.counts();
            let _ = ctx.db.set_mission_status(&ctx.mission.id, status);
            let _ = ctx.db.update_mission_run(
                &ctx.run.id,
                status,
                Some(Utc::now()),
                succeeded,
                failed,
                cancelled,
            );
            ctx.events.publish(NexusEvent::MissionStatusChanged {
                mission_id: ctx.mission.id.clone(),
                mission_run_id: Some(ctx.run.id.clone()),
                status,
                timestamp: Utc::now(),
            });
            break;
        }

        tokio::select! {
            Some(cmd) = ctrl_rx.recv() => {
                match cmd {
                    RunnerControl::PauseMission => {
                        mission_paused = true;
                        let _ = ctx.db.set_mission_status(&ctx.mission.id, MissionStatus::Paused);
                        ctx.events.publish(NexusEvent::MissionStatusChanged {
                            mission_id: ctx.mission.id.clone(),
                            mission_run_id: Some(ctx.run.id.clone()),
                            status: MissionStatus::Paused,
                            timestamp: Utc::now(),
                        });
                    }
                    RunnerControl::ResumeMission => {
                        mission_paused = false;
                        let _ = ctx.db.set_mission_status(&ctx.mission.id, MissionStatus::Running);
                        ctx.events.publish(NexusEvent::MissionStatusChanged {
                            mission_id: ctx.mission.id.clone(),
                            mission_run_id: Some(ctx.run.id.clone()),
                            status: MissionStatus::Running,
                            timestamp: Utc::now(),
                        });
                        dispatch_eligible(&ctx, &mut scheduler, &mut task_map, &mut task_cancels, &outcome_tx, mission_paused).await;
                    }
                    RunnerControl::StopMission => {
                        stopping = true;
                        mission_paused = false;
                        // Cancel all active workers
                        for (tid, cancel_tx) in task_cancels.drain() {
                            let _ = cancel_tx.send(());
                            let _ = ctx.permissions.cancel_pending_for_task(&tid);
                        }
                        // Cancel remaining pending/ready/blocked tasks
                        let remaining: Vec<String> = task_map
                            .values()
                            .filter(|t| matches!(t.state, TaskState::Pending | TaskState::Ready | TaskState::Blocked))
                            .map(|t| t.id.clone())
                            .collect();
                        for tid in remaining {
                            if let Some(tr) = scheduler.set_state(&tid, TaskState::Cancelled) {
                                apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                    reason: Some("Mission stopped by user".into()),
                                    ..tr
                                }]);
                            }
                        }
                    }
                    RunnerControl::PauseTask(tid) => {
                        scheduler.set_paused(&tid, true);
                        if let Some(t) = task_map.get_mut(&tid) {
                            t.paused = true;
                            t.updated_at = Utc::now();
                            let _ = ctx.db.update_task(t);
                        }
                    }
                    RunnerControl::ResumeTask(tid) => {
                        scheduler.set_paused(&tid, false);
                        if let Some(t) = task_map.get_mut(&tid) {
                            t.paused = false;
                            t.updated_at = Utc::now();
                            let _ = ctx.db.update_task(t);
                        }
                        dispatch_eligible(&ctx, &mut scheduler, &mut task_map, &mut task_cancels, &outcome_tx, mission_paused).await;
                    }
                    RunnerControl::CancelTask(tid) => {
                        if let Some(cancel_tx) = task_cancels.remove(&tid) {
                            let _ = cancel_tx.send(());
                            let _ = ctx.permissions.cancel_pending_for_task(&tid);
                        } else if let Some(tr) = scheduler.set_state(&tid, TaskState::Cancelled) {
                            apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                reason: Some("Cancelled by user".into()),
                                ..tr
                            }]);
                            apply_transitions(&ctx, &mut task_map, scheduler.reconcile_states());
                        }
                    }
                    RunnerControl::RetryTask(tid) => {
                        if let Some(t) = task_map.get_mut(&tid) {
                            t.last_error = None;
                            t.paused = false;
                        }
                        let trs = scheduler.reset_for_manual_retry(&tid);
                        apply_transitions(&ctx, &mut task_map, trs);
                        dispatch_eligible(&ctx, &mut scheduler, &mut task_map, &mut task_cancels, &outcome_tx, mission_paused).await;
                    }
                }
            }
            Some(outcome) = outcome_rx.recv() => {
                match outcome {
                    WorkerOutcome::Succeeded { task_id } => {
                        task_cancels.remove(&task_id);
                        if let Some(tr) = scheduler.set_state(&task_id, TaskState::Succeeded) {
                            apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                reason: Some("Agent completed successfully".into()),
                                ..tr
                            }]);
                        }
                    }
                    WorkerOutcome::Cancelled { task_id, reason } => {
                        task_cancels.remove(&task_id);
                        if let Some(tr) = scheduler.set_state(&task_id, TaskState::Cancelled) {
                            apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                reason: Some(reason),
                                ..tr
                            }]);
                        }
                    }
                    WorkerOutcome::Failed { task_id, error } => {
                        task_cancels.remove(&task_id);
                        let should_retry = !stopping && task_map
                            .get(&task_id)
                            .map(|t| t.retry_count < t.max_retries)
                            .unwrap_or(false);

                        if should_retry {
                            if let Some((attempt, max_r)) = scheduler.increment_retry(&task_id) {
                                let backoff = task_map
                                    .get(&task_id)
                                    .map(|t| t.retry_backoff_secs * u64::from(attempt))
                                    .unwrap_or(5);
                                if let Some(t) = task_map.get_mut(&task_id) {
                                    t.retry_count = attempt;
                                    t.last_error = Some(error.clone());
                                    t.updated_at = Utc::now();
                                    let _ = ctx.db.update_task(t);
                                }
                                if let Some(tr) = scheduler.set_state(&task_id, TaskState::Pending) {
                                    apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                        reason: Some(format!("Retrying ({attempt}/{max_r}) in {backoff}s after error: {error}")),
                                        ..tr
                                    }]);
                                }
                                let tx_retry = outcome_tx.clone();
                                let tid_retry = task_id.clone();
                                tokio::spawn(async move {
                                    tokio::time::sleep(std::time::Duration::from_secs(backoff)).await;
                                    let _ = tx_retry.send(WorkerOutcome::RetryReady { task_id: tid_retry }).await;
                                });
                            }
                        } else {
                            if let Some(t) = task_map.get_mut(&task_id) {
                                t.last_error = Some(error.clone());
                                t.updated_at = Utc::now();
                                let _ = ctx.db.update_task(t);
                            }
                            if let Some(tr) = scheduler.set_state(&task_id, TaskState::Failed) {
                                apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                    reason: Some(error),
                                    ..tr
                                }]);
                            }
                        }
                    }
                    WorkerOutcome::RetryReady { task_id } => {
                        if !stopping {
                            if let Some(node) = scheduler.node(&task_id) {
                                if node.state == TaskState::Pending {
                                    if let Some(tr) = scheduler.set_state(&task_id, TaskState::Ready) {
                                        apply_transitions(&ctx, &mut task_map, vec![StateTransition {
                                            reason: Some("Retry backoff elapsed".into()),
                                            ..tr
                                        }]);
                                    }
                                }
                            }
                        }
                    }
                }

                // Update run progress counts
                let (_, succeeded, failed, cancelled) = scheduler.counts();
                let _ = ctx.db.update_mission_run(
                    &ctx.run.id,
                    if mission_paused { MissionStatus::Paused } else { MissionStatus::Running },
                    None,
                    succeeded,
                    failed,
                    cancelled,
                );

                apply_transitions(&ctx, &mut task_map, scheduler.reconcile_states());
                if !stopping {
                    dispatch_eligible(&ctx, &mut scheduler, &mut task_map, &mut task_cancels, &outcome_tx, mission_paused).await;
                }
            }
        }
    }

    cleanup_runner(&ctx).await;
}

async fn cleanup_runner(ctx: &MissionRunnerContext) {
    ctx.permissions.clear_mission_grants(&ctx.mission.id);
    let mut map = ctx.active_runners.lock().await;
    map.remove(&ctx.mission.id);
}

fn apply_transitions(
    ctx: &MissionRunnerContext,
    task_map: &mut HashMap<String, Task>,
    transitions: Vec<StateTransition>,
) {
    for tr in transitions {
        if let Some(t) = task_map.get_mut(&tr.task_id) {
            t.state = tr.new_state;
            t.updated_at = Utc::now();
            if let Err(err) = ctx.db.update_task(t) {
                tracing::warn!("failed to persist task {} state: {err}", t.id);
            }
        }
        ctx.events.publish(NexusEvent::TaskStateChanged {
            mission_id: ctx.mission.id.clone(),
            task_id: tr.task_id,
            previous_state: tr.previous_state,
            new_state: tr.new_state,
            reason: tr.reason,
            timestamp: Utc::now(),
        });
    }
}

async fn dispatch_eligible(
    ctx: &MissionRunnerContext,
    scheduler: &mut DagScheduler,
    task_map: &mut HashMap<String, Task>,
    task_cancels: &mut HashMap<String, oneshot::Sender<()>>,
    outcome_tx: &mpsc::Sender<WorkerOutcome>,
    mission_paused: bool,
) {
    let next_ids = scheduler.select_next_dispatchable(ctx.mission.max_concurrency, mission_paused);
    for task_id in next_ids {
        let Some(task) = task_map.get(&task_id).cloned() else {
            continue;
        };

        let decision = ctx.permissions.evaluate_task_execution(
            &ctx.workspace.permission_policy,
            ctx.mission.approval_policy,
            task.approval_mode,
            &ctx.mission.id,
        );

        match decision {
            PermissionDecision::Deny => {
                if let Some(t) = task_map.get_mut(&task_id) {
                    t.last_error = Some("Execution blocked by permission policy".into());
                }
                if let Some(tr) = scheduler.set_state(&task_id, TaskState::Failed) {
                    apply_transitions(
                        ctx,
                        task_map,
                        vec![StateTransition {
                            reason: Some("Execution blocked by permission policy".into()),
                            ..tr
                        }],
                    );
                }
                continue;
            }
            PermissionDecision::RequireApproval => {
                if let Some(tr) = scheduler.set_state(&task_id, TaskState::WaitingApproval) {
                    apply_transitions(
                        ctx,
                        task_map,
                        vec![StateTransition {
                            reason: Some("Awaiting user execution approval".into()),
                            ..tr
                        }],
                    );
                }
            }
            PermissionDecision::Allow => {
                if let Some(tr) = scheduler.set_state(&task_id, TaskState::Running) {
                    apply_transitions(
                        ctx,
                        task_map,
                        vec![StateTransition {
                            reason: Some("Dispatching task to agent runtime".into()),
                            ..tr
                        }],
                    );
                }
            }
        }

        let (cancel_tx, cancel_rx) = oneshot::channel::<()>();
        task_cancels.insert(task_id.clone(), cancel_tx);

        // Spawn real task execution worker
        let db = ctx.db.clone();
        let settings = Arc::clone(&ctx.settings);
        let events = Arc::clone(&ctx.events);
        let permissions = Arc::clone(&ctx.permissions);
        let git = Arc::clone(&ctx.git);
        let runtime = Arc::clone(&ctx.runtime);
        let workspace = ctx.workspace.clone();
        let mission = ctx.mission.clone();
        let run_id = ctx.run.id.clone();
        let out_tx = outcome_tx.clone();
        let needs_approval = decision == PermissionDecision::RequireApproval;

        tokio::spawn(async move {
            let outcome = execute_task_worker(
                db,
                settings,
                events,
                permissions,
                git,
                runtime,
                workspace,
                mission,
                run_id,
                task,
                needs_approval,
                cancel_rx,
            )
            .await;
            let _ = out_tx.send(outcome).await;
        });
    }
}

#[allow(clippy::too_many_arguments)]
async fn execute_task_worker(
    db: Database,
    settings: Arc<SettingsManager>,
    events: Arc<EventBus>,
    permissions: Arc<PermissionEngine>,
    git: Arc<GitManager>,
    runtime: Arc<AgentRuntime>,
    workspace: crate::models::Workspace,
    mission: crate::models::Mission,
    run_id: String,
    mut task: Task,
    needs_approval: bool,
    mut cancel_rx: oneshot::Receiver<()>,
) -> WorkerOutcome {
    // 1. Approval gate (if required by workspace/mission/task policy)
    if needs_approval {
        let approval_res = permissions.request_approval(
            &workspace.id,
            Some(&mission.id),
            Some(&task.id),
            None,
            ApprovalKind::TaskExecution,
            format!("Run task '{}'", task.title),
            format!(
                "Launch agent {:?} in {} mode for mission '{}'",
                task.agent_profile_id,
                task.execution_mode.as_str(),
                mission.name
            ),
            json!({
                "task_id": task.id,
                "task_title": task.title,
                "agent_profile_id": task.agent_profile_id,
                "execution_mode": task.execution_mode,
                "workspace": workspace.root_path
            }),
        );

        let (_req, decision_rx) = match approval_res {
            Ok(pair) => pair,
            Err(e) => {
                return WorkerOutcome::Failed {
                    task_id: task.id,
                    error: format!("failed to create approval request: {e}"),
                };
            }
        };

        let decision = tokio::select! {
            res = decision_rx => res.unwrap_or(ApprovalDecisionScope::Denied),
            _ = &mut cancel_rx => {
                let _ = permissions.cancel_pending_for_task(&task.id);
                return WorkerOutcome::Cancelled {
                    task_id: task.id,
                    reason: "Cancelled while waiting for approval".into(),
                };
            }
        };

        if decision == ApprovalDecisionScope::Denied {
            return WorkerOutcome::Cancelled {
                task_id: task.id,
                reason: "Execution approval denied by user".into(),
            };
        }

        // Transition waiting_approval -> running
        task.state = TaskState::Running;
        task.updated_at = Utc::now();
        let _ = db.update_task(&task);
        events.publish(NexusEvent::TaskStateChanged {
            mission_id: mission.id.clone(),
            task_id: task.id.clone(),
            previous_state: TaskState::WaitingApproval,
            new_state: TaskState::Running,
            reason: Some("Approval granted; starting execution".into()),
            timestamp: Utc::now(),
        });
    }

    // 2. Provision isolated Git worktree for write tasks (never share working dirs!)
    let (working_dir, worktree_id) = match task.execution_mode {
        TaskExecutionMode::WriteIsolated => {
            let wt_root = PathBuf::from(settings.get().worktree_root_dir);
            let wt = match git
                .create_task_worktree(
                    &workspace.id,
                    PathBuf::from(&workspace.root_path).as_path(),
                    &wt_root,
                    &mission.id,
                    &task.id,
                    mission.base_branch.as_deref(),
                )
                .await
            {
                Ok(w) => w,
                Err(e) => {
                    return WorkerOutcome::Failed {
                        task_id: task.id,
                        error: format!("worktree isolation failed: {e}"),
                    };
                }
            };
            task.current_worktree_id = Some(wt.id.clone());
            task.updated_at = Utc::now();
            let _ = db.update_task(&task);
            (PathBuf::from(wt.path), Some(wt.id))
        }
        TaskExecutionMode::ReadOnly => (PathBuf::from(&workspace.root_path), None),
    };

    // 3. Launch real agent process via AgentRuntime
    let Some(profile_id) = task.agent_profile_id.clone() else {
        return WorkerOutcome::Failed {
            task_id: task.id,
            error: "no agent profile assigned to task".into(),
        };
    };

    let launch_res = runtime
        .launch_session(
            workspace.id.clone(),
            Some(mission.id.clone()),
            Some(run_id),
            Some(task.id.clone()),
            worktree_id.clone(),
            working_dir,
            profile_id,
            task.prompt.clone(),
            task.model_override.clone(),
            workspace.permission_policy.claude_permission_mode.clone(),
            None,
            task.timeout_secs,
        )
        .await;

    let (session, done_rx) = match launch_res {
        Ok(pair) => pair,
        Err(e) => {
            return WorkerOutcome::Failed {
                task_id: task.id,
                error: e.to_string(),
            };
        }
    };

    task.current_session_id = Some(session.id.clone());
    task.updated_at = Utc::now();
    let _ = db.update_task(&task);

    // 4. Wait for real agent exit or user cancellation
    let completion = tokio::select! {
        res = done_rx => res.ok(),
        _ = &mut cancel_rx => {
            let _ = runtime.terminate_session(&session.id).await;
            return WorkerOutcome::Cancelled {
                task_id: task.id,
                reason: "Task cancelled by user".into(),
            };
        }
    };

    // 5. Inspect isolated worktree diff/status post-execution
    if let Some(wt_id) = &worktree_id {
        let _ = git.refresh_worktree_status(wt_id).await;
    }

    match completion {
        Some(c) if c.cancelled => WorkerOutcome::Cancelled {
            task_id: task.id,
            reason: "Agent session cancelled".into(),
        },
        Some(c) if c.succeeded => WorkerOutcome::Succeeded { task_id: task.id },
        Some(c) => WorkerOutcome::Failed {
            task_id: task.id,
            error: c
                .session
                .error_message
                .unwrap_or_else(|| format!("agent exited with code {:?}", c.session.exit_code)),
        },
        None => WorkerOutcome::Failed {
            task_id: task.id,
            error: "agent session channel dropped unexpectedly".into(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_adapters::AgentRegistry;
    use crate::mission_manager::MissionManager;
    use crate::models::{
        AgentProfile, AgentProvider, ApprovalPolicy, CreateMissionInput, CreateTaskInput,
        TaskApprovalMode, TaskPriority,
    };
    use crate::permission_engine::SecretRedactor;
    use crate::process_manager::ProcessManager;
    use crate::workspace_manager::WorkspaceManager;
    use tempfile::tempdir;

    async fn create_real_git_repo(dir: &std::path::Path) {
        for args in [
            vec!["init", "-b", "main"],
            vec!["config", "user.email", "test@nexus.dev"],
            vec!["config", "user.name", "NEXUS Tester"],
        ] {
            let st = tokio::process::Command::new("git")
                .current_dir(dir)
                .args(&args)
                .status()
                .await
                .unwrap();
            assert!(st.success());
        }
        std::fs::write(dir.join("base.txt"), "hello world\n").unwrap();
        let _ = tokio::process::Command::new("git")
            .current_dir(dir)
            .args(["add", "-A"])
            .status()
            .await
            .unwrap();
        let st = tokio::process::Command::new("git")
            .current_dir(dir)
            .args(["commit", "-m", "init"])
            .status()
            .await
            .unwrap();
        assert!(st.success());
    }

    #[tokio::test]
    async fn executes_parallel_dag_in_isolated_worktrees_end_to_end() {
        let tmp = tempdir().unwrap();
        let repo_dir = tmp.path().join("repo");
        let wt_root = tmp.path().join("worktrees");
        std::fs::create_dir_all(&repo_dir).unwrap();
        create_real_git_repo(&repo_dir).await;

        let db = Database::open(tmp.path().join("nexus.db")).unwrap();
        let settings = Arc::new(SettingsManager::new(db.clone(), wt_root).unwrap());
        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), Arc::clone(&redactor)));
        let permissions = Arc::new(PermissionEngine::new(
            db.clone(),
            Arc::clone(&events),
            redactor,
        ));
        let git = Arc::new(GitManager::new(db.clone(), Arc::clone(&events)));
        let workspaces = WorkspaceManager::new(db.clone(), Arc::clone(&git));
        let registry = Arc::new(AgentRegistry::new(db.clone()));
        let processes = Arc::new(ProcessManager::new());
        let runtime = Arc::new(AgentRuntime::new(
            db.clone(),
            Arc::clone(&events),
            registry,
            processes,
        ));
        let missions = MissionManager::new(db.clone(), Arc::clone(&settings));
        let orch = OrchestrationEngine::new(
            db.clone(),
            settings,
            Arc::clone(&events),
            permissions,
            Arc::clone(&git),
            runtime,
        );

        let ws = workspaces
            .add_workspace(&repo_dir.to_string_lossy(), Some("demo"))
            .await
            .unwrap();
        let mut policy = ws.permission_policy.clone();
        policy.agent_launch = ApprovalPolicy::AllowIsolatedWorktree;
        workspaces.update_policy(&ws.id, policy).unwrap();

        // Register a real Node-backed GenericCli agent that writes a file inside its worktree
        let node_exe = which::which("node").expect("node installed");
        let now = Utc::now();
        let script = r#"
            const fs = require('fs');
            const name = process.argv[1];
            fs.writeFileSync(name + '.txt', 'written by ' + name + ' in ' + process.cwd());
            console.log(JSON.stringify({ type: 'assistant_message', message: 'Created ' + name + '.txt' }));
        "#;
        let profile = AgentProfile {
            id: "node-worker".into(),
            provider: AgentProvider::GenericCli,
            display_name: "Node Worker".into(),
            executable_override: Some(node_exe.to_string_lossy().to_string()),
            default_model: None,
            default_args: vec!["-e".into(), script.into(), "{{prompt}}".into()],
            env_allowlist: vec![],
            enabled: true,
            is_custom: true,
            created_at: now,
            updated_at: now,
        };
        db.upsert_agent_profile(&profile).unwrap();

        let mission = missions
            .create_mission(CreateMissionInput {
                workspace_id: ws.id.clone(),
                name: "Parallel Worktree Test".into(),
                description: "A & B run concurrently, C follows".into(),
                max_concurrency: Some(2),
                approval_policy: Some(ApprovalPolicy::AllowIsolatedWorktree),
                base_branch: Some("main".into()),
            })
            .unwrap();

        let task_a = missions
            .create_task(CreateTaskInput {
                mission_id: mission.id.clone(),
                title: "Task A".into(),
                description: String::new(),
                prompt: "task-a".into(),
                priority: Some(TaskPriority::High),
                execution_mode: Some(TaskExecutionMode::WriteIsolated),
                agent_profile_id: Some("node-worker".into()),
                model_override: None,
                max_retries: Some(0),
                retry_backoff_secs: Some(1),
                timeout_secs: Some(30),
                approval_mode: Some(TaskApprovalMode::AutoInWorktree),
                pos_x: None,
                pos_y: None,
            })
            .unwrap();

        let task_b = missions
            .create_task(CreateTaskInput {
                mission_id: mission.id.clone(),
                title: "Task B".into(),
                description: String::new(),
                prompt: "task-b".into(),
                priority: Some(TaskPriority::High),
                execution_mode: Some(TaskExecutionMode::WriteIsolated),
                agent_profile_id: Some("node-worker".into()),
                model_override: None,
                max_retries: Some(0),
                retry_backoff_secs: Some(1),
                timeout_secs: Some(30),
                approval_mode: Some(TaskApprovalMode::AutoInWorktree),
                pos_x: None,
                pos_y: None,
            })
            .unwrap();

        let task_c = missions
            .create_task(CreateTaskInput {
                mission_id: mission.id.clone(),
                title: "Task C".into(),
                description: String::new(),
                prompt: "task-c".into(),
                priority: Some(TaskPriority::Normal),
                execution_mode: Some(TaskExecutionMode::WriteIsolated),
                agent_profile_id: Some("node-worker".into()),
                model_override: None,
                max_retries: Some(0),
                retry_backoff_secs: Some(1),
                timeout_secs: Some(30),
                approval_mode: Some(TaskApprovalMode::AutoInWorktree),
                pos_x: None,
                pos_y: None,
            })
            .unwrap();

        missions
            .add_dependency(&mission.id, &task_a.id, &task_c.id)
            .unwrap();
        missions
            .add_dependency(&mission.id, &task_b.id, &task_c.id)
            .unwrap();

        let mut rx = events.subscribe();
        orch.start_mission(&mission.id).await.unwrap();

        // Wait for mission completion event
        let final_status = tokio::time::timeout(std::time::Duration::from_secs(20), async {
            while let Ok(ev) = rx.recv().await {
                if let NexusEvent::MissionStatusChanged {
                    mission_id, status, ..
                } = ev
                {
                    if mission_id == mission.id
                        && matches!(
                            status,
                            MissionStatus::Completed | MissionStatus::Failed | MissionStatus::Cancelled
                        )
                    {
                        return status;
                    }
                }
            }
            MissionStatus::Failed
        })
        .await
        .unwrap();

        assert_eq!(final_status, MissionStatus::Completed);

        // Verify all 3 tasks succeeded in 3 distinct isolated worktrees and main repo stayed clean!
        let detail = missions.get_mission_detail(&mission.id).unwrap();
        assert!(detail.tasks.iter().all(|t| t.state == TaskState::Succeeded));

        let wts = db.list_worktrees(Some(&ws.id)).unwrap();
        assert_eq!(wts.len(), 3);
        let unique_paths: std::collections::HashSet<_> = wts.iter().map(|w| &w.path).collect();
        assert_eq!(unique_paths.len(), 3);

        // Main repository must NOT have been mutated by any writing task!
        assert!(!repo_dir.join("task-a.txt").exists());
        assert!(!repo_dir.join("task-b.txt").exists());
        assert!(!repo_dir.join("task-c.txt").exists());
    }
}
