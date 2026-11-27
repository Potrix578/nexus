use std::collections::HashMap;
use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::error::{NexusError, NexusResult};
use crate::models::{
    CreateMissionInput, CreateTaskInput, Mission, MissionDetail, MissionRun, MissionStatus, Task,
    TaskApprovalMode, TaskDependency, TaskExecutionMode, TaskPositionUpdate, TaskPriority,
    TaskState, UpdateMissionInput, UpdateTaskInput,
};
use crate::persistence::Database;
use crate::settings::SettingsManager;
use crate::task_scheduler::DagGraph;

pub struct MissionManager {
    db: Database,
    settings: Arc<SettingsManager>,
}

impl MissionManager {
    pub fn new(db: Database, settings: Arc<SettingsManager>) -> Self {
        Self { db, settings }
    }

    pub fn create_mission(&self, input: CreateMissionInput) -> NexusResult<Mission> {
        let name = input.name.trim();
        if name.is_empty() {
            return Err(NexusError::Validation("mission name cannot be empty".into()));
        }
        let ws = self.db.get_workspace(&input.workspace_id)?;
        let cfg = self.settings.get();
        let max_concurrency = input
            .max_concurrency
            .unwrap_or(cfg.default_max_concurrency)
            .clamp(1, 32);

        let now = Utc::now();
        let mission = Mission {
            id: Uuid::new_v4().to_string(),
            workspace_id: ws.id,
            name: name.to_string(),
            description: input.description,
            status: MissionStatus::Draft,
            max_concurrency,
            approval_policy: input.approval_policy.unwrap_or(cfg.default_approval_policy),
            base_branch: input.base_branch.or(ws.default_branch),
            created_at: now,
            updated_at: now,
        };
        self.db.insert_mission(&mission)?;
        Ok(mission)
    }

    pub fn list_missions(&self, workspace_id: Option<&str>) -> NexusResult<Vec<Mission>> {
        self.db.list_missions(workspace_id)
    }

    pub fn get_mission_detail(&self, mission_id: &str) -> NexusResult<MissionDetail> {
        let mission = self.db.get_mission(mission_id)?;
        let tasks = self.db.list_tasks_for_mission(mission_id)?;
        let dependencies = self.db.list_dependencies_for_mission(mission_id)?;
        let runs = self.db.list_mission_runs(mission_id)?;
        Ok(MissionDetail {
            mission,
            tasks,
            dependencies,
            runs,
        })
    }

    pub fn update_mission(
        &self,
        mission_id: &str,
        input: UpdateMissionInput,
    ) -> NexusResult<Mission> {
        let mut mission = self.db.get_mission(mission_id)?;
        if let Some(name) = input.name {
            let trimmed = name.trim();
            if trimmed.is_empty() {
                return Err(NexusError::Validation("mission name cannot be empty".into()));
            }
            mission.name = trimmed.to_string();
        }
        if let Some(desc) = input.description {
            mission.description = desc;
        }
        if let Some(c) = input.max_concurrency {
            mission.max_concurrency = c.clamp(1, 32);
        }
        if let Some(policy) = input.approval_policy {
            mission.approval_policy = policy;
        }
        if let Some(branch) = input.base_branch {
            mission.base_branch = if branch.trim().is_empty() {
                None
            } else {
                Some(branch.trim().to_string())
            };
        }
        mission.updated_at = Utc::now();
        self.db.update_mission(&mission)?;
        Ok(mission)
    }

    pub fn delete_mission(&self, mission_id: &str) -> NexusResult<()> {
        let mission = self.db.get_mission(mission_id)?;
        if mission.status == MissionStatus::Running {
            return Err(NexusError::Conflict(
                "stop the running mission before deleting it".to_string(),
            ));
        }
        self.db.delete_mission(mission_id)
    }

    pub fn clone_mission(&self, mission_id: &str) -> NexusResult<Mission> {
        let detail = self.get_mission_detail(mission_id)?;
        let now = Utc::now();
        let cloned_mission = Mission {
            id: Uuid::new_v4().to_string(),
            workspace_id: detail.mission.workspace_id,
            name: format!("{} (Copy)", detail.mission.name),
            description: detail.mission.description,
            status: MissionStatus::Draft,
            max_concurrency: detail.mission.max_concurrency,
            approval_policy: detail.mission.approval_policy,
            base_branch: detail.mission.base_branch,
            created_at: now,
            updated_at: now,
        };
        self.db.insert_mission(&cloned_mission)?;

        let mut task_id_map: HashMap<String, String> = HashMap::with_capacity(detail.tasks.len());
        for src in &detail.tasks {
            let new_id = Uuid::new_v4().to_string();
            task_id_map.insert(src.id.clone(), new_id.clone());
            let cloned_task = Task {
                id: new_id,
                mission_id: cloned_mission.id.clone(),
                title: src.title.clone(),
                description: src.description.clone(),
                prompt: src.prompt.clone(),
                state: TaskState::Pending,
                priority: src.priority,
                execution_mode: src.execution_mode,
                agent_profile_id: src.agent_profile_id.clone(),
                model_override: src.model_override.clone(),
                max_retries: src.max_retries,
                retry_count: 0,
                retry_backoff_secs: src.retry_backoff_secs,
                timeout_secs: src.timeout_secs,
                approval_mode: src.approval_mode,
                pos_x: src.pos_x,
                pos_y: src.pos_y,
                current_session_id: None,
                current_worktree_id: None,
                last_error: None,
                paused: false,
                created_at: now,
                updated_at: now,
            };
            self.db.insert_task(&cloned_task)?;
        }

        for dep in &detail.dependencies {
            if let (Some(new_up), Some(new_down)) = (
                task_id_map.get(&dep.upstream_task_id),
                task_id_map.get(&dep.downstream_task_id),
            ) {
                let cloned_dep = TaskDependency {
                    id: Uuid::new_v4().to_string(),
                    mission_id: cloned_mission.id.clone(),
                    upstream_task_id: new_up.clone(),
                    downstream_task_id: new_down.clone(),
                };
                self.db.insert_task_dependency(&cloned_dep)?;
            }
        }

        Ok(cloned_mission)
    }

    pub fn create_task(&self, input: CreateTaskInput) -> NexusResult<Task> {
        let title = input.title.trim();
        if title.is_empty() {
            return Err(NexusError::Validation("task title cannot be empty".into()));
        }
        let _ = self.db.get_mission(&input.mission_id)?;
        let existing = self.db.list_tasks_for_mission(&input.mission_id)?;
        let idx = existing.len() as f64;
        let now = Utc::now();
        let task = Task {
            id: Uuid::new_v4().to_string(),
            mission_id: input.mission_id,
            title: title.to_string(),
            description: input.description,
            prompt: input.prompt,
            state: TaskState::Pending,
            priority: input.priority.unwrap_or(TaskPriority::Normal),
            execution_mode: input.execution_mode.unwrap_or(TaskExecutionMode::WriteIsolated),
            agent_profile_id: input.agent_profile_id,
            model_override: input.model_override,
            max_retries: input.max_retries.unwrap_or(1).min(10),
            retry_count: 0,
            retry_backoff_secs: input.retry_backoff_secs.unwrap_or(5).clamp(1, 300),
            timeout_secs: input.timeout_secs,
            approval_mode: input.approval_mode.unwrap_or(TaskApprovalMode::Inherit),
            pos_x: input.pos_x.unwrap_or(80.0 + (idx % 3.0) * 320.0),
            pos_y: input.pos_y.unwrap_or(80.0 + (idx / 3.0).floor() * 190.0),
            current_session_id: None,
            current_worktree_id: None,
            last_error: None,
            paused: false,
            created_at: now,
            updated_at: now,
        };
        self.db.insert_task(&task)?;
        Ok(task)
    }

    pub fn update_task(&self, task_id: &str, input: UpdateTaskInput) -> NexusResult<Task> {
        let mut task = self.db.get_task(task_id)?;
        if task.state == TaskState::Running {
            return Err(NexusError::Conflict(
                "cannot modify a task while it is actively running".to_string(),
            ));
        }
        if let Some(title) = input.title {
            let trimmed = title.trim();
            if trimmed.is_empty() {
                return Err(NexusError::Validation("task title cannot be empty".into()));
            }
            task.title = trimmed.to_string();
        }
        if let Some(desc) = input.description {
            task.description = desc;
        }
        if let Some(prompt) = input.prompt {
            task.prompt = prompt;
        }
        if let Some(prio) = input.priority {
            task.priority = prio;
        }
        if let Some(mode) = input.execution_mode {
            task.execution_mode = mode;
        }
        if let Some(agent_id) = input.agent_profile_id {
            task.agent_profile_id = agent_id;
        }
        if let Some(model) = input.model_override {
            task.model_override = model;
        }
        if let Some(retries) = input.max_retries {
            task.max_retries = retries.min(10);
        }
        if let Some(backoff) = input.retry_backoff_secs {
            task.retry_backoff_secs = backoff.clamp(1, 300);
        }
        if let Some(timeout) = input.timeout_secs {
            task.timeout_secs = timeout;
        }
        if let Some(am) = input.approval_mode {
            task.approval_mode = am;
        }
        task.updated_at = Utc::now();
        self.db.update_task(&task)?;
        Ok(task)
    }

    pub fn update_task_positions(&self, updates: &[TaskPositionUpdate]) -> NexusResult<()> {
        self.db.update_task_positions(updates)
    }

    pub fn delete_task(&self, task_id: &str) -> NexusResult<()> {
        let task = self.db.get_task(task_id)?;
        if task.state == TaskState::Running {
            return Err(NexusError::Conflict(
                "cancel the running task before deleting it".to_string(),
            ));
        }
        self.db.delete_task(task_id)
    }

    pub fn add_dependency(
        &self,
        mission_id: &str,
        upstream_task_id: &str,
        downstream_task_id: &str,
    ) -> NexusResult<TaskDependency> {
        let up = self.db.get_task(upstream_task_id)?;
        let down = self.db.get_task(downstream_task_id)?;
        if up.mission_id != mission_id || down.mission_id != mission_id {
            return Err(NexusError::Validation(
                "both tasks must belong to the same mission".to_string(),
            ));
        }
        if upstream_task_id == downstream_task_id {
            return Err(NexusError::CycleDetected(
                "a task cannot depend on itself".to_string(),
            ));
        }

        let tasks = self.db.list_tasks_for_mission(mission_id)?;
        let existing_deps = self.db.list_dependencies_for_mission(mission_id)?;

        if existing_deps.iter().any(|d| {
            d.upstream_task_id == upstream_task_id && d.downstream_task_id == downstream_task_id
        }) {
            return Err(NexusError::Conflict("dependency already exists".to_string()));
        }

        let task_ids: Vec<String> = tasks.iter().map(|t| t.id.clone()).collect();
        let edges: Vec<(String, String)> = existing_deps
            .iter()
            .map(|d| (d.upstream_task_id.clone(), d.downstream_task_id.clone()))
            .collect();

        if DagGraph::would_create_cycle(&task_ids, &edges, upstream_task_id, downstream_task_id) {
            return Err(NexusError::CycleDetected(
                "connecting these tasks would create a cycle in the DAG".to_string(),
            ));
        }

        let dep = TaskDependency {
            id: Uuid::new_v4().to_string(),
            mission_id: mission_id.to_string(),
            upstream_task_id: upstream_task_id.to_string(),
            downstream_task_id: downstream_task_id.to_string(),
        };
        self.db.insert_task_dependency(&dep)?;
        Ok(dep)
    }

    pub fn remove_dependency(&self, dependency_id: &str) -> NexusResult<()> {
        self.db.delete_task_dependency(dependency_id)
    }

    pub fn list_mission_runs(&self, mission_id: &str) -> NexusResult<Vec<MissionRun>> {
        self.db.list_mission_runs(mission_id)
    }
}
