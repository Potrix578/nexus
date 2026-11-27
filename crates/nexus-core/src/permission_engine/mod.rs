pub mod redactor;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use chrono::Utc;
use serde_json::Value;
use tokio::sync::oneshot;
use uuid::Uuid;

use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, NexusEvent};
use crate::models::{
    ApprovalDecisionScope, ApprovalKind, ApprovalPolicy, ApprovalRequest, ApprovalStatus,
    TaskApprovalMode, WorkspacePermissionPolicy,
};
use crate::persistence::Database;
pub use redactor::SecretRedactor;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PermissionDecision {
    Allow,
    RequireApproval,
    Deny,
}

pub struct PermissionEngine {
    db: Database,
    events: Arc<EventBus>,
    redactor: Arc<SecretRedactor>,
    pending_waiters: Mutex<HashMap<String, oneshot::Sender<ApprovalDecisionScope>>>,
    mission_grants: Mutex<HashSet<(String, String)>>,
}

impl PermissionEngine {
    pub fn new(db: Database, events: Arc<EventBus>, redactor: Arc<SecretRedactor>) -> Self {
        Self {
            db,
            events,
            redactor,
            pending_waiters: Mutex::new(HashMap::new()),
            mission_grants: Mutex::new(HashSet::new()),
        }
    }

    pub fn redactor(&self) -> Arc<SecretRedactor> {
        Arc::clone(&self.redactor)
    }

    pub fn evaluate_task_execution(
        &self,
        workspace_policy: &WorkspacePermissionPolicy,
        mission_policy: ApprovalPolicy,
        task_mode: TaskApprovalMode,
        mission_id: &str,
    ) -> PermissionDecision {
        // Explicit task override wins except workspace Deny
        if workspace_policy.agent_launch == ApprovalPolicy::Deny
            || mission_policy == ApprovalPolicy::Deny
        {
            return PermissionDecision::Deny;
        }

        if task_mode == TaskApprovalMode::AlwaysAsk {
            return PermissionDecision::RequireApproval;
        }

        // Check mission-scoped grant
        if let Ok(grants) = self.mission_grants.lock() {
            if grants.contains(&(
                mission_id.to_string(),
                ApprovalKind::TaskExecution.as_str().to_string(),
            )) {
                return PermissionDecision::Allow;
            }
        }

        if task_mode == TaskApprovalMode::AutoInWorktree {
            return PermissionDecision::Allow;
        }

        match mission_policy {
            ApprovalPolicy::AllowIsolatedWorktree => match workspace_policy.agent_launch {
                ApprovalPolicy::AllowIsolatedWorktree => PermissionDecision::Allow,
                ApprovalPolicy::AskBeforeRun => PermissionDecision::RequireApproval,
                ApprovalPolicy::Deny => PermissionDecision::Deny,
            },
            ApprovalPolicy::AskBeforeRun => PermissionDecision::RequireApproval,
            ApprovalPolicy::Deny => PermissionDecision::Deny,
        }
    }

    pub fn evaluate_protected_git_op(
        &self,
        workspace_policy: &WorkspacePermissionPolicy,
        target_branch: &str,
    ) -> PermissionDecision {
        if workspace_policy.protected_git_ops == ApprovalPolicy::Deny {
            return PermissionDecision::Deny;
        }
        let is_protected = workspace_policy
            .protected_branches
            .iter()
            .any(|b| b.eq_ignore_ascii_case(target_branch));
        if is_protected || workspace_policy.protected_git_ops == ApprovalPolicy::AskBeforeRun {
            PermissionDecision::RequireApproval
        } else {
            PermissionDecision::Allow
        }
    }

    /// Creates a persisted approval request and returns `(ApprovalRequest, receiver)` so callers
    /// can asynchronously suspend until the user resolves it or the mission cancels.
    pub fn request_approval(
        &self,
        workspace_id: &str,
        mission_id: Option<&str>,
        task_id: Option<&str>,
        session_id: Option<&str>,
        kind: ApprovalKind,
        title: impl Into<String>,
        description: impl Into<String>,
        payload: Value,
    ) -> NexusResult<(ApprovalRequest, oneshot::Receiver<ApprovalDecisionScope>)> {
        let req = ApprovalRequest {
            id: Uuid::new_v4().to_string(),
            workspace_id: workspace_id.to_string(),
            mission_id: mission_id.map(ToString::to_string),
            task_id: task_id.map(ToString::to_string),
            session_id: session_id.map(ToString::to_string),
            kind,
            title: self.redactor.redact_str(&title.into()),
            description: self.redactor.redact_str(&description.into()),
            payload: self.redactor.redact_json(&payload),
            status: ApprovalStatus::Pending,
            decision_scope: None,
            decided_at: None,
            created_at: Utc::now(),
        };

        self.db.insert_approval(&req)?;
        let (tx, rx) = oneshot::channel();
        if let Ok(mut waiters) = self.pending_waiters.lock() {
            waiters.insert(req.id.clone(), tx);
        }
        self.events.publish(NexusEvent::ApprovalRequested {
            approval: req.clone(),
        });
        Ok((req, rx))
    }

    pub fn resolve_approval(
        &self,
        approval_id: &str,
        scope: ApprovalDecisionScope,
    ) -> NexusResult<ApprovalRequest> {
        let existing = self.db.get_approval(approval_id)?;
        if existing.status != ApprovalStatus::Pending {
            return Err(NexusError::Conflict(format!(
                "approval {approval_id} is already {:?}",
                existing.status
            )));
        }

        let status = match scope {
            ApprovalDecisionScope::Once | ApprovalDecisionScope::Mission => {
                ApprovalStatus::Approved
            }
            ApprovalDecisionScope::Denied => ApprovalStatus::Denied,
        };

        if scope == ApprovalDecisionScope::Mission {
            if let Some(mid) = &existing.mission_id {
                if let Ok(mut grants) = self.mission_grants.lock() {
                    grants.insert((mid.clone(), existing.kind.as_str().to_string()));
                }
            }
        }

        let updated = self.db.update_approval(approval_id, status, Some(scope))?;
        if let Ok(mut waiters) = self.pending_waiters.lock() {
            if let Some(tx) = waiters.remove(approval_id) {
                let _ = tx.send(scope);
            }
        }

        self.events.publish(NexusEvent::ApprovalResolved {
            approval: updated.clone(),
        });
        Ok(updated)
    }

    pub fn cancel_pending_for_task(&self, task_id: &str) -> NexusResult<()> {
        let pending = self.db.list_approvals(true)?;
        for item in pending {
            if item.task_id.as_deref() == Some(task_id) {
                let updated = self.db.update_approval(
                    &item.id,
                    ApprovalStatus::Expired,
                    Some(ApprovalDecisionScope::Denied),
                )?;
                if let Ok(mut waiters) = self.pending_waiters.lock() {
                    if let Some(tx) = waiters.remove(&item.id) {
                        let _ = tx.send(ApprovalDecisionScope::Denied);
                    }
                }
                self.events.publish(NexusEvent::ApprovalResolved { approval: updated });
            }
        }
        Ok(())
    }

    pub fn clear_mission_grants(&self, mission_id: &str) {
        if let Ok(mut grants) = self.mission_grants.lock() {
            grants.retain(|(mid, _)| mid != mission_id);
        }
    }

    pub fn list_approvals(&self, pending_only: bool) -> NexusResult<Vec<ApprovalRequest>> {
        self.db.list_approvals(pending_only)
    }

    pub fn verify_approved_request(
        &self,
        approval_id: &str,
        expected_kind: ApprovalKind,
    ) -> NexusResult<ApprovalRequest> {
        let req = self.db.get_approval(approval_id)?;
        if req.kind != expected_kind {
            return Err(NexusError::PermissionDenied(format!(
                "approval {approval_id} kind mismatch"
            )));
        }
        if req.status != ApprovalStatus::Approved {
            return Err(NexusError::PermissionDenied(format!(
                "approval {approval_id} is not approved (status: {:?})",
                req.status
            )));
        }
        Ok(req)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn approval_request_wakes_caller_and_records_mission_grant() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&crate::models::Workspace {
            id: "ws-1".into(),
            name: "test".into(),
            root_path: "/tmp/test".into(),
            default_branch: Some("main".into()),
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), Arc::clone(&redactor)));
        let perm = PermissionEngine::new(db, events, redactor);

        let ws_policy = WorkspacePermissionPolicy::default();
        assert_eq!(
            perm.evaluate_task_execution(
                &ws_policy,
                ApprovalPolicy::AskBeforeRun,
                TaskApprovalMode::Inherit,
                "m-1"
            ),
            PermissionDecision::RequireApproval
        );

        let (req, rx) = perm
            .request_approval(
                "ws-1",
                Some("m-1"),
                Some("t-1"),
                None,
                ApprovalKind::TaskExecution,
                "Launch Claude Code",
                "Run task in isolated worktree",
                json!({"task": "t-1"}),
            )
            .unwrap();

        perm.resolve_approval(&req.id, ApprovalDecisionScope::Mission)
            .unwrap();
        let decision = rx.await.unwrap();
        assert_eq!(decision, ApprovalDecisionScope::Mission);

        // Subsequent tasks in the same mission should now be allowed
        assert_eq!(
            perm.evaluate_task_execution(
                &ws_policy,
                ApprovalPolicy::AskBeforeRun,
                TaskApprovalMode::Inherit,
                "m-1"
            ),
            PermissionDecision::Allow
        );
    }
}
