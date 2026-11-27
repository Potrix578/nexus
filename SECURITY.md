# NEXUS Security Model

Security is built into NEXUS's core architecture from Phase 1. NEXUS is strictly **local-first** and never ships telemetry or code off the user's machine.

## Core Controls

### 1. Explicit Process Execution Permissions & Approval Engine
- `PermissionEngine` evaluates a layered policy hierarchy (**Workspace Policy -> Mission Policy -> Task Override**) before launching any coding agent.
- Default policy for new workspaces is **`ask_before_run`**: tasks transition into `waiting_approval` and suspend cleanly until the user explicitly approves (`Approve Once`, `Approve Mission`) or denies.
- Claude Code invocations pass an explicit `--permission-mode` (default `acceptEdits`, configurable per workspace to `plan`, `acceptEdits`, `auto`, `manual`, or `dontAsk`) and never silently enable `--dangerously-skip-permissions`.

### 2. No Shell Injection / No Unrestricted Shell by Default
- `GitManager` and `ProcessManager` invoke executables directly with explicit `argv` arrays (`tokio::process::Command::args`), never interpolating prompts, branch names, or paths into shell strings.
- `GenericCliAdapter` performs per-argument template substitution (`{{prompt}}`, `{{worktree}}`, `{{model}}`), preserving shell metacharacters as inert literal arguments.
- Tauri 2 capabilities (`src-tauri/capabilities/default.json`) expose only minimal window controls and the native directory picker (`dialog:allow-open`); the WebView has no direct shell or arbitrary filesystem access.
- `WorkspaceManager` enforces canonical path confinement (`resolve_confined`) for all file listing and read-only Monaco Editor inspections.

### 3. Protected Git Operations & Worktree Isolation
- Concurrent writing tasks are isolated in distinct Git worktrees on dedicated `nexus/<mission>/<task>` branches.
- Protected branches (default: `main`, `master`, configurable per workspace) **cannot** be merged automatically without a verified, user-approved `ApprovalRequest` (`kind = git_integration`).
- Dirty worktrees cannot be force-deleted without an explicit `worktree_force_delete` approval.
- Background `git` invocations set `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never` to prevent hidden credential prompts.

### 4. Secret Redaction (`SecretRedactor`)
- All events, error messages, approval payloads, and terminal chunks emitted through `EventBus` pass through `SecretRedactor` prior to SQLite persistence or UI broadcast.
- Built-in rules scrub Anthropic (`sk-ant-...`), OpenAI (`sk-...`), Google (`AIza...`), GitHub (`ghp_...`, `github_pat_...`), AWS (`AKIA...`), Slack (`xox...`), Bearer tokens, PEM private keys, and generic `key=value` secret assignments.
- Users can add custom Rust regex redaction rules in **Settings**.

### 5. Deterministic Process-Tree Termination
- On Windows, spawned agent processes are attached to a Win32 Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) so cancelling a task or exiting NEXUS terminates the entire child process tree cleanly.
- On Unix, processes are terminated via `kill_on_drop` and explicit signal teardown during `NexusApplication::shutdown()`.
