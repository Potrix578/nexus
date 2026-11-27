# NEXUS Desktop ADE v0.2.0

A local-first desktop **Agent Development Environment (ADE)** built with **Rust**, **Tauri 2**, **SQLite WAL**, and **React 19 + TypeScript**.

## Highlights in v0.2.0

### Split Layout Presets & Tab Drag-and-Drop
- **1-Click Split Presets** directly from the pane toolbar and Command Palette (`Ctrl+K`):
  - **Agent + Live Preview** (`1×2`)
  - **Editor + Terminal** (`1×2`)
  - **2×2 Terminal Grid** (`4 panes`)
- **Drag & Drop Tabs Between Split Panes** with live cyan drop-target highlights and automatic empty-pane collapsing.

### Themes & Portable JSON Backups
- Three precision themes with live preview in **Settings → Appearance & Typography**:
  - **Obsidian** (signature graphite-obsidian monochrome)
  - **Midnight** (deep sapphire-slate with cool borders)
  - **High Contrast** (pure OLED black with WCAG AAA borders)
- **Export / Import JSON Backup** (`export_nexus_backup` / `import_nexus_backup`): migrate settings, custom agent profiles, and Prompt Library templates across machines in 1 click.

### Visual DAG Studio v2
- **Provider-specific icons** inside every DAG task node (`Antigravity CLI`, `Claude Code`, `Codex`, `OpenCode`, `Generic CLI`).
- **Live streaming snippets** displayed directly inside active running task nodes.
- **1-Click Clone Mission** (`clone_mission`) duplicating all tasks, canvas coordinates, prompts, and dependency edges as a fresh draft mission.

### Developer Workbench & Git Suite
- **Obsidian Precision Iconography**: Bespoke architectural NEXUS mark, color-coded file/folder/agent icons, and unified `1.75px` stroke geometry.
- **Quick Open (`Ctrl+P`)** + auto-detected `package.json` and `Cargo.toml` project scripts.
- **Confined File CRUD** (create file/folder, rename, guarded delete) inside an expandable file tree.
- **Complete Git Flow**: Branch switcher & creator, Stash push/pop, Stage/Unstage/Discard, Commit, Fetch/Pull/Push, 1-click PR/MR, and clickable **Recent Commits** side-by-side Monaco diffs.
- **SQLite Prompt Library** with single-terminal send, multi-terminal broadcast, and DAG task insert.
- **Terminal Search (`Ctrl+F`)**, Clear, In-Place Restart, Pane Maximize (`Ctrl+Shift+Z`), and `Ctrl+Tab` cycling.

## Verification
- `cargo test --workspace` — **28/28 passed** (+ live repository E2E smoke test)
- `npm run typecheck` — **0 errors**
- `npm run lint` (`--max-warnings=0`) — **0 warnings, 0 errors**
- `npm run test` — **13/13 Vitest tests passed**

## Windows Installer
Download `NEXUS_0.2.0_x64-setup.exe` below and run to install or seamlessly upgrade an existing NEXUS installation.
