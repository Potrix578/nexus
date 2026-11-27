-- NEXUS Core SQLite Schema — Migration 0001
-- Executed with PRAGMA journal_mode = WAL and PRAGMA foreign_keys = ON.

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    root_path TEXT NOT NULL UNIQUE,
    default_branch TEXT,
    permission_policy_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    provider TEXT NOT NULL,
    display_name TEXT NOT NULL,
    executable_override TEXT,
    default_model TEXT,
    default_args_json TEXT NOT NULL DEFAULT '[]',
    env_allowlist_json TEXT NOT NULL DEFAULT '[]',
    enabled INTEGER NOT NULL DEFAULT 1,
    is_custom INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS missions (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    max_concurrency INTEGER NOT NULL DEFAULT 3,
    approval_policy TEXT NOT NULL DEFAULT 'ask_before_run',
    base_branch TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_missions_workspace_id ON missions(workspace_id);

CREATE TABLE IF NOT EXISTS mission_runs (
    id TEXT PRIMARY KEY NOT NULL,
    mission_id TEXT NOT NULL,
    run_number INTEGER NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    total_tasks INTEGER NOT NULL DEFAULT 0,
    succeeded_tasks INTEGER NOT NULL DEFAULT 0,
    failed_tasks INTEGER NOT NULL DEFAULT 0,
    cancelled_tasks INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mission_runs_mission_id ON mission_runs(mission_id);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    mission_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'pending',
    priority TEXT NOT NULL DEFAULT 'normal',
    execution_mode TEXT NOT NULL DEFAULT 'write_isolated',
    agent_profile_id TEXT,
    model_override TEXT,
    max_retries INTEGER NOT NULL DEFAULT 1,
    retry_count INTEGER NOT NULL DEFAULT 0,
    retry_backoff_secs INTEGER NOT NULL DEFAULT 5,
    timeout_secs INTEGER,
    approval_mode TEXT NOT NULL DEFAULT 'inherit',
    pos_x REAL NOT NULL DEFAULT 0.0,
    pos_y REAL NOT NULL DEFAULT 0.0,
    current_session_id TEXT,
    current_worktree_id TEXT,
    last_error TEXT,
    paused INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tasks_mission_id ON tasks(mission_id);
CREATE INDEX IF NOT EXISTS idx_tasks_state ON tasks(state);

CREATE TABLE IF NOT EXISTS task_dependencies (
    id TEXT PRIMARY KEY NOT NULL,
    mission_id TEXT NOT NULL,
    upstream_task_id TEXT NOT NULL,
    downstream_task_id TEXT NOT NULL,
    CHECK (upstream_task_id != downstream_task_id),
    UNIQUE (mission_id, upstream_task_id, downstream_task_id),
    FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
    FOREIGN KEY (upstream_task_id) REFERENCES tasks(id) ON DELETE CASCADE,
    FOREIGN KEY (downstream_task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_task_deps_mission_id ON task_dependencies(mission_id);

CREATE TABLE IF NOT EXISTS worktrees (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL,
    mission_id TEXT,
    task_id TEXT,
    branch_name TEXT NOT NULL,
    base_commit TEXT NOT NULL,
    base_branch TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active',
    changed_files_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    cleaned_at TEXT,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE SET NULL,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_worktrees_workspace_id ON worktrees(workspace_id);
CREATE INDEX IF NOT EXISTS idx_worktrees_task_id ON worktrees(task_id);

CREATE TABLE IF NOT EXISTS agent_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    mission_run_id TEXT,
    mission_id TEXT,
    task_id TEXT,
    workspace_id TEXT NOT NULL,
    worktree_id TEXT,
    worktree_path TEXT,
    agent_profile_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    external_session_id TEXT,
    transport TEXT NOT NULL,
    runtime_state TEXT NOT NULL,
    pid INTEGER,
    model TEXT,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    exit_code INTEGER,
    error_message TEXT,
    metrics_json TEXT NOT NULL DEFAULT '{}',
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE SET NULL,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
    FOREIGN KEY (worktree_id) REFERENCES worktrees(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_workspace_id ON agent_sessions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_task_id ON agent_sessions(task_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_state ON agent_sessions(runtime_state);

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL,
    mission_id TEXT,
    task_id TEXT,
    session_id TEXT,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    decision_scope TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);
CREATE INDEX IF NOT EXISTS idx_approvals_mission_id ON approvals(mission_id);

CREATE TABLE IF NOT EXISTS execution_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    timestamp TEXT NOT NULL,
    category TEXT NOT NULL,
    level TEXT NOT NULL,
    workspace_id TEXT,
    mission_id TEXT,
    mission_run_id TEXT,
    task_id TEXT,
    session_id TEXT,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_events_mission_id ON execution_events(mission_id);
CREATE INDEX IF NOT EXISTS idx_events_task_id ON execution_events(task_id);
CREATE INDEX IF NOT EXISTS idx_events_session_id ON execution_events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON execution_events(timestamp DESC);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
