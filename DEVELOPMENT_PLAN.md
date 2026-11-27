# NEXUS Development Plan

## Phase 1 — Foundation & Orchestration Studio (Current Milestone)

Delivered in this milestone:
1. Tauri 2 + Rust Cargo workspace (`crates/nexus-core` + `src-tauri`) + React 19 / TypeScript / Vite / Tailwind v4 / Radix UI / Zustand setup.
2. NEXUS dark graphite desktop IDE design system, resizable AppShell (left sidebar with full 16-section navigation, central workspace, right inspector, bottom dock), and global `Ctrl+K` Command Palette.
3. Bundled SQLite persistence in WAL mode with versioned migrations and crash recovery.
4. Workspace & local Git repository registration with native folder dialog and workspace-level security policies.
5. Real executable detection and profile registry for Claude Code, Codex, Gemini CLI, OpenCode, and Generic CLI agents.
6. Unified `AgentAdapter` interface with native structured JSON streaming and safe CLI/PTY fallback.
7. Safe OS `ProcessManager` (with Windows Job Object tree cleanup) and interactive `TerminalManager` (`portable-pty` + `xterm.js`).
8. Real `GitManager` worktree isolation, branch tracking, diff extraction, non-destructive `git merge-tree` conflict detection, guarded cleanup, and approval-gated branch integration.
9. Pure deterministic 8-state DAG `TaskScheduler` + async `OrchestrationEngine` supporting parallel task execution, concurrency limits, priority dispatch, retry backoff, pause/resume, cancellation, and recovery.
10. Visual **Orchestration Studio** (`@xyflow/react`) with live task nodes, cycle prevention, auto-layout, task inspector, live session activity stream, execution history, and **Monaco Diff Editor** code review.

## Phase 2 — Deep Code Review, Embedded Preview & Automations

- Inline line-by-line review comments and multi-file patch cherry-picking in Code Review.
- Interactive bidirectional PTY/JSON tool-approval bridging (`--permission-prompts host` MCP/hook integration for mid-session tool approvals inside NEXUS).
- Embedded Browser preview attached to worktree dev servers.
- Scheduled mission automations, Git hook triggers, and reusable mission DAG templates.
- GitHub / GitLab PR creation and issue-to-mission import integrations.

## Phase 3 — Remote Execution & Extensibility

- Remote `nexus-core` daemon over authenticated SSH / mTLS tunnels (reusing `crates/nexus-core` directly without GUI dependencies).
- Third-party agent adapter SDK and declarative plugin/extension manifest system.
- Multi-repository cross-workspace missions and distributed task scheduling.
- Team policy profiles and encrypted audit export.
