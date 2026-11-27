# NEXUS Database Schema

NEXUS stores all local operational state in a bundled SQLite database (`%LOCALAPPDATA%\NEXUS\nexus.db` on Windows, `~/.local/share/NEXUS/nexus.db` on Linux, `~/Library/Application Support/NEXUS/nexus.db` on macOS).

## SQLite Configuration

Every database connection opens with:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

Versioned SQL migrations are tracked in `schema_migrations` and embedded at compile time (`crates/nexus-core/src/persistence/migrations/`).

## Tables (Migration `0001_initial`)

| Table | Purpose | Key Relationships & Indexes |
| --- | --- | --- |
| `workspaces` | Registered local Git repositories & serialized `WorkspacePermissionPolicy` | `UNIQUE(root_path)` |
| `agent_profiles` | Built-in (`claude_code`, `codex`, `gemini_cli`, `opencode`) and user-registered `generic_cli` profiles | Seeded idempotently on DB open |
| `missions` | Visual orchestration workflows, concurrency limits, approval policies & base branches | `FK workspace_id -> workspaces(id) ON DELETE CASCADE`, `idx_missions_workspace_id` |
| `mission_runs` | Immutable execution history per mission run (run number, timestamps, task outcome counts) | `FK mission_id -> missions(id) ON DELETE CASCADE`, `idx_mission_runs_mission_id` |
| `tasks` | Individual DAG nodes: prompt, 8-state `state`, priority, isolation mode, retries, backoff, timeout, canvas `pos_x`/`pos_y`, current session/worktree pointers | `FK mission_id -> missions(id) ON DELETE CASCADE`, `idx_tasks_mission_id`, `idx_tasks_state` |
| `task_dependencies` | Directed DAG edges (`upstream_task_id -> downstream_task_id`) | `CHECK (upstream_task_id != downstream_task_id)`, `UNIQUE(mission_id, upstream_task_id, downstream_task_id)` |
| `worktrees` | Isolated Git worktree inventory: task branch, base commit/branch, path, status, changed file count | `UNIQUE(path)`, `idx_worktrees_workspace_id`, `idx_worktrees_task_id` |
| `agent_sessions` | Real launched agent sessions: PID, transport, external resumable session ID, exit code, duration, token/cost metrics | `FK workspace_id`, `idx_agent_sessions_task_id`, `idx_agent_sessions_state` |
| `approvals` | Durable permission requests (`task_execution`, `command_execution`, `git_integration`, `worktree_force_delete`) & audit trail of user decisions | `idx_approvals_status`, `idx_approvals_mission_id` |
| `execution_events` | Append-only redacted event log powering timeline replay and mission auditability | `idx_events_mission_id`, `idx_events_task_id`, `idx_events_session_id`, `idx_events_timestamp` |
| `settings` | Key/value JSON store for `AppSettings` | `PRIMARY KEY (key)` |

## Crash Recovery Guarantees

On startup, `Database::recover_interrupted_state()` executes atomically to:
1. Mark any `starting`, `running`, or `waiting_approval` rows in `agent_sessions` as `interrupted`.
2. Mark stale `pending` rows in `approvals` from the terminated process lifetime as `expired`.
3. Transition any `running` or `waiting_approval` rows in `tasks` to `failed` with a structured recovery reason (`Interrupted when NEXUS exited — retry or recover to resume`).
4. Mark affected `missions` and open `mission_runs` as `interrupted` while leaving all active `worktrees` intact on disk for inspection or resumption.
