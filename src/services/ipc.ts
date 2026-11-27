import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

import type {
  AgentProfile,
  AgentProvider,
  AgentSession,
  ApprovalDecisionScope,
  ApprovalPolicy,
  ApprovalRequest,
  AppSettings,
  CreateWorktreeResponse,
  DetectedAgent,
  ErrorPayload,
  ExecutionEventRecord,
  ExternalOpenTarget,
  GitBranchInfo,
  GitCommitSummary,
  GitContextStatus,
  GitInstallationInfo,
  GitRepoStatus,
  GitStashEntry,
  ImportBackupReport,
  ListeningPortInfo,
  Mission,
  MissionDetail,
  MissionRun,
  NexusBackupBundle,
  NexusEvent,
  ProjectScript,
  PromptTemplate,
  RecoveryReport,
  SavePromptTemplateInput,
  Task,
  TaskApprovalMode,
  TaskDependency,
  TaskExecutionMode,
  TaskPriority,
  TerminalInfo,
  Workspace,
  WorkspaceFileEntry,
  WorkspacePermissionPolicy,
  WorkspaceSearchMatch,
  WorktreeDiffReport,
  WorktreeRecord,
  WorktreeSetupConfig,
} from '@/types/nexus';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function formatIpcError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const payload = err as Partial<ErrorPayload> & { message?: string };
    if (payload.message) {
      return payload.code ? `[${payload.code}] ${payload.message}` : payload.message;
    }
  }
  return 'Unexpected backend error';
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(
      `NEXUS desktop runtime required for '${command}'. Launch via 'npm run tauri:dev' instead of a standalone browser.`,
    );
  }
  return invoke<T>(command, args);
}

export const nexusApi = {
  // Dialog
  async pickDirectory(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    const selected = await open({ directory: true, multiple: false, title: 'Select Local Git Repository' });
    return typeof selected === 'string' ? selected : null;
  },

  // Events
  subscribeEvents(handler: (event: NexusEvent) => void): Promise<UnlistenFn> {
    if (!isTauriRuntime()) {
      return Promise.resolve(() => {});
    }
    return listen<NexusEvent>('nexus://event', (ev) => handler(ev.payload));
  },

  // System & Settings
  getStartupRecovery: () => call<RecoveryReport>('get_startup_recovery'),
  getSettings: () => call<AppSettings>('get_settings'),
  updateSettings: (settings: AppSettings) => call<AppSettings>('update_settings', { settings }),
  exportNexusBackup: () => call<NexusBackupBundle>('export_nexus_backup'),
  importNexusBackup: (bundle: NexusBackupBundle) =>
    call<ImportBackupReport>('import_nexus_backup', { bundle }),
  checkGitInstallation: () => call<GitInstallationInfo>('check_git_installation'),

  // Workspaces
  listWorkspaces: () => call<Workspace[]>('list_workspaces'),
  addWorkspace: (path: string, name?: string) =>
    call<Workspace>('add_workspace', { path, name: name ?? null }),
  removeWorkspace: (workspaceId: string) =>
    call<void>('remove_workspace', { workspaceId }),
  updateWorkspacePolicy: (workspaceId: string, policy: WorkspacePermissionPolicy) =>
    call<Workspace>('update_workspace_policy', { workspaceId, policy }),
  inspectWorkspaceGit: (workspaceId: string) =>
    call<GitRepoStatus>('inspect_workspace_git', { workspaceId }),
  listWorkspaceFiles: (workspaceId: string, relativeDir?: string, worktreeId?: string | null) =>
    call<WorkspaceFileEntry[]>('list_workspace_files', {
      workspaceId,
      relativeDir: relativeDir ?? null,
      worktreeId: worktreeId ?? null,
    }),
  readWorkspaceFile: (workspaceId: string, relativePath: string, worktreeId?: string | null) =>
    call<string>('read_workspace_file', {
      workspaceId,
      relativePath,
      worktreeId: worktreeId ?? null,
    }),
  writeWorkspaceFile: (
    workspaceId: string,
    relativePath: string,
    content: string,
    worktreeId?: string | null,
  ) =>
    call<void>('write_workspace_file', {
      workspaceId,
      relativePath,
      content,
      worktreeId: worktreeId ?? null,
    }),
  searchWorkspaceFiles: (
    workspaceId: string,
    query: string,
    options?: { caseSensitive?: boolean; worktreeId?: string | null; limit?: number },
  ) =>
    call<WorkspaceSearchMatch[]>('search_workspace_files', {
      workspaceId,
      query,
      caseSensitive: options?.caseSensitive ?? false,
      worktreeId: options?.worktreeId ?? null,
      limit: options?.limit ?? 200,
    }),
  listWorkspaceFileIndex: (workspaceId: string, worktreeId?: string | null, limit = 2500) =>
    call<string[]>('list_workspace_file_index', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      limit,
    }),
  detectProjectScripts: (workspaceId: string, worktreeId?: string | null) =>
    call<ProjectScript[]>('detect_project_scripts', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  createWorkspaceFile: (
    workspaceId: string,
    relativePath: string,
    content = '',
    worktreeId?: string | null,
  ) =>
    call<string>('create_workspace_file', {
      workspaceId,
      relativePath,
      content,
      worktreeId: worktreeId ?? null,
    }),
  createWorkspaceDir: (workspaceId: string, relativePath: string, worktreeId?: string | null) =>
    call<string>('create_workspace_dir', {
      workspaceId,
      relativePath,
      worktreeId: worktreeId ?? null,
    }),
  renameWorkspacePath: (
    workspaceId: string,
    fromRelative: string,
    toRelative: string,
    worktreeId?: string | null,
  ) =>
    call<string>('rename_workspace_path', {
      workspaceId,
      fromRelative,
      toRelative,
      worktreeId: worktreeId ?? null,
    }),
  deleteWorkspacePath: (workspaceId: string, relativePath: string, worktreeId?: string | null) =>
    call<void>('delete_workspace_path', {
      workspaceId,
      relativePath,
      worktreeId: worktreeId ?? null,
    }),
  openExternalUrl: (url: string) => call<void>('open_external_url', { url }),
  listPromptTemplates: () => call<PromptTemplate[]>('list_prompt_templates'),
  savePromptTemplate: (input: SavePromptTemplateInput) =>
    call<PromptTemplate>('save_prompt_template', { input }),
  deletePromptTemplate: (id: string) => call<void>('delete_prompt_template', { id }),
  scanListeningPorts: () => call<ListeningPortInfo[]>('scan_listening_ports'),

  // Agents
  detectAgents: () => call<DetectedAgent[]>('detect_agents'),
  listAgentProfiles: () => call<AgentProfile[]>('list_agent_profiles'),
  saveAgentProfile: (input: {
    id?: string | null;
    provider: AgentProvider;
    display_name: string;
    executable_override: string | null;
    default_model: string | null;
    default_args: string[];
    env_allowlist: string[];
    enabled: boolean;
  }) => call<AgentProfile>('save_agent_profile', { input }),
  deleteAgentProfile: (profileId: string) =>
    call<void>('delete_agent_profile', { profileId }),

  // Missions & DAG
  listMissions: (workspaceId?: string | null) =>
    call<Mission[]>('list_missions', { workspaceId: workspaceId ?? null }),
  getMissionDetail: (missionId: string) =>
    call<MissionDetail>('get_mission_detail', { missionId }),
  createMission: (input: {
    workspace_id: string;
    name: string;
    description: string;
    max_concurrency?: number;
    approval_policy?: ApprovalPolicy;
    base_branch?: string | null;
  }) => call<Mission>('create_mission', { input }),
  updateMission: (
    missionId: string,
    input: {
      name?: string;
      description?: string;
      max_concurrency?: number;
      approval_policy?: ApprovalPolicy;
      base_branch?: string;
    },
  ) => call<Mission>('update_mission', { missionId, input }),
  deleteMission: (missionId: string) => call<void>('delete_mission', { missionId }),
  cloneMission: (missionId: string) => call<Mission>('clone_mission', { missionId }),

  createTask: (input: {
    mission_id: string;
    title: string;
    description: string;
    prompt: string;
    priority?: TaskPriority;
    execution_mode?: TaskExecutionMode;
    agent_profile_id?: string | null;
    model_override?: string | null;
    max_retries?: number;
    retry_backoff_secs?: number;
    timeout_secs?: number | null;
    approval_mode?: TaskApprovalMode;
    pos_x?: number;
    pos_y?: number;
  }) => call<Task>('create_task', { input }),
  updateTask: (
    taskId: string,
    input: {
      title?: string;
      description?: string;
      prompt?: string;
      priority?: TaskPriority;
      execution_mode?: TaskExecutionMode;
      agent_profile_id?: string | null;
      model_override?: string | null;
      max_retries?: number;
      retry_backoff_secs?: number;
      timeout_secs?: number | null;
      approval_mode?: TaskApprovalMode;
    },
  ) => call<Task>('update_task', { taskId, input }),
  deleteTask: (taskId: string) => call<void>('delete_task', { taskId }),
  updateTaskPositions: (updates: Array<{ task_id: string; pos_x: number; pos_y: number }>) =>
    call<void>('update_task_positions', { updates }),
  addTaskDependency: (missionId: string, upstreamTaskId: string, downstreamTaskId: string) =>
    call<TaskDependency>('add_task_dependency', {
      missionId,
      upstreamTaskId,
      downstreamTaskId,
    }),
  removeTaskDependency: (dependencyId: string) =>
    call<void>('remove_task_dependency', { dependencyId }),
  listMissionRuns: (missionId: string) =>
    call<MissionRun[]>('list_mission_runs', { missionId }),

  // Orchestration
  startMission: (missionId: string) => call<MissionRun>('start_mission', { missionId }),
  recoverMission: (missionId: string) => call<MissionRun>('recover_mission', { missionId }),
  pauseMission: (missionId: string) => call<void>('pause_mission', { missionId }),
  resumeMission: (missionId: string) => call<void>('resume_mission', { missionId }),
  stopMission: (missionId: string) => call<void>('stop_mission', { missionId }),
  pauseTask: (taskId: string) => call<void>('pause_task', { taskId }),
  resumeTask: (taskId: string) => call<void>('resume_task', { taskId }),
  retryTask: (taskId: string) => call<void>('retry_task', { taskId }),
  cancelTask: (taskId: string) => call<void>('cancel_task', { taskId }),

  // Sessions
  listSessions: (workspaceId?: string | null, limit = 100) =>
    call<AgentSession[]>('list_sessions', { workspaceId: workspaceId ?? null, limit }),
  getSession: (sessionId: string) => call<AgentSession>('get_session', { sessionId }),
  sendSessionInstruction: (sessionId: string, text: string) =>
    call<void>('send_session_instruction', { sessionId, text }),
  terminateSession: (sessionId: string) =>
    call<void>('terminate_session', { sessionId }),
  resumeSession: (sessionId: string, followUpPrompt: string) =>
    call<AgentSession>('resume_session', { sessionId, followUpPrompt }),

  // Git & Worktrees
  listWorktrees: (workspaceId?: string | null) =>
    call<WorktreeRecord[]>('list_worktrees', { workspaceId: workspaceId ?? null }),
  createWorktree: (workspaceId: string, name: string, baseBranch?: string | null) =>
    call<CreateWorktreeResponse>('create_worktree', {
      workspaceId,
      name,
      baseBranch: baseBranch ?? null,
    }),
  getWorktreeSetupConfig: (workspaceId: string) =>
    call<WorktreeSetupConfig>('get_worktree_setup_config', { workspaceId }),
  saveWorktreeSetupConfig: (workspaceId: string, config: WorktreeSetupConfig) =>
    call<WorktreeSetupConfig>('save_worktree_setup_config', { workspaceId, config }),
  openContextExternally: (
    workspaceId: string,
    targetApp: ExternalOpenTarget,
    worktreeId?: string | null,
  ) =>
    call<void>('open_context_externally', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      targetApp,
    }),
  inspectWorkspaceDiff: (workspaceId: string) =>
    call<WorktreeDiffReport>('inspect_workspace_diff', { workspaceId }),
  getGitContextStatus: (workspaceId: string, worktreeId?: string | null) =>
    call<GitContextStatus>('get_git_context_status', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitStageFiles: (workspaceId: string, paths: string[], worktreeId?: string | null) =>
    call<void>('git_stage_files', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      paths,
    }),
  gitUnstageFiles: (workspaceId: string, paths: string[], worktreeId?: string | null) =>
    call<void>('git_unstage_files', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      paths,
    }),
  gitDiscardFile: (
    workspaceId: string,
    path: string,
    untracked: boolean,
    worktreeId?: string | null,
  ) =>
    call<void>('git_discard_file', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      path,
      untracked,
    }),
  gitCommitChanges: (
    workspaceId: string,
    message: string,
    options?: { worktreeId?: string | null; stageAllIfEmpty?: boolean },
  ) =>
    call<string>('git_commit_changes', {
      workspaceId,
      worktreeId: options?.worktreeId ?? null,
      message,
      stageAllIfEmpty: options?.stageAllIfEmpty ?? true,
    }),
  gitPushBranch: (workspaceId: string, worktreeId?: string | null) =>
    call<string>('git_push_branch', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitPullBranch: (workspaceId: string, worktreeId?: string | null) =>
    call<string>('git_pull_branch', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitFetchRemote: (workspaceId: string, worktreeId?: string | null) =>
    call<string>('git_fetch_remote', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitRecentCommits: (workspaceId: string, worktreeId?: string | null, limit = 10) =>
    call<GitCommitSummary[]>('git_recent_commits', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      limit,
    }),
  gitOpenPullRequest: (workspaceId: string, worktreeId?: string | null) =>
    call<string>('git_open_pull_request', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitListBranches: (workspaceId: string, worktreeId?: string | null) =>
    call<GitBranchInfo[]>('git_list_branches', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitCheckoutBranch: (workspaceId: string, branchName: string, worktreeId?: string | null) =>
    call<string>('git_checkout_branch', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      branchName,
    }),
  gitCreateBranch: (
    workspaceId: string,
    branchName: string,
    options?: { worktreeId?: string | null; startPoint?: string | null },
  ) =>
    call<string>('git_create_branch', {
      workspaceId,
      worktreeId: options?.worktreeId ?? null,
      branchName,
      startPoint: options?.startPoint ?? null,
    }),
  gitListStashes: (workspaceId: string, worktreeId?: string | null) =>
    call<GitStashEntry[]>('git_list_stashes', {
      workspaceId,
      worktreeId: worktreeId ?? null,
    }),
  gitStashPush: (workspaceId: string, message?: string | null, worktreeId?: string | null) =>
    call<string>('git_stash_push', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      message: message ?? null,
    }),
  gitStashPop: (workspaceId: string, reference?: string | null, worktreeId?: string | null) =>
    call<string>('git_stash_pop', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      reference: reference ?? null,
    }),
  gitInspectCommitDiff: (workspaceId: string, commitHash: string, worktreeId?: string | null) =>
    call<WorktreeDiffReport>('git_inspect_commit_diff', {
      workspaceId,
      worktreeId: worktreeId ?? null,
      commitHash,
    }),
  refreshWorktreeStatus: (worktreeId: string) =>
    call<WorktreeRecord>('refresh_worktree_status', { worktreeId }),
  inspectWorktreeDiff: (worktreeId: string) =>
    call<WorktreeDiffReport>('inspect_worktree_diff', { worktreeId }),
  checkWorktreeConflicts: (worktreeId: string, targetBranch?: string | null) =>
    call<[boolean, string[]]>('check_worktree_conflicts', {
      worktreeId,
      targetBranch: targetBranch ?? null,
    }),
  cleanupWorktree: (
    worktreeId: string,
    deleteBranch: boolean,
    force: boolean,
    approvalId?: string | null,
  ) =>
    call<void>('cleanup_worktree', {
      worktreeId,
      deleteBranch,
      force,
      approvalId: approvalId ?? null,
    }),
  integrateWorktree: (
    worktreeId: string,
    targetBranch: string,
    commitMessage?: string | null,
    approvalId?: string | null,
  ) =>
    call<string>('integrate_worktree', {
      worktreeId,
      targetBranch,
      commitMessage: commitMessage ?? null,
      approvalId: approvalId ?? null,
    }),

  // Terminals
  createTerminal: (input: {
    cwd: string;
    title?: string | null;
    workspaceId?: string | null;
    taskId?: string | null;
    worktreeId?: string | null;
    program?: string | null;
    args?: string[] | null;
    cols?: number;
    rows?: number;
  }) =>
    call<TerminalInfo>('create_terminal', {
      cwd: input.cwd,
      title: input.title ?? null,
      workspaceId: input.workspaceId ?? null,
      taskId: input.taskId ?? null,
      worktreeId: input.worktreeId ?? null,
      program: input.program ?? null,
      args: input.args ?? null,
      cols: input.cols ?? 110,
      rows: input.rows ?? 28,
    }),
  writeTerminal: (terminalId: string, data: string) =>
    call<void>('write_terminal', { terminalId, data }),
  resizeTerminal: (terminalId: string, cols: number, rows: number) =>
    call<void>('resize_terminal', { terminalId, cols, rows }),
  closeTerminal: (terminalId: string) => call<void>('close_terminal', { terminalId }),
  listTerminals: () => call<TerminalInfo[]>('list_terminals'),
  getTerminalScrollback: (terminalId: string) =>
    call<string>('get_terminal_scrollback', { terminalId }),

  // Approvals & Events
  listApprovals: (pendingOnly = false) =>
    call<ApprovalRequest[]>('list_approvals', { pendingOnly }),
  resolveApproval: (approvalId: string, scope: ApprovalDecisionScope) =>
    call<ApprovalRequest>('resolve_approval', { approvalId, scope }),
  queryExecutionEvents: (params: {
    missionId?: string | null;
    taskId?: string | null;
    sessionId?: string | null;
    limit?: number;
  }) =>
    call<ExecutionEventRecord[]>('query_execution_events', {
      missionId: params.missionId ?? null,
      taskId: params.taskId ?? null,
      sessionId: params.sessionId ?? null,
      limit: params.limit ?? 200,
    }),
};
