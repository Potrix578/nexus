export type ApprovalPolicy = 'ask_before_run' | 'allow_isolated_worktree' | 'deny';

export interface WorkspacePermissionPolicy {
  agent_launch: ApprovalPolicy;
  protected_git_ops: ApprovalPolicy;
  shell_execution: ApprovalPolicy;
  protected_branches: string[];
  claude_permission_mode: string;
}

export interface Workspace {
  id: string;
  name: string;
  root_path: string;
  default_branch: string | null;
  permission_policy: WorkspacePermissionPolicy;
  created_at: string;
  updated_at: string;
}

export interface GitInstallationInfo {
  installed: boolean;
  version: string | null;
  executable_path: string | null;
  error: string | null;
}

export interface GitRepoStatus {
  is_git_repo: boolean;
  current_branch: string | null;
  head_commit: string | null;
  default_branch: string | null;
  is_dirty: boolean;
  changed_files_count: number;
  untracked_files_count: number;
  active_worktree_count: number;
  error: string | null;
}

export type AgentProvider =
  | 'claude_code'
  | 'codex'
  | 'antigravity_cli'
  | 'gemini_cli'
  | 'opencode'
  | 'generic_cli';

export interface AgentCapabilities {
  supports_structured_stream: boolean;
  supports_resume: boolean;
  supports_model_selection: boolean;
  supports_interrupt: boolean;
  supports_permission_mode: boolean;
  supports_pty_interactive: boolean;
  supports_multi_turn: boolean;
}

export interface AgentProfile {
  id: string;
  provider: AgentProvider;
  display_name: string;
  executable_override: string | null;
  default_model: string | null;
  default_args: string[];
  env_allowlist: string[];
  enabled: boolean;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

export interface DetectedAgent {
  profile_id: string;
  provider: AgentProvider;
  agent_name: string;
  installed: boolean;
  executable_path: string | null;
  version: string | null;
  capabilities: AgentCapabilities;
  default_model: string | null;
  available_models: string[];
  detection_error: string | null;
  checked_at: string;
}

export type MissionStatus =
  | 'draft'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface Mission {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  status: MissionStatus;
  max_concurrency: number;
  approval_policy: ApprovalPolicy;
  base_branch: string | null;
  created_at: string;
  updated_at: string;
}

export interface MissionRun {
  id: string;
  mission_id: string;
  run_number: number;
  status: MissionStatus;
  started_at: string;
  finished_at: string | null;
  total_tasks: number;
  succeeded_tasks: number;
  failed_tasks: number;
  cancelled_tasks: number;
}

export type TaskState =
  | 'pending'
  | 'ready'
  | 'running'
  | 'waiting_approval'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'blocked';

export type TaskPriority = 'low' | 'normal' | 'high' | 'critical';
export type TaskExecutionMode = 'write_isolated' | 'read_only';
export type TaskApprovalMode = 'inherit' | 'always_ask' | 'auto_in_worktree';

export interface Task {
  id: string;
  mission_id: string;
  title: string;
  description: string;
  prompt: string;
  state: TaskState;
  priority: TaskPriority;
  execution_mode: TaskExecutionMode;
  agent_profile_id: string | null;
  model_override: string | null;
  max_retries: number;
  retry_count: number;
  retry_backoff_secs: number;
  timeout_secs: number | null;
  approval_mode: TaskApprovalMode;
  pos_x: number;
  pos_y: number;
  current_session_id: string | null;
  current_worktree_id: string | null;
  last_error: string | null;
  paused: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskDependency {
  id: string;
  mission_id: string;
  upstream_task_id: string;
  downstream_task_id: string;
}

export interface MissionDetail {
  mission: Mission;
  tasks: Task[];
  dependencies: TaskDependency[];
  runs: MissionRun[];
}

export type WorktreeStatus = 'active' | 'dirty' | 'conflicted' | 'cleaned' | 'orphaned';

export interface WorktreeRecord {
  id: string;
  workspace_id: string;
  mission_id: string | null;
  task_id: string | null;
  branch_name: string;
  base_commit: string;
  base_branch: string;
  path: string;
  status: WorktreeStatus;
  changed_files_count: number;
  created_at: string;
  cleaned_at: string | null;
}

export interface WorktreeFileDiff {
  path: string;
  status: string;
  original_content: string;
  modified_content: string;
  unified_diff: string;
  language: string;
  insertions: number;
  deletions: number;
}

export interface WorktreeDiffReport {
  worktree_id: string;
  branch_name: string;
  base_branch: string;
  base_commit: string;
  files: WorktreeFileDiff[];
  has_conflicts: boolean;
  conflict_files: string[];
}

export type SessionTransport = 'structured_pipe' | 'pty';
export type SessionRuntimeState =
  | 'starting'
  | 'running'
  | 'waiting_approval'
  | 'idle'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface SessionMetrics {
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  duration_ms: number;
  tool_calls: number;
  turns: number;
}

export interface AgentSession {
  id: string;
  mission_run_id: string | null;
  mission_id: string | null;
  task_id: string | null;
  workspace_id: string;
  worktree_id: string | null;
  worktree_path: string | null;
  agent_profile_id: string;
  provider: AgentProvider;
  external_session_id: string | null;
  transport: SessionTransport;
  runtime_state: SessionRuntimeState;
  pid: number | null;
  model: string | null;
  started_at: string;
  ended_at: string | null;
  exit_code: number | null;
  error_message: string | null;
  metrics: SessionMetrics;
}

export type ApprovalKind =
  | 'task_execution'
  | 'command_execution'
  | 'git_integration'
  | 'worktree_force_delete';

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';
export type ApprovalDecisionScope = 'once' | 'mission' | 'denied';

export interface ApprovalRequest {
  id: string;
  workspace_id: string;
  mission_id: string | null;
  task_id: string | null;
  session_id: string | null;
  kind: ApprovalKind;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  decision_scope: ApprovalDecisionScope | null;
  decided_at: string | null;
  created_at: string;
}

export interface ExecutionEventRecord {
  id: number;
  event_id: string;
  timestamp: string;
  category: string;
  level: string;
  workspace_id: string | null;
  mission_id: string | null;
  mission_run_id: string | null;
  task_id: string | null;
  session_id: string | null;
  kind: string;
  message: string;
  payload: Record<string, unknown>;
}

export interface TerminalInfo {
  id: string;
  title: string;
  cwd: string;
  shell: string;
  workspace_id: string | null;
  task_id: string | null;
  worktree_id: string | null;
  cols: number;
  rows: number;
  running: boolean;
  created_at: string;
}

export type AppTheme = 'obsidian' | 'midnight' | 'high_contrast';

export interface AppSettings {
  default_max_concurrency: number;
  worktree_root_dir: string;
  default_shell: string | null;
  default_approval_policy: ApprovalPolicy;
  redact_secrets: boolean;
  custom_redaction_patterns: string[];
  telemetry_enabled: boolean;
  sound_notifications: boolean;
  desktop_notifications: boolean;
  terminal_font_size: number;
  editor_font_size: number;
  theme: AppTheme;
}

export interface NexusBackupBundle {
  version: number;
  exported_at: string;
  settings: AppSettings;
  agent_profiles: AgentProfile[];
  prompt_templates: PromptTemplate[];
}

export interface ImportBackupReport {
  restored_settings: boolean;
  imported_agents: number;
  imported_prompts: number;
}

export interface RecoveryReport {
  interrupted_mission_ids: string[];
  interrupted_task_ids: string[];
  interrupted_session_ids: string[];
  preserved_worktrees: number;
}

export interface ErrorPayload {
  code: string;
  message: string;
  recoverable: boolean;
  details: string | null;
}

export interface WorkspaceFileEntry {
  path: string;
  name: string;
  is_dir: boolean;
  size_bytes: number;
}

export interface WorkspaceSearchMatch {
  path: string;
  line_number: number;
  column: number;
  line_text: string;
}

export interface ListeningPortInfo {
  port: number;
  address: string;
  pid: number;
  process_name: string;
  url: string;
}

export interface GitContextFileEntry {
  path: string;
  index_status: string;
  worktree_status: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitContextStatus {
  branch: string | null;
  ahead: number;
  behind: number;
  has_remote: boolean;
  files: GitContextFileEntry[];
}

export interface GitCommitSummary {
  hash: string;
  short_hash: string;
  subject: string;
  author: string;
  relative_time: string;
}

export interface ProjectScript {
  name: string;
  command: string;
  source: string;
}

export interface GitBranchInfo {
  name: string;
  is_current: boolean;
  upstream: string | null;
}

export interface GitStashEntry {
  index: number;
  reference: string;
  message: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  body: string;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface SavePromptTemplateInput {
  id?: string | null;
  title: string;
  category: string;
  body: string;
}

export interface WorktreeSetupConfig {
  copy_files: string[];
  setup_commands: string[];
}

export interface WorktreeSetupReport {
  copied_files: string[];
  missing_files: string[];
  setup_commands: string[];
}

export interface CreateWorktreeResponse {
  worktree: WorktreeRecord;
  setup_report: WorktreeSetupReport;
}

export type ExternalOpenTarget = 'explorer' | 'vscode' | 'cursor';

export type NexusEvent =
  | {
      type: 'mission_status_changed';
      mission_id: string;
      mission_run_id: string | null;
      status: MissionStatus;
      timestamp: string;
    }
  | {
      type: 'task_state_changed';
      mission_id: string;
      task_id: string;
      previous_state: TaskState;
      new_state: TaskState;
      reason: string | null;
      timestamp: string;
    }
  | {
      type: 'agent_detection_updated';
      agents: DetectedAgent[];
      timestamp: string;
    }
  | {
      type: 'agent_session_started';
      session: AgentSession;
    }
  | {
      type: 'agent_session_event';
      session_id: string;
      mission_id: string | null;
      task_id: string | null;
      kind: string;
      message: string;
      payload: Record<string, unknown>;
      timestamp: string;
    }
  | {
      type: 'agent_session_ended';
      session: AgentSession;
    }
  | {
      type: 'worktree_created';
      worktree: WorktreeRecord;
    }
  | {
      type: 'worktree_updated';
      worktree: WorktreeRecord;
    }
  | {
      type: 'worktree_cleaned';
      worktree_id: string;
      workspace_id: string;
      timestamp: string;
    }
  | {
      type: 'terminal_output';
      terminal_id: string;
      data: string;
      timestamp: string;
    }
  | {
      type: 'terminal_exited';
      terminal_id: string;
      exit_code: number | null;
      timestamp: string;
    }
  | {
      type: 'approval_requested';
      approval: ApprovalRequest;
    }
  | {
      type: 'approval_resolved';
      approval: ApprovalRequest;
    }
  | {
      type: 'recovery_detected';
      report: RecoveryReport;
      timestamp: string;
    }
  | {
      type: 'system_notification';
      level: string;
      title: string;
      message: string;
      timestamp: string;
    };

export type NavSection =
  | 'workbench'
  | 'command_center'
  | 'workspaces'
  | 'orchestration'
  | 'agents'
  | 'sessions'
  | 'terminals'
  | 'git_worktrees'
  | 'code_review'
  | 'editor'
  | 'usage'
  | 'settings';
