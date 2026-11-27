# NEXUS Architecture

NEXUS separates **desktop shell presentation** from **core orchestration, process management, Git isolation, and persistence** through a strict two-layer Rust workspace plus a typed React/TypeScript frontend.

## Workspace Layout

```text
nexus/
├── crates/nexus-core/        # Pure Rust application core (zero Tauri/GUI dependency)
│   └── src/
│       ├── application/      # DI root (NexusApplication), startup recovery & shutdown
│       ├── orchestration_engine/ # Async Tokio DAG runner, retries, approvals, cancellation
│       ├── mission_manager/  # Mission, Task & Dependency CRUD + cycle validation
│       ├── task_scheduler/   # Pure deterministic 8-state DAG scheduler
│       ├── agent_runtime/    # Live session supervisor, metrics & stream dispatch
│       ├── agent_adapters/   # Unified AgentAdapter trait + Claude/Codex/Gemini/OpenCode/Generic
│       ├── process_manager/  # Safe child spawning, pipes & Windows Job Object tree kill
│       ├── terminal_manager/ # Interactive portable-pty sessions & scrollback ring buffers
│       ├── workspace_manager/# Local repository registration & path confinement
│       ├── git_manager/      # Real git CLI wrapper, worktrees, diffs & merge-tree conflict checks
│       ├── permission_engine/# Policy evaluation, approval coordinator & SecretRedactor
│       ├── event_engine/     # Broadcast NexusEvent bus, redaction pass & EventSink trait
│       ├── persistence/      # Bundled SQLite WAL engine, versioned migrations & repos
│       └── settings/         # Persisted AppSettings with validation
├── src-tauri/                # Thin Tauri 2 desktop shell
│   └── src/
│       ├── lib.rs            # App initialization, plugin wiring & graceful Exit shutdown
│       ├── commands.rs       # Typed #[tauri::command] IPC endpoints
│       └── event_bridge.rs   # EventSink implementation emitting `nexus://event`
└── src/                      # React 19 + TypeScript + Tailwind + Radix + Zustand frontend
    ├── design-system/        # Dark graphite IDE theme & reusable primitives
    ├── services/ipc.ts       # Typed invoke() wrappers & event subscriptions
    ├── stores/useNexusStore.ts # Reactive frontend mirror of backend state
    ├── components/layout/    # AppShell, resizable panels, BottomDock & CommandPalette
    └── features/             # Orchestration Studio, Agents, Workspaces, Git, Code Review, etc.
```

## Architectural Principles

1. **Pure Core (`nexus-core`)**: All 14 domain modules compile and test independently of Tauri/WebView2. This enables fast `cargo test -p nexus-core` execution and prepares NEXUS for future headless/remote daemon modes.
2. **Typed Event-Driven State Synchronization**: Backend modules publish `NexusEvent` variants through `EventBus`. Every event passes through `SecretRedactor`, durable events are written to SQLite (`execution_events`), and `TauriEventBridge` emits them on `nexus://event`. The frontend Zustand store treats backend events and IPC responses as the single source of truth—never simulating agent states or terminal output.
3. **Authoritative Lifecycle vs. Terminal Scraping**: Structured adapters (`ClaudeCodeAdapter`, `CodexAdapter`, `GeminiCliAdapter`, `OpenCodeAdapter`) parse native JSONL/stream-json event streams, while `GenericCliAdapter` derives lifecycle state from OS process status and opt-in structured JSONL rather than fragile ANSI scraping.
4. **Strict Write Isolation**: `OrchestrationEngine` provisions a unique isolated Git worktree (`GitManager::create_task_worktree`) for every `write_isolated` task before spawning the agent process. `DagScheduler::has_write_directory_conflict` enforces the invariant that concurrent write tasks never target the same directory.
5. **Graceful Process-Tree Shutdown & Crash Recovery**:
   - On Windows, child agent processes are attached to a Win32 Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), guaranteeing child trees terminate cleanly on cancellation or app exit.
   - On startup, `Database::recover_interrupted_state()` reconciles any previously running missions/tasks/sessions from an unclean shutdown, expires stale pending approvals, preserves all existing Git worktrees on disk, and publishes `RecoveryDetected` so the user can resume unfinished tasks with one click.
