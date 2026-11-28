# NEXUS Desktop ADE v0.3.0

## New
- **Best of N.** Write a task once, pick two or more agents, and NEXUS runs it on all of them in parallel, each in its own worktree. A comparison view shows each agent's files changed, time, tool calls and cost, with "Use this one" to merge the result you prefer.
- **Mission budgets.** Set a dollar limit per mission in Orchestration. When the cost reported by its agents reaches the limit, the mission stops and you're told why.
- **Tasks from GitHub issues.** Paste an issue link (or `owner/repo#123`) in New task or Best of N to fill in the title and prompt. Public repositories only for now.
- **Automatic updates.** NEXUS checks for new versions at launch and installs them with one click ("Restart to update"). Updates are signed; unsigned packages are rejected. Also available as "Check for updates" in the command palette.
- **macOS and Linux builds** alongside Windows, produced by CI for every release.
- **Send feedback** from the sidebar or the command palette opens a pre-filled GitHub issue with your version and OS.

## Improved
- Black-and-white look shared with the website: Inter for text, greys for state, red only for errors. Terminal colours are unchanged.
- Cleaner start screen: the duplicated "Workflows" cards are gone, and pending approvals show once instead of twice.
- About 24% less code loaded at startup: views load the first time you open them.
- Form labels are announced correctly by screen readers, including groups of options.

## Fixed
- **Security:** opening links on Windows no longer goes through `cmd.exe`. A URL containing `&` (for example a crafted git remote used for pull request links) could run commands.

## Notes
- Installers aren't code-signed yet. Windows: SmartScreen → More info → Run anyway. macOS: right-click NEXUS → Open the first time.
- Automatic updates start with this version; v0.2.0 users need to download 0.3.0 once.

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
