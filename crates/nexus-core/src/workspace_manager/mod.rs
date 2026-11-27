use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::error::{NexusError, NexusResult};
use crate::git_manager::GitManager;
use crate::models::{
    GitRepoStatus, ProjectScript, Workspace, WorkspaceFileEntry, WorkspacePermissionPolicy,
    WorkspaceSearchMatch, WorktreeSetupConfig, WorktreeSetupReport,
};
use crate::persistence::Database;

const NEXUS_REPO_CONFIG_FILE: &str = ".nexus.json";

const MAX_READ_FILE_BYTES: u64 = 1_048_576; // 1 MiB
const MAX_WRITE_FILE_BYTES: usize = 2 * 1_048_576; // 2 MiB
const MAX_SEARCH_FILE_BYTES: u64 = 512 * 1024; // 512 KiB
const SKIPPED_SEARCH_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".turbo",
    ".cache",
    "vendor",
];

pub struct WorkspaceManager {
    db: Database,
    git: Arc<GitManager>,
}

impl WorkspaceManager {
    pub fn new(db: Database, git: Arc<GitManager>) -> Self {
        Self { db, git }
    }

    pub async fn add_workspace(&self, raw_path: &str, name_override: Option<&str>) -> NexusResult<Workspace> {
        let trimmed = raw_path.trim();
        if trimmed.is_empty() {
            return Err(NexusError::Validation("workspace path cannot be empty".to_string()));
        }

        let path = PathBuf::from(trimmed);
        if !path.exists() || !path.is_dir() {
            return Err(NexusError::Validation(format!(
                "path does not exist or is not a directory: {}",
                path.display()
            )));
        }

        let canonical = normalize_path(&path)?;
        if let Some(existing) = self.db.find_workspace_by_path(&canonical)? {
            return Ok(existing);
        }

        let git_status = self.git.inspect_repository(&path).await?;
        let name = name_override
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| {
                path.file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("workspace")
                    .to_string()
            });

        let now = Utc::now();
        let workspace = Workspace {
            id: Uuid::new_v4().to_string(),
            name,
            root_path: canonical,
            default_branch: git_status.default_branch.or(git_status.current_branch),
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        };

        self.db.insert_workspace(&workspace)?;
        Ok(workspace)
    }

    pub fn list_workspaces(&self) -> NexusResult<Vec<Workspace>> {
        self.db.list_workspaces()
    }

    pub fn get_workspace(&self, id: &str) -> NexusResult<Workspace> {
        self.db.get_workspace(id)
    }

    pub fn remove_workspace(&self, id: &str) -> NexusResult<()> {
        self.db.delete_workspace(id)
    }

    pub fn update_policy(
        &self,
        id: &str,
        policy: WorkspacePermissionPolicy,
    ) -> NexusResult<Workspace> {
        self.db.update_workspace_policy(id, &policy)
    }

    pub async fn inspect_git(&self, workspace_id: &str) -> NexusResult<GitRepoStatus> {
        let ws = self.db.get_workspace(workspace_id)?;
        self.git.inspect_repository(Path::new(&ws.root_path)).await
    }

    fn resolve_root(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<PathBuf> {
        let ws = self.db.get_workspace(workspace_id)?;
        if let Some(wt_id) = worktree_id.filter(|s| !s.trim().is_empty()) {
            let wt = self.db.get_worktree(wt_id)?;
            if wt.workspace_id != ws.id {
                return Err(NexusError::PermissionDenied(
                    "worktree does not belong to the requested workspace".to_string(),
                ));
            }
            return Ok(PathBuf::from(wt.path));
        }
        Ok(PathBuf::from(ws.root_path))
    }

    pub fn list_files(
        &self,
        workspace_id: &str,
        relative_dir: Option<&str>,
        worktree_id: Option<&str>,
    ) -> NexusResult<Vec<WorkspaceFileEntry>> {
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let target = match relative_dir {
            Some(rel) if !rel.trim().is_empty() => resolve_confined(&root, rel)?,
            _ => root.clone(),
        };

        let mut entries = Vec::new();
        for entry in std::fs::read_dir(&target)? {
            let entry = entry?;
            let file_name = entry.file_name().to_string_lossy().to_string();
            if file_name == ".git" || file_name == "node_modules" || file_name == "target" {
                continue;
            }
            let meta = entry.metadata()?;
            let full = entry.path();
            let rel = full
                .strip_prefix(&root)
                .unwrap_or(&full)
                .to_string_lossy()
                .replace('\\', "/");
            entries.push(WorkspaceFileEntry {
                path: rel,
                name: file_name,
                is_dir: meta.is_dir(),
                size_bytes: if meta.is_file() { meta.len() } else { 0 },
            });
        }
        entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.cmp(&b.name)));
        Ok(entries)
    }

    pub fn read_file_content(
        &self,
        workspace_id: &str,
        relative_path: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let target = resolve_confined(&root, relative_path)?;
        let meta = std::fs::metadata(&target)?;
        if !meta.is_file() {
            return Err(NexusError::Validation("target is not a regular file".to_string()));
        }
        if meta.len() > MAX_READ_FILE_BYTES {
            return Err(NexusError::Validation(format!(
                "file exceeds {} KiB editor limit",
                MAX_READ_FILE_BYTES / 1024
            )));
        }
        let bytes = std::fs::read(&target)?;
        String::from_utf8(bytes)
            .map_err(|_| NexusError::Validation("binary files cannot be opened in text editor".to_string()))
    }

    pub fn write_file_content(
        &self,
        workspace_id: &str,
        relative_path: &str,
        content: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<()> {
        if content.len() > MAX_WRITE_FILE_BYTES {
            return Err(NexusError::Validation(format!(
                "file exceeds {} KiB save limit",
                MAX_WRITE_FILE_BYTES / 1024
            )));
        }
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let target = resolve_confined(&root, relative_path)?;
        let meta = std::fs::metadata(&target)?;
        if !meta.is_file() {
            return Err(NexusError::Validation(
                "target is not a regular file".to_string(),
            ));
        }
        std::fs::write(&target, content.as_bytes())?;
        Ok(())
    }

    pub fn create_file(
        &self,
        workspace_id: &str,
        relative_path: &str,
        content: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let cleaned = normalize_safe_workspace_rel(relative_path)?;
        if content.len() > MAX_WRITE_FILE_BYTES {
            return Err(NexusError::Validation(format!(
                "file exceeds {} KiB limit",
                MAX_WRITE_FILE_BYTES / 1024
            )));
        }
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let target = root_canon.join(&cleaned);
        if target.exists() {
            return Err(NexusError::Conflict(format!(
                "path already exists: {cleaned}"
            )));
        }
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
            let parent_canon = std::fs::canonicalize(parent)?;
            if !parent_canon.starts_with(&root_canon) {
                return Err(NexusError::PermissionDenied(
                    "path escapes registered workspace boundary".to_string(),
                ));
            }
        }
        std::fs::write(&target, content.as_bytes())?;
        Ok(cleaned)
    }

    pub fn create_directory(
        &self,
        workspace_id: &str,
        relative_path: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let cleaned = normalize_safe_workspace_rel(relative_path)?;
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let target = root_canon.join(&cleaned);
        if target.exists() {
            return Err(NexusError::Conflict(format!(
                "path already exists: {cleaned}"
            )));
        }
        std::fs::create_dir_all(&target)?;
        let target_canon = std::fs::canonicalize(&target)?;
        if !target_canon.starts_with(&root_canon) {
            return Err(NexusError::PermissionDenied(
                "path escapes registered workspace boundary".to_string(),
            ));
        }
        Ok(cleaned)
    }

    pub fn rename_path(
        &self,
        workspace_id: &str,
        from_relative: &str,
        to_relative: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<String> {
        let _ = normalize_safe_workspace_rel(from_relative)?;
        let cleaned_to = normalize_safe_workspace_rel(to_relative)?;
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let src = resolve_confined(&root_canon, from_relative)?;
        if src == root_canon {
            return Err(NexusError::PermissionDenied(
                "cannot rename workspace root directory".to_string(),
            ));
        }
        let dst = root_canon.join(&cleaned_to);
        if dst.exists() {
            return Err(NexusError::Conflict(format!(
                "target path already exists: {cleaned_to}"
            )));
        }
        if let Some(parent) = dst.parent() {
            std::fs::create_dir_all(parent)?;
            let parent_canon = std::fs::canonicalize(parent)?;
            if !parent_canon.starts_with(&root_canon) {
                return Err(NexusError::PermissionDenied(
                    "target escapes registered workspace boundary".to_string(),
                ));
            }
        }
        std::fs::rename(&src, &dst)?;
        Ok(cleaned_to)
    }

    pub fn delete_path(
        &self,
        workspace_id: &str,
        relative_path: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<()> {
        let _ = normalize_safe_workspace_rel(relative_path)?;
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let target = resolve_confined(&root_canon, relative_path)?;
        if target == root_canon {
            return Err(NexusError::PermissionDenied(
                "cannot delete workspace root directory".to_string(),
            ));
        }
        if target.is_dir() {
            std::fs::remove_dir_all(&target)?;
        } else {
            std::fs::remove_file(&target)?;
        }
        Ok(())
    }

    pub fn search_files(
        &self,
        workspace_id: &str,
        query: &str,
        case_sensitive: bool,
        worktree_id: Option<&str>,
        limit: usize,
    ) -> NexusResult<Vec<WorkspaceSearchMatch>> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let cap = limit.clamp(1, 500);
        let needle = if case_sensitive {
            trimmed.to_string()
        } else {
            trimmed.to_lowercase()
        };

        let mut results = Vec::new();
        let mut stack = vec![root_canon.clone()];

        while let Some(dir) = stack.pop() {
            if results.len() >= cap {
                break;
            }
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            let mut dirs = Vec::new();
            let mut files = Vec::new();
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_symlink() {
                    continue;
                }
                if ft.is_dir() {
                    if !SKIPPED_SEARCH_DIRS.contains(&name.as_str()) {
                        dirs.push(entry.path());
                    }
                } else if ft.is_file() {
                    files.push(entry.path());
                }
            }
            dirs.sort();
            files.sort();
            for d in dirs.into_iter().rev() {
                stack.push(d);
            }

            for file_path in files {
                if results.len() >= cap {
                    break;
                }
                let Ok(meta) = std::fs::metadata(&file_path) else {
                    continue;
                };
                if meta.len() == 0 || meta.len() > MAX_SEARCH_FILE_BYTES {
                    continue;
                }
                let Ok(bytes) = std::fs::read(&file_path) else {
                    continue;
                };
                // Quick binary detection in the first 4 KiB
                let probe = &bytes[..bytes.len().min(4096)];
                if probe.contains(&0) {
                    continue;
                }
                let Ok(text) = std::str::from_utf8(&bytes) else {
                    continue;
                };

                let rel = file_path
                    .strip_prefix(&root_canon)
                    .unwrap_or(&file_path)
                    .to_string_lossy()
                    .replace('\\', "/");

                for (idx, line) in text.lines().enumerate() {
                    let col_opt = if case_sensitive {
                        line.find(&needle)
                    } else {
                        line.to_lowercase().find(&needle)
                    };
                    if let Some(byte_col) = col_opt {
                        let preview = truncate_utf8(line.trim(), 220);
                        results.push(WorkspaceSearchMatch {
                            path: rel.clone(),
                            line_number: idx + 1,
                            column: byte_col + 1,
                            line_text: preview,
                        });
                        if results.len() >= cap {
                            break;
                        }
                    }
                }
            }
        }

        Ok(results)
    }

    pub fn list_all_file_paths(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        limit: usize,
    ) -> NexusResult<Vec<String>> {
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let root_canon = std::fs::canonicalize(&root)?;
        let cap = limit.clamp(1, 5000);
        let mut out = Vec::new();
        let mut stack = vec![root_canon.clone()];

        while let Some(dir) = stack.pop() {
            if out.len() >= cap {
                break;
            }
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            let mut dirs = Vec::new();
            let mut files = Vec::new();
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_symlink() {
                    continue;
                }
                if ft.is_dir() {
                    if !SKIPPED_SEARCH_DIRS.contains(&name.as_str()) {
                        dirs.push(entry.path());
                    }
                } else if ft.is_file() {
                    files.push(entry.path());
                }
            }
            dirs.sort();
            files.sort();
            for d in dirs.into_iter().rev() {
                stack.push(d);
            }
            for f in files {
                if out.len() >= cap {
                    break;
                }
                let rel = f
                    .strip_prefix(&root_canon)
                    .unwrap_or(&f)
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push(rel);
            }
        }
        Ok(out)
    }

    pub fn detect_project_scripts(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<Vec<ProjectScript>> {
        let root = self.resolve_root(workspace_id, worktree_id)?;
        let mut scripts = Vec::new();

        // 1. Node / JS / TS package.json scripts
        let pkg_path = root.join("package.json");
        if pkg_path.is_file() {
            if let Ok(raw) = std::fs::read_to_string(&pkg_path) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let runner = if root.join("pnpm-lock.yaml").exists() {
                        "pnpm"
                    } else if root.join("yarn.lock").exists() {
                        "yarn"
                    } else if root.join("bun.lockb").exists() || root.join("bun.lock").exists() {
                        "bun run"
                    } else {
                        "npm run"
                    };
                    if let Some(map) = json.get("scripts").and_then(|v| v.as_object()) {
                        let preferred = [
                            "dev", "start", "build", "test", "lint", "typecheck", "format",
                        ];
                        let mut keys: Vec<&String> = map.keys().collect();
                        keys.sort_by_key(|k| {
                            preferred
                                .iter()
                                .position(|p| p == &k.as_str())
                                .unwrap_or(preferred.len())
                        });
                        for key in keys.into_iter().take(12) {
                            if map.get(key).and_then(|v| v.as_str()).is_some() {
                                scripts.push(ProjectScript {
                                    name: key.clone(),
                                    command: format!("{runner} {key}"),
                                    source: "package.json".to_string(),
                                });
                            }
                        }
                    }
                }
            }
        }

        // 2. Rust Cargo.toml quick tasks
        let cargo_path = root.join("Cargo.toml");
        if cargo_path.is_file() {
            for (name, cmd) in [
                ("cargo check", "cargo check --workspace"),
                ("cargo test", "cargo test --workspace"),
                ("cargo clippy", "cargo clippy --workspace"),
            ] {
                scripts.push(ProjectScript {
                    name: name.to_string(),
                    command: cmd.to_string(),
                    source: "Cargo.toml".to_string(),
                });
            }
        }

        Ok(scripts)
    }

    pub fn resolve_context_path(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
    ) -> NexusResult<PathBuf> {
        self.resolve_root(workspace_id, worktree_id)
    }

    pub fn load_worktree_setup_config(&self, workspace_id: &str) -> NexusResult<WorktreeSetupConfig> {
        let ws = self.db.get_workspace(workspace_id)?;
        let cfg_path = PathBuf::from(&ws.root_path).join(NEXUS_REPO_CONFIG_FILE);
        if !cfg_path.exists() {
            return Ok(WorktreeSetupConfig::default());
        }
        let raw = std::fs::read_to_string(&cfg_path)?;
        let parsed: WorktreeSetupConfig = serde_json::from_str(&raw).map_err(|e| {
            NexusError::Validation(format!("invalid {NEXUS_REPO_CONFIG_FILE}: {e}"))
        })?;
        Ok(parsed)
    }

    pub fn save_worktree_setup_config(
        &self,
        workspace_id: &str,
        config: &WorktreeSetupConfig,
    ) -> NexusResult<WorktreeSetupConfig> {
        let ws = self.db.get_workspace(workspace_id)?;
        let cleaned = WorktreeSetupConfig {
            copy_files: config
                .copy_files
                .iter()
                .map(|s| s.trim().replace('\\', "/"))
                .filter(|s| !s.is_empty())
                .collect(),
            setup_commands: config
                .setup_commands
                .iter()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
        };

        for rel in &cleaned.copy_files {
            validate_safe_relative_path(rel)?;
        }

        let cfg_path = PathBuf::from(&ws.root_path).join(NEXUS_REPO_CONFIG_FILE);
        let serialized = serde_json::to_string_pretty(&cleaned)?;
        std::fs::write(&cfg_path, format!("{serialized}\n"))?;
        Ok(cleaned)
    }

    pub fn apply_worktree_setup_files(
        &self,
        workspace_id: &str,
        worktree_path: &Path,
    ) -> NexusResult<WorktreeSetupReport> {
        let ws = self.db.get_workspace(workspace_id)?;
        let cfg = self.load_worktree_setup_config(workspace_id).unwrap_or_default();
        let repo_root = std::fs::canonicalize(&ws.root_path)?;
        let wt_root = std::fs::canonicalize(worktree_path)?;

        let mut copied_files = Vec::new();
        let mut missing_files = Vec::new();

        for rel in &cfg.copy_files {
            if validate_safe_relative_path(rel).is_err() {
                continue;
            }
            let src_candidate = repo_root.join(rel);
            if !src_candidate.exists() {
                missing_files.push(rel.clone());
                continue;
            }
            let Ok(src_canon) = std::fs::canonicalize(&src_candidate) else {
                missing_files.push(rel.clone());
                continue;
            };
            if !src_canon.starts_with(&repo_root) || !src_canon.is_file() {
                continue;
            }
            let dst = wt_root.join(rel);
            if let Some(parent) = dst.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::copy(&src_canon, &dst)?;
            copied_files.push(rel.clone());
        }

        Ok(WorktreeSetupReport {
            copied_files,
            missing_files,
            setup_commands: cfg.setup_commands,
        })
    }

    pub fn open_externally(
        &self,
        workspace_id: &str,
        worktree_id: Option<&str>,
        target_app: &str,
    ) -> NexusResult<()> {
        let dir = self.resolve_root(workspace_id, worktree_id)?;
        if !dir.exists() {
            return Err(NexusError::NotFound(format!(
                "directory does not exist: {}",
                dir.display()
            )));
        }

        match target_app {
            "explorer" => {
                #[cfg(windows)]
                {
                    std::process::Command::new("explorer.exe")
                        .arg(&dir)
                        .spawn()
                        .map_err(|e| NexusError::Process(format!("failed to open Explorer: {e}")))?;
                }
                #[cfg(target_os = "macos")]
                {
                    std::process::Command::new("open")
                        .arg(&dir)
                        .spawn()
                        .map_err(|e| NexusError::Process(format!("failed to open Finder: {e}")))?;
                }
                #[cfg(all(unix, not(target_os = "macos")))]
                {
                    std::process::Command::new("xdg-open")
                        .arg(&dir)
                        .spawn()
                        .map_err(|e| NexusError::Process(format!("failed to open file manager: {e}")))?;
                }
                Ok(())
            }
            "vscode" | "cursor" => {
                let candidates: &[&str] = if target_app == "cursor" {
                    #[cfg(windows)]
                    {
                        &["cursor.cmd", "cursor.exe", "cursor"]
                    }
                    #[cfg(not(windows))]
                    {
                        &["cursor"]
                    }
                } else {
                    #[cfg(windows)]
                    {
                        &["code.cmd", "code.exe", "code"]
                    }
                    #[cfg(not(windows))]
                    {
                        &["code"]
                    }
                };

                let found = candidates.iter().find_map(|bin| which::which(bin).ok());
                let exe = found.ok_or_else(|| {
                    NexusError::NotFound(format!(
                        "{} CLI was not found on PATH",
                        if target_app == "cursor" { "Cursor" } else { "VS Code" }
                    ))
                })?;

                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                    let lower = exe.to_string_lossy().to_ascii_lowercase();
                    if lower.ends_with(".cmd") || lower.ends_with(".bat") {
                        std::process::Command::new("cmd.exe")
                            .args(["/C", &exe.to_string_lossy(), &dir.to_string_lossy()])
                            .creation_flags(CREATE_NO_WINDOW)
                            .spawn()
                            .map_err(|e| NexusError::Process(format!("failed to launch {target_app}: {e}")))?;
                    } else {
                        std::process::Command::new(&exe)
                            .arg(&dir)
                            .creation_flags(CREATE_NO_WINDOW)
                            .spawn()
                            .map_err(|e| NexusError::Process(format!("failed to launch {target_app}: {e}")))?;
                    }
                }
                #[cfg(not(windows))]
                {
                    std::process::Command::new(&exe)
                        .arg(&dir)
                        .spawn()
                        .map_err(|e| NexusError::Process(format!("failed to launch {target_app}: {e}")))?;
                }
                Ok(())
            }
            other => Err(NexusError::Validation(format!(
                "unsupported external target '{other}'"
            ))),
        }
    }
}

fn validate_safe_relative_path(rel: &str) -> NexusResult<()> {
    let p = Path::new(rel);
    if p.is_absolute() {
        return Err(NexusError::PermissionDenied(format!(
            "copy_files entry '{rel}' must be a relative path"
        )));
    }
    for comp in p.components() {
        if matches!(
            comp,
            std::path::Component::ParentDir
                | std::path::Component::RootDir
                | std::path::Component::Prefix(_)
        ) {
            return Err(NexusError::PermissionDenied(format!(
                "copy_files entry '{rel}' cannot traverse outside repository root"
            )));
        }
    }
    Ok(())
}

fn normalize_safe_workspace_rel(raw: &str) -> NexusResult<String> {
    let cleaned = raw.trim().replace('\\', "/");
    let cleaned = cleaned.trim_start_matches("./").trim_matches('/');
    if cleaned.is_empty() {
        return Err(NexusError::Validation("path cannot be empty".to_string()));
    }
    validate_safe_relative_path(cleaned)?;
    for segment in cleaned.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err(NexusError::Validation(format!(
                "invalid path segment in '{cleaned}'"
            )));
        }
        if segment.eq_ignore_ascii_case(".git") {
            return Err(NexusError::PermissionDenied(
                "direct modification of .git metadata is blocked".to_string(),
            ));
        }
    }
    Ok(cleaned.to_string())
}

fn truncate_utf8(s: &str, max_bytes: usize) -> String {
    if s.len() <= max_bytes {
        return s.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &s[..end])
}

fn normalize_path(path: &Path) -> NexusResult<String> {
    let canonical = std::fs::canonicalize(path)?;
    let s = canonical.to_string_lossy().to_string();
    // Strip Windows extended-length prefix `\\?\` for clean display & git compatibility
    #[cfg(windows)]
    {
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            return Ok(stripped.to_string());
        }
    }
    Ok(s)
}

fn resolve_confined(root: &Path, relative: &str) -> NexusResult<PathBuf> {
    let root_canon = std::fs::canonicalize(root)?;
    let joined = root_canon.join(relative);
    let target_canon = std::fs::canonicalize(&joined)?;
    if !target_canon.starts_with(&root_canon) {
        return Err(NexusError::PermissionDenied(
            "path escapes registered workspace boundary".to_string(),
        ));
    }
    Ok(target_canon)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event_engine::EventBus;
    use crate::permission_engine::SecretRedactor;
    use tempfile::tempdir;

    #[test]
    fn write_and_search_files_confined_to_workspace() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("proj");
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::write(root.join("src/app.ts"), "export const greeting = 'hello nexus';\n").unwrap();

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-search".into(),
            name: "proj".into(),
            root_path: root.to_string_lossy().to_string(),
            default_branch: None,
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = Arc::new(GitManager::new(db.clone(), events));
        let mgr = WorkspaceManager::new(db, git);

        mgr.write_file_content(
            "ws-search",
            "src/app.ts",
            "export const greeting = 'hello updated';\n",
            None,
        )
        .unwrap();
        let read_back = mgr.read_file_content("ws-search", "src/app.ts", None).unwrap();
        assert!(read_back.contains("hello updated"));

        let matches = mgr
            .search_files("ws-search", "UPDATED", false, None, 50)
            .unwrap();
        assert_eq!(matches.len(), 1);
        assert_eq!(matches[0].path, "src/app.ts");
        assert_eq!(matches[0].line_number, 1);

        // Path traversal must be rejected
        assert!(mgr.write_file_content("ws-search", "../outside.txt", "bad", None).is_err());
    }

    #[test]
    fn worktree_setup_config_copies_env_and_blocks_traversal() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("repo");
        let wt_dir = tmp.path().join("wt");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&wt_dir).unwrap();
        std::fs::write(root.join(".env.local"), "PORT=5173\n").unwrap();

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-setup".into(),
            name: "repo".into(),
            root_path: root.to_string_lossy().to_string(),
            default_branch: None,
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = Arc::new(GitManager::new(db.clone(), events));
        let mgr = WorkspaceManager::new(db, git);

        // Traversal attempt in copy_files must fail
        let bad = WorktreeSetupConfig {
            copy_files: vec!["../secret.env".into()],
            setup_commands: vec![],
        };
        assert!(mgr.save_worktree_setup_config("ws-setup", &bad).is_err());

        // Valid config saves to .nexus.json and copies present files
        let good = WorktreeSetupConfig {
            copy_files: vec![".env.local".into(), ".env.missing".into()],
            setup_commands: vec!["npm install".into()],
        };
        mgr.save_worktree_setup_config("ws-setup", &good).unwrap();
        let loaded = mgr.load_worktree_setup_config("ws-setup").unwrap();
        assert_eq!(loaded.copy_files.len(), 2);
        assert_eq!(loaded.setup_commands, vec!["npm install"]);

        let report = mgr.apply_worktree_setup_files("ws-setup", &wt_dir).unwrap();
        assert_eq!(report.copied_files, vec![".env.local"]);
        assert_eq!(report.missing_files, vec![".env.missing"]);
        assert_eq!(
            std::fs::read_to_string(wt_dir.join(".env.local")).unwrap(),
            "PORT=5173\n"
        );
    }

    #[test]
    fn lists_file_index_and_detects_package_and_cargo_scripts() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("app");
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        std::fs::write(root.join("src/main.tsx"), "export {};").unwrap();
        std::fs::write(root.join("node_modules/pkg/index.js"), "").unwrap();
        std::fs::write(
            root.join("package.json"),
            r#"{"scripts":{"test":"vitest","dev":"vite","build":"tsc && vite build"}}"#,
        )
        .unwrap();
        std::fs::write(root.join("Cargo.toml"), "[workspace]\n").unwrap();

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-idx".into(),
            name: "app".into(),
            root_path: root.to_string_lossy().to_string(),
            default_branch: None,
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = Arc::new(GitManager::new(db.clone(), events));
        let mgr = WorkspaceManager::new(db, git);

        let paths = mgr.list_all_file_paths("ws-idx", None, 200).unwrap();
        assert!(paths.iter().any(|p| p == "src/main.tsx"));
        assert!(!paths.iter().any(|p| p.contains("node_modules")));

        let scripts = mgr.detect_project_scripts("ws-idx", None).unwrap();
        assert_eq!(scripts[0].name, "dev");
        assert_eq!(scripts[0].command, "npm run dev");
        assert!(scripts.iter().any(|s| s.source == "Cargo.toml" && s.name == "cargo test"));
    }

    #[test]
    fn creates_renames_and_deletes_files_and_folders_confined() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("crud-repo");
        std::fs::create_dir_all(&root).unwrap();

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-crud".into(),
            name: "crud-repo".into(),
            root_path: root.to_string_lossy().to_string(),
            default_branch: None,
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = Arc::new(GitManager::new(db.clone(), events));
        let mgr = WorkspaceManager::new(db, git);

        mgr.create_directory("ws-crud", "src/utils", None).unwrap();
        assert!(root.join("src/utils").is_dir());

        mgr.create_file("ws-crud", "src/utils/math.ts", "export const one = 1;\n", None)
            .unwrap();
        assert_eq!(
            mgr.read_file_content("ws-crud", "src/utils/math.ts", None).unwrap(),
            "export const one = 1;\n"
        );

        mgr.rename_path("ws-crud", "src/utils/math.ts", "src/utils/calc.ts", None)
            .unwrap();
        assert!(!root.join("src/utils/math.ts").exists());
        assert!(root.join("src/utils/calc.ts").is_file());

        // Block traversal and .git tampering
        assert!(mgr.create_file("ws-crud", "../escape.txt", "", None).is_err());
        assert!(mgr.create_file("ws-crud", ".git/config", "", None).is_err());
        assert!(mgr.delete_path("ws-crud", ".git", None).is_err());

        mgr.delete_path("ws-crud", "src/utils", None).unwrap();
        assert!(!root.join("src/utils").exists());
    }
}
