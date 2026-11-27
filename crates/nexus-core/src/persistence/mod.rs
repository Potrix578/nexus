use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde_json::Value;

use crate::error::{NexusError, NexusResult};
use crate::models::*;

const MIGRATIONS: &[(&str, &str)] = &[
    ("0001_initial", include_str!("migrations/0001_initial.sql")),
    (
        "0002_prompt_templates",
        include_str!("migrations/0002_prompt_templates.sql"),
    ),
];

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    path: PathBuf,
}

impl Database {
    pub fn open(path: impl AsRef<Path>) -> NexusResult<Self> {
        let path = path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(&path)?;
        Self::configure_and_migrate(conn, path)
    }

    pub fn open_in_memory() -> NexusResult<Self> {
        let conn = Connection::open_in_memory()?;
        Self::configure_and_migrate(conn, PathBuf::from(":memory:"))
    }

    fn configure_and_migrate(conn: Connection, path: PathBuf) -> NexusResult<Self> {
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            ",
        )?;

        conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY NOT NULL,
                applied_at TEXT NOT NULL
            )",
            [],
        )?;

        for (version, sql) in MIGRATIONS {
            let applied: Option<String> = conn
                .query_row(
                    "SELECT version FROM schema_migrations WHERE version = ?1",
                    [version],
                    |r| r.get(0),
                )
                .optional()?;
            if applied.is_none() {
                conn.execute_batch(sql)?;
                conn.execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                    params![version, Utc::now().to_rfc3339()],
                )?;
            }
        }

        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
            path,
        };
        db.seed_builtin_agent_profiles()?;
        db.seed_builtin_prompt_templates()?;
        Ok(db)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn journal_mode(&self) -> NexusResult<String> {
        self.with_conn(|conn| {
            let mode: String = conn.query_row("PRAGMA journal_mode;", [], |r| r.get(0))?;
            Ok(mode)
        })
    }

    fn with_conn<T>(&self, f: impl FnOnce(&Connection) -> NexusResult<T>) -> NexusResult<T> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| NexusError::Database("database lock poisoned".to_string()))?;
        f(&guard)
    }

    fn seed_builtin_agent_profiles(&self) -> NexusResult<()> {
        let now = Utc::now();
        let builtins = [
            (
                "builtin-claude-code",
                AgentProvider::ClaudeCode,
                "Claude Code",
                Some("sonnet"),
            ),
            (
                "builtin-antigravity-cli",
                AgentProvider::AntigravityCli,
                "Antigravity CLI",
                None,
            ),
            ("builtin-codex", AgentProvider::Codex, "OpenAI Codex", None),
            (
                "builtin-opencode",
                AgentProvider::OpenCode,
                "OpenCode",
                None,
            ),
        ];

        self.with_conn(|conn| {
            // Migrate untouched legacy builtin-gemini-cli row cleanly if unused
            let _ = conn.execute(
                "DELETE FROM agent_profiles
                 WHERE id = 'builtin-gemini-cli'
                   AND is_custom = 0
                   AND executable_override IS NULL
                   AND NOT EXISTS (SELECT 1 FROM agent_sessions WHERE agent_profile_id = 'builtin-gemini-cli')
                   AND NOT EXISTS (SELECT 1 FROM tasks WHERE agent_profile_id = 'builtin-gemini-cli')",
                [],
            );
            for (id, provider, name, default_model) in builtins {
                conn.execute(
                    "INSERT OR IGNORE INTO agent_profiles (
                        id, provider, display_name, executable_override, default_model,
                        default_args_json, env_allowlist_json, enabled, is_custom,
                        created_at, updated_at
                    ) VALUES (?1, ?2, ?3, NULL, ?4, '[]', '[]', 1, 0, ?5, ?6)",
                    params![
                        id,
                        provider.as_str(),
                        name,
                        default_model,
                        now.to_rfc3339(),
                        now.to_rfc3339(),
                    ],
                )?;
            }
            Ok(())
        })
    }

    fn seed_builtin_prompt_templates(&self) -> NexusResult<()> {
        let now = Utc::now().to_rfc3339();
        let builtins = [
            (
                "builtin-prompt-review",
                "Review Diff & Edge Cases",
                "review",
                "Inspect the current git diff carefully. Identify bugs, race conditions, missing error handling, accessibility issues, and edge cases. List concrete file/line findings first, then propose minimal fixes.",
            ),
            (
                "builtin-prompt-tests",
                "Write Unit & Regression Tests",
                "testing",
                "Analyze recent changes and write focused unit and regression tests covering happy paths, error paths, and boundary conditions. Run the full test suite and verify everything passes cleanly.",
            ),
            (
                "builtin-prompt-fix-checks",
                "Fix Build, Lint & Tests",
                "debugging",
                "Run typecheck, linter, and unit tests. Fix every reported error or warning at the root cause without disabling rules or weakening types, then re-verify everything passes.",
            ),
            (
                "builtin-prompt-refactor",
                "Refactor for Clarity",
                "refactor",
                "Refactor the recently edited modules to simplify control flow, remove duplication, and keep public interfaces clean without changing observable behavior. Verify with tests.",
            ),
            (
                "builtin-prompt-pr-summary",
                "Summarize Changes for PR",
                "git",
                "Inspect git status, git diff, and recent commits on this branch. Write a concise Pull Request title and structured summary covering motivation, key changes, and verification steps.",
            ),
        ];

        self.with_conn(|conn| {
            for (id, title, category, body) in builtins {
                conn.execute(
                    "INSERT OR IGNORE INTO prompt_templates (
                        id, title, category, body, is_builtin, created_at, updated_at
                    ) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)",
                    params![id, title, category, body, now, now],
                )?;
            }
            Ok(())
        })
    }

    // =========================================================================
    // Prompt Templates
    // =========================================================================

    pub fn list_prompt_templates(&self) -> NexusResult<Vec<PromptTemplate>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, category, body, is_builtin, created_at, updated_at
                 FROM prompt_templates
                 ORDER BY is_builtin ASC, updated_at DESC",
            )?;
            let rows = stmt.query_map([], row_to_prompt_template)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn upsert_prompt_template(&self, tpl: &PromptTemplate) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO prompt_templates (
                    id, title, category, body, is_builtin, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    category = excluded.category,
                    body = excluded.body,
                    updated_at = excluded.updated_at",
                params![
                    tpl.id,
                    tpl.title,
                    tpl.category,
                    tpl.body,
                    if tpl.is_builtin { 1 } else { 0 },
                    tpl.created_at.to_rfc3339(),
                    tpl.updated_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn delete_prompt_template(&self, id: &str) -> NexusResult<()> {
        self.with_conn(|conn| {
            let deleted = conn.execute("DELETE FROM prompt_templates WHERE id = ?1", [id])?;
            if deleted == 0 {
                return Err(NexusError::NotFound(format!("prompt template {id}")));
            }
            Ok(())
        })
    }

    // =========================================================================
    // Workspaces
    // =========================================================================

    pub fn insert_workspace(&self, ws: &Workspace) -> NexusResult<()> {
        let policy_json = serde_json::to_string(&ws.permission_policy)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO workspaces (
                    id, name, root_path, default_branch, permission_policy_json,
                    created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    ws.id,
                    ws.name,
                    ws.root_path,
                    ws.default_branch,
                    policy_json,
                    ws.created_at.to_rfc3339(),
                    ws.updated_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn list_workspaces(&self) -> NexusResult<Vec<Workspace>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, root_path, default_branch, permission_policy_json,
                        created_at, updated_at
                 FROM workspaces ORDER BY created_at ASC",
            )?;
            let rows = stmt.query_map([], row_to_workspace)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn get_workspace(&self, id: &str) -> NexusResult<Workspace> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, root_path, default_branch, permission_policy_json,
                        created_at, updated_at
                 FROM workspaces WHERE id = ?1",
                [id],
                row_to_workspace,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("workspace {id}")))
        })
    }

    pub fn find_workspace_by_path(&self, root_path: &str) -> NexusResult<Option<Workspace>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, root_path, default_branch, permission_policy_json,
                        created_at, updated_at
                 FROM workspaces WHERE root_path = ?1",
                [root_path],
                row_to_workspace,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    pub fn update_workspace_policy(
        &self,
        id: &str,
        policy: &WorkspacePermissionPolicy,
    ) -> NexusResult<Workspace> {
        let policy_json = serde_json::to_string(policy)?;
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let updated = conn.execute(
                "UPDATE workspaces SET permission_policy_json = ?1, updated_at = ?2 WHERE id = ?3",
                params![policy_json, now, id],
            )?;
            if updated == 0 {
                return Err(NexusError::NotFound(format!("workspace {id}")));
            }
            Ok(())
        })?;
        self.get_workspace(id)
    }

    pub fn delete_workspace(&self, id: &str) -> NexusResult<()> {
        self.with_conn(|conn| {
            let deleted = conn.execute("DELETE FROM workspaces WHERE id = ?1", [id])?;
            if deleted == 0 {
                return Err(NexusError::NotFound(format!("workspace {id}")));
            }
            Ok(())
        })
    }

    // =========================================================================
    // Agent Profiles
    // =========================================================================

    pub fn list_agent_profiles(&self) -> NexusResult<Vec<AgentProfile>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, provider, display_name, executable_override, default_model,
                        default_args_json, env_allowlist_json, enabled, is_custom,
                        created_at, updated_at
                 FROM agent_profiles ORDER BY is_custom ASC, display_name ASC",
            )?;
            let rows = stmt.query_map([], row_to_agent_profile)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn get_agent_profile(&self, id: &str) -> NexusResult<AgentProfile> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, provider, display_name, executable_override, default_model,
                        default_args_json, env_allowlist_json, enabled, is_custom,
                        created_at, updated_at
                 FROM agent_profiles WHERE id = ?1",
                [id],
                row_to_agent_profile,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("agent profile {id}")))
        })
    }

    pub fn upsert_agent_profile(&self, profile: &AgentProfile) -> NexusResult<()> {
        let args_json = serde_json::to_string(&profile.default_args)?;
        let env_json = serde_json::to_string(&profile.env_allowlist)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO agent_profiles (
                    id, provider, display_name, executable_override, default_model,
                    default_args_json, env_allowlist_json, enabled, is_custom,
                    created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                ON CONFLICT(id) DO UPDATE SET
                    provider = excluded.provider,
                    display_name = excluded.display_name,
                    executable_override = excluded.executable_override,
                    default_model = excluded.default_model,
                    default_args_json = excluded.default_args_json,
                    env_allowlist_json = excluded.env_allowlist_json,
                    enabled = excluded.enabled,
                    updated_at = excluded.updated_at",
                params![
                    profile.id,
                    profile.provider.as_str(),
                    profile.display_name,
                    profile.executable_override,
                    profile.default_model,
                    args_json,
                    env_json,
                    i32::from(profile.enabled),
                    i32::from(profile.is_custom),
                    profile.created_at.to_rfc3339(),
                    profile.updated_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn delete_agent_profile(&self, id: &str) -> NexusResult<()> {
        let profile = self.get_agent_profile(id)?;
        if !profile.is_custom {
            return Err(NexusError::Validation(
                "built-in agent profiles cannot be deleted; disable them instead".to_string(),
            ));
        }
        self.with_conn(|conn| {
            conn.execute("DELETE FROM agent_profiles WHERE id = ?1", [id])?;
            Ok(())
        })
    }

    // =========================================================================
    // Missions & Runs
    // =========================================================================

    pub fn insert_mission(&self, m: &Mission) -> NexusResult<()> {
        let policy = serde_json::to_string(&m.approval_policy)?;
        let policy_str = policy.trim_matches('"').to_string();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO missions (
                    id, workspace_id, name, description, status, max_concurrency,
                    approval_policy, base_branch, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    m.id,
                    m.workspace_id,
                    m.name,
                    m.description,
                    m.status.as_str(),
                    m.max_concurrency as i64,
                    policy_str,
                    m.base_branch,
                    m.created_at.to_rfc3339(),
                    m.updated_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn list_missions(&self, workspace_id: Option<&str>) -> NexusResult<Vec<Mission>> {
        self.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(ws_id) = workspace_id {
                let mut stmt = conn.prepare(
                    "SELECT id, workspace_id, name, description, status, max_concurrency,
                            approval_policy, base_branch, created_at, updated_at
                     FROM missions WHERE workspace_id = ?1 ORDER BY updated_at DESC",
                )?;
                let rows = stmt.query_map([ws_id], row_to_mission)?;
                for row in rows {
                    out.push(row?);
                }
            } else {
                let mut stmt = conn.prepare(
                    "SELECT id, workspace_id, name, description, status, max_concurrency,
                            approval_policy, base_branch, created_at, updated_at
                     FROM missions ORDER BY updated_at DESC",
                )?;
                let rows = stmt.query_map([], row_to_mission)?;
                for row in rows {
                    out.push(row?);
                }
            }
            Ok(out)
        })
    }

    pub fn get_mission(&self, id: &str) -> NexusResult<Mission> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, workspace_id, name, description, status, max_concurrency,
                        approval_policy, base_branch, created_at, updated_at
                 FROM missions WHERE id = ?1",
                [id],
                row_to_mission,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("mission {id}")))
        })
    }

    pub fn update_mission(&self, m: &Mission) -> NexusResult<()> {
        let policy = serde_json::to_string(&m.approval_policy)?;
        let policy_str = policy.trim_matches('"').to_string();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE missions SET
                    name = ?1, description = ?2, status = ?3, max_concurrency = ?4,
                    approval_policy = ?5, base_branch = ?6, updated_at = ?7
                 WHERE id = ?8",
                params![
                    m.name,
                    m.description,
                    m.status.as_str(),
                    m.max_concurrency as i64,
                    policy_str,
                    m.base_branch,
                    m.updated_at.to_rfc3339(),
                    m.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn set_mission_status(&self, mission_id: &str, status: MissionStatus) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE missions SET status = ?1, updated_at = ?2 WHERE id = ?3",
                params![status.as_str(), Utc::now().to_rfc3339(), mission_id],
            )?;
            Ok(())
        })
    }

    pub fn delete_mission(&self, id: &str) -> NexusResult<()> {
        self.with_conn(|conn| {
            let deleted = conn.execute("DELETE FROM missions WHERE id = ?1", [id])?;
            if deleted == 0 {
                return Err(NexusError::NotFound(format!("mission {id}")));
            }
            Ok(())
        })
    }

    pub fn create_mission_run(&self, mission_id: &str, total_tasks: usize) -> NexusResult<MissionRun> {
        let id = uuid::Uuid::new_v4().to_string();
        let now = Utc::now();
        let run_number = self.with_conn(|conn| {
            let prev: Option<i64> = conn
                .query_row(
                    "SELECT MAX(run_number) FROM mission_runs WHERE mission_id = ?1",
                    [mission_id],
                    |r| r.get(0),
                )
                .optional()?
                .flatten();
            let next = prev.unwrap_or(0) + 1;
            conn.execute(
                "INSERT INTO mission_runs (
                    id, mission_id, run_number, status, started_at, finished_at,
                    total_tasks, succeeded_tasks, failed_tasks, cancelled_tasks
                ) VALUES (?1, ?2, ?3, 'running', ?4, NULL, ?5, 0, 0, 0)",
                params![id, mission_id, next, now.to_rfc3339(), total_tasks as i64],
            )?;
            Ok(next)
        })?;
        Ok(MissionRun {
            id,
            mission_id: mission_id.to_string(),
            run_number,
            status: MissionStatus::Running,
            started_at: now,
            finished_at: None,
            total_tasks,
            succeeded_tasks: 0,
            failed_tasks: 0,
            cancelled_tasks: 0,
        })
    }

    pub fn update_mission_run(
        &self,
        run_id: &str,
        status: MissionStatus,
        finished_at: Option<DateTime<Utc>>,
        succeeded: usize,
        failed: usize,
        cancelled: usize,
    ) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE mission_runs SET
                    status = ?1, finished_at = ?2, succeeded_tasks = ?3,
                    failed_tasks = ?4, cancelled_tasks = ?5
                 WHERE id = ?6",
                params![
                    status.as_str(),
                    finished_at.map(|t| t.to_rfc3339()),
                    succeeded as i64,
                    failed as i64,
                    cancelled as i64,
                    run_id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn list_mission_runs(&self, mission_id: &str) -> NexusResult<Vec<MissionRun>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mission_id, run_number, status, started_at, finished_at,
                        total_tasks, succeeded_tasks, failed_tasks, cancelled_tasks
                 FROM mission_runs WHERE mission_id = ?1 ORDER BY run_number DESC",
            )?;
            let rows = stmt.query_map([mission_id], row_to_mission_run)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    // =========================================================================
    // Tasks & Dependencies
    // =========================================================================

    pub fn insert_task(&self, t: &Task) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO tasks (
                    id, mission_id, title, description, prompt, state, priority,
                    execution_mode, agent_profile_id, model_override, max_retries,
                    retry_count, retry_backoff_secs, timeout_secs, approval_mode,
                    pos_x, pos_y, current_session_id, current_worktree_id,
                    last_error, paused, created_at, updated_at
                ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                    ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23
                )",
                params![
                    t.id,
                    t.mission_id,
                    t.title,
                    t.description,
                    t.prompt,
                    t.state.as_str(),
                    t.priority.as_str(),
                    t.execution_mode.as_str(),
                    t.agent_profile_id,
                    t.model_override,
                    t.max_retries as i64,
                    t.retry_count as i64,
                    t.retry_backoff_secs as i64,
                    t.timeout_secs.map(|v| v as i64),
                    t.approval_mode.as_str(),
                    t.pos_x,
                    t.pos_y,
                    t.current_session_id,
                    t.current_worktree_id,
                    t.last_error,
                    i32::from(t.paused),
                    t.created_at.to_rfc3339(),
                    t.updated_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_task(&self, id: &str) -> NexusResult<Task> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, mission_id, title, description, prompt, state, priority,
                        execution_mode, agent_profile_id, model_override, max_retries,
                        retry_count, retry_backoff_secs, timeout_secs, approval_mode,
                        pos_x, pos_y, current_session_id, current_worktree_id,
                        last_error, paused, created_at, updated_at
                 FROM tasks WHERE id = ?1",
                [id],
                row_to_task,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("task {id}")))
        })
    }

    pub fn list_tasks_for_mission(&self, mission_id: &str) -> NexusResult<Vec<Task>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mission_id, title, description, prompt, state, priority,
                        execution_mode, agent_profile_id, model_override, max_retries,
                        retry_count, retry_backoff_secs, timeout_secs, approval_mode,
                        pos_x, pos_y, current_session_id, current_worktree_id,
                        last_error, paused, created_at, updated_at
                 FROM tasks WHERE mission_id = ?1 ORDER BY created_at ASC",
            )?;
            let rows = stmt.query_map([mission_id], row_to_task)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn update_task(&self, t: &Task) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE tasks SET
                    title = ?1, description = ?2, prompt = ?3, state = ?4,
                    priority = ?5, execution_mode = ?6, agent_profile_id = ?7,
                    model_override = ?8, max_retries = ?9, retry_count = ?10,
                    retry_backoff_secs = ?11, timeout_secs = ?12, approval_mode = ?13,
                    pos_x = ?14, pos_y = ?15, current_session_id = ?16,
                    current_worktree_id = ?17, last_error = ?18, paused = ?19,
                    updated_at = ?20
                 WHERE id = ?21",
                params![
                    t.title,
                    t.description,
                    t.prompt,
                    t.state.as_str(),
                    t.priority.as_str(),
                    t.execution_mode.as_str(),
                    t.agent_profile_id,
                    t.model_override,
                    t.max_retries as i64,
                    t.retry_count as i64,
                    t.retry_backoff_secs as i64,
                    t.timeout_secs.map(|v| v as i64),
                    t.approval_mode.as_str(),
                    t.pos_x,
                    t.pos_y,
                    t.current_session_id,
                    t.current_worktree_id,
                    t.last_error,
                    i32::from(t.paused),
                    t.updated_at.to_rfc3339(),
                    t.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_task_positions(&self, updates: &[TaskPositionUpdate]) -> NexusResult<()> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            for u in updates {
                conn.execute(
                    "UPDATE tasks SET pos_x = ?1, pos_y = ?2, updated_at = ?3 WHERE id = ?4",
                    params![u.pos_x, u.pos_y, now, u.task_id],
                )?;
            }
            Ok(())
        })
    }

    pub fn delete_task(&self, id: &str) -> NexusResult<()> {
        self.with_conn(|conn| {
            let deleted = conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
            if deleted == 0 {
                return Err(NexusError::NotFound(format!("task {id}")));
            }
            Ok(())
        })
    }

    pub fn insert_task_dependency(&self, dep: &TaskDependency) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO task_dependencies (id, mission_id, upstream_task_id, downstream_task_id)
                 VALUES (?1, ?2, ?3, ?4)",
                params![dep.id, dep.mission_id, dep.upstream_task_id, dep.downstream_task_id],
            )?;
            Ok(())
        })
    }

    pub fn list_dependencies_for_mission(&self, mission_id: &str) -> NexusResult<Vec<TaskDependency>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mission_id, upstream_task_id, downstream_task_id
                 FROM task_dependencies WHERE mission_id = ?1",
            )?;
            let rows = stmt.query_map([mission_id], |r| {
                Ok(TaskDependency {
                    id: r.get(0)?,
                    mission_id: r.get(1)?,
                    upstream_task_id: r.get(2)?,
                    downstream_task_id: r.get(3)?,
                })
            })?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn delete_task_dependency(&self, dep_id: &str) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM task_dependencies WHERE id = ?1", [dep_id])?;
            Ok(())
        })
    }

    // =========================================================================
    // Worktrees
    // =========================================================================

    pub fn insert_worktree(&self, wt: &WorktreeRecord) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO worktrees (
                    id, workspace_id, mission_id, task_id, branch_name, base_commit,
                    base_branch, path, status, changed_files_count, created_at, cleaned_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    wt.id,
                    wt.workspace_id,
                    wt.mission_id,
                    wt.task_id,
                    wt.branch_name,
                    wt.base_commit,
                    wt.base_branch,
                    wt.path,
                    wt.status.as_str(),
                    wt.changed_files_count as i64,
                    wt.created_at.to_rfc3339(),
                    wt.cleaned_at.map(|t| t.to_rfc3339()),
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_worktree(&self, id: &str) -> NexusResult<WorktreeRecord> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, workspace_id, mission_id, task_id, branch_name, base_commit,
                        base_branch, path, status, changed_files_count, created_at, cleaned_at
                 FROM worktrees WHERE id = ?1",
                [id],
                row_to_worktree,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("worktree {id}")))
        })
    }

    pub fn list_worktrees(&self, workspace_id: Option<&str>) -> NexusResult<Vec<WorktreeRecord>> {
        self.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(ws_id) = workspace_id {
                let mut stmt = conn.prepare(
                    "SELECT id, workspace_id, mission_id, task_id, branch_name, base_commit,
                            base_branch, path, status, changed_files_count, created_at, cleaned_at
                     FROM worktrees WHERE workspace_id = ?1 ORDER BY created_at DESC",
                )?;
                let rows = stmt.query_map([ws_id], row_to_worktree)?;
                for row in rows {
                    out.push(row?);
                }
            } else {
                let mut stmt = conn.prepare(
                    "SELECT id, workspace_id, mission_id, task_id, branch_name, base_commit,
                            base_branch, path, status, changed_files_count, created_at, cleaned_at
                     FROM worktrees ORDER BY created_at DESC",
                )?;
                let rows = stmt.query_map([], row_to_worktree)?;
                for row in rows {
                    out.push(row?);
                }
            }
            Ok(out)
        })
    }

    pub fn update_worktree_status(
        &self,
        id: &str,
        status: WorktreeStatus,
        changed_files_count: usize,
        cleaned_at: Option<DateTime<Utc>>,
    ) -> NexusResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE worktrees SET status = ?1, changed_files_count = ?2, cleaned_at = ?3 WHERE id = ?4",
                params![
                    status.as_str(),
                    changed_files_count as i64,
                    cleaned_at.map(|t| t.to_rfc3339()),
                    id,
                ],
            )?;
            Ok(())
        })
    }

    // =========================================================================
    // Agent Sessions
    // =========================================================================

    pub fn insert_session(&self, s: &AgentSession) -> NexusResult<()> {
        let metrics_json = serde_json::to_string(&s.metrics)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO agent_sessions (
                    id, mission_run_id, mission_id, task_id, workspace_id, worktree_id,
                    worktree_path, agent_profile_id, provider, external_session_id,
                    transport, runtime_state, pid, model, started_at, ended_at,
                    exit_code, error_message, metrics_json
                ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                    ?15, ?16, ?17, ?18, ?19
                )",
                params![
                    s.id,
                    s.mission_run_id,
                    s.mission_id,
                    s.task_id,
                    s.workspace_id,
                    s.worktree_id,
                    s.worktree_path,
                    s.agent_profile_id,
                    s.provider.as_str(),
                    s.external_session_id,
                    s.transport.as_str(),
                    s.runtime_state.as_str(),
                    s.pid.map(i64::from),
                    s.model,
                    s.started_at.to_rfc3339(),
                    s.ended_at.map(|t| t.to_rfc3339()),
                    s.exit_code,
                    s.error_message,
                    metrics_json,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_session(&self, s: &AgentSession) -> NexusResult<()> {
        let metrics_json = serde_json::to_string(&s.metrics)?;
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE agent_sessions SET
                    external_session_id = ?1, runtime_state = ?2, pid = ?3, model = ?4,
                    ended_at = ?5, exit_code = ?6, error_message = ?7, metrics_json = ?8
                 WHERE id = ?9",
                params![
                    s.external_session_id,
                    s.runtime_state.as_str(),
                    s.pid.map(i64::from),
                    s.model,
                    s.ended_at.map(|t| t.to_rfc3339()),
                    s.exit_code,
                    s.error_message,
                    metrics_json,
                    s.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_session(&self, id: &str) -> NexusResult<AgentSession> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, mission_run_id, mission_id, task_id, workspace_id, worktree_id,
                        worktree_path, agent_profile_id, provider, external_session_id,
                        transport, runtime_state, pid, model, started_at, ended_at,
                        exit_code, error_message, metrics_json
                 FROM agent_sessions WHERE id = ?1",
                [id],
                row_to_session,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("agent session {id}")))
        })
    }

    pub fn list_sessions(&self, workspace_id: Option<&str>, limit: usize) -> NexusResult<Vec<AgentSession>> {
        self.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(ws_id) = workspace_id {
                let mut stmt = conn.prepare(
                    "SELECT id, mission_run_id, mission_id, task_id, workspace_id, worktree_id,
                            worktree_path, agent_profile_id, provider, external_session_id,
                            transport, runtime_state, pid, model, started_at, ended_at,
                            exit_code, error_message, metrics_json
                     FROM agent_sessions WHERE workspace_id = ?1
                     ORDER BY started_at DESC LIMIT ?2",
                )?;
                let rows = stmt.query_map(params![ws_id, limit as i64], row_to_session)?;
                for row in rows {
                    out.push(row?);
                }
            } else {
                let mut stmt = conn.prepare(
                    "SELECT id, mission_run_id, mission_id, task_id, workspace_id, worktree_id,
                            worktree_path, agent_profile_id, provider, external_session_id,
                            transport, runtime_state, pid, model, started_at, ended_at,
                            exit_code, error_message, metrics_json
                     FROM agent_sessions ORDER BY started_at DESC LIMIT ?1",
                )?;
                let rows = stmt.query_map(params![limit as i64], row_to_session)?;
                for row in rows {
                    out.push(row?);
                }
            }
            Ok(out)
        })
    }

    // =========================================================================
    // Approvals
    // =========================================================================

    pub fn insert_approval(&self, a: &ApprovalRequest) -> NexusResult<()> {
        let payload_json = serde_json::to_string(&a.payload)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO approvals (
                    id, workspace_id, mission_id, task_id, session_id, kind, title,
                    description, payload_json, status, decision_scope, decided_at, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    a.id,
                    a.workspace_id,
                    a.mission_id,
                    a.task_id,
                    a.session_id,
                    a.kind.as_str(),
                    a.title,
                    a.description,
                    payload_json,
                    a.status.as_str(),
                    a.decision_scope.map(|s| s.as_str()),
                    a.decided_at.map(|t| t.to_rfc3339()),
                    a.created_at.to_rfc3339(),
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_approval(
        &self,
        id: &str,
        status: ApprovalStatus,
        scope: Option<ApprovalDecisionScope>,
    ) -> NexusResult<ApprovalRequest> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let updated = conn.execute(
                "UPDATE approvals SET status = ?1, decision_scope = ?2, decided_at = ?3 WHERE id = ?4",
                params![status.as_str(), scope.map(|s| s.as_str()), now, id],
            )?;
            if updated == 0 {
                return Err(NexusError::NotFound(format!("approval {id}")));
            }
            Ok(())
        })?;
        self.get_approval(id)
    }

    pub fn get_approval(&self, id: &str) -> NexusResult<ApprovalRequest> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, workspace_id, mission_id, task_id, session_id, kind, title,
                        description, payload_json, status, decision_scope, decided_at, created_at
                 FROM approvals WHERE id = ?1",
                [id],
                row_to_approval,
            )
            .optional()?
            .ok_or_else(|| NexusError::NotFound(format!("approval {id}")))
        })
    }

    pub fn list_approvals(&self, pending_only: bool) -> NexusResult<Vec<ApprovalRequest>> {
        self.with_conn(|conn| {
            let sql = if pending_only {
                "SELECT id, workspace_id, mission_id, task_id, session_id, kind, title,
                        description, payload_json, status, decision_scope, decided_at, created_at
                 FROM approvals WHERE status = 'pending' ORDER BY created_at ASC"
            } else {
                "SELECT id, workspace_id, mission_id, task_id, session_id, kind, title,
                        description, payload_json, status, decision_scope, decided_at, created_at
                 FROM approvals ORDER BY created_at DESC LIMIT 200"
            };
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map([], row_to_approval)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    // =========================================================================
    // Execution Events
    // =========================================================================

    pub fn insert_execution_event(&self, ev: &ExecutionEventRecord) -> NexusResult<i64> {
        let payload_json = serde_json::to_string(&ev.payload)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO execution_events (
                    event_id, timestamp, category, level, workspace_id, mission_id,
                    mission_run_id, task_id, session_id, kind, message, payload_json
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    ev.event_id,
                    ev.timestamp.to_rfc3339(),
                    ev.category,
                    ev.level,
                    ev.workspace_id,
                    ev.mission_id,
                    ev.mission_run_id,
                    ev.task_id,
                    ev.session_id,
                    ev.kind,
                    ev.message,
                    payload_json,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn query_execution_events(
        &self,
        mission_id: Option<&str>,
        task_id: Option<&str>,
        session_id: Option<&str>,
        limit: usize,
    ) -> NexusResult<Vec<ExecutionEventRecord>> {
        self.with_conn(|conn| {
            let mut clauses = Vec::new();
            let mut bind_vals: Vec<String> = Vec::new();
            if let Some(m) = mission_id {
                bind_vals.push(m.to_string());
                clauses.push(format!("mission_id = ?{}", bind_vals.len()));
            }
            if let Some(t) = task_id {
                bind_vals.push(t.to_string());
                clauses.push(format!("task_id = ?{}", bind_vals.len()));
            }
            if let Some(s) = session_id {
                bind_vals.push(s.to_string());
                clauses.push(format!("session_id = ?{}", bind_vals.len()));
            }
            let where_sql = if clauses.is_empty() {
                String::new()
            } else {
                format!("WHERE {}", clauses.join(" AND "))
            };
            let limit_idx = bind_vals.len() + 1;
            let sql = format!(
                "SELECT id, event_id, timestamp, category, level, workspace_id, mission_id,
                        mission_run_id, task_id, session_id, kind, message, payload_json
                 FROM execution_events {where_sql}
                 ORDER BY id DESC LIMIT ?{limit_idx}"
            );
            let mut stmt = conn.prepare(&sql)?;
            let mut sql_params: Vec<&dyn rusqlite::ToSql> = Vec::new();
            for v in &bind_vals {
                sql_params.push(v);
            }
            let limit_i64 = limit as i64;
            sql_params.push(&limit_i64);

            let rows = stmt.query_map(sql_params.as_slice(), row_to_event)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            out.reverse();
            Ok(out)
        })
    }

    // =========================================================================
    // Settings
    // =========================================================================

    pub fn get_setting(&self, key: &str) -> NexusResult<Option<Value>> {
        self.with_conn(|conn| {
            let raw: Option<String> = conn
                .query_row("SELECT value_json FROM settings WHERE key = ?1", [key], |r| r.get(0))
                .optional()?;
            match raw {
                Some(s) => Ok(Some(serde_json::from_str(&s)?)),
                None => Ok(None),
            }
        })
    }

    pub fn set_setting(&self, key: &str, value: &Value) -> NexusResult<()> {
        let json = serde_json::to_string(value)?;
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
                params![key, json, now],
            )?;
            Ok(())
        })
    }

    // =========================================================================
    // Startup Recovery Queries
    // =========================================================================

    pub fn recover_interrupted_state(&self) -> NexusResult<RecoveryReport> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let mut report = RecoveryReport::default();

            // 1. Mark running/starting/waiting sessions as interrupted
            {
                let mut stmt = conn.prepare(
                    "SELECT id FROM agent_sessions WHERE runtime_state IN ('starting', 'running', 'waiting_approval')",
                )?;
                let ids: Vec<String> = stmt
                    .query_map([], |r| r.get(0))?
                    .collect::<Result<_, _>>()?;
                for id in ids {
                    conn.execute(
                        "UPDATE agent_sessions
                         SET runtime_state = 'interrupted', ended_at = ?1,
                             error_message = COALESCE(error_message, 'Interrupted by application exit')
                         WHERE id = ?2",
                        params![now, id],
                    )?;
                    report.interrupted_session_ids.push(id);
                }
            }

            // 2. Expire stale pending approvals from previous process lifetime
            conn.execute(
                "UPDATE approvals SET status = 'expired', decided_at = ?1 WHERE status = 'pending'",
                [&now],
            )?;

            // 3. Mark running/waiting_approval tasks as failed (recoverable)
            {
                let mut stmt = conn.prepare(
                    "SELECT id, mission_id FROM tasks WHERE state IN ('running', 'waiting_approval')",
                )?;
                let pairs: Vec<(String, String)> = stmt
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<Result<_, _>>()?;
                for (task_id, mission_id) in pairs {
                    conn.execute(
                        "UPDATE tasks
                         SET state = 'failed',
                             last_error = 'Interrupted when NEXUS exited — retry or recover to resume',
                             updated_at = ?1
                         WHERE id = ?2",
                        params![now, task_id],
                    )?;
                    report.interrupted_task_ids.push(task_id);
                    if !report.interrupted_mission_ids.contains(&mission_id) {
                        report.interrupted_mission_ids.push(mission_id);
                    }
                }
            }

            // 4. Mark running missions & mission runs as interrupted
            {
                let mut stmt = conn.prepare("SELECT id FROM missions WHERE status = 'running'")?;
                let mids: Vec<String> = stmt
                    .query_map([], |r| r.get(0))?
                    .collect::<Result<_, _>>()?;
                for mid in mids {
                    if !report.interrupted_mission_ids.contains(&mid) {
                        report.interrupted_mission_ids.push(mid);
                    }
                }
                for mid in &report.interrupted_mission_ids {
                    conn.execute(
                        "UPDATE missions SET status = 'interrupted', updated_at = ?1 WHERE id = ?2",
                        params![now, mid],
                    )?;
                    conn.execute(
                        "UPDATE mission_runs SET status = 'interrupted', finished_at = ?1
                         WHERE mission_id = ?2 AND status = 'running'",
                        params![now, mid],
                    )?;
                }
            }

            // 5. Count active preserved worktrees
            let wt_count: i64 = conn.query_row(
                "SELECT COUNT(*) FROM worktrees WHERE status IN ('active', 'dirty', 'conflicted')",
                [],
                |r| r.get(0),
            )?;
            report.preserved_worktrees = wt_count.max(0) as usize;

            Ok(report)
        })
    }
}

// =============================================================================
// Row Mappers
// =============================================================================

fn parse_dt(s: String) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(&s)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

fn parse_opt_dt(s: Option<String>) -> Option<DateTime<Utc>> {
    s.map(parse_dt)
}

fn parse_policy(s: &str) -> ApprovalPolicy {
    match s {
        "allow_isolated_worktree" => ApprovalPolicy::AllowIsolatedWorktree,
        "deny" => ApprovalPolicy::Deny,
        _ => ApprovalPolicy::AskBeforeRun,
    }
}

fn row_to_workspace(r: &Row<'_>) -> rusqlite::Result<Workspace> {
    let policy_str: String = r.get(4)?;
    let policy = serde_json::from_str(&policy_str).unwrap_or_default();
    Ok(Workspace {
        id: r.get(0)?,
        name: r.get(1)?,
        root_path: r.get(2)?,
        default_branch: r.get(3)?,
        permission_policy: policy,
        created_at: parse_dt(r.get(5)?),
        updated_at: parse_dt(r.get(6)?),
    })
}

fn row_to_agent_profile(r: &Row<'_>) -> rusqlite::Result<AgentProfile> {
    let provider_str: String = r.get(1)?;
    let args_str: String = r.get(5)?;
    let env_str: String = r.get(6)?;
    let enabled_i: i32 = r.get(7)?;
    let custom_i: i32 = r.get(8)?;
    Ok(AgentProfile {
        id: r.get(0)?,
        provider: AgentProvider::parse(&provider_str).unwrap_or(AgentProvider::GenericCli),
        display_name: r.get(2)?,
        executable_override: r.get(3)?,
        default_model: r.get(4)?,
        default_args: serde_json::from_str(&args_str).unwrap_or_default(),
        env_allowlist: serde_json::from_str(&env_str).unwrap_or_default(),
        enabled: enabled_i != 0,
        is_custom: custom_i != 0,
        created_at: parse_dt(r.get(9)?),
        updated_at: parse_dt(r.get(10)?),
    })
}

fn row_to_mission(r: &Row<'_>) -> rusqlite::Result<Mission> {
    let status_str: String = r.get(4)?;
    let max_c: i64 = r.get(5)?;
    let policy_str: String = r.get(6)?;
    Ok(Mission {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        name: r.get(2)?,
        description: r.get(3)?,
        status: MissionStatus::parse(&status_str),
        max_concurrency: max_c.max(1) as usize,
        approval_policy: parse_policy(&policy_str),
        base_branch: r.get(7)?,
        created_at: parse_dt(r.get(8)?),
        updated_at: parse_dt(r.get(9)?),
    })
}

fn row_to_mission_run(r: &Row<'_>) -> rusqlite::Result<MissionRun> {
    let status_str: String = r.get(3)?;
    Ok(MissionRun {
        id: r.get(0)?,
        mission_id: r.get(1)?,
        run_number: r.get(2)?,
        status: MissionStatus::parse(&status_str),
        started_at: parse_dt(r.get(4)?),
        finished_at: parse_opt_dt(r.get(5)?),
        total_tasks: r.get::<_, i64>(6)?.max(0) as usize,
        succeeded_tasks: r.get::<_, i64>(7)?.max(0) as usize,
        failed_tasks: r.get::<_, i64>(8)?.max(0) as usize,
        cancelled_tasks: r.get::<_, i64>(9)?.max(0) as usize,
    })
}

fn row_to_task(r: &Row<'_>) -> rusqlite::Result<Task> {
    let state_s: String = r.get(5)?;
    let prio_s: String = r.get(6)?;
    let mode_s: String = r.get(7)?;
    let approval_s: String = r.get(14)?;
    let timeout_opt: Option<i64> = r.get(13)?;
    let paused_i: i32 = r.get(20)?;
    Ok(Task {
        id: r.get(0)?,
        mission_id: r.get(1)?,
        title: r.get(2)?,
        description: r.get(3)?,
        prompt: r.get(4)?,
        state: TaskState::parse(&state_s),
        priority: TaskPriority::parse(&prio_s),
        execution_mode: TaskExecutionMode::parse(&mode_s),
        agent_profile_id: r.get(8)?,
        model_override: r.get(9)?,
        max_retries: r.get::<_, i64>(10)?.max(0) as u32,
        retry_count: r.get::<_, i64>(11)?.max(0) as u32,
        retry_backoff_secs: r.get::<_, i64>(12)?.max(1) as u64,
        timeout_secs: timeout_opt.map(|v| v.max(1) as u64),
        approval_mode: TaskApprovalMode::parse(&approval_s),
        pos_x: r.get(15)?,
        pos_y: r.get(16)?,
        current_session_id: r.get(17)?,
        current_worktree_id: r.get(18)?,
        last_error: r.get(19)?,
        paused: paused_i != 0,
        created_at: parse_dt(r.get(21)?),
        updated_at: parse_dt(r.get(22)?),
    })
}

fn row_to_worktree(r: &Row<'_>) -> rusqlite::Result<WorktreeRecord> {
    let status_s: String = r.get(8)?;
    Ok(WorktreeRecord {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        mission_id: r.get(2)?,
        task_id: r.get(3)?,
        branch_name: r.get(4)?,
        base_commit: r.get(5)?,
        base_branch: r.get(6)?,
        path: r.get(7)?,
        status: WorktreeStatus::parse(&status_s),
        changed_files_count: r.get::<_, i64>(9)?.max(0) as usize,
        created_at: parse_dt(r.get(10)?),
        cleaned_at: parse_opt_dt(r.get(11)?),
    })
}

fn row_to_session(r: &Row<'_>) -> rusqlite::Result<AgentSession> {
    let prov_s: String = r.get(8)?;
    let trans_s: String = r.get(10)?;
    let state_s: String = r.get(11)?;
    let pid_opt: Option<i64> = r.get(12)?;
    let metrics_s: String = r.get(18)?;
    Ok(AgentSession {
        id: r.get(0)?,
        mission_run_id: r.get(1)?,
        mission_id: r.get(2)?,
        task_id: r.get(3)?,
        workspace_id: r.get(4)?,
        worktree_id: r.get(5)?,
        worktree_path: r.get(6)?,
        agent_profile_id: r.get(7)?,
        provider: AgentProvider::parse(&prov_s).unwrap_or(AgentProvider::GenericCli),
        external_session_id: r.get(9)?,
        transport: SessionTransport::parse(&trans_s),
        runtime_state: SessionRuntimeState::parse(&state_s),
        pid: pid_opt.map(|v| v as u32),
        model: r.get(13)?,
        started_at: parse_dt(r.get(14)?),
        ended_at: parse_opt_dt(r.get(15)?),
        exit_code: r.get(16)?,
        error_message: r.get(17)?,
        metrics: serde_json::from_str(&metrics_s).unwrap_or_default(),
    })
}

fn row_to_approval(r: &Row<'_>) -> rusqlite::Result<ApprovalRequest> {
    let kind_s: String = r.get(5)?;
    let payload_s: String = r.get(8)?;
    let status_s: String = r.get(9)?;
    let scope_s: Option<String> = r.get(10)?;
    Ok(ApprovalRequest {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        mission_id: r.get(2)?,
        task_id: r.get(3)?,
        session_id: r.get(4)?,
        kind: ApprovalKind::parse(&kind_s),
        title: r.get(6)?,
        description: r.get(7)?,
        payload: serde_json::from_str(&payload_s).unwrap_or(Value::Object(Default::default())),
        status: ApprovalStatus::parse(&status_s),
        decision_scope: scope_s.and_then(|s| ApprovalDecisionScope::parse(&s)),
        decided_at: parse_opt_dt(r.get(11)?),
        created_at: parse_dt(r.get(12)?),
    })
}

fn row_to_prompt_template(r: &Row<'_>) -> rusqlite::Result<PromptTemplate> {
    let builtin_i: i32 = r.get(4)?;
    Ok(PromptTemplate {
        id: r.get(0)?,
        title: r.get(1)?,
        category: r.get(2)?,
        body: r.get(3)?,
        is_builtin: builtin_i != 0,
        created_at: parse_dt(r.get(5)?),
        updated_at: parse_dt(r.get(6)?),
    })
}

fn row_to_event(r: &Row<'_>) -> rusqlite::Result<ExecutionEventRecord> {
    let payload_s: String = r.get(12)?;
    Ok(ExecutionEventRecord {
        id: r.get(0)?,
        event_id: r.get(1)?,
        timestamp: parse_dt(r.get(2)?),
        category: r.get(3)?,
        level: r.get(4)?,
        workspace_id: r.get(5)?,
        mission_id: r.get(6)?,
        mission_run_id: r.get(7)?,
        task_id: r.get(8)?,
        session_id: r.get(9)?,
        kind: r.get(10)?,
        message: r.get(11)?,
        payload: serde_json::from_str(&payload_s).unwrap_or(Value::Object(Default::default())),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn sqlite_wal_mode_and_migrations_work() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("nexus.db");
        let db = Database::open(&db_path).unwrap();
        assert_eq!(db.journal_mode().unwrap().to_lowercase(), "wal");

        // Re-opening is idempotent
        let db2 = Database::open(&db_path).unwrap();
        let profiles = db2.list_agent_profiles().unwrap();
        assert!(profiles.len() >= 4);

        let prompts = db2.list_prompt_templates().unwrap();
        assert!(prompts.len() >= 5);
        let now = Utc::now();
        let custom = PromptTemplate {
            id: "custom-1".into(),
            title: "My Custom Prompt".into(),
            category: "custom".into(),
            body: "Check security".into(),
            is_builtin: false,
            created_at: now,
            updated_at: now,
        };
        db2.upsert_prompt_template(&custom).unwrap();
        assert!(db2.list_prompt_templates().unwrap().iter().any(|p| p.id == "custom-1"));
        db2.delete_prompt_template("custom-1").unwrap();
        assert!(!db2.list_prompt_templates().unwrap().iter().any(|p| p.id == "custom-1"));
    }

    #[test]
    fn recovery_marks_running_tasks_and_sessions_interrupted() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        let ws = Workspace {
            id: "ws-1".into(),
            name: "demo".into(),
            root_path: "/tmp/demo".into(),
            default_branch: Some("main".into()),
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        };
        db.insert_workspace(&ws).unwrap();

        let mission = Mission {
            id: "m-1".into(),
            workspace_id: "ws-1".into(),
            name: "Test Mission".into(),
            description: String::new(),
            status: MissionStatus::Running,
            max_concurrency: 2,
            approval_policy: ApprovalPolicy::AskBeforeRun,
            base_branch: Some("main".into()),
            created_at: now,
            updated_at: now,
        };
        db.insert_mission(&mission).unwrap();
        let run = db.create_mission_run("m-1", 1).unwrap();

        let task = Task {
            id: "t-1".into(),
            mission_id: "m-1".into(),
            title: "Build module".into(),
            description: String::new(),
            prompt: "Do work".into(),
            state: TaskState::Running,
            priority: TaskPriority::Normal,
            execution_mode: TaskExecutionMode::WriteIsolated,
            agent_profile_id: Some("builtin-claude-code".into()),
            model_override: None,
            max_retries: 1,
            retry_count: 0,
            retry_backoff_secs: 5,
            timeout_secs: None,
            approval_mode: TaskApprovalMode::Inherit,
            pos_x: 0.0,
            pos_y: 0.0,
            current_session_id: Some("s-1".into()),
            current_worktree_id: None,
            last_error: None,
            paused: false,
            created_at: now,
            updated_at: now,
        };
        db.insert_task(&task).unwrap();

        let session = AgentSession {
            id: "s-1".into(),
            mission_run_id: Some(run.id),
            mission_id: Some("m-1".into()),
            task_id: Some("t-1".into()),
            workspace_id: "ws-1".into(),
            worktree_id: None,
            worktree_path: None,
            agent_profile_id: "builtin-claude-code".into(),
            provider: AgentProvider::ClaudeCode,
            external_session_id: None,
            transport: SessionTransport::StructuredPipe,
            runtime_state: SessionRuntimeState::Running,
            pid: Some(1234),
            model: Some("sonnet".into()),
            started_at: now,
            ended_at: None,
            exit_code: None,
            error_message: None,
            metrics: SessionMetrics::default(),
        };
        db.insert_session(&session).unwrap();

        let report = db.recover_interrupted_state().unwrap();
        assert_eq!(report.interrupted_mission_ids, vec!["m-1"]);
        assert_eq!(report.interrupted_task_ids, vec!["t-1"]);
        assert_eq!(report.interrupted_session_ids, vec!["s-1"]);
        assert_eq!(db.get_mission("m-1").unwrap().status, MissionStatus::Interrupted);
        assert_eq!(db.get_task("t-1").unwrap().state, TaskState::Failed);
        assert_eq!(
            db.get_session("s-1").unwrap().runtime_state,
            SessionRuntimeState::Interrupted
        );
    }
}
