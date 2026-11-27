use std::collections::{HashMap, HashSet, VecDeque};

use crate::error::{NexusError, NexusResult};
use crate::models::{MissionStatus, Task, TaskDependency, TaskExecutionMode, TaskPriority, TaskState};

#[derive(Debug, Clone)]
pub struct DagGraph;

impl DagGraph {
    /// Validates that the given nodes and directed edges (`upstream -> downstream`) form a DAG
    /// using Kahn's algorithm. Returns a deterministic topological order.
    pub fn topological_sort(
        task_ids: &[String],
        edges: &[(String, String)],
    ) -> NexusResult<Vec<String>> {
        let node_set: HashSet<&str> = task_ids.iter().map(String::as_str).collect();
        let mut in_degree: HashMap<&str, usize> =
            task_ids.iter().map(|id| (id.as_str(), 0)).collect();
        let mut adj: HashMap<&str, Vec<&str>> =
            task_ids.iter().map(|id| (id.as_str(), Vec::new())).collect();

        for (up, down) in edges {
            if up == down {
                return Err(NexusError::CycleDetected(format!(
                    "task {up} cannot depend on itself"
                )));
            }
            if !node_set.contains(up.as_str()) || !node_set.contains(down.as_str()) {
                return Err(NexusError::Validation(format!(
                    "dependency references unknown task ({up} -> {down})"
                )));
            }
            adj.entry(up.as_str()).or_default().push(down.as_str());
            *in_degree.entry(down.as_str()).or_insert(0) += 1;
        }

        let mut queue: VecDeque<&str> = task_ids
            .iter()
            .map(String::as_str)
            .filter(|id| in_degree.get(id).copied().unwrap_or(0) == 0)
            .collect();

        let mut sorted = Vec::with_capacity(task_ids.len());
        while let Some(node) = queue.pop_front() {
            sorted.push(node.to_string());
            if let Some(neighbors) = adj.get(node) {
                for &next in neighbors {
                    if let Some(deg) = in_degree.get_mut(next) {
                        *deg -= 1;
                        if *deg == 0 {
                            queue.push_back(next);
                        }
                    }
                }
            }
        }

        if sorted.len() != task_ids.len() {
            return Err(NexusError::CycleDetected(
                "adding this dependency introduces a cycle in the mission DAG".to_string(),
            ));
        }

        Ok(sorted)
    }

    pub fn would_create_cycle(
        task_ids: &[String],
        existing_edges: &[(String, String)],
        upstream: &str,
        downstream: &str,
    ) -> bool {
        if upstream == downstream {
            return true;
        }
        let mut edges = existing_edges.to_vec();
        edges.push((upstream.to_string(), downstream.to_string()));
        Self::topological_sort(task_ids, &edges).is_err()
    }
}

#[derive(Debug, Clone)]
pub struct SchedulerNode {
    pub id: String,
    pub state: TaskState,
    pub priority: TaskPriority,
    pub execution_mode: TaskExecutionMode,
    pub paused: bool,
    pub retry_count: u32,
    pub max_retries: u32,
    pub order_index: usize,
    pub active_worktree_path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StateTransition {
    pub task_id: String,
    pub previous_state: TaskState,
    pub new_state: TaskState,
    pub reason: Option<String>,
}

pub struct DagScheduler {
    nodes: HashMap<String, SchedulerNode>,
    upstreams: HashMap<String, Vec<String>>,
    downstreams: HashMap<String, Vec<String>>,
    order: Vec<String>,
}

impl DagScheduler {
    pub fn from_mission_tasks(tasks: &[Task], dependencies: &[TaskDependency]) -> NexusResult<Self> {
        let ids: Vec<String> = tasks.iter().map(|t| t.id.clone()).collect();
        let edges: Vec<(String, String)> = dependencies
            .iter()
            .map(|d| (d.upstream_task_id.clone(), d.downstream_task_id.clone()))
            .collect();

        let topo = DagGraph::topological_sort(&ids, &edges)?;

        let mut nodes = HashMap::with_capacity(tasks.len());
        let mut upstreams: HashMap<String, Vec<String>> = HashMap::with_capacity(tasks.len());
        let mut downstreams: HashMap<String, Vec<String>> = HashMap::with_capacity(tasks.len());

        for (idx, t) in tasks.iter().enumerate() {
            nodes.insert(
                t.id.clone(),
                SchedulerNode {
                    id: t.id.clone(),
                    state: t.state,
                    priority: t.priority,
                    execution_mode: t.execution_mode,
                    paused: t.paused,
                    retry_count: t.retry_count,
                    max_retries: t.max_retries,
                    order_index: idx,
                    active_worktree_path: None,
                },
            );
            upstreams.insert(t.id.clone(), Vec::new());
            downstreams.insert(t.id.clone(), Vec::new());
        }

        for (up, down) in edges {
            upstreams.entry(down.clone()).or_default().push(up.clone());
            downstreams.entry(up).or_default().push(down);
        }

        Ok(Self {
            nodes,
            upstreams,
            downstreams,
            order: topo,
        })
    }

    pub fn node(&self, task_id: &str) -> Option<&SchedulerNode> {
        self.nodes.get(task_id)
    }

    pub fn set_state(&mut self, task_id: &str, new_state: TaskState) -> Option<StateTransition> {
        let node = self.nodes.get_mut(task_id)?;
        let prev = node.state;
        if prev == new_state {
            return None;
        }
        node.state = new_state;
        if new_state != TaskState::Running {
            node.active_worktree_path = None;
        }
        Some(StateTransition {
            task_id: task_id.to_string(),
            previous_state: prev,
            new_state,
            reason: None,
        })
    }

    pub fn set_paused(&mut self, task_id: &str, paused: bool) -> bool {
        if let Some(node) = self.nodes.get_mut(task_id) {
            node.paused = paused;
            true
        } else {
            false
        }
    }

    pub fn set_active_worktree(&mut self, task_id: &str, path: Option<String>) {
        if let Some(node) = self.nodes.get_mut(task_id) {
            node.active_worktree_path = path;
        }
    }

    pub fn increment_retry(&mut self, task_id: &str) -> Option<(u32, u32)> {
        let node = self.nodes.get_mut(task_id)?;
        node.retry_count += 1;
        Some((node.retry_count, node.max_retries))
    }

    pub fn reset_for_manual_retry(&mut self, task_id: &str) -> Vec<StateTransition> {
        let mut transitions = Vec::new();
        if let Some(t) = self.set_state(task_id, TaskState::Pending) {
            transitions.push(StateTransition {
                reason: Some("Manual retry requested".into()),
                ..t
            });
        }
        if let Some(node) = self.nodes.get_mut(task_id) {
            node.paused = false;
        }
        transitions.extend(self.reconcile_states());
        transitions
    }

    /// Re-evaluates all non-active, non-terminal nodes in topological order:
    /// - Upstream failed/cancelled/blocked => downstream becomes `blocked`
    /// - All upstreams succeeded => node becomes `ready`
    /// - Otherwise => node stays/returns to `pending` (e.g. after upstream manual retry)
    pub fn reconcile_states(&mut self) -> Vec<StateTransition> {
        let mut transitions = Vec::new();
        let topo = self.order.clone();

        for task_id in topo {
            let Some(current_state) = self.nodes.get(&task_id).map(|n| n.state) else {
                continue;
            };
            if matches!(
                current_state,
                TaskState::Running
                    | TaskState::WaitingApproval
                    | TaskState::Succeeded
                    | TaskState::Failed
                    | TaskState::Cancelled
            ) {
                continue;
            }

            let ups = self.upstreams.get(&task_id).cloned().unwrap_or_default();
            let mut any_failed_or_blocked = false;
            let mut all_succeeded = true;

            for up_id in &ups {
                if let Some(up_node) = self.nodes.get(up_id) {
                    match up_node.state {
                        TaskState::Succeeded => {}
                        TaskState::Failed | TaskState::Cancelled | TaskState::Blocked => {
                            any_failed_or_blocked = true;
                            all_succeeded = false;
                        }
                        TaskState::Pending
                        | TaskState::Ready
                        | TaskState::Running
                        | TaskState::WaitingApproval => {
                            all_succeeded = false;
                        }
                    }
                }
            }

            let target = if any_failed_or_blocked {
                TaskState::Blocked
            } else if all_succeeded {
                TaskState::Ready
            } else {
                TaskState::Pending
            };

            if target != current_state {
                let reason = match target {
                    TaskState::Blocked => Some("Blocked by failed or cancelled upstream dependency".into()),
                    TaskState::Ready => Some("All upstream dependencies satisfied".into()),
                    TaskState::Pending => Some("Waiting on upstream dependencies".into()),
                    _ => None,
                };
                if let Some(node) = self.nodes.get_mut(&task_id) {
                    node.state = target;
                }
                transitions.push(StateTransition {
                    task_id,
                    previous_state: current_state,
                    new_state: target,
                    reason,
                });
            }
        }

        transitions
    }

    /// Selects the highest-priority `ready` & non-paused tasks eligible to start right now
    /// without exceeding `max_concurrency`.
    pub fn select_next_dispatchable(
        &self,
        max_concurrency: usize,
        mission_paused: bool,
    ) -> Vec<String> {
        if mission_paused || max_concurrency == 0 {
            return Vec::new();
        }

        let active_count = self
            .nodes
            .values()
            .filter(|n| matches!(n.state, TaskState::Running | TaskState::WaitingApproval))
            .count();

        let available_slots = max_concurrency.saturating_sub(active_count);
        if available_slots == 0 {
            return Vec::new();
        }

        let mut candidates: Vec<&SchedulerNode> = self
            .nodes
            .values()
            .filter(|n| n.state == TaskState::Ready && !n.paused)
            .collect();

        // Sort by priority DESC, then creation order ASC
        candidates.sort_by(|a, b| {
            b.priority
                .cmp(&a.priority)
                .then_with(|| a.order_index.cmp(&b.order_index))
        });

        candidates
            .into_iter()
            .take(available_slots)
            .map(|n| n.id.clone())
            .collect()
    }

    /// Safety invariant check: ensures no two concurrent write tasks share a working directory.
    pub fn has_write_directory_conflict(&self, candidate_task_id: &str, target_dir: &str) -> bool {
        let Some(candidate) = self.nodes.get(candidate_task_id) else {
            return false;
        };
        if candidate.execution_mode != TaskExecutionMode::WriteIsolated {
            return false;
        }
        self.nodes.values().any(|n| {
            n.id != candidate_task_id
                && n.state == TaskState::Running
                && n.execution_mode == TaskExecutionMode::WriteIsolated
                && n.active_worktree_path.as_deref() == Some(target_dir)
        })
    }

    pub fn active_count(&self) -> usize {
        self.nodes
            .values()
            .filter(|n| matches!(n.state, TaskState::Running | TaskState::WaitingApproval))
            .count()
    }

    pub fn counts(&self) -> (usize, usize, usize, usize) {
        let total = self.nodes.len();
        let succeeded = self
            .nodes
            .values()
            .filter(|n| n.state == TaskState::Succeeded)
            .count();
        let failed = self
            .nodes
            .values()
            .filter(|n| n.state == TaskState::Failed)
            .count();
        let cancelled = self
            .nodes
            .values()
            .filter(|n| n.state == TaskState::Cancelled)
            .count();
        (total, succeeded, failed, cancelled)
    }

    /// Returns `Some(final_status)` once no further tasks can make progress.
    pub fn terminal_mission_status(&self, mission_paused: bool) -> Option<MissionStatus> {
        if mission_paused {
            return None;
        }
        let any_active = self.nodes.values().any(|n| {
            matches!(
                n.state,
                TaskState::Running | TaskState::WaitingApproval | TaskState::Pending
            ) || (n.state == TaskState::Ready && !n.paused)
        });
        if any_active {
            return None;
        }

        // If any ready task is manually paused, the mission stays paused/active rather than terminating.
        if self
            .nodes
            .values()
            .any(|n| n.state == TaskState::Ready && n.paused)
        {
            return None;
        }

        let (_, succeeded, failed, cancelled) = self.counts();
        if failed > 0 {
            Some(MissionStatus::Failed)
        } else if cancelled > 0 && succeeded < self.nodes.len() {
            Some(MissionStatus::Cancelled)
        } else {
            Some(MissionStatus::Completed)
        }
    }

    pub fn descendants(&self, task_id: &str) -> Vec<String> {
        let mut visited = HashSet::new();
        let mut queue = VecDeque::new();
        queue.push_back(task_id.to_string());
        while let Some(curr) = queue.pop_front() {
            if let Some(children) = self.downstreams.get(&curr) {
                for child in children {
                    if visited.insert(child.clone()) {
                        queue.push_back(child.clone());
                    }
                }
            }
        }
        visited.into_iter().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TaskApprovalMode;
    use chrono::Utc;

    fn make_task(id: &str, priority: TaskPriority) -> Task {
        let now = Utc::now();
        Task {
            id: id.into(),
            mission_id: "m1".into(),
            title: id.into(),
            description: String::new(),
            prompt: "work".into(),
            state: TaskState::Pending,
            priority,
            execution_mode: TaskExecutionMode::WriteIsolated,
            agent_profile_id: Some("builtin-claude-code".into()),
            model_override: None,
            max_retries: 2,
            retry_count: 0,
            retry_backoff_secs: 1,
            timeout_secs: None,
            approval_mode: TaskApprovalMode::Inherit,
            pos_x: 0.0,
            pos_y: 0.0,
            current_session_id: None,
            current_worktree_id: None,
            last_error: None,
            paused: false,
            created_at: now,
            updated_at: now,
        }
    }

    fn dep(up: &str, down: &str) -> TaskDependency {
        TaskDependency {
            id: format!("{up}-{down}"),
            mission_id: "m1".into(),
            upstream_task_id: up.into(),
            downstream_task_id: down.into(),
        }
    }

    #[test]
    fn rejects_direct_and_indirect_cycles() {
        let ids = vec!["a".into(), "b".into(), "c".into()];
        let edges = vec![("a".into(), "b".into()), ("b".into(), "c".into())];
        assert!(DagGraph::would_create_cycle(&ids, &edges, "c", "a"));
        assert!(DagGraph::would_create_cycle(&ids, &edges, "a", "a"));
        assert!(!DagGraph::would_create_cycle(&ids, &edges, "a", "c"));
    }

    #[test]
    fn diamond_dag_respects_dependencies_priority_and_concurrency() {
        let tasks = vec![
            make_task("a", TaskPriority::Normal),
            make_task("b", TaskPriority::Low),
            make_task("c", TaskPriority::Critical),
            make_task("d", TaskPriority::High),
        ];
        let deps = vec![dep("a", "b"), dep("a", "c"), dep("b", "d"), dep("c", "d")];

        let mut sched = DagScheduler::from_mission_tasks(&tasks, &deps).unwrap();
        sched.reconcile_states();

        // Only root A is ready
        assert_eq!(sched.select_next_dispatchable(2, false), vec!["a"]);
        sched.set_state("a", TaskState::Running);
        assert!(sched.select_next_dispatchable(2, false).is_empty());

        // Complete A -> both B and C become ready; C (Critical) precedes B (Low)
        sched.set_state("a", TaskState::Succeeded);
        sched.reconcile_states();
        assert_eq!(sched.select_next_dispatchable(1, false), vec!["c"]);
        assert_eq!(sched.select_next_dispatchable(2, false), vec!["c", "b"]);

        sched.set_state("c", TaskState::Running);
        sched.set_state("b", TaskState::Running);
        // D is still pending
        assert_eq!(sched.node("d").unwrap().state, TaskState::Pending);

        // Only C completes -> D still pending
        sched.set_state("c", TaskState::Succeeded);
        sched.reconcile_states();
        assert_eq!(sched.node("d").unwrap().state, TaskState::Pending);

        // B completes -> D becomes ready
        sched.set_state("b", TaskState::Succeeded);
        sched.reconcile_states();
        assert_eq!(sched.node("d").unwrap().state, TaskState::Ready);
        assert_eq!(sched.select_next_dispatchable(2, false), vec!["d"]);

        sched.set_state("d", TaskState::Succeeded);
        assert_eq!(
            sched.terminal_mission_status(false),
            Some(MissionStatus::Completed)
        );
    }

    #[test]
    fn failure_blocks_downstream_and_manual_retry_unblocks() {
        let tasks = vec![
            make_task("a", TaskPriority::Normal),
            make_task("b", TaskPriority::Normal),
        ];
        let deps = vec![dep("a", "b")];
        let mut sched = DagScheduler::from_mission_tasks(&tasks, &deps).unwrap();
        sched.reconcile_states();
        sched.set_state("a", TaskState::Failed);
        sched.reconcile_states();

        assert_eq!(sched.node("b").unwrap().state, TaskState::Blocked);
        assert_eq!(
            sched.terminal_mission_status(false),
            Some(MissionStatus::Failed)
        );

        // Retrying A returns A to ready and unblocks B back to pending
        sched.reset_for_manual_retry("a");
        assert_eq!(sched.node("a").unwrap().state, TaskState::Ready);
        assert_eq!(sched.node("b").unwrap().state, TaskState::Pending);
    }

    #[test]
    fn detects_concurrent_write_directory_conflict() {
        let tasks = vec![
            make_task("a", TaskPriority::Normal),
            make_task("b", TaskPriority::Normal),
        ];
        let mut sched = DagScheduler::from_mission_tasks(&tasks, &[]).unwrap();
        sched.set_state("a", TaskState::Running);
        sched.set_active_worktree("a", Some("/wt/shared".into()));

        assert!(sched.has_write_directory_conflict("b", "/wt/shared"));
        assert!(!sched.has_write_directory_conflict("b", "/wt/isolated-b"));
    }
}
