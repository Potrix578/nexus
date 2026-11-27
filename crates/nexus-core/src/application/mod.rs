use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::Utc;
use serde_json::json;
use uuid::Uuid;

use crate::agent_adapters::AgentRegistry;
use crate::agent_runtime::AgentRuntime;
use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, EventSink, NexusEvent};
use crate::git_manager::GitManager;
use crate::mission_manager::MissionManager;
use crate::models::*;
use crate::orchestration_engine::OrchestrationEngine;
use crate::permission_engine::{PermissionDecision, PermissionEngine, SecretRedactor};
use crate::persistence::Database;
use crate::process_manager::ProcessManager;
use crate::settings::SettingsManager;
use crate::terminal_manager::TerminalManager;
use crate::workspace_manager::WorkspaceManager;

pub struct NexusApplication {
    pub db: Database,
    pub settings: Arc<SettingsManager>,
    pub redactor: Arc<SecretRedactor>,
    pub events: Arc<EventBus>,
    pub permissions: Arc<PermissionEngine>,
    pub git: Arc<GitManager>,
    pub workspaces: Arc<WorkspaceManager>,
    pub processes: Arc<ProcessManager>,
    pub terminals: Arc<TerminalManager>,
    pub agents: Arc<AgentRegistry>,
    pub runtime: Arc<AgentRuntime>,
    pub missions: Arc<MissionManager>,
    pub orchestration: Arc<OrchestrationEngine>,
    startup_recovery: RecoveryReport,
}

impl NexusApplication {
    pub fn initialize(data_dir: PathBuf) -> NexusResult<Self> {
        std::fs::create_dir_all(&data_dir)?;
        let db_path = data_dir.join("nexus.db");
        let default_wt_root = data_dir.join("worktrees");
        std::fs::create_dir_all(&default_wt_root)?;

        let db = Database::open(db_path)?;
        let settings = Arc::new(SettingsManager::new(db.clone(), default_wt_root)?);
        let cfg = settings.get();

        let redactor = Arc::new(SecretRedactor::new(
            cfg.redact_secrets,
            &cfg.custom_redaction_patterns,
        ));
        let events = Arc::new(EventBus::new(db.clone(), Arc::clone(&redactor)));
        let permissions = Arc::new(PermissionEngine::new(
            db.clone(),
            Arc::clone(&events),
            Arc::clone(&redactor),
        ));
        let git = Arc::new(GitManager::new(db.clone(), Arc::clone(&events)));
        let workspaces = Arc::new(WorkspaceManager::new(db.clone(), Arc::clone(&git)));
        let processes = Arc::new(ProcessManager::new());
        let terminals = Arc::new(TerminalManager::new(Arc::clone(&events)));
        let agents = Arc::new(AgentRegistry::new(db.clone()));
        let runtime = Arc::new(AgentRuntime::new(
            db.clone(),
            Arc::clone(&events),
            Arc::clone(&agents),
            Arc::clone(&processes),
        ));
        let missions = Arc::new(MissionManager::new(db.clone(), Arc::clone(&settings)));
        let orchestration = Arc::new(OrchestrationEngine::new(
            db.clone(),
            Arc::clone(&settings),
            Arc::clone(&events),
            Arc::clone(&permissions),
            Arc::clone(&git),
            Arc::clone(&runtime),
        ));

        let startup_recovery = db.recover_interrupted_state()?;
        if !startup_recovery.interrupted_mission_ids.is_empty()
            || !startup_recovery.interrupted_task_ids.is_empty()
        {
            events.publish(NexusEvent::RecoveryDetected {
                report: startup_recovery.clone(),
                timestamp: Utc::now(),
            });
        }

        Ok(Self {
            db,
            settings,
            redactor,
            events,
            permissions,
            git,
            workspaces,
            processes,
            terminals,
            agents,
            runtime,
            missions,
            orchestration,
            startup_recovery,
        })
    }

    pub fn register_event_sink(&self, sink: Arc<dyn EventSink>) {
        self.events.register_sink(sink);
    }

    pub fn startup_recovery(&self) -> RecoveryReport {
        self.startup_recovery.clone()
    }

    pub fn update_settings(&self, next: AppSettings) -> NexusResult<AppSettings> {
        let saved = self.settings.update(next)?;
        self.redactor
            .update_config(saved.redact_secrets, &saved.custom_redaction_patterns);
        Ok(saved)
    }

    pub fn export_backup(&self) -> NexusResult<NexusBackupBundle> {
        let settings = self.settings.get();
        let agent_profiles = self.db.list_agent_profiles()?;
        let prompt_templates = self.db.list_prompt_templates()?;
        Ok(NexusBackupBundle {
            version: 1,
            exported_at: Utc::now(),
            settings,
            agent_profiles,
            prompt_templates,
        })
    }

    pub fn import_backup(&self, bundle: NexusBackupBundle) -> NexusResult<ImportBackupReport> {
        if bundle.version == 0 || bundle.version > 2 {
            return Err(NexusError::Validation(format!(
                "unsupported NEXUS backup version: {}",
                bundle.version
            )));
        }
        self.update_settings(bundle.settings)?;

        let mut imported_agents = 0usize;
        for mut profile in bundle.agent_profiles {
            if profile.display_name.trim().is_empty() {
                continue;
            }
            if profile.id.trim().is_empty() {
                profile.id = Uuid::new_v4().to_string();
            }
            profile.display_name = profile.display_name.trim().to_string();
            profile.updated_at = Utc::now();
            self.db.upsert_agent_profile(&profile)?;
            imported_agents += 1;
        }

        let mut imported_prompts = 0usize;
        for mut tpl in bundle.prompt_templates {
            if tpl.title.trim().is_empty() || tpl.body.trim().is_empty() {
                continue;
            }
            if tpl.id.trim().is_empty() {
                tpl.id = Uuid::new_v4().to_string();
            }
            tpl.title = tpl.title.trim().to_string();
            tpl.body = tpl.body.trim().to_string();
            tpl.category = if tpl.category.trim().is_empty() {
                "custom".to_string()
            } else {
                tpl.category.trim().to_lowercase()
            };
            tpl.updated_at = Utc::now();
            self.db.upsert_prompt_template(&tpl)?;
            imported_prompts += 1;
        }

        Ok(ImportBackupReport {
            restored_settings: true,
            imported_agents,
            imported_prompts,
        })
    }

    pub fn clone_mission(&self, mission_id: &str) -> NexusResult<Mission> {
        self.missions.clone_mission(mission_id)
    }

    pub async fn detect_agents(&self) -> NexusResult<Vec<DetectedAgent>> {
        let detected = self.agents.detect_all().await?;
        self.events.publish(NexusEvent::AgentDetectionUpdated {
            agents: detected.clone(),
            timestamp: Utc::now(),
        });
        Ok(detected)
    }

    pub fn save_agent_profile(&self, input: SaveAgentProfileInput) -> NexusResult<AgentProfile> {
        let name = input.display_name.trim();
        if name.is_empty() {
            return Err(NexusError::Validation("agent display name cannot be empty".into()));
        }
        let now = Utc::now();
        let (id, is_custom, created_at) = match input.id {
            Some(existing_id) => match self.db.get_agent_profile(&existing_id) {
                Ok(prev) => (prev.id, prev.is_custom, prev.created_at),
                Err(_) => (existing_id, true, now),
            },
            None => (Uuid::new_v4().to_string(), true, now),
        };
        let profile = AgentProfile {
            id,
            provider: input.provider,
            display_name: name.to_string(),
            executable_override: input
                .executable_override
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            default_model: input
                .default_model
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            default_args: input.default_args,
            env_allowlist: input.env_allowlist,
            enabled: input.enabled,
            is_custom,
            created_at,
            updated_at: now,
        };
        self.db.upsert_agent_profile(&profile)?;
        Ok(profile)
    }

    pub fn delete_agent_profile(&self, id: &str) -> NexusResult<()> {
        self.db.delete_agent_profile(id)
    }

    pub async fn create_worktree(
        &self,
        workspace_id: &str,
        name: &str,
        base_branch: Option<&str>,
    ) -> NexusResult<CreateWorktreeResponse> {
        let ws = self.db.get_workspace(workspace_id)?;
        let wt_root = PathBuf::from(self.settings.get().worktree_root_dir);
        let worktree = self
            .git
            .create_standalone_worktree(
                &ws.id,
                Path::new(&ws.root_path),
                &wt_root,
                name,
                base_branch,
            )
            .await?;
        let setup_report = self
            .workspaces
            .apply_worktree_setup_files(&ws.id, Path::new(&worktree.path))
            .unwrap_or_default();
        Ok(CreateWorktreeResponse {
            worktree,
            setup_report,
        })
    }

    pub fn get_worktree_setup_config(&self, workspace_id: &str) -> NexusResult<WorktreeSetupConfig> {
        self.workspaces.load_worktree_setup_config(workspace_id)
    }

    pub fn save_worktree_setup_config(
        &self,
        workspace_id: &str,
        config: &WorktreeSetupConfig,
    ) -> NexusResult<WorktreeSetupConfig> {
        self.workspaces
            .save_worktree_setup_config(workspace_id, config)
    }

    pub fn open_context_externally(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        target_app: &str,
    ) -> NexusResult<()> {
        self.workspaces
            .open_externally(workspace_id, worktree_id, target_app)
    }

    pub async fn inspect_workspace_diff(&self, workspace_id: &str) -> NexusResult<WorktreeDiffReport> {
        let ws = self.db.get_workspace(workspace_id)?;
        self.git
            .get_workspace_diff(&ws.id, Path::new(&ws.root_path))
            .await
    }

    pub async fn get_git_context_status(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<GitContextStatus> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.get_context_status(&dir).await
    }

    pub async fn git_stage_files(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        paths: &[String],
    ) -> NexusResult<()> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.stage_files(&dir, paths).await
    }

    pub async fn git_unstage_files(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        paths: &[String],
    ) -> NexusResult<()> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.unstage_files(&dir, paths).await
    }

    pub async fn git_discard_file(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        path: &str,
        untracked: bool,
    ) -> NexusResult<()> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.discard_file(&dir, path, untracked).await
    }

    pub async fn git_commit_changes(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        message: &str,
        stage_all_if_empty: bool,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let sha = self
            .git
            .commit_staged(&dir, message, stage_all_if_empty)
            .await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(sha)
    }

    pub async fn git_push_branch(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let ws = self.db.get_workspace(workspace_id)?;
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git
            .push_current_branch(&dir, &ws.permission_policy.protected_branches)
            .await
    }

    pub async fn git_pull_branch(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let out = self.git.pull_current_branch(&dir).await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(out)
    }

    pub async fn git_fetch_remote(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.fetch_remote(&dir).await
    }

    pub async fn git_recent_commits(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        limit: usize,
    ) -> NexusResult<Vec<crate::models::GitCommitSummary>> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.list_recent_commits(&dir, limit).await
    }

    pub async fn git_open_pull_request(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let ws = self.db.get_workspace(workspace_id)?;
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git
            .open_pull_request_url(&dir, ws.default_branch.as_deref())
            .await
    }

    pub async fn git_list_branches(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<Vec<crate::models::GitBranchInfo>> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.list_branches(&dir).await
    }

    pub async fn git_checkout_branch(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        branch_name: &str,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let switched = self.git.checkout_branch(&dir, branch_name).await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(switched)
    }

    pub async fn git_create_branch(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        branch_name: &str,
        start_point: Option<&str>,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let created = self
            .git
            .create_branch(&dir, branch_name, start_point)
            .await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(created)
    }

    pub async fn git_list_stashes(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<Vec<crate::models::GitStashEntry>> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.list_stashes(&dir).await
    }

    pub async fn git_stash_push(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        message: Option<&str>,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let msg = self.git.stash_push(&dir, message).await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(msg)
    }

    pub async fn git_stash_pop(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        reference: Option<&str>,
    ) -> NexusResult<String> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        let msg = self.git.stash_pop(&dir, reference).await?;
        if let Some(wt_id) = worktree_id {
            let _ = self.git.refresh_worktree_status(wt_id).await;
        }
        Ok(msg)
    }

    pub async fn git_inspect_commit_diff(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        commit_hash: &str,
    ) -> NexusResult<WorktreeDiffReport> {
        let dir = self.workspaces.resolve_context_path(workspace_id, worktree_id)?;
        self.git.inspect_commit_diff(&dir, commit_hash).await
    }

    pub fn open_external_url(&self, url: &str) -> NexusResult<()> {
        crate::git_manager::open_url_in_browser(url)
    }

    pub fn list_prompt_templates(&self) -> NexusResult<Vec<crate::models::PromptTemplate>> {
        self.db.list_prompt_templates()
    }

    pub fn save_prompt_template(
        &self,
        input: crate::models::SavePromptTemplateInput,
    ) -> NexusResult<crate::models::PromptTemplate> {
        let title = input.title.trim();
        let body = input.body.trim();
        if title.is_empty() || body.is_empty() {
            return Err(NexusError::Validation(
                "prompt title and body cannot be empty".to_string(),
            ));
        }
        let category = if input.category.trim().is_empty() {
            "custom".to_string()
        } else {
            input.category.trim().to_lowercase()
        };
        let now = chrono::Utc::now();
        let id = input
            .id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let existing_builtin = self
            .db
            .list_prompt_templates()
            .ok()
            .and_then(|all| all.into_iter().find(|p| p.id == id))
            .map(|p| (p.is_builtin, p.created_at));
        let (is_builtin, created_at) = existing_builtin.unwrap_or((false, now));
        let tpl = crate::models::PromptTemplate {
            id,
            title: title.to_string(),
            category,
            body: body.to_string(),
            is_builtin,
            created_at,
            updated_at: now,
        };
        self.db.upsert_prompt_template(&tpl)?;
        Ok(tpl)
    }

    pub fn delete_prompt_template(&self, id: &str) -> NexusResult<()> {
        self.db.delete_prompt_template(id)
    }

    pub async fn scan_listening_ports(&self) -> Vec<ListeningPortInfo> {
        crate::process_manager::ports::scan_listening_ports().await
    }

    pub async fn inspect_worktree_diff(&self, worktree_id: &str) -> NexusResult<WorktreeDiffReport> {
        let wt = self.db.get_worktree(worktree_id)?;
        let ws = self.db.get_workspace(&wt.workspace_id)?;
        self.git
            .get_worktree_diff(Path::new(&ws.root_path), worktree_id)
            .await
    }

    pub async fn cleanup_worktree(
        &self,
        worktree_id: &str,
        delete_branch: bool,
        force: bool,
        approval_id: Option<&str>,
    ) -> NexusResult<()> {
        let wt = self.db.get_worktree(worktree_id)?;
        let ws = self.db.get_workspace(&wt.workspace_id)?;

        if force {
            match approval_id {
                Some(aid) => {
                    self.permissions
                        .verify_approved_request(aid, ApprovalKind::WorktreeForceDelete)?;
                }
                None => {
                    let (req, _rx) = self.permissions.request_approval(
                        &ws.id,
                        wt.mission_id.as_deref(),
                        wt.task_id.as_deref(),
                        None,
                        ApprovalKind::WorktreeForceDelete,
                        format!("Force remove dirty worktree '{}'", wt.branch_name),
                        format!(
                            "This will permanently discard uncommitted changes in {}",
                            wt.path
                        ),
                        json!({ "worktree_id": wt.id, "branch": wt.branch_name, "path": wt.path }),
                    )?;
                    return Err(NexusError::ApprovalRequired {
                        approval_id: req.id,
                        reason: "Force cleanup of a dirty worktree requires explicit approval".into(),
                    });
                }
            }
        }

        self.git
            .cleanup_worktree(Path::new(&ws.root_path), worktree_id, delete_branch, force)
            .await
    }

    /// Guarded Git integration into a target branch. NEVER automatically merges into a protected
    /// branch without a verified `ApprovalRequest` approved by the user.
    pub async fn integrate_worktree(
        &self,
        worktree_id: &str,
        target_branch: &str,
        commit_message: Option<&str>,
        approval_id: Option<&str>,
    ) -> NexusResult<String> {
        let wt = self.db.get_worktree(worktree_id)?;
        let ws = self.db.get_workspace(&wt.workspace_id)?;

        let decision = self
            .permissions
            .evaluate_protected_git_op(&ws.permission_policy, target_branch);
        if decision == PermissionDecision::Deny {
            return Err(NexusError::PermissionDenied(format!(
                "workspace policy denies Git integration into '{target_branch}'"
            )));
        }

        if decision == PermissionDecision::RequireApproval {
            match approval_id {
                Some(aid) => {
                    self.permissions
                        .verify_approved_request(aid, ApprovalKind::GitIntegration)?;
                }
                None => {
                    let (req, _rx) = self.permissions.request_approval(
                        &ws.id,
                        wt.mission_id.as_deref(),
                        wt.task_id.as_deref(),
                        None,
                        ApprovalKind::GitIntegration,
                        format!("Merge '{}' into '{}'", wt.branch_name, target_branch),
                        format!(
                            "Protected Git integration from isolated worktree branch {} into {}",
                            wt.branch_name, target_branch
                        ),
                        json!({
                            "worktree_id": wt.id,
                            "source_branch": wt.branch_name,
                            "target_branch": target_branch
                        }),
                    )?;
                    return Err(NexusError::ApprovalRequired {
                        approval_id: req.id,
                        reason: format!(
                            "Merging into protected branch '{target_branch}' requires explicit approval"
                        ),
                    });
                }
            }
        }

        let msg = commit_message
            .filter(|m| !m.trim().is_empty())
            .unwrap_or("NEXUS agent task changes");
        self.git.commit_worktree_changes(worktree_id, msg).await?;
        self.git
            .merge_worktree_branch_approved(Path::new(&ws.root_path), worktree_id, target_branch)
            .await
    }

    pub async fn shutdown(&self) {
        self.orchestration.stop_all_missions().await;
        self.runtime.terminate_all().await;
        self.terminals.close_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[tokio::test]
    async fn initializes_application_detects_agents_and_shuts_down_cleanly() {
        let dir = tempdir().unwrap();
        let app = NexusApplication::initialize(dir.path().to_path_buf()).unwrap();

        let git_info = app.git.detect_git().await;
        assert!(git_info.installed);

        let detected = app.detect_agents().await.unwrap();
        assert!(detected.len() >= 4);
        assert!(detected.iter().any(|d| d.provider == AgentProvider::ClaudeCode));

        let settings = app.settings.get();
        assert!(settings.redact_secrets);
        assert!(!settings.telemetry_enabled);
        assert_eq!(settings.theme, "obsidian");

        app.shutdown().await;
    }

    #[tokio::test]
    async fn backup_roundtrip_theme_normalization_and_mission_cloning() {
        let src_dir = tempdir().unwrap();
        let app = NexusApplication::initialize(src_dir.path().to_path_buf()).unwrap();

        // 1. Theme normalization
        let mut s = app.settings.get();
        s.theme = "MIDNIGHT".to_string();
        s.terminal_font_size = 15;
        let saved = app.update_settings(s).unwrap();
        assert_eq!(saved.theme, "midnight");
        assert_eq!(saved.terminal_font_size, 15);

        let mut bad = saved.clone();
        bad.theme = "neon-rainbow".to_string();
        let fallback = app.update_settings(bad).unwrap();
        assert_eq!(fallback.theme, "obsidian");

        let mut hc = fallback.clone();
        hc.theme = "high_contrast".to_string();
        let hc_saved = app.update_settings(hc).unwrap();
        assert_eq!(hc_saved.theme, "high_contrast");

        // 2. Custom agent & prompt + backup export/import into fresh database
        let custom_agent = app
            .save_agent_profile(SaveAgentProfileInput {
                id: None,
                provider: AgentProvider::GenericCli,
                display_name: "Custom Backup Runner".into(),
                executable_override: Some("my-cli".into()),
                default_model: Some("fast-1".into()),
                default_args: vec!["--flag".into()],
                env_allowlist: vec!["API_KEY".into()],
                enabled: true,
            })
            .unwrap();
        let custom_prompt = app
            .save_prompt_template(SavePromptTemplateInput {
                id: None,
                title: "Backup Audit".into(),
                category: "review".into(),
                body: "Check all error boundaries.".into(),
            })
            .unwrap();

        let bundle = app.export_backup().unwrap();
        assert_eq!(bundle.version, 1);
        assert_eq!(bundle.settings.theme, "high_contrast");

        let dst_dir = tempdir().unwrap();
        let restored_app = NexusApplication::initialize(dst_dir.path().to_path_buf()).unwrap();
        let report = restored_app.import_backup(bundle).unwrap();
        assert!(report.restored_settings);
        assert!(report.imported_agents >= 1);
        assert!(report.imported_prompts >= 1);
        assert_eq!(restored_app.settings.get().theme, "high_contrast");
        assert_eq!(restored_app.settings.get().terminal_font_size, 15);
        assert!(restored_app
            .db
            .list_agent_profiles()
            .unwrap()
            .iter()
            .any(|p| p.id == custom_agent.id && p.display_name == "Custom Backup Runner"));
        assert!(restored_app
            .list_prompt_templates()
            .unwrap()
            .iter()
            .any(|p| p.id == custom_prompt.id && p.title == "Backup Audit"));

        // 3. Clone mission preserves tasks, positions, and remapped DAG edges
        let repo_dir = tempdir().unwrap();
        let ws = app
            .workspaces
            .add_workspace(repo_dir.path().to_str().unwrap(), Some("CloneRepo"))
            .await
            .unwrap();
        let mission = app
            .missions
            .create_mission(CreateMissionInput {
                workspace_id: ws.id,
                name: "Ship v0.2".into(),
                description: "DAG cloning test".into(),
                max_concurrency: Some(4),
                approval_policy: Some(ApprovalPolicy::AllowIsolatedWorktree),
                base_branch: Some("main".into()),
            })
            .unwrap();
        let t1 = app
            .missions
            .create_task(CreateTaskInput {
                mission_id: mission.id.clone(),
                title: "Plan".into(),
                description: "Draft plan".into(),
                prompt: "Write a plan".into(),
                priority: Some(TaskPriority::High),
                execution_mode: Some(TaskExecutionMode::ReadOnly),
                agent_profile_id: Some(custom_agent.id.clone()),
                model_override: Some("fast-1".into()),
                max_retries: Some(2),
                retry_backoff_secs: Some(10),
                timeout_secs: Some(120),
                approval_mode: Some(TaskApprovalMode::AutoInWorktree),
                pos_x: Some(120.0),
                pos_y: Some(60.0),
            })
            .unwrap();
        let t2 = app
            .missions
            .create_task(CreateTaskInput {
                mission_id: mission.id.clone(),
                title: "Verify".into(),
                description: "Run checks".into(),
                prompt: "Run cargo test".into(),
                priority: None,
                execution_mode: None,
                agent_profile_id: None,
                model_override: None,
                max_retries: None,
                retry_backoff_secs: None,
                timeout_secs: None,
                approval_mode: None,
                pos_x: Some(460.0),
                pos_y: Some(60.0),
            })
            .unwrap();
        app.missions
            .add_dependency(&mission.id, &t1.id, &t2.id)
            .unwrap();

        let cloned = app.clone_mission(&mission.id).unwrap();
        assert_ne!(cloned.id, mission.id);
        assert_eq!(cloned.name, "Ship v0.2 (Copy)");
        assert_eq!(cloned.status, MissionStatus::Draft);
        assert_eq!(cloned.max_concurrency, 4);

        let detail = app.missions.get_mission_detail(&cloned.id).unwrap();
        assert_eq!(detail.tasks.len(), 2);
        assert_eq!(detail.dependencies.len(), 1);
        let cloned_plan = detail.tasks.iter().find(|t| t.title == "Plan").unwrap();
        let cloned_verify = detail.tasks.iter().find(|t| t.title == "Verify").unwrap();
        assert_ne!(cloned_plan.id, t1.id);
        assert_ne!(cloned_verify.id, t2.id);
        assert_eq!(cloned_plan.pos_x, 120.0);
        assert_eq!(cloned_plan.agent_profile_id.as_deref(), Some(custom_agent.id.as_str()));
        assert_eq!(detail.dependencies[0].upstream_task_id, cloned_plan.id);
        assert_eq!(detail.dependencies[0].downstream_task_id, cloned_verify.id);

        app.shutdown().await;
        restored_app.shutdown().await;
    }
}
