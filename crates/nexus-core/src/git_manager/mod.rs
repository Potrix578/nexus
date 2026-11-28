use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::Utc;
use tokio::process::Command;
use uuid::Uuid;

use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, NexusEvent};
use crate::models::{
    GitBranchInfo, GitCommitSummary, GitContextFileEntry, GitContextStatus, GitInstallationInfo,
    GitRepoStatus, GitStashEntry, WorktreeDiffReport, WorktreeFileDiff, WorktreeRecord,
    WorktreeStatus,
};
use crate::persistence::Database;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_DIFF_FILE_BYTES: u64 = 1_048_576; // 1 MiB safety limit for Monaco diff payload

pub struct GitManager {
    db: Database,
    events: Arc<EventBus>,
}

impl GitManager {
    pub fn new(db: Database, events: Arc<EventBus>) -> Self {
        Self { db, events }
    }

    fn git_cmd() -> Command {
        let mut cmd = Command::new("git");
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        cmd.env("GCM_INTERACTIVE", "never");
        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        cmd
    }

    async fn run_git(&self, cwd: &Path, args: &[&str]) -> NexusResult<(i32, String, String)> {
        let output = Self::git_cmd()
            .current_dir(cwd)
            .args(args)
            .output()
            .await
            .map_err(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    NexusError::GitUnavailable("git executable not found on PATH".to_string())
                } else {
                    NexusError::GitFailed(format!("failed to invoke git: {e}"))
                }
            })?;

        let code = output.status.code().unwrap_or(-1);
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        Ok((code, stdout, stderr))
    }

    pub async fn detect_git(&self) -> GitInstallationInfo {
        let exe_path = which::which("git")
            .ok()
            .map(|p| p.to_string_lossy().to_string());
        match Self::git_cmd().arg("--version").output().await {
            Ok(out) if out.status.success() => {
                let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
                GitInstallationInfo {
                    installed: true,
                    version: Some(ver),
                    executable_path: exe_path,
                    error: None,
                }
            }
            Ok(out) => GitInstallationInfo {
                installed: false,
                version: None,
                executable_path: exe_path,
                error: Some(String::from_utf8_lossy(&out.stderr).trim().to_string()),
            },
            Err(e) => GitInstallationInfo {
                installed: false,
                version: None,
                executable_path: None,
                error: Some(format!("Git not found: {e}")),
            },
        }
    }

    pub async fn inspect_repository(&self, repo_path: &Path) -> NexusResult<GitRepoStatus> {
        if !repo_path.exists() {
            return Err(NexusError::NotFound(format!(
                "repository path does not exist: {}",
                repo_path.display()
            )));
        }

        let (code, stdout, stderr) = self
            .run_git(repo_path, &["rev-parse", "--is-inside-work-tree"])
            .await?;
        if code != 0 || stdout.trim() != "true" {
            return Ok(GitRepoStatus {
                is_git_repo: false,
                current_branch: None,
                head_commit: None,
                default_branch: None,
                is_dirty: false,
                changed_files_count: 0,
                untracked_files_count: 0,
                active_worktree_count: 0,
                error: Some(if stderr.trim().is_empty() {
                    "Directory is not a Git repository".to_string()
                } else {
                    stderr.trim().to_string()
                }),
            });
        }

        let (_, branch_out, _) = self
            .run_git(repo_path, &["symbolic-ref", "--short", "HEAD"])
            .await?;
        let current_branch = if branch_out.trim().is_empty() {
            None
        } else {
            Some(branch_out.trim().to_string())
        };

        let (head_code, head_out, _) = self.run_git(repo_path, &["rev-parse", "HEAD"]).await?;
        let head_commit = if head_code == 0 {
            Some(head_out.trim().to_string())
        } else {
            None
        };

        let default_branch = self
            .detect_default_branch(repo_path)
            .await
            .or_else(|| current_branch.clone());

        let (_, status_out, _) = self
            .run_git(repo_path, &["status", "--porcelain=v1"])
            .await?;
        let mut changed_files_count = 0usize;
        let mut untracked_files_count = 0usize;
        for line in status_out.lines() {
            if line.starts_with("??") {
                untracked_files_count += 1;
            } else if !line.trim().is_empty() {
                changed_files_count += 1;
            }
        }

        let (_, wt_out, _) = self
            .run_git(repo_path, &["worktree", "list", "--porcelain"])
            .await?;
        let wt_total = wt_out
            .lines()
            .filter(|l| l.starts_with("worktree "))
            .count();
        let active_worktree_count = wt_total.saturating_sub(1);

        Ok(GitRepoStatus {
            is_git_repo: true,
            current_branch,
            head_commit,
            default_branch,
            is_dirty: changed_files_count > 0 || untracked_files_count > 0,
            changed_files_count,
            untracked_files_count,
            active_worktree_count,
            error: None,
        })
    }

    async fn detect_default_branch(&self, repo_path: &Path) -> Option<String> {
        // 1. Check origin/HEAD
        if let Ok((0, out, _)) = self
            .run_git(
                repo_path,
                &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
            )
            .await
        {
            let trimmed = out.trim();
            if let Some(stripped) = trimmed.strip_prefix("origin/") {
                return Some(stripped.to_string());
            }
        }
        // 2. Check local main / master
        for candidate in ["main", "master"] {
            if let Ok((0, _, _)) = self
                .run_git(
                    repo_path,
                    &["show-ref", "--verify", &format!("refs/heads/{candidate}")],
                )
                .await
            {
                return Some(candidate.to_string());
            }
        }
        None
    }

    pub async fn create_task_worktree(
        &self,
        workspace_id: &str,
        repo_path: &Path,
        worktree_root: &Path,
        mission_id: &str,
        task_id: &str,
        base_branch_override: Option<&str>,
    ) -> NexusResult<WorktreeRecord> {
        let status = self.inspect_repository(repo_path).await?;
        if !status.is_git_repo {
            return Err(NexusError::GitFailed(format!(
                "{} is not a Git repository",
                repo_path.display()
            )));
        }

        let base_branch = base_branch_override
            .map(ToString::to_string)
            .or(status.current_branch.clone())
            .or(status.default_branch.clone())
            .unwrap_or_else(|| "HEAD".to_string());

        let (rev_code, rev_out, rev_err) = self
            .run_git(repo_path, &["rev-parse", &base_branch])
            .await?;
        if rev_code != 0 {
            return Err(NexusError::GitFailed(format!(
                "repository has no resolvable commit for '{base_branch}': {}",
                rev_err.trim()
            )));
        }
        let base_commit = rev_out.trim().to_string();

        let repo_slug = sanitize_slug(
            repo_path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("repo"),
        );
        let mission_short = &mission_id[..mission_id.len().min(8)];
        let task_short = &task_id[..task_id.len().min(8)];
        let unique_suffix = &Uuid::new_v4().to_string()[..6];

        let branch_name = format!("nexus/{mission_short}/{task_short}-{unique_suffix}");
        let wt_path: PathBuf = worktree_root
            .join(&repo_slug)
            .join(mission_short)
            .join(format!("{task_short}-{unique_suffix}"));

        if let Some(parent) = wt_path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let wt_path_str = wt_path.to_string_lossy().to_string();
        let (code, _, stderr) = self
            .run_git(
                repo_path,
                &[
                    "worktree",
                    "add",
                    "-b",
                    &branch_name,
                    &wt_path_str,
                    &base_commit,
                ],
            )
            .await?;

        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "failed to create isolated worktree at {wt_path_str}: {}",
                stderr.trim()
            )));
        }

        let record = WorktreeRecord {
            id: Uuid::new_v4().to_string(),
            workspace_id: workspace_id.to_string(),
            mission_id: Some(mission_id.to_string()),
            task_id: Some(task_id.to_string()),
            branch_name,
            base_commit,
            base_branch,
            path: wt_path_str,
            status: WorktreeStatus::Active,
            changed_files_count: 0,
            created_at: Utc::now(),
            cleaned_at: None,
        };

        self.db.insert_worktree(&record)?;
        self.events.publish(NexusEvent::WorktreeCreated {
            worktree: record.clone(),
        });
        Ok(record)
    }

    /// Creates a standalone isolated Git worktree directly from a workspace (not tied to a mission
    /// or task) for the Worktree-first workbench flow.
    pub async fn create_standalone_worktree(
        &self,
        workspace_id: &str,
        repo_path: &Path,
        worktree_root: &Path,
        name: &str,
        base_branch_override: Option<&str>,
    ) -> NexusResult<WorktreeRecord> {
        let status = self.inspect_repository(repo_path).await?;
        if !status.is_git_repo {
            return Err(NexusError::GitFailed(format!(
                "{} is not a Git repository",
                repo_path.display()
            )));
        }

        let slug = sanitize_slug(name.trim());
        if slug.is_empty() || slug == "repo" && name.trim().is_empty() {
            return Err(NexusError::Validation(
                "worktree name cannot be empty".to_string(),
            ));
        }

        let base_branch = base_branch_override
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or(status.current_branch.clone())
            .or(status.default_branch.clone())
            .unwrap_or_else(|| "HEAD".to_string());

        let (rev_code, rev_out, rev_err) = self
            .run_git(repo_path, &["rev-parse", &base_branch])
            .await?;
        if rev_code != 0 {
            return Err(NexusError::GitFailed(format!(
                "repository has no resolvable commit for '{base_branch}': {}",
                rev_err.trim()
            )));
        }
        let base_commit = rev_out.trim().to_string();

        let repo_slug = sanitize_slug(
            repo_path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("repo"),
        );
        let unique_suffix = &Uuid::new_v4().to_string()[..6];

        // Prefer a clean branch name (`nexus/<slug>`), falling back to a unique suffix if taken.
        let candidate_branch = format!("nexus/{slug}");
        let (exists_code, _, _) = self
            .run_git(
                repo_path,
                &[
                    "show-ref",
                    "--verify",
                    &format!("refs/heads/{candidate_branch}"),
                ],
            )
            .await?;
        let branch_name = if exists_code == 0 {
            format!("nexus/{slug}-{unique_suffix}")
        } else {
            candidate_branch
        };

        let wt_path: PathBuf = worktree_root
            .join(&repo_slug)
            .join("standalone")
            .join(format!("{slug}-{unique_suffix}"));

        if let Some(parent) = wt_path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let wt_path_str = wt_path.to_string_lossy().to_string();
        let (code, _, stderr) = self
            .run_git(
                repo_path,
                &[
                    "worktree",
                    "add",
                    "-b",
                    &branch_name,
                    &wt_path_str,
                    &base_commit,
                ],
            )
            .await?;

        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "failed to create isolated worktree at {wt_path_str}: {}",
                stderr.trim()
            )));
        }

        let record = WorktreeRecord {
            id: Uuid::new_v4().to_string(),
            workspace_id: workspace_id.to_string(),
            mission_id: None,
            task_id: None,
            branch_name,
            base_commit,
            base_branch,
            path: wt_path_str,
            status: WorktreeStatus::Active,
            changed_files_count: 0,
            created_at: Utc::now(),
            cleaned_at: None,
        };

        self.db.insert_worktree(&record)?;
        self.events.publish(NexusEvent::WorktreeCreated {
            worktree: record.clone(),
        });
        Ok(record)
    }

    pub async fn refresh_worktree_status(&self, worktree_id: &str) -> NexusResult<WorktreeRecord> {
        let mut wt = self.db.get_worktree(worktree_id)?;
        if wt.status == WorktreeStatus::Cleaned {
            return Ok(wt);
        }

        let wt_path = PathBuf::from(&wt.path);
        if !wt_path.exists() {
            wt.status = WorktreeStatus::Orphaned;
            self.db
                .update_worktree_status(&wt.id, wt.status, wt.changed_files_count, wt.cleaned_at)?;
            return Ok(wt);
        }

        let changed = self
            .collect_changed_file_entries(&wt_path, &wt.base_commit)
            .await?;
        wt.changed_files_count = changed.len();
        wt.status = if changed.is_empty() {
            WorktreeStatus::Active
        } else {
            WorktreeStatus::Dirty
        };

        self.db
            .update_worktree_status(&wt.id, wt.status, wt.changed_files_count, wt.cleaned_at)?;
        self.events.publish(NexusEvent::WorktreeUpdated {
            worktree: wt.clone(),
        });
        Ok(wt)
    }

    async fn collect_changed_file_entries(
        &self,
        wt_path: &Path,
        base_commit: &str,
    ) -> NexusResult<BTreeMap<String, String>> {
        let mut files: BTreeMap<String, String> = BTreeMap::new();

        // 1. Tracked diffs relative to base_commit (includes committed + staged + unstaged edits)
        let (code, diff_names, _) = self
            .run_git(wt_path, &["diff", "--name-status", base_commit])
            .await?;
        if code == 0 {
            for line in diff_names.lines() {
                let mut parts = line.split('\t');
                let Some(status_raw) = parts.next() else {
                    continue;
                };
                let status = match status_raw.chars().next() {
                    Some('A') => "added",
                    Some('D') => "deleted",
                    Some('R') => "renamed",
                    _ => "modified",
                };
                let path = if status == "renamed" {
                    parts.nth(1)
                } else {
                    parts.next()
                };
                if let Some(p) = path {
                    files.insert(p.to_string(), status.to_string());
                }
            }
        }

        // 2. Untracked files
        let (u_code, untracked, _) = self
            .run_git(wt_path, &["ls-files", "--others", "--exclude-standard"])
            .await?;
        if u_code == 0 {
            for line in untracked.lines() {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    files.entry(trimmed.to_string()).or_insert_with(|| "untracked".to_string());
                }
            }
        }

        Ok(files)
    }

    async fn build_file_diffs(
        &self,
        target_dir: &Path,
        base_commit: Option<&str>,
    ) -> NexusResult<Vec<WorktreeFileDiff>> {
        let entries = match base_commit {
            Some(commit) => self.collect_changed_file_entries(target_dir, commit).await?,
            None => {
                // Unborn repository with no HEAD commit yet: only list untracked files.
                let mut map = BTreeMap::new();
                let (u_code, untracked, _) = self
                    .run_git(target_dir, &["ls-files", "--others", "--exclude-standard"])
                    .await?;
                if u_code == 0 {
                    for line in untracked.lines() {
                        let trimmed = line.trim();
                        if !trimmed.is_empty() {
                            map.insert(trimmed.to_string(), "untracked".to_string());
                        }
                    }
                }
                map
            }
        };

        let mut files = Vec::with_capacity(entries.len());
        for (rel_path, status) in entries {
            let original_content = if status == "added" || status == "untracked" {
                String::new()
            } else if let Some(commit) = base_commit {
                let spec = format!("{commit}:{rel_path}");
                let (c, out, _) = self.run_git(target_dir, &["show", &spec]).await?;
                if c == 0 {
                    out
                } else {
                    String::new()
                }
            } else {
                String::new()
            };

            let full_file = target_dir.join(&rel_path);
            let modified_content = if status == "deleted" || !full_file.exists() {
                String::new()
            } else {
                match std::fs::metadata(&full_file) {
                    Ok(meta) if meta.len() > MAX_DIFF_FILE_BYTES => {
                        format!(
                            "// File exceeds {} KiB preview limit ({} bytes)",
                            MAX_DIFF_FILE_BYTES / 1024,
                            meta.len()
                        )
                    }
                    _ => match std::fs::read(&full_file) {
                        Ok(bytes) => String::from_utf8(bytes)
                            .unwrap_or_else(|_| "// Binary file content omitted".to_string()),
                        Err(_) => String::new(),
                    },
                }
            };

            let (unified_diff, insertions, deletions) = if status == "untracked" {
                let line_count = modified_content.lines().count();
                let synthetic = format!(
                    "--- /dev/null\n+++ b/{rel_path}\n@@ -0,0 +1,{line_count} @@\n{}",
                    modified_content
                        .lines()
                        .map(|l| format!("+{l}"))
                        .collect::<Vec<_>>()
                        .join("\n")
                );
                (synthetic, line_count, 0)
            } else if let Some(commit) = base_commit {
                let (_, udiff, _) = self
                    .run_git(target_dir, &["diff", commit, "--", &rel_path])
                    .await?;
                let (_, numstat, _) = self
                    .run_git(target_dir, &["diff", "--numstat", commit, "--", &rel_path])
                    .await?;
                let (ins, del) = parse_numstat_line(numstat.lines().next().unwrap_or(""));
                (udiff, ins, del)
            } else {
                (String::new(), 0, 0)
            };

            files.push(WorktreeFileDiff {
                language: guess_monaco_language(&rel_path),
                path: rel_path,
                status,
                original_content,
                modified_content,
                unified_diff,
                insertions,
                deletions,
            });
        }
        Ok(files)
    }

    pub async fn get_workspace_diff(
        &self,
        workspace_id: &str,
        repo_path: &Path,
    ) -> NexusResult<WorktreeDiffReport> {
        let status = self.inspect_repository(repo_path).await?;
        if !status.is_git_repo {
            return Err(NexusError::GitFailed(format!(
                "{} is not a Git repository",
                repo_path.display()
            )));
        }

        let files = self
            .build_file_diffs(repo_path, status.head_commit.as_deref())
            .await?;
        let branch = status
            .current_branch
            .or(status.default_branch)
            .unwrap_or_else(|| "HEAD".to_string());

        Ok(WorktreeDiffReport {
            worktree_id: format!("root:{workspace_id}"),
            branch_name: branch.clone(),
            base_branch: branch,
            base_commit: status.head_commit.unwrap_or_else(|| "unborn".to_string()),
            files,
            has_conflicts: false,
            conflict_files: Vec::new(),
        })
    }

    pub async fn get_worktree_diff(
        &self,
        repo_path: &Path,
        worktree_id: &str,
    ) -> NexusResult<WorktreeDiffReport> {
        let wt = self.db.get_worktree(worktree_id)?;
        let wt_path = PathBuf::from(&wt.path);
        if !wt_path.exists() {
            return Err(NexusError::NotFound(format!(
                "worktree directory no longer exists: {}",
                wt.path
            )));
        }

        let files = self
            .build_file_diffs(&wt_path, Some(&wt.base_commit))
            .await?;

        let (has_conflicts, conflict_files) = self
            .check_merge_conflicts(repo_path, &wt.branch_name, &wt.base_branch)
            .await
            .unwrap_or((false, Vec::new()));

        let next_status = if has_conflicts {
            WorktreeStatus::Conflicted
        } else if !files.is_empty() {
            WorktreeStatus::Dirty
        } else {
            WorktreeStatus::Active
        };
        let _ = self
            .db
            .update_worktree_status(&wt.id, next_status, files.len(), wt.cleaned_at);

        Ok(WorktreeDiffReport {
            worktree_id: wt.id,
            branch_name: wt.branch_name,
            base_branch: wt.base_branch,
            base_commit: wt.base_commit,
            files,
            has_conflicts,
            conflict_files,
        })
    }

    /// Non-destructive conflict check using `git merge-tree --write-tree`.
    pub async fn check_merge_conflicts(
        &self,
        repo_path: &Path,
        source_branch: &str,
        target_branch: &str,
    ) -> NexusResult<(bool, Vec<String>)> {
        let (code, stdout, _stderr) = self
            .run_git(
                repo_path,
                &[
                    "merge-tree",
                    "--write-tree",
                    "--name-only",
                    target_branch,
                    source_branch,
                ],
            )
            .await?;

        if code == 0 {
            return Ok((false, Vec::new()));
        }

        // With `--write-tree --name-only`, line 1 is the tree oid, followed by conflicted file paths until a blank line.
        let mut conflicts = Vec::new();
        for line in stdout.lines().skip(1) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                break;
            }
            if !trimmed.starts_with("CONFLICT") {
                conflicts.push(trimmed.to_string());
            }
        }
        Ok((true, conflicts))
    }

    pub async fn cleanup_worktree(
        &self,
        repo_path: &Path,
        worktree_id: &str,
        delete_branch: bool,
        force: bool,
    ) -> NexusResult<()> {
        let wt = self.db.get_worktree(worktree_id)?;
        let wt_path = PathBuf::from(&wt.path);

        if wt_path.exists() {
            if !force {
                let (_, status_out, _) = self
                    .run_git(&wt_path, &["status", "--porcelain=v1"])
                    .await?;
                if !status_out.trim().is_empty() {
                    return Err(NexusError::Conflict(format!(
                        "worktree {} has uncommitted changes; pass force after explicit approval to remove",
                        wt.branch_name
                    )));
                }
            }

            let mut args = vec!["worktree", "remove"];
            if force {
                args.push("--force");
            }
            args.push(&wt.path);

            let (code, _, stderr) = self.run_git(repo_path, &args).await?;
            if code != 0 {
                return Err(NexusError::GitFailed(format!(
                    "failed to remove worktree {}: {}",
                    wt.path,
                    stderr.trim()
                )));
            }
        }

        let _ = self.run_git(repo_path, &["worktree", "prune"]).await;

        if delete_branch {
            let flag = if force { "-D" } else { "-d" };
            let _ = self
                .run_git(repo_path, &["branch", flag, &wt.branch_name])
                .await;
        }

        self.db
            .update_worktree_status(&wt.id, WorktreeStatus::Cleaned, 0, Some(Utc::now()))?;
        self.events.publish(NexusEvent::WorktreeCleaned {
            worktree_id: wt.id,
            workspace_id: wt.workspace_id,
            timestamp: Utc::now(),
        });
        Ok(())
    }

    /// Commits any pending changes in a worktree on its isolated task branch so it can be cleanly
    /// inspected or merged into another branch upon explicit user approval.
    pub async fn commit_worktree_changes(
        &self,
        worktree_id: &str,
        commit_message: &str,
    ) -> NexusResult<String> {
        let wt = self.db.get_worktree(worktree_id)?;
        let wt_path = PathBuf::from(&wt.path);
        let (add_code, _, add_err) = self.run_git(&wt_path, &["add", "-A"]).await?;
        if add_code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git add failed: {}",
                add_err.trim()
            )));
        }

        let (st_code, st_out, _) = self
            .run_git(&wt_path, &["status", "--porcelain=v1"])
            .await?;
        if st_code == 0 && !st_out.trim().is_empty() {
            let (c_code, _, c_err) = self
                .run_git(&wt_path, &["commit", "-m", commit_message])
                .await?;
            if c_code != 0 {
                return Err(NexusError::GitFailed(format!(
                    "git commit failed: {}",
                    c_err.trim()
                )));
            }
        }

        let (_, sha, _) = self.run_git(&wt_path, &["rev-parse", "HEAD"]).await?;
        Ok(sha.trim().to_string())
    }

    pub async fn get_context_status(&self, dir: &Path) -> NexusResult<GitContextStatus> {
        let (code, out, stderr) = self
            .run_git(dir, &["status", "--porcelain=v1", "--branch", "-uall"])
            .await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git status failed: {}",
                stderr.trim()
            )));
        }

        let mut branch: Option<String> = None;
        let mut ahead = 0usize;
        let mut behind = 0usize;
        let mut files = Vec::new();

        for line in out.lines() {
            if let Some(header) = line.strip_prefix("## ") {
                // Examples:
                // "main...origin/main [ahead 2, behind 1]"
                // "No commits yet on main"
                // "nexus/feat-ui"
                if let Some(rest) = header.strip_prefix("No commits yet on ") {
                    branch = Some(rest.trim().to_string());
                } else {
                    let b_part = header.split("...").next().unwrap_or(header);
                    let clean = b_part.split(' ').next().unwrap_or("").trim();
                    if !clean.is_empty() && clean != "HEAD" {
                        branch = Some(clean.to_string());
                    }
                    if let Some(bracket_start) = header.find('[') {
                        let bracket = &header[bracket_start + 1..];
                        let bracket = bracket.trim_end_matches(']');
                        for seg in bracket.split(',') {
                            let seg = seg.trim();
                            if let Some(n) = seg.strip_prefix("ahead ") {
                                ahead = n.trim().parse().unwrap_or(0);
                            } else if let Some(n) = seg.strip_prefix("behind ") {
                                behind = n.trim().parse().unwrap_or(0);
                            }
                        }
                    }
                }
                continue;
            }

            if line.len() < 4 {
                continue;
            }
            let bytes = line.as_bytes();
            let x = bytes[0] as char;
            let y = bytes[1] as char;
            let raw_path = line[3..].trim();
            // Handle rename syntax `old -> new`
            let path = raw_path
                .rsplit(" -> ")
                .next()
                .unwrap_or(raw_path)
                .trim_matches('"')
                .to_string();

            let untracked = x == '?' && y == '?';
            let staged = !untracked && x != ' ';
            let unstaged = !untracked && y != ' ';

            files.push(GitContextFileEntry {
                path,
                index_status: x.to_string(),
                worktree_status: y.to_string(),
                staged,
                unstaged,
                untracked,
            });
        }

        let (rem_code, rem_out, _) = self.run_git(dir, &["remote"]).await?;
        let has_remote = rem_code == 0 && !rem_out.trim().is_empty();

        Ok(GitContextStatus {
            branch,
            ahead,
            behind,
            has_remote,
            files,
        })
    }

    pub async fn stage_files(&self, dir: &Path, paths: &[String]) -> NexusResult<()> {
        let mut args: Vec<&str> = vec!["add"];
        if paths.is_empty() {
            args.push("-A");
        } else {
            args.push("--");
            for p in paths {
                args.push(p.as_str());
            }
        }
        let (code, _, stderr) = self.run_git(dir, &args).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git add failed: {}",
                stderr.trim()
            )));
        }
        Ok(())
    }

    pub async fn unstage_files(&self, dir: &Path, paths: &[String]) -> NexusResult<()> {
        // Check whether HEAD exists (unborn repos need `git rm --cached`)
        let (head_code, _, _) = self.run_git(dir, &["rev-parse", "--verify", "HEAD"]).await?;
        let mut args: Vec<&str> = if head_code == 0 {
            vec!["reset", "HEAD"]
        } else {
            vec!["rm", "--cached", "-r"]
        };
        if !paths.is_empty() {
            args.push("--");
            for p in paths {
                args.push(p.as_str());
            }
        } else if head_code != 0 {
            args.push(".");
        }
        let (code, _, stderr) = self.run_git(dir, &args).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git unstage failed: {}",
                stderr.trim()
            )));
        }
        Ok(())
    }

    pub async fn discard_file(&self, dir: &Path, rel_path: &str, untracked: bool) -> NexusResult<()> {
        let dir_canon = std::fs::canonicalize(dir)?;
        let candidate = dir_canon.join(rel_path);
        if untracked {
            let target_canon = std::fs::canonicalize(&candidate)?;
            if !target_canon.starts_with(&dir_canon) {
                return Err(NexusError::PermissionDenied(
                    "discard target escapes repository directory".to_string(),
                ));
            }
            if target_canon.is_dir() {
                std::fs::remove_dir_all(&target_canon)?;
            } else if target_canon.is_file() {
                std::fs::remove_file(&target_canon)?;
            }
            return Ok(());
        }

        let (code, _, stderr) = self.run_git(dir, &["checkout", "--", rel_path]).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git discard failed: {}",
                stderr.trim()
            )));
        }
        Ok(())
    }

    pub async fn commit_staged(
        &self,
        dir: &Path,
        message: &str,
        stage_all_if_empty: bool,
    ) -> NexusResult<String> {
        let msg = message.trim();
        if msg.is_empty() {
            return Err(NexusError::Validation(
                "commit message cannot be empty".to_string(),
            ));
        }

        let status = self.get_context_status(dir).await?;
        let has_staged = status.files.iter().any(|f| f.staged);
        if !has_staged {
            if stage_all_if_empty && !status.files.is_empty() {
                self.stage_files(dir, &[]).await?;
            } else {
                return Err(NexusError::Validation(
                    "no changes to commit".to_string(),
                ));
            }
        }

        let (code, _, stderr) = self.run_git(dir, &["commit", "-m", msg]).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git commit failed: {}",
                stderr.trim()
            )));
        }
        let (_, sha, _) = self.run_git(dir, &["rev-parse", "--short", "HEAD"]).await?;
        Ok(sha.trim().to_string())
    }

    pub async fn push_current_branch(
        &self,
        dir: &Path,
        protected_branches: &[String],
    ) -> NexusResult<String> {
        let status = self.get_context_status(dir).await?;
        let branch = status.branch.ok_or_else(|| {
            NexusError::GitFailed("cannot push from detached HEAD".to_string())
        })?;
        if protected_branches.iter().any(|b| b == &branch) {
            return Err(NexusError::PermissionDenied(format!(
                "direct push to protected branch '{branch}' is blocked by workspace policy; use an isolated worktree branch"
            )));
        }
        let (code, stdout, stderr) = self
            .run_git(dir, &["push", "-u", "origin", "HEAD"])
            .await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git push failed: {}",
                stderr.trim()
            )));
        }
        let summary = if !stdout.trim().is_empty() {
            stdout.trim().to_string()
        } else if !stderr.trim().is_empty() {
            stderr.trim().to_string()
        } else {
            format!("Pushed {branch} to origin")
        };
        Ok(summary)
    }

    pub async fn pull_current_branch(&self, dir: &Path) -> NexusResult<String> {
        let (code, stdout, stderr) = self.run_git(dir, &["pull", "--ff-only"]).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git pull failed: {}",
                stderr.trim()
            )));
        }
        let msg = stdout.trim();
        if msg.is_empty() {
            Ok("Already up to date.".to_string())
        } else {
            Ok(msg.lines().next().unwrap_or(msg).to_string())
        }
    }

    pub async fn fetch_remote(&self, dir: &Path) -> NexusResult<String> {
        let (code, stdout, stderr) = self.run_git(dir, &["fetch", "--prune"]).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git fetch failed: {}",
                stderr.trim()
            )));
        }
        let combined = if !stdout.trim().is_empty() {
            stdout.trim().to_string()
        } else if !stderr.trim().is_empty() {
            stderr.trim().lines().next().unwrap_or("Fetched remote").to_string()
        } else {
            "Fetched latest remote refs".to_string()
        };
        Ok(combined)
    }

    pub async fn list_recent_commits(
        &self,
        dir: &Path,
        limit: usize,
    ) -> NexusResult<Vec<GitCommitSummary>> {
        let cap = limit.clamp(1, 50).to_string();
        let (code, stdout, _) = self
            .run_git(
                dir,
                &[
                    "log",
                    "-n",
                    &cap,
                    "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ar",
                ],
            )
            .await?;
        if code != 0 {
            // Unborn repository or no commits yet
            return Ok(Vec::new());
        }
        let mut commits = Vec::new();
        for line in stdout.lines() {
            let parts: Vec<&str> = line.split('\x1f').collect();
            if parts.len() >= 5 {
                commits.push(GitCommitSummary {
                    hash: parts[0].to_string(),
                    short_hash: parts[1].to_string(),
                    subject: parts[2].to_string(),
                    author: parts[3].to_string(),
                    relative_time: parts[4].to_string(),
                });
            }
        }
        Ok(commits)
    }

    pub async fn open_pull_request_url(
        &self,
        dir: &Path,
        default_base: Option<&str>,
    ) -> NexusResult<String> {
        let status = self.get_context_status(dir).await?;
        let branch = status.branch.ok_or_else(|| {
            NexusError::GitFailed("cannot create PR from detached HEAD".to_string())
        })?;
        let (code, remote_url, stderr) =
            self.run_git(dir, &["remote", "get-url", "origin"]).await?;
        if code != 0 || remote_url.trim().is_empty() {
            return Err(NexusError::GitFailed(format!(
                "no 'origin' remote configured: {}",
                stderr.trim()
            )));
        }
        let base = default_base
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("main");
        let pr_url = build_pull_request_url(remote_url.trim(), &branch, base).ok_or_else(|| {
            NexusError::Validation(format!(
                "could not derive a Pull Request URL from remote '{}'",
                remote_url.trim()
            ))
        })?;

        open_url_in_browser(&pr_url)?;
        Ok(pr_url)
    }

    pub async fn list_branches(&self, dir: &Path) -> NexusResult<Vec<GitBranchInfo>> {
        let (code, stdout, _) = self
            .run_git(
                dir,
                &[
                    "for-each-ref",
                    "--sort=-committerdate",
                    "--format=%(HEAD)%09%(refname:short)%09%(upstream:short)",
                    "refs/heads",
                ],
            )
            .await?;
        if code != 0 {
            return Ok(Vec::new());
        }
        let mut out = Vec::new();
        for line in stdout.lines() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() >= 2 {
                let name = parts[1].trim();
                if name.is_empty() {
                    continue;
                }
                let upstream = parts
                    .get(2)
                    .map(|s| s.trim())
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string);
                out.push(GitBranchInfo {
                    name: name.to_string(),
                    is_current: parts[0].trim() == "*",
                    upstream,
                });
            }
        }
        Ok(out)
    }

    pub async fn checkout_branch(&self, dir: &Path, branch_name: &str) -> NexusResult<String> {
        let branch = branch_name.trim();
        if branch.is_empty() || branch.starts_with('-') {
            return Err(NexusError::Validation("invalid branch name".to_string()));
        }
        let (code, _, stderr) = self.run_git(dir, &["checkout", branch]).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git checkout failed: {}",
                stderr.trim()
            )));
        }
        Ok(branch.to_string())
    }

    pub async fn create_branch(
        &self,
        dir: &Path,
        branch_name: &str,
        start_point: Option<&str>,
    ) -> NexusResult<String> {
        let branch = branch_name.trim();
        if branch.is_empty() || branch.starts_with('-') || branch.contains(' ') {
            return Err(NexusError::Validation(
                "branch name must not be empty, start with '-', or contain spaces".to_string(),
            ));
        }
        let mut args = vec!["checkout", "-b", branch];
        if let Some(sp) = start_point.map(str::trim).filter(|s| !s.is_empty() && !s.starts_with('-')) {
            args.push(sp);
        }
        let (code, _, stderr) = self.run_git(dir, &args).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git checkout -b failed: {}",
                stderr.trim()
            )));
        }
        Ok(branch.to_string())
    }

    pub async fn list_stashes(&self, dir: &Path) -> NexusResult<Vec<GitStashEntry>> {
        let (code, stdout, _) = self
            .run_git(dir, &["stash", "list", "--format=%gd%x1f%gs"])
            .await?;
        if code != 0 {
            return Ok(Vec::new());
        }
        let mut entries = Vec::new();
        for (idx, line) in stdout.lines().enumerate() {
            let parts: Vec<&str> = line.split('\x1f').collect();
            if parts.len() >= 2 {
                entries.push(GitStashEntry {
                    index: idx,
                    reference: parts[0].trim().to_string(),
                    message: parts[1].trim().to_string(),
                });
            }
        }
        Ok(entries)
    }

    pub async fn stash_push(&self, dir: &Path, message: Option<&str>) -> NexusResult<String> {
        let msg = message
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("NEXUS quick stash");
        let (code, stdout, stderr) = self
            .run_git(dir, &["stash", "push", "--include-untracked", "-m", msg])
            .await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git stash push failed: {}",
                stderr.trim()
            )));
        }
        let out = stdout.trim();
        if out.is_empty() {
            Ok("Saved working directory to stash".to_string())
        } else {
            Ok(out.lines().next().unwrap_or(out).to_string())
        }
    }

    pub async fn stash_pop(&self, dir: &Path, reference: Option<&str>) -> NexusResult<String> {
        let mut args = vec!["stash", "pop"];
        if let Some(r) = reference.map(str::trim).filter(|s| !s.is_empty() && !s.starts_with('-')) {
            args.push(r);
        }
        let (code, stdout, stderr) = self.run_git(dir, &args).await?;
        if code != 0 {
            return Err(NexusError::GitFailed(format!(
                "git stash pop failed: {}",
                stderr.trim()
            )));
        }
        let out = stdout.trim();
        if out.is_empty() {
            Ok("Applied and dropped stash".to_string())
        } else {
            Ok(out.lines().next().unwrap_or(out).to_string())
        }
    }

    pub async fn inspect_commit_diff(
        &self,
        dir: &Path,
        commit_hash: &str,
    ) -> NexusResult<WorktreeDiffReport> {
        let hash = commit_hash.trim();
        if hash.is_empty() || hash.starts_with('-') {
            return Err(NexusError::Validation("invalid commit reference".to_string()));
        }

        // Verify commit and resolve metadata
        let (meta_code, meta_out, meta_err) = self
            .run_git(dir, &["show", "-s", "--format=%H%x1f%h%x1f%s%x1f%P", hash])
            .await?;
        if meta_code != 0 {
            return Err(NexusError::GitFailed(format!(
                "failed to inspect commit '{hash}': {}",
                meta_err.trim()
            )));
        }
        let meta_parts: Vec<&str> = meta_out.trim().split('\x1f').collect();
        let full_hash = meta_parts.first().copied().unwrap_or(hash).to_string();
        let short_hash = meta_parts.get(1).copied().unwrap_or(hash).to_string();
        let subject = meta_parts.get(2).copied().unwrap_or("").to_string();
        let parent_hash = meta_parts
            .get(3)
            .and_then(|p| p.split_whitespace().next())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        // Git's canonical empty tree SHA for root commits without a parent
        const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
        let base_ref = parent_hash.as_deref().unwrap_or(EMPTY_TREE);

        let (ns_code, ns_out, _) = self
            .run_git(dir, &["diff", "--name-status", base_ref, &full_hash])
            .await?;
        let mut files = Vec::new();
        if ns_code == 0 {
            for line in ns_out.lines().take(120) {
                let mut parts = line.split('\t');
                let Some(status_raw) = parts.next() else {
                    continue;
                };
                let status = match status_raw.chars().next() {
                    Some('A') => "added",
                    Some('D') => "deleted",
                    Some('R') => "renamed",
                    _ => "modified",
                };
                let (old_path, new_path) = if status == "renamed" {
                    let o = parts.next();
                    let n = parts.next();
                    (o, n)
                } else {
                    let p = parts.next();
                    (p, p)
                };
                let Some(rel_path) = new_path else {
                    continue;
                };

                let original_content = if status == "added" || parent_hash.is_none() {
                    String::new()
                } else if let Some(op) = old_path {
                    let spec = format!("{base_ref}:{op}");
                    let (c, out, _) = self.run_git(dir, &["show", &spec]).await?;
                    if c == 0 {
                        if out.len() as u64 > MAX_DIFF_FILE_BYTES {
                            format!("// File exceeds {} KiB preview limit", MAX_DIFF_FILE_BYTES / 1024)
                        } else {
                            out
                        }
                    } else {
                        String::new()
                    }
                } else {
                    String::new()
                };

                let modified_content = if status == "deleted" {
                    String::new()
                } else {
                    let spec = format!("{full_hash}:{rel_path}");
                    let (c, out, _) = self.run_git(dir, &["show", &spec]).await?;
                    if c == 0 {
                        if out.len() as u64 > MAX_DIFF_FILE_BYTES {
                            format!("// File exceeds {} KiB preview limit", MAX_DIFF_FILE_BYTES / 1024)
                        } else {
                            out
                        }
                    } else {
                        String::new()
                    }
                };

                let (_, udiff, _) = self
                    .run_git(dir, &["diff", base_ref, &full_hash, "--", rel_path])
                    .await?;
                let (_, numstat, _) = self
                    .run_git(
                        dir,
                        &["diff", "--numstat", base_ref, &full_hash, "--", rel_path],
                    )
                    .await?;
                let (insertions, deletions) =
                    parse_numstat_line(numstat.lines().next().unwrap_or(""));

                files.push(WorktreeFileDiff {
                    language: guess_monaco_language(rel_path),
                    path: rel_path.to_string(),
                    status: status.to_string(),
                    original_content,
                    modified_content,
                    unified_diff: udiff,
                    insertions,
                    deletions,
                });
            }
        }

        Ok(WorktreeDiffReport {
            worktree_id: format!("commit:{short_hash}"),
            branch_name: if subject.is_empty() {
                short_hash.clone()
            } else {
                format!("{short_hash} · {subject}")
            },
            base_branch: parent_hash
                .as_deref()
                .map(|p| p.chars().take(7).collect())
                .unwrap_or_else(|| "root".to_string()),
            base_commit: full_hash,
            files,
            has_conflicts: false,
            conflict_files: Vec::new(),
        })
    }

    /// Integrates a task branch into a target branch. MUST ONLY be invoked after `PermissionEngine`
    /// has verified explicit user approval.
    pub async fn merge_worktree_branch_approved(
        &self,
        repo_path: &Path,
        worktree_id: &str,
        target_branch: &str,
    ) -> NexusResult<String> {
        let wt = self.db.get_worktree(worktree_id)?;

        // Ensure main repo working tree is clean before merging
        let (_, main_status, _) = self
            .run_git(repo_path, &["status", "--porcelain=v1"])
            .await?;
        if !main_status.trim().is_empty() {
            return Err(NexusError::Conflict(
                "primary repository working tree has uncommitted changes; commit or stash before integrating"
                    .to_string(),
            ));
        }

        // Pre-flight conflict check
        let (has_conflicts, conflicts) = self
            .check_merge_conflicts(repo_path, &wt.branch_name, target_branch)
            .await?;
        if has_conflicts {
            return Err(NexusError::Conflict(format!(
                "merge conflict detected on files: {}",
                conflicts.join(", ")
            )));
        }

        let (co_code, _, co_err) = self.run_git(repo_path, &["checkout", target_branch]).await?;
        if co_code != 0 {
            return Err(NexusError::GitFailed(format!(
                "failed to checkout target branch '{target_branch}': {}",
                co_err.trim()
            )));
        }

        let msg = format!("Merge NEXUS task branch {}", wt.branch_name);
        let (m_code, m_out, m_err) = self
            .run_git(repo_path, &["merge", "--no-ff", &wt.branch_name, "-m", &msg])
            .await?;
        if m_code != 0 {
            let _ = self.run_git(repo_path, &["merge", "--abort"]).await;
            return Err(NexusError::GitFailed(format!(
                "merge failed and was aborted safely: {}",
                m_err.trim()
            )));
        }

        Ok(m_out.trim().to_string())
    }
}

fn sanitize_slug(input: &str) -> String {
    let slug: String = input
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    if slug.is_empty() {
        "repo".to_string()
    } else {
        slug
    }
}

pub fn build_pull_request_url(remote_url: &str, branch: &str, base: &str) -> Option<String> {
    let trimmed = remote_url.trim().trim_end_matches('/');
    let https_base = if let Some(rest) = trimmed.strip_prefix("git@") {
        let (host, path) = rest.split_once(':')?;
        format!("https://{host}/{}", path.trim_end_matches(".git"))
    } else if let Some(rest) = trimmed.strip_prefix("ssh://git@") {
        format!("https://{}", rest.trim_end_matches(".git"))
    } else if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        trimmed.trim_end_matches(".git").to_string()
    } else {
        return None;
    };

    let lower = https_base.to_ascii_lowercase();
    if lower.contains("gitlab.") {
        Some(format!(
            "{https_base}/-/merge_requests/new?merge_request[source_branch]={branch}&merge_request[target_branch]={base}"
        ))
    } else if lower.contains("bitbucket.") {
        Some(format!(
            "{https_base}/pull-requests/new?source={branch}&dest={base}"
        ))
    } else {
        Some(format!("{https_base}/compare/{base}...{branch}?expand=1"))
    }
}

/// Rejects anything but a plain http(s) URL. Whitespace, quotes and control characters are never
/// valid in a URL and are exactly what an argument-smuggling payload needs.
pub fn validate_browser_url(url: &str) -> NexusResult<()> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err(NexusError::Validation(
            "only http(s) URLs can be opened in browser".to_string(),
        ));
    }
    if url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"') {
        return Err(NexusError::Validation(
            "URL contains characters that are not allowed".to_string(),
        ));
    }
    Ok(())
}

pub fn open_url_in_browser(url: &str) -> NexusResult<()> {
    validate_browser_url(url)?;
    #[cfg(windows)]
    {
        // Not `cmd.exe /C start`: cmd treats `&`, `|` and `^` in the URL as shell syntax, so a
        // query string (or a crafted git remote used for PR links) could run arbitrary commands.
        // FileProtocolHandler hands the URL straight to the default browser, no shell involved.
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| NexusError::Process(format!("failed to open browser: {e}")))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| NexusError::Process(format!("failed to open browser: {e}")))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| NexusError::Process(format!("failed to open browser: {e}")))?;
    }
    Ok(())
}

fn parse_numstat_line(line: &str) -> (usize, usize) {
    let mut parts = line.split_whitespace();
    let ins = parts
        .next()
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);
    let del = parts
        .next()
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);
    (ins, del)
}

pub fn guess_monaco_language(path: &str) -> String {
    let ext = Path::new(path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "rs" => "rust",
        "ts" | "tsx" => "typescript",
        "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "json" => "json",
        "toml" => "ini",
        "yaml" | "yml" => "yaml",
        "md" => "markdown",
        "css" | "scss" => "css",
        "html" | "htm" => "html",
        "sql" => "sql",
        "py" => "python",
        "go" => "go",
        "sh" | "bash" => "shell",
        "ps1" => "powershell",
        "c" | "h" => "c",
        "cpp" | "hpp" | "cc" => "cpp",
        _ => "plaintext",
    }
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{Workspace, WorkspacePermissionPolicy};
    use crate::permission_engine::SecretRedactor;
    use tempfile::tempdir;

    async fn init_temp_repo(path: &Path) {
        let cmds: &[&[&str]] = &[
            &["init", "-b", "main"],
            &["config", "user.email", "nexus-test@example.com"],
            &["config", "user.name", "NEXUS Test"],
        ];
        for args in cmds {
            let out = GitManager::git_cmd()
                .current_dir(path)
                .args(*args)
                .output()
                .await
                .unwrap();
            assert!(out.status.success(), "git {:?} failed", args);
        }
        std::fs::write(path.join("README.md"), "# Initial\nline 2\n").unwrap();
        let out = GitManager::git_cmd()
            .current_dir(path)
            .args(["add", "-A"])
            .output()
            .await
            .unwrap();
        assert!(out.status.success());
        let out = GitManager::git_cmd()
            .current_dir(path)
            .args(["commit", "-m", "Initial commit"])
            .output()
            .await
            .unwrap();
        assert!(out.status.success());
    }

    #[tokio::test]
    async fn worktree_isolation_diff_conflict_and_cleanup() {
        let tmp = tempdir().unwrap();
        let repo_dir = tmp.path().join("sample-repo");
        let wt_root = tmp.path().join("worktrees");
        std::fs::create_dir_all(&repo_dir).unwrap();
        init_temp_repo(&repo_dir).await;

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-1".into(),
            name: "sample-repo".into(),
            root_path: repo_dir.to_string_lossy().to_string(),
            default_branch: Some("main".into()),
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();
        db.insert_mission(&crate::models::Mission {
            id: "mission-1".into(),
            workspace_id: "ws-1".into(),
            name: "Git Test Mission".into(),
            description: String::new(),
            status: crate::models::MissionStatus::Draft,
            max_concurrency: 2,
            approval_policy: crate::models::ApprovalPolicy::AskBeforeRun,
            base_branch: Some("main".into()),
            created_at: now,
            updated_at: now,
        })
        .unwrap();
        for tid in ["task-aaa", "task-bbb"] {
            db.insert_task(&crate::models::Task {
                id: tid.into(),
                mission_id: "mission-1".into(),
                title: tid.into(),
                description: String::new(),
                prompt: "edit".into(),
                state: crate::models::TaskState::Pending,
                priority: crate::models::TaskPriority::Normal,
                execution_mode: crate::models::TaskExecutionMode::WriteIsolated,
                agent_profile_id: None,
                model_override: None,
                max_retries: 0,
                retry_count: 0,
                retry_backoff_secs: 5,
                timeout_secs: None,
                approval_mode: crate::models::TaskApprovalMode::Inherit,
                pos_x: 0.0,
                pos_y: 0.0,
                current_session_id: None,
                current_worktree_id: None,
                last_error: None,
                paused: false,
                created_at: now,
                updated_at: now,
            })
            .unwrap();
        }

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = GitManager::new(db.clone(), events);

        let install = git.detect_git().await;
        assert!(install.installed);

        let status = git.inspect_repository(&repo_dir).await.unwrap();
        assert!(status.is_git_repo);
        assert_eq!(status.current_branch.as_deref(), Some("main"));

        // Create two independent worktrees concurrently
        let wt1 = git
            .create_task_worktree("ws-1", &repo_dir, &wt_root, "mission-1", "task-aaa", None)
            .await
            .unwrap();
        let wt2 = git
            .create_task_worktree("ws-1", &repo_dir, &wt_root, "mission-1", "task-bbb", None)
            .await
            .unwrap();
        assert_ne!(wt1.path, wt2.path);
        assert_ne!(wt1.branch_name, wt2.branch_name);

        // Modify file in wt1 without touching main repo or wt2
        std::fs::write(Path::new(&wt1.path).join("README.md"), "# Updated by Task A\n").unwrap();
        std::fs::write(Path::new(&wt1.path).join("new_file.rs"), "pub fn ok() {}\n").unwrap();

        let diff = git.get_worktree_diff(&repo_dir, &wt1.id).await.unwrap();
        assert_eq!(diff.files.len(), 2);
        assert!(diff.files.iter().any(|f| f.path == "README.md" && f.status == "modified"));
        assert!(diff.files.iter().any(|f| f.path == "new_file.rs" && f.status == "untracked"));

        // Non-force cleanup on dirty worktree MUST fail
        assert!(git.cleanup_worktree(&repo_dir, &wt1.id, true, false).await.is_err());

        // Commit conflicting edits on both branches and check conflict detection
        git.commit_worktree_changes(&wt1.id, "Task A edit").await.unwrap();
        std::fs::write(Path::new(&wt2.path).join("README.md"), "# Updated by Task B\n").unwrap();
        git.commit_worktree_changes(&wt2.id, "Task B edit").await.unwrap();

        let (has_conflicts, conflict_files) = git
            .check_merge_conflicts(&repo_dir, &wt1.branch_name, &wt2.branch_name)
            .await
            .unwrap();
        assert!(has_conflicts);
        assert!(conflict_files.iter().any(|f| f == "README.md"));

        // Clean removal of clean worktrees succeeds
        git.cleanup_worktree(&repo_dir, &wt1.id, true, true).await.unwrap();
        git.cleanup_worktree(&repo_dir, &wt2.id, true, true).await.unwrap();
        assert!(!Path::new(&wt1.path).exists());
        assert!(!Path::new(&wt2.path).exists());
    }

    #[tokio::test]
    async fn standalone_worktree_and_workspace_diff_work() {
        let tmp = tempdir().unwrap();
        let repo_dir = tmp.path().join("workbench-repo");
        let wt_root = tmp.path().join("worktrees");
        std::fs::create_dir_all(&repo_dir).unwrap();
        init_temp_repo(&repo_dir).await;

        let db = Database::open_in_memory().unwrap();
        let now = Utc::now();
        db.insert_workspace(&Workspace {
            id: "ws-standalone".into(),
            name: "workbench-repo".into(),
            root_path: repo_dir.to_string_lossy().to_string(),
            default_branch: Some("main".into()),
            permission_policy: WorkspacePermissionPolicy::default(),
            created_at: now,
            updated_at: now,
        })
        .unwrap();

        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = GitManager::new(db.clone(), events);

        let wt = git
            .create_standalone_worktree("ws-standalone", &repo_dir, &wt_root, "feat auth", None)
            .await
            .unwrap();
        assert!(wt.mission_id.is_none());
        assert!(wt.task_id.is_none());
        assert_eq!(wt.branch_name, "nexus/feat-auth");
        assert!(Path::new(&wt.path).exists());

        // Primary repo diff should report local working tree changes
        std::fs::write(repo_dir.join("README.md"), "# Edited in root\n").unwrap();
        let root_diff = git
            .get_workspace_diff("ws-standalone", &repo_dir)
            .await
            .unwrap();
        assert_eq!(root_diff.worktree_id, "root:ws-standalone");
        assert_eq!(root_diff.files.len(), 1);
        assert_eq!(root_diff.files[0].path, "README.md");

        git.cleanup_worktree(&repo_dir, &wt.id, true, true).await.unwrap();
    }

    #[tokio::test]
    async fn stage_unstage_discard_and_commit_work() {
        let tmp = tempdir().unwrap();
        let repo_dir = tmp.path().join("git-ops-repo");
        std::fs::create_dir_all(&repo_dir).unwrap();
        init_temp_repo(&repo_dir).await;

        let db = Database::open_in_memory().unwrap();
        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db.clone(), redactor));
        let git = GitManager::new(db, events);

        std::fs::write(repo_dir.join("README.md"), "# Changed\n").unwrap();
        std::fs::write(repo_dir.join("temp.txt"), "throwaway\n").unwrap();

        let st = git.get_context_status(&repo_dir).await.unwrap();
        assert_eq!(st.branch.as_deref(), Some("main"));
        assert_eq!(st.files.len(), 2);

        // Stage only README.md
        git.stage_files(&repo_dir, &["README.md".into()]).await.unwrap();
        let st_staged = git.get_context_status(&repo_dir).await.unwrap();
        assert!(st_staged.files.iter().any(|f| f.path == "README.md" && f.staged));

        // Unstage README.md
        git.unstage_files(&repo_dir, &["README.md".into()]).await.unwrap();
        let st_unstaged = git.get_context_status(&repo_dir).await.unwrap();
        assert!(st_unstaged.files.iter().any(|f| f.path == "README.md" && !f.staged && f.unstaged));

        // Discard untracked temp.txt
        git.discard_file(&repo_dir, "temp.txt", true).await.unwrap();
        assert!(!repo_dir.join("temp.txt").exists());

        // Commit README.md
        let sha = git.commit_staged(&repo_dir, "Update readme", true).await.unwrap();
        assert!(!sha.is_empty());
        let clean = git.get_context_status(&repo_dir).await.unwrap();
        assert!(clean.files.is_empty());

        // Push to protected main branch must be blocked
        let push_res = git.push_current_branch(&repo_dir, &["main".into()]).await;
        assert!(push_res.is_err());

        // Recent commits returns the commit we just created
        let commits = git.list_recent_commits(&repo_dir, 5).await.unwrap();
        assert_eq!(commits.len(), 2);
        assert_eq!(commits[0].subject, "Update readme");
        assert!(!commits[0].short_hash.is_empty());

        // Inspect commit diff returns modified README.md
        let commit_diff = git.inspect_commit_diff(&repo_dir, &commits[0].hash).await.unwrap();
        assert_eq!(commit_diff.files.len(), 1);
        assert_eq!(commit_diff.files[0].path, "README.md");
        assert!(commit_diff.files[0].modified_content.contains("# Changed"));

        // Branch creation, listing, and checkout work
        git.create_branch(&repo_dir, "feat/testing", None).await.unwrap();
        let branches = git.list_branches(&repo_dir).await.unwrap();
        assert!(branches.iter().any(|b| b.name == "feat/testing" && b.is_current));
        git.checkout_branch(&repo_dir, "main").await.unwrap();
        let branches_after = git.list_branches(&repo_dir).await.unwrap();
        assert!(branches_after.iter().any(|b| b.name == "main" && b.is_current));

        // Stash push, list, and pop work including untracked files
        std::fs::write(repo_dir.join("wip.txt"), "work in progress\n").unwrap();
        git.stash_push(&repo_dir, Some("my wip")).await.unwrap();
        assert!(!repo_dir.join("wip.txt").exists());
        let stashes = git.list_stashes(&repo_dir).await.unwrap();
        assert_eq!(stashes.len(), 1);
        assert!(stashes[0].message.contains("my wip"));
        git.stash_pop(&repo_dir, Some(&stashes[0].reference)).await.unwrap();
        assert!(repo_dir.join("wip.txt").exists());
    }

    #[test]
    fn builds_pull_request_urls_for_common_git_hosts() {
        assert_eq!(
            build_pull_request_url("git@github.com:acme/nexus.git", "feat/ui", "main").as_deref(),
            Some("https://github.com/acme/nexus/compare/main...feat/ui?expand=1")
        );
        assert_eq!(
            build_pull_request_url("https://github.com/acme/nexus.git", "nexus/fix-1", "main")
                .as_deref(),
            Some("https://github.com/acme/nexus/compare/main...nexus/fix-1?expand=1")
        );
        assert_eq!(
            build_pull_request_url("git@gitlab.com:acme/nexus.git", "feat/x", "main").as_deref(),
            Some(
                "https://gitlab.com/acme/nexus/-/merge_requests/new?merge_request[source_branch]=feat/x&merge_request[target_branch]=main"
            )
        );
        assert_eq!(
            build_pull_request_url("https://bitbucket.org/acme/nexus.git", "feat/y", "main")
                .as_deref(),
            Some("https://bitbucket.org/acme/nexus/pull-requests/new?source=feat/y&dest=main")
        );
        assert!(build_pull_request_url("file:///tmp/local", "main", "main").is_none());
    }
}

#[cfg(test)]
mod browser_url_tests {
    use super::validate_browser_url;

    #[test]
    fn accepts_plain_urls_with_query_strings() {
        assert!(validate_browser_url("https://github.com/o/r/issues/new?title=a&body=b%20c").is_ok());
        assert!(validate_browser_url("http://localhost:5173/").is_ok());
    }

    #[test]
    fn rejects_other_schemes_and_smuggled_arguments() {
        assert!(validate_browser_url("file:///C:/Windows/System32/calc.exe").is_err());
        assert!(validate_browser_url("javascript:alert(1)").is_err());
        assert!(validate_browser_url("https://x.com/\" & calc").is_err());
        assert!(validate_browser_url("https://x.com/ a").is_err());
        assert!(validate_browser_url("https://x.com/\nb").is_err());
    }
}
