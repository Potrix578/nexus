use std::path::{Path, PathBuf};
use std::sync::Arc;

use nexus_core::models::*;
use nexus_core::{ErrorPayload, NexusApplication, NexusResult};
use tauri::State;

pub type AppState = Arc<NexusApplication>;
type CmdResult<T> = Result<T, ErrorPayload>;

fn map_res<T>(r: NexusResult<T>) -> CmdResult<T> {
    r.map_err(|e| e.to_payload())
}

// =============================================================================
// System, Settings & Recovery
// =============================================================================

#[tauri::command]
pub fn get_startup_recovery(app: State<'_, AppState>) -> CmdResult<RecoveryReport> {
    Ok(app.startup_recovery())
}

#[tauri::command]
pub fn get_settings(app: State<'_, AppState>) -> CmdResult<AppSettings> {
    Ok(app.settings.get())
}

#[tauri::command]
pub fn update_settings(app: State<'_, AppState>, settings: AppSettings) -> CmdResult<AppSettings> {
    map_res(app.update_settings(settings))
}

#[tauri::command]
pub fn export_nexus_backup(app: State<'_, AppState>) -> CmdResult<NexusBackupBundle> {
    map_res(app.export_backup())
}

#[tauri::command]
pub fn import_nexus_backup(
    app: State<'_, AppState>,
    bundle: NexusBackupBundle,
) -> CmdResult<ImportBackupReport> {
    map_res(app.import_backup(bundle))
}

#[tauri::command]
pub async fn check_git_installation(app: State<'_, AppState>) -> CmdResult<GitInstallationInfo> {
    Ok(app.git.detect_git().await)
}

// =============================================================================
// Workspaces
// =============================================================================

#[tauri::command]
pub fn list_workspaces(app: State<'_, AppState>) -> CmdResult<Vec<Workspace>> {
    map_res(app.workspaces.list_workspaces())
}

#[tauri::command]
pub async fn add_workspace(
    app: State<'_, AppState>,
    path: String,
    name: Option<String>,
) -> CmdResult<Workspace> {
    map_res(app.workspaces.add_workspace(&path, name.as_deref()).await)
}

#[tauri::command]
pub fn remove_workspace(app: State<'_, AppState>, workspace_id: String) -> CmdResult<()> {
    map_res(app.workspaces.remove_workspace(&workspace_id))
}

#[tauri::command]
pub fn update_workspace_policy(
    app: State<'_, AppState>,
    workspace_id: String,
    policy: WorkspacePermissionPolicy,
) -> CmdResult<Workspace> {
    map_res(app.workspaces.update_policy(&workspace_id, policy))
}

#[tauri::command]
pub async fn inspect_workspace_git(
    app: State<'_, AppState>,
    workspace_id: String,
) -> CmdResult<GitRepoStatus> {
    map_res(app.workspaces.inspect_git(&workspace_id).await)
}

#[tauri::command]
pub fn list_workspace_files(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_dir: Option<String>,
    worktree_id: Option<String>,
) -> CmdResult<Vec<WorkspaceFileEntry>> {
    map_res(app.workspaces.list_files(
        &workspace_id,
        relative_dir.as_deref(),
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn read_workspace_file(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_path: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(app.workspaces.read_file_content(
        &workspace_id,
        &relative_path,
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn write_workspace_file(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_path: String,
    content: String,
    worktree_id: Option<String>,
) -> CmdResult<()> {
    map_res(app.workspaces.write_file_content(
        &workspace_id,
        &relative_path,
        &content,
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn search_workspace_files(
    app: State<'_, AppState>,
    workspace_id: String,
    query: String,
    case_sensitive: Option<bool>,
    worktree_id: Option<String>,
    limit: Option<usize>,
) -> CmdResult<Vec<WorkspaceSearchMatch>> {
    map_res(app.workspaces.search_files(
        &workspace_id,
        &query,
        case_sensitive.unwrap_or(false),
        worktree_id.as_deref(),
        limit.unwrap_or(200),
    ))
}

#[tauri::command]
pub async fn scan_listening_ports(app: State<'_, AppState>) -> CmdResult<Vec<ListeningPortInfo>> {
    Ok(app.scan_listening_ports().await)
}

// =============================================================================
// Agents
// =============================================================================

#[tauri::command]
pub async fn detect_agents(app: State<'_, AppState>) -> CmdResult<Vec<DetectedAgent>> {
    map_res(app.detect_agents().await)
}

#[tauri::command]
pub fn list_agent_profiles(app: State<'_, AppState>) -> CmdResult<Vec<AgentProfile>> {
    map_res(app.db.list_agent_profiles())
}

#[tauri::command]
pub fn save_agent_profile(
    app: State<'_, AppState>,
    input: SaveAgentProfileInput,
) -> CmdResult<AgentProfile> {
    map_res(app.save_agent_profile(input))
}

#[tauri::command]
pub fn delete_agent_profile(app: State<'_, AppState>, profile_id: String) -> CmdResult<()> {
    map_res(app.delete_agent_profile(&profile_id))
}

// =============================================================================
// Missions, Tasks & Dependencies
// =============================================================================

#[tauri::command]
pub fn list_missions(
    app: State<'_, AppState>,
    workspace_id: Option<String>,
) -> CmdResult<Vec<Mission>> {
    map_res(app.missions.list_missions(workspace_id.as_deref()))
}

#[tauri::command]
pub fn get_mission_detail(
    app: State<'_, AppState>,
    mission_id: String,
) -> CmdResult<MissionDetail> {
    map_res(app.missions.get_mission_detail(&mission_id))
}

#[tauri::command]
pub fn create_mission(
    app: State<'_, AppState>,
    input: CreateMissionInput,
) -> CmdResult<Mission> {
    map_res(app.missions.create_mission(input))
}

#[tauri::command]
pub fn update_mission(
    app: State<'_, AppState>,
    mission_id: String,
    input: UpdateMissionInput,
) -> CmdResult<Mission> {
    map_res(app.missions.update_mission(&mission_id, input))
}

#[tauri::command]
pub fn delete_mission(app: State<'_, AppState>, mission_id: String) -> CmdResult<()> {
    map_res(app.missions.delete_mission(&mission_id))
}

#[tauri::command]
pub fn clone_mission(app: State<'_, AppState>, mission_id: String) -> CmdResult<Mission> {
    map_res(app.clone_mission(&mission_id))
}

#[tauri::command]
pub fn create_task(app: State<'_, AppState>, input: CreateTaskInput) -> CmdResult<Task> {
    map_res(app.missions.create_task(input))
}

#[tauri::command]
pub fn update_task(
    app: State<'_, AppState>,
    task_id: String,
    input: UpdateTaskInput,
) -> CmdResult<Task> {
    map_res(app.missions.update_task(&task_id, input))
}

#[tauri::command]
pub fn delete_task(app: State<'_, AppState>, task_id: String) -> CmdResult<()> {
    map_res(app.missions.delete_task(&task_id))
}

#[tauri::command]
pub fn update_task_positions(
    app: State<'_, AppState>,
    updates: Vec<TaskPositionUpdate>,
) -> CmdResult<()> {
    map_res(app.missions.update_task_positions(&updates))
}

#[tauri::command]
pub fn add_task_dependency(
    app: State<'_, AppState>,
    mission_id: String,
    upstream_task_id: String,
    downstream_task_id: String,
) -> CmdResult<TaskDependency> {
    map_res(
        app.missions
            .add_dependency(&mission_id, &upstream_task_id, &downstream_task_id),
    )
}

#[tauri::command]
pub fn remove_task_dependency(app: State<'_, AppState>, dependency_id: String) -> CmdResult<()> {
    map_res(app.missions.remove_dependency(&dependency_id))
}

#[tauri::command]
pub fn list_mission_runs(
    app: State<'_, AppState>,
    mission_id: String,
) -> CmdResult<Vec<MissionRun>> {
    map_res(app.missions.list_mission_runs(&mission_id))
}

// =============================================================================
// Orchestration Control
// =============================================================================

#[tauri::command]
pub async fn start_mission(
    app: State<'_, AppState>,
    mission_id: String,
) -> CmdResult<MissionRun> {
    map_res(app.orchestration.start_mission(&mission_id).await)
}

#[tauri::command]
pub async fn recover_mission(
    app: State<'_, AppState>,
    mission_id: String,
) -> CmdResult<MissionRun> {
    map_res(app.orchestration.recover_mission(&mission_id).await)
}

#[tauri::command]
pub async fn pause_mission(app: State<'_, AppState>, mission_id: String) -> CmdResult<()> {
    map_res(app.orchestration.pause_mission(&mission_id).await)
}

#[tauri::command]
pub async fn resume_mission(app: State<'_, AppState>, mission_id: String) -> CmdResult<()> {
    map_res(app.orchestration.resume_mission(&mission_id).await)
}

#[tauri::command]
pub async fn stop_mission(app: State<'_, AppState>, mission_id: String) -> CmdResult<()> {
    map_res(app.orchestration.stop_mission(&mission_id).await)
}

#[tauri::command]
pub async fn pause_task(app: State<'_, AppState>, task_id: String) -> CmdResult<()> {
    map_res(app.orchestration.pause_task(&task_id).await)
}

#[tauri::command]
pub async fn resume_task(app: State<'_, AppState>, task_id: String) -> CmdResult<()> {
    map_res(app.orchestration.resume_task(&task_id).await)
}

#[tauri::command]
pub async fn retry_task(app: State<'_, AppState>, task_id: String) -> CmdResult<()> {
    map_res(app.orchestration.retry_task(&task_id).await)
}

#[tauri::command]
pub async fn cancel_task(app: State<'_, AppState>, task_id: String) -> CmdResult<()> {
    map_res(app.orchestration.cancel_task(&task_id).await)
}

// =============================================================================
// Sessions
// =============================================================================

#[tauri::command]
pub fn list_sessions(
    app: State<'_, AppState>,
    workspace_id: Option<String>,
    limit: Option<usize>,
) -> CmdResult<Vec<AgentSession>> {
    map_res(
        app.db
            .list_sessions(workspace_id.as_deref(), limit.unwrap_or(100)),
    )
}

#[tauri::command]
pub fn get_session(app: State<'_, AppState>, session_id: String) -> CmdResult<AgentSession> {
    map_res(app.db.get_session(&session_id))
}

#[tauri::command]
pub async fn send_session_instruction(
    app: State<'_, AppState>,
    session_id: String,
    text: String,
) -> CmdResult<()> {
    map_res(app.runtime.send_instruction(&session_id, &text).await)
}

#[tauri::command]
pub async fn terminate_session(app: State<'_, AppState>, session_id: String) -> CmdResult<()> {
    map_res(app.runtime.terminate_session(&session_id).await)
}

#[tauri::command]
pub async fn resume_session(
    app: State<'_, AppState>,
    session_id: String,
    follow_up_prompt: String,
) -> CmdResult<AgentSession> {
    let sess = map_res(app.db.get_session(&session_id))?;
    let ws = map_res(app.db.get_workspace(&sess.workspace_id))?;
    map_res(
        app.runtime
            .resume_session(
                &session_id,
                follow_up_prompt,
                ws.permission_policy.claude_permission_mode,
            )
            .await,
    )
}

// =============================================================================
// Git & Worktrees
// =============================================================================

#[tauri::command]
pub fn list_worktrees(
    app: State<'_, AppState>,
    workspace_id: Option<String>,
) -> CmdResult<Vec<WorktreeRecord>> {
    map_res(app.db.list_worktrees(workspace_id.as_deref()))
}

#[tauri::command]
pub async fn create_worktree(
    app: State<'_, AppState>,
    workspace_id: String,
    name: String,
    base_branch: Option<String>,
) -> CmdResult<CreateWorktreeResponse> {
    map_res(
        app.create_worktree(&workspace_id, &name, base_branch.as_deref())
            .await,
    )
}

#[tauri::command]
pub fn get_worktree_setup_config(
    app: State<'_, AppState>,
    workspace_id: String,
) -> CmdResult<WorktreeSetupConfig> {
    map_res(app.get_worktree_setup_config(&workspace_id))
}

#[tauri::command]
pub fn save_worktree_setup_config(
    app: State<'_, AppState>,
    workspace_id: String,
    config: WorktreeSetupConfig,
) -> CmdResult<WorktreeSetupConfig> {
    map_res(app.save_worktree_setup_config(&workspace_id, &config))
}

#[tauri::command]
pub fn open_context_externally(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    target_app: String,
) -> CmdResult<()> {
    map_res(app.open_context_externally(
        &workspace_id,
        worktree_id.as_deref(),
        &target_app,
    ))
}

#[tauri::command]
pub async fn inspect_workspace_diff(
    app: State<'_, AppState>,
    workspace_id: String,
) -> CmdResult<WorktreeDiffReport> {
    map_res(app.inspect_workspace_diff(&workspace_id).await)
}

#[tauri::command]
pub async fn get_git_context_status(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<GitContextStatus> {
    map_res(
        app.get_git_context_status(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_stage_files(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    paths: Vec<String>,
) -> CmdResult<()> {
    map_res(
        app.git_stage_files(&workspace_id, worktree_id.as_deref(), &paths)
            .await,
    )
}

#[tauri::command]
pub async fn git_unstage_files(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    paths: Vec<String>,
) -> CmdResult<()> {
    map_res(
        app.git_unstage_files(&workspace_id, worktree_id.as_deref(), &paths)
            .await,
    )
}

#[tauri::command]
pub async fn git_discard_file(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    path: String,
    untracked: bool,
) -> CmdResult<()> {
    map_res(
        app.git_discard_file(&workspace_id, worktree_id.as_deref(), &path, untracked)
            .await,
    )
}

#[tauri::command]
pub async fn git_commit_changes(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    message: String,
    stage_all_if_empty: Option<bool>,
) -> CmdResult<String> {
    map_res(
        app.git_commit_changes(
            &workspace_id,
            worktree_id.as_deref(),
            &message,
            stage_all_if_empty.unwrap_or(true),
        )
        .await,
    )
}

#[tauri::command]
pub async fn git_push_branch(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_push_branch(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_pull_branch(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_pull_branch(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_fetch_remote(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_fetch_remote(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_recent_commits(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    limit: Option<usize>,
) -> CmdResult<Vec<nexus_core::models::GitCommitSummary>> {
    map_res(
        app.git_recent_commits(&workspace_id, worktree_id.as_deref(), limit.unwrap_or(10))
            .await,
    )
}

#[tauri::command]
pub async fn git_open_pull_request(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_open_pull_request(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub fn list_workspace_file_index(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    limit: Option<usize>,
) -> CmdResult<Vec<String>> {
    map_res(app.workspaces.list_all_file_paths(
        &workspace_id,
        worktree_id.as_deref(),
        limit.unwrap_or(2500),
    ))
}

#[tauri::command]
pub fn detect_project_scripts(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<Vec<nexus_core::models::ProjectScript>> {
    map_res(
        app.workspaces
            .detect_project_scripts(&workspace_id, worktree_id.as_deref()),
    )
}

#[tauri::command]
pub fn create_workspace_file(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_path: String,
    content: Option<String>,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(app.workspaces.create_file(
        &workspace_id,
        &relative_path,
        content.as_deref().unwrap_or(""),
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn create_workspace_dir(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_path: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(app.workspaces.create_directory(
        &workspace_id,
        &relative_path,
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn rename_workspace_path(
    app: State<'_, AppState>,
    workspace_id: String,
    from_relative: String,
    to_relative: String,
    worktree_id: Option<String>,
) -> CmdResult<String> {
    map_res(app.workspaces.rename_path(
        &workspace_id,
        &from_relative,
        &to_relative,
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub fn delete_workspace_path(
    app: State<'_, AppState>,
    workspace_id: String,
    relative_path: String,
    worktree_id: Option<String>,
) -> CmdResult<()> {
    map_res(app.workspaces.delete_path(
        &workspace_id,
        &relative_path,
        worktree_id.as_deref(),
    ))
}

#[tauri::command]
pub async fn git_list_branches(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<Vec<nexus_core::models::GitBranchInfo>> {
    map_res(
        app.git_list_branches(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_checkout_branch(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    branch_name: String,
) -> CmdResult<String> {
    map_res(
        app.git_checkout_branch(&workspace_id, worktree_id.as_deref(), &branch_name)
            .await,
    )
}

#[tauri::command]
pub async fn git_create_branch(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    branch_name: String,
    start_point: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_create_branch(
            &workspace_id,
            worktree_id.as_deref(),
            &branch_name,
            start_point.as_deref(),
        )
        .await,
    )
}

#[tauri::command]
pub async fn git_list_stashes(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
) -> CmdResult<Vec<nexus_core::models::GitStashEntry>> {
    map_res(
        app.git_list_stashes(&workspace_id, worktree_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_stash_push(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    message: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_stash_push(&workspace_id, worktree_id.as_deref(), message.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_stash_pop(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    reference: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.git_stash_pop(&workspace_id, worktree_id.as_deref(), reference.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn git_inspect_commit_diff(
    app: State<'_, AppState>,
    workspace_id: String,
    worktree_id: Option<String>,
    commit_hash: String,
) -> CmdResult<WorktreeDiffReport> {
    map_res(
        app.git_inspect_commit_diff(&workspace_id, worktree_id.as_deref(), &commit_hash)
            .await,
    )
}

#[tauri::command]
pub fn open_external_url(app: State<'_, AppState>, url: String) -> CmdResult<()> {
    map_res(app.open_external_url(&url))
}

#[tauri::command]
pub fn list_prompt_templates(
    app: State<'_, AppState>,
) -> CmdResult<Vec<nexus_core::models::PromptTemplate>> {
    map_res(app.list_prompt_templates())
}

#[tauri::command]
pub fn save_prompt_template(
    app: State<'_, AppState>,
    input: nexus_core::models::SavePromptTemplateInput,
) -> CmdResult<nexus_core::models::PromptTemplate> {
    map_res(app.save_prompt_template(input))
}

#[tauri::command]
pub fn delete_prompt_template(app: State<'_, AppState>, id: String) -> CmdResult<()> {
    map_res(app.delete_prompt_template(&id))
}

#[tauri::command]
pub async fn refresh_worktree_status(
    app: State<'_, AppState>,
    worktree_id: String,
) -> CmdResult<WorktreeRecord> {
    map_res(app.git.refresh_worktree_status(&worktree_id).await)
}

#[tauri::command]
pub async fn inspect_worktree_diff(
    app: State<'_, AppState>,
    worktree_id: String,
) -> CmdResult<WorktreeDiffReport> {
    map_res(app.inspect_worktree_diff(&worktree_id).await)
}

#[tauri::command]
pub async fn check_worktree_conflicts(
    app: State<'_, AppState>,
    worktree_id: String,
    target_branch: Option<String>,
) -> CmdResult<(bool, Vec<String>)> {
    let wt = map_res(app.db.get_worktree(&worktree_id))?;
    let ws = map_res(app.db.get_workspace(&wt.workspace_id))?;
    let target = target_branch.unwrap_or(wt.base_branch);
    map_res(
        app.git
            .check_merge_conflicts(Path::new(&ws.root_path), &wt.branch_name, &target)
            .await,
    )
}

#[tauri::command]
pub async fn cleanup_worktree(
    app: State<'_, AppState>,
    worktree_id: String,
    delete_branch: bool,
    force: bool,
    approval_id: Option<String>,
) -> CmdResult<()> {
    map_res(
        app.cleanup_worktree(&worktree_id, delete_branch, force, approval_id.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn integrate_worktree(
    app: State<'_, AppState>,
    worktree_id: String,
    target_branch: String,
    commit_message: Option<String>,
    approval_id: Option<String>,
) -> CmdResult<String> {
    map_res(
        app.integrate_worktree(
            &worktree_id,
            &target_branch,
            commit_message.as_deref(),
            approval_id.as_deref(),
        )
        .await,
    )
}

// =============================================================================
// Terminals (portable-pty)
// =============================================================================

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn create_terminal(
    app: State<'_, AppState>,
    cwd: String,
    title: Option<String>,
    workspace_id: Option<String>,
    task_id: Option<String>,
    worktree_id: Option<String>,
    program: Option<String>,
    args: Option<Vec<String>>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> CmdResult<TerminalInfo> {
    let shell_override = program
        .filter(|s| !s.trim().is_empty())
        .or_else(|| app.settings.get().default_shell);
    map_res(app.terminals.create_terminal(
        PathBuf::from(cwd),
        shell_override,
        args.unwrap_or_default(),
        title,
        workspace_id,
        task_id,
        worktree_id,
        cols.unwrap_or(110),
        rows.unwrap_or(28),
    ))
}

#[tauri::command]
pub fn write_terminal(
    app: State<'_, AppState>,
    terminal_id: String,
    data: String,
) -> CmdResult<()> {
    map_res(app.terminals.write_input(&terminal_id, &data))
}

#[tauri::command]
pub fn resize_terminal(
    app: State<'_, AppState>,
    terminal_id: String,
    cols: u16,
    rows: u16,
) -> CmdResult<()> {
    map_res(app.terminals.resize(&terminal_id, cols, rows))
}

#[tauri::command]
pub fn close_terminal(app: State<'_, AppState>, terminal_id: String) -> CmdResult<()> {
    map_res(app.terminals.close_terminal(&terminal_id))
}

#[tauri::command]
pub fn list_terminals(app: State<'_, AppState>) -> CmdResult<Vec<TerminalInfo>> {
    map_res(app.terminals.list_terminals())
}

#[tauri::command]
pub fn get_terminal_scrollback(
    app: State<'_, AppState>,
    terminal_id: String,
) -> CmdResult<String> {
    map_res(app.terminals.get_scrollback(&terminal_id))
}

// =============================================================================
// Approvals & Execution Events
// =============================================================================

#[tauri::command]
pub fn list_approvals(
    app: State<'_, AppState>,
    pending_only: bool,
) -> CmdResult<Vec<ApprovalRequest>> {
    map_res(app.permissions.list_approvals(pending_only))
}

#[tauri::command]
pub fn resolve_approval(
    app: State<'_, AppState>,
    approval_id: String,
    scope: ApprovalDecisionScope,
) -> CmdResult<ApprovalRequest> {
    map_res(app.permissions.resolve_approval(&approval_id, scope))
}

#[tauri::command]
pub fn query_execution_events(
    app: State<'_, AppState>,
    mission_id: Option<String>,
    task_id: Option<String>,
    session_id: Option<String>,
    limit: Option<usize>,
) -> CmdResult<Vec<ExecutionEventRecord>> {
    map_res(app.db.query_execution_events(
        mission_id.as_deref(),
        task_id.as_deref(),
        session_id.as_deref(),
        limit.unwrap_or(200),
    ))
}
