# NEXUS — Desktop Agent Development Environment

**NEXUS** is a local-first desktop Agent Development Environment (ADE) built with **Tauri 2**, **Rust**, and **React 19 + TypeScript**. It lets engineers run multiple real coding agents (**Antigravity CLI (`agy`)**, **Claude Code**, **OpenAI Codex**, **OpenCode**, and custom CLIs) side by side across local Git repositories using isolated Git worktrees, split panes, visual DAG orchestration, live dev-server preview, a local Prompt Library, and inline-annotated Monaco code review.

## Key Features

- **Bring Your Own Agent (BYOA)**: Zero proprietary model lock-in or NEXUS API key required. Auto-detects locally installed CLI agents (**Antigravity CLI (`agy`)**, **Claude Code**, **OpenAI Codex**, **OpenCode**, or any custom CLI adapter) with real structured streaming (`stream-json` / JSONL) and native ConPTY/PTY execution.
- **Worktree-First Split Panes (`Workspace`)**: Switch instantly across repositories and isolated Git worktrees (`Ctrl+J`), split panes right (`Ctrl+D`) or down (`Ctrl+Shift+D`), apply 1-click **Split Layout Presets** (*Agent + Live Preview*, *Editor + Terminal*, *2×2 Terminal Grid*), **drag & drop tabs between panes**, maximize/restore the active pane (`Ctrl+Shift+Z`), cycle tabs (`Ctrl+Tab`), rename terminal tabs inline, and persist open file/diff/preview tabs across restarts.
- **Quick Open (`Ctrl+P`) & Auto-Detected Project Scripts**: Fuzzy-open any file across the active workspace or worktree via Rust-indexed paths, and run auto-detected `package.json` (`pnpm`/`yarn`/`bun`/`npm`) or `Cargo.toml` (`cargo check`, `cargo test`, `cargo clippy`) scripts in 1 click.
- **Expandable File Explorer with Confined CRUD**: Inline collapsible tree with color-coded developer file & folder icons, live Git status indicators (`M`/`U`/`D`), and path-confined create file, create folder, rename, and delete actions with confirmation guards.
- **Full Built-In Git Flow**: Branch switcher & branch creation, stage/unstage, discard (guarded), commit (`Ctrl+Enter`), stash/pop, fetch, pull (`--ff-only`), push (with protected-branch guardrails), 1-click browser PR/MR creation (GitHub, GitLab, Bitbucket), and clickable **Recent Commits** that open full side-by-side Monaco commit diffs.
- **SQLite Prompt Library & Broadcast**: Persist reusable engineering prompts in local SQLite, dispatch them in 1 click to the active agent terminal, broadcast to all running terminals simultaneously, or insert them directly into DAG tasks.
- **Themes, Typography & JSON Backup Portability**: Switch live between **Obsidian**, **Midnight**, and **High Contrast** themes, tune terminal & Monaco editor font sizes (`10–22 px`), search inside terminal output (`Ctrl+F`), restart shells in-place, and export/import settings, custom agent profiles, and prompt templates as a single portable JSON bundle.
- **Live Preview Browser & Auto-Detecting Port Scanner**: Automatically detects active local dev servers (`localhost:*`), polls standby ports every `2.5s`, previews in Desktop / Tablet / Mobile frames, and opens in the OS browser on demand.
- **Inline Diff Annotations → Send to Agent**: Click any line in a Monaco diff to attach structured review feedback and inject the entire review directly into a running agent terminal.
- **Automatic Worktree Setup (`.nexus.json`)**: Automatically copies gitignored files (such as `.env`, `.env.local`) with strict path confinement and runs post-create setup commands inside a visible `Setup` terminal tab.
- **Visual DAG Orchestration Studio (`DAG`)**: Compose multi-agent task graphs with cycle detection, provider-specific agent badges, live streaming output snippets inside running nodes, 1-click **Clone Mission**, workflow templates (*Feature + Tests → Review*, *Investigate → Fix → Verify*, *Security + Performance Audit*), concurrency controls, and crash recovery.
- **Local-First Security & Persistence**: SQLite in WAL mode, automatic secret redaction in logs/events, explicit confirmation dialogs on destructive actions, minimal Tauri v2 capabilities, OS process-tree cleanup, and zero external telemetry.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Open Command Palette |
| `Ctrl+P` | Quick Open file in active workspace/worktree |
| `Ctrl+J` | Jump to a Git worktree |
| `Ctrl+1` / `Ctrl+2` | Switch between Workspace and DAG Studio |
| `Ctrl+D` / `Ctrl+Shift+D` | Split terminal right / down |
| `Ctrl+Shift+Z` | Maximize / restore active split pane |
| `Ctrl+Tab` / `Ctrl+W` | Cycle tabs / close active tab (guards unsaved files) |
| `Ctrl+Shift+N` | Create new isolated Git worktree |
| `Ctrl+Shift+F` | Search text across workspace/worktree |
| `Ctrl+F` | Find inside active terminal output |
| `Ctrl+S` | Save open file or settings |
| `Ctrl+B` / `Ctrl+I` / `` Ctrl+` `` | Toggle left sidebar / right panel / bottom dock |
| `?` | Show full keyboard shortcuts dialog |

## Prerequisites

- **Rust** `1.80+` with `cargo`
- **Node.js** `20+` and `npm`
- **Git** `2.38+` (for `git worktree` and `git merge-tree --write-tree`)
- **Platform Tauri 2 build dependencies** (Windows: MSVC Build Tools + WebView2; macOS: Xcode Command Line Tools; Linux: `webkit2gtk` & GTK dev libs)
- At least one installed coding agent CLI (`agy`, `claude`, `codex`, `opencode`, or a custom CLI configured in **Agents**).

## Quick Start

```bash
# 1. Install frontend dependencies
npm install

# 2. Run Rust core unit & integration tests
cargo test --workspace

# 3. Launch NEXUS in development mode
npm run tauri:dev

# 4. Build standalone release executable & Windows installer
npm run tauri:build
```

## Verification Scripts

```bash
cargo test --workspace
npm run typecheck
npm run lint
npm run test
npm run build
```

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, crate boundaries, and event-driven IPC architecture
- [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md) — Product architecture and milestone roadmap
- [AGENT_ADAPTERS.md](./AGENT_ADAPTERS.md) — Unified `AgentAdapter` contract and provider protocol integrations
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — SQLite WAL schema, indexes, and migrations
- [SECURITY.md](./SECURITY.md) — Threat model, approval engine, secret redaction, and Git guardrails
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Development workflow, coding standards, and testing expectations
