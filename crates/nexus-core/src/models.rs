use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalPolicy {
    AskBeforeRun,
    AllowIsolatedWorktree,
    Deny,
}

impl Default for ApprovalPolicy {
    fn default() -> Self {
        Self::AskBeforeRun
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspacePermissionPolicy {
    pub agent_launch: ApprovalPolicy,
    pub protected_git_ops: ApprovalPolicy,
    pub shell_execution: ApprovalPolicy,
    pub protected_branches: Vec<String>,
    pub claude_permission_mode: String,
}

impl Default for WorkspacePermissionPolicy {
    fn default() -> Self {
        Self {
            agent_launch: ApprovalPolicy::AskBeforeRun,
            protected_git_ops: ApprovalPolicy::AskBeforeRun,
            shell_execution: ApprovalPolicy::AllowIsolatedWorktree,
            protected_branches: vec!["main".to_string(), "master".to_string()],
            claude_permission_mode: "acceptEdits".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub root_path: String,
    pub default_branch: Option<String>,
    pub permission_policy: WorkspacePermissionPolicy,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitInstallationInfo {
    pub installed: bool,
    pub version: Option<String>,
    pub executable_path: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitRepoStatus {
    pub is_git_repo: bool,
    pub current_branch: Option<String>,
    pub head_commit: Option<String>,
    pub default_branch: Option<String>,
    pub is_dirty: bool,
    pub changed_files_count: usize,
    pub untracked_files_count: usize,
    pub active_worktree_count: usize,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentProvider {
    ClaudeCode,
    Codex,
    AntigravityCli,
    GeminiCli,
    OpenCode,
    GenericCli,
}

impl AgentProvider {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude_code",
            Self::Codex => "codex",
            Self::AntigravityCli => "antigravity_cli",
            Self::GeminiCli => "gemini_cli",
            Self::OpenCode => "opencode",
            Self::GenericCli => "generic_cli",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "claude_code" => Some(Self::ClaudeCode),
            "codex" => Some(Self::Codex),
            "antigravity_cli" => Some(Self::AntigravityCli),
            "gemini_cli" => Some(Self::GeminiCli),
            "opencode" => Some(Self::OpenCode),
            "generic_cli" => Some(Self::GenericCli),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentCapabilities {
    pub supports_structured_stream: bool,
    pub supports_resume: bool,
    pub supports_model_selection: bool,
    pub supports_interrupt: bool,
    pub supports_permission_mode: bool,
    pub supports_pty_interactive: bool,
    pub supports_multi_turn: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentProfile {
    pub id: String,
    pub provider: AgentProvider,
    pub display_name: String,
    pub executable_override: Option<String>,
    pub default_model: Option<String>,
    pub default_args: Vec<String>,
    pub env_allowlist: Vec<String>,
    pub enabled: bool,
    pub is_custom: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedAgent {
    pub profile_id: String,
    pub provider: AgentProvider,
    pub agent_name: String,
    pub installed: bool,
    pub executable_path: Option<String>,
    pub version: Option<String>,
    pub capabilities: AgentCapabilities,
    pub default_model: Option<String>,
    pub available_models: Vec<String>,
    pub detection_error: Option<String>,
    pub checked_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MissionStatus {
    Draft,
    Running,
    Paused,
    Completed,
    Failed,
    Cancelled,
    Interrupted,
}

impl MissionStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Running => "running",
            Self::Paused => "paused",
            Self::Completed => "completed",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::Interrupted => "interrupted",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "draft" => Self::Draft,
            "running" => Self::Running,
            "paused" => Self::Paused,
            "completed" => Self::Completed,
            "failed" => Self::Failed,
            "cancelled" => Self::Cancelled,
            "interrupted" => Self::Interrupted,
            _ => Self::Draft,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Mission {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub description: String,
    pub status: MissionStatus,
    pub max_concurrency: usize,
    pub approval_policy: ApprovalPolicy,
    pub base_branch: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MissionRun {
    pub id: String,
    pub mission_id: String,
    pub run_number: i64,
    pub status: MissionStatus,
    pub started_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
    pub total_tasks: usize,
    pub succeeded_tasks: usize,
    pub failed_tasks: usize,
    pub cancelled_tasks: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskState {
    Pending,
    Ready,
    Running,
    WaitingApproval,
    Succeeded,
    Failed,
    Cancelled,
    Blocked,
}

impl TaskState {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Ready => "ready",
            Self::Running => "running",
            Self::WaitingApproval => "waiting_approval",
            Self::Succeeded => "succeeded",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::Blocked => "blocked",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "pending" => Self::Pending,
            "ready" => Self::Ready,
            "running" => Self::Running,
            "waiting_approval" => Self::WaitingApproval,
            "succeeded" => Self::Succeeded,
            "failed" => Self::Failed,
            "cancelled" => Self::Cancelled,
            "blocked" => Self::Blocked,
            _ => Self::Pending,
        }
    }

    pub fn is_terminal(&self) -> bool {
        matches!(self, Self::Succeeded | Self::Failed | Self::Cancelled)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskPriority {
    Low = 0,
    Normal = 1,
    High = 2,
    Critical = 3,
}

impl Default for TaskPriority {
    fn default() -> Self {
        Self::Normal
    }
}

impl TaskPriority {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Normal => "normal",
            Self::High => "high",
            Self::Critical => "critical",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "low" => Self::Low,
            "high" => Self::High,
            "critical" => Self::Critical,
            _ => Self::Normal,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskExecutionMode {
    WriteIsolated,
    ReadOnly,
}

impl Default for TaskExecutionMode {
    fn default() -> Self {
        Self::WriteIsolated
    }
}

impl TaskExecutionMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::WriteIsolated => "write_isolated",
            Self::ReadOnly => "read_only",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "read_only" => Self::ReadOnly,
            _ => Self::WriteIsolated,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskApprovalMode {
    Inherit,
    AlwaysAsk,
    AutoInWorktree,
}

impl Default for TaskApprovalMode {
    fn default() -> Self {
        Self::Inherit
    }
}

impl TaskApprovalMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Inherit => "inherit",
            Self::AlwaysAsk => "always_ask",
            Self::AutoInWorktree => "auto_in_worktree",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "always_ask" => Self::AlwaysAsk,
            "auto_in_worktree" => Self::AutoInWorktree,
            _ => Self::Inherit,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub mission_id: String,
    pub title: String,
    pub description: String,
    pub prompt: String,
    pub state: TaskState,
    pub priority: TaskPriority,
    pub execution_mode: TaskExecutionMode,
    pub agent_profile_id: Option<String>,
    pub model_override: Option<String>,
    pub max_retries: u32,
    pub retry_count: u32,
    pub retry_backoff_secs: u64,
    pub timeout_secs: Option<u64>,
    pub approval_mode: TaskApprovalMode,
    pub pos_x: f64,
    pub pos_y: f64,
    pub current_session_id: Option<String>,
    pub current_worktree_id: Option<String>,
    pub last_error: Option<String>,
    pub paused: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskDependency {
    pub id: String,
    pub mission_id: String,
    pub upstream_task_id: String,
    pub downstream_task_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MissionDetail {
    pub mission: Mission,
    pub tasks: Vec<Task>,
    pub dependencies: Vec<TaskDependency>,
    pub runs: Vec<MissionRun>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorktreeStatus {
    Active,
    Dirty,
    Conflicted,
    Cleaned,
    Orphaned,
}

impl WorktreeStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Dirty => "dirty",
            Self::Conflicted => "conflicted",
            Self::Cleaned => "cleaned",
            Self::Orphaned => "orphaned",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "dirty" => Self::Dirty,
            "conflicted" => Self::Conflicted,
            "cleaned" => Self::Cleaned,
            "orphaned" => Self::Orphaned,
            _ => Self::Active,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorktreeRecord {
    pub id: String,
    pub workspace_id: String,
    pub mission_id: Option<String>,
    pub task_id: Option<String>,
    pub branch_name: String,
    pub base_commit: String,
    pub base_branch: String,
    pub path: String,
    pub status: WorktreeStatus,
    pub changed_files_count: usize,
    pub created_at: DateTime<Utc>,
    pub cleaned_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorktreeFileDiff {
    pub path: String,
    pub status: String,
    pub original_content: String,
    pub modified_content: String,
    pub unified_diff: String,
    pub language: String,
    pub insertions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorktreeDiffReport {
    pub worktree_id: String,
    pub branch_name: String,
    pub base_branch: String,
    pub base_commit: String,
    pub files: Vec<WorktreeFileDiff>,
    pub has_conflicts: bool,
    pub conflict_files: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionTransport {
    StructuredPipe,
    Pty,
}

impl SessionTransport {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::StructuredPipe => "structured_pipe",
            Self::Pty => "pty",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "pty" => Self::Pty,
            _ => Self::StructuredPipe,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionRuntimeState {
    Starting,
    Running,
    WaitingApproval,
    Idle,
    Completed,
    Failed,
    Cancelled,
    Interrupted,
}

impl SessionRuntimeState {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Starting => "starting",
            Self::Running => "running",
            Self::WaitingApproval => "waiting_approval",
            Self::Idle => "idle",
            Self::Completed => "completed",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::Interrupted => "interrupted",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "starting" => Self::Starting,
            "running" => Self::Running,
            "waiting_approval" => Self::WaitingApproval,
            "idle" => Self::Idle,
            "completed" => Self::Completed,
            "failed" => Self::Failed,
            "cancelled" => Self::Cancelled,
            "interrupted" => Self::Interrupted,
            _ => Self::Failed,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SessionMetrics {
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cost_usd: f64,
    pub duration_ms: u64,
    pub tool_calls: u64,
    pub turns: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentSession {
    pub id: String,
    pub mission_run_id: Option<String>,
    pub mission_id: Option<String>,
    pub task_id: Option<String>,
    pub workspace_id: String,
    pub worktree_id: Option<String>,
    pub worktree_path: Option<String>,
    pub agent_profile_id: String,
    pub provider: AgentProvider,
    pub external_session_id: Option<String>,
    pub transport: SessionTransport,
    pub runtime_state: SessionRuntimeState,
    pub pid: Option<u32>,
    pub model: Option<String>,
    pub started_at: DateTime<Utc>,
    pub ended_at: Option<DateTime<Utc>>,
    pub exit_code: Option<i32>,
    pub error_message: Option<String>,
    pub metrics: SessionMetrics,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalKind {
    TaskExecution,
    CommandExecution,
    GitIntegration,
    WorktreeForceDelete,
}

impl ApprovalKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::TaskExecution => "task_execution",
            Self::CommandExecution => "command_execution",
            Self::GitIntegration => "git_integration",
            Self::WorktreeForceDelete => "worktree_force_delete",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "command_execution" => Self::CommandExecution,
            "git_integration" => Self::GitIntegration,
            "worktree_force_delete" => Self::WorktreeForceDelete,
            _ => Self::TaskExecution,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Denied,
    Expired,
}

impl ApprovalStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Approved => "approved",
            Self::Denied => "denied",
            Self::Expired => "expired",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "approved" => Self::Approved,
            "denied" => Self::Denied,
            "expired" => Self::Expired,
            _ => Self::Pending,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalDecisionScope {
    Once,
    Mission,
    Denied,
}

impl ApprovalDecisionScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Once => "once",
            Self::Mission => "mission",
            Self::Denied => "denied",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "once" => Some(Self::Once),
            "mission" => Some(Self::Mission),
            "denied" => Some(Self::Denied),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub id: String,
    pub workspace_id: String,
    pub mission_id: Option<String>,
    pub task_id: Option<String>,
    pub session_id: Option<String>,
    pub kind: ApprovalKind,
    pub title: String,
    pub description: String,
    pub payload: Value,
    pub status: ApprovalStatus,
    pub decision_scope: Option<ApprovalDecisionScope>,
    pub decided_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionEventRecord {
    pub id: i64,
    pub event_id: String,
    pub timestamp: DateTime<Utc>,
    pub category: String,
    pub level: String,
    pub workspace_id: Option<String>,
    pub mission_id: Option<String>,
    pub mission_run_id: Option<String>,
    pub task_id: Option<String>,
    pub session_id: Option<String>,
    pub kind: String,
    pub message: String,
    pub payload: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TerminalInfo {
    pub id: String,
    pub title: String,
    pub cwd: String,
    pub shell: String,
    pub workspace_id: Option<String>,
    pub task_id: Option<String>,
    pub worktree_id: Option<String>,
    pub cols: u16,
    pub rows: u16,
    pub running: bool,
    pub created_at: DateTime<Utc>,
}

fn default_true() -> bool {
    true
}

fn default_terminal_font_size() -> u16 {
    12
}

fn default_editor_font_size() -> u16 {
    13
}

fn default_theme() -> String {
    "obsidian".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub default_max_concurrency: usize,
    pub worktree_root_dir: String,
    pub default_shell: Option<String>,
    pub default_approval_policy: ApprovalPolicy,
    pub redact_secrets: bool,
    pub custom_redaction_patterns: Vec<String>,
    pub telemetry_enabled: bool,
    #[serde(default = "default_true")]
    pub sound_notifications: bool,
    #[serde(default = "default_true")]
    pub desktop_notifications: bool,
    #[serde(default = "default_terminal_font_size")]
    pub terminal_font_size: u16,
    #[serde(default = "default_editor_font_size")]
    pub editor_font_size: u16,
    #[serde(default = "default_theme")]
    pub theme: String,
}

impl AppSettings {
    pub fn default_with_worktree_root(worktree_root_dir: String) -> Self {
        Self {
            default_max_concurrency: 3,
            worktree_root_dir,
            default_shell: None,
            default_approval_policy: ApprovalPolicy::AskBeforeRun,
            redact_secrets: true,
            custom_redaction_patterns: Vec::new(),
            telemetry_enabled: false,
            sound_notifications: true,
            desktop_notifications: true,
            terminal_font_size: default_terminal_font_size(),
            editor_font_size: default_editor_font_size(),
            theme: default_theme(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RecoveryReport {
    pub interrupted_mission_ids: Vec<String>,
    pub interrupted_task_ids: Vec<String>,
    pub interrupted_session_ids: Vec<String>,
    pub preserved_worktrees: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskPositionUpdate {
    pub task_id: String,
    pub pos_x: f64,
    pub pos_y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateMissionInput {
    pub workspace_id: String,
    pub name: String,
    pub description: String,
    pub max_concurrency: Option<usize>,
    pub approval_policy: Option<ApprovalPolicy>,
    pub base_branch: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateMissionInput {
    pub name: Option<String>,
    pub description: Option<String>,
    pub max_concurrency: Option<usize>,
    pub approval_policy: Option<ApprovalPolicy>,
    pub base_branch: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTaskInput {
    pub mission_id: String,
    pub title: String,
    pub description: String,
    pub prompt: String,
    pub priority: Option<TaskPriority>,
    pub execution_mode: Option<TaskExecutionMode>,
    pub agent_profile_id: Option<String>,
    pub model_override: Option<String>,
    pub max_retries: Option<u32>,
    pub retry_backoff_secs: Option<u64>,
    pub timeout_secs: Option<u64>,
    pub approval_mode: Option<TaskApprovalMode>,
    pub pos_x: Option<f64>,
    pub pos_y: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTaskInput {
    pub title: Option<String>,
    pub description: Option<String>,
    pub prompt: Option<String>,
    pub priority: Option<TaskPriority>,
    pub execution_mode: Option<TaskExecutionMode>,
    pub agent_profile_id: Option<Option<String>>,
    pub model_override: Option<Option<String>>,
    pub max_retries: Option<u32>,
    pub retry_backoff_secs: Option<u64>,
    pub timeout_secs: Option<Option<u64>>,
    pub approval_mode: Option<TaskApprovalMode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveAgentProfileInput {
    pub id: Option<String>,
    pub provider: AgentProvider,
    pub display_name: String,
    pub executable_override: Option<String>,
    pub default_model: Option<String>,
    pub default_args: Vec<String>,
    pub env_allowlist: Vec<String>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceFileEntry {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceSearchMatch {
    pub path: String,
    pub line_number: usize,
    pub column: usize,
    pub line_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ListeningPortInfo {
    pub port: u16,
    pub address: String,
    pub pid: u32,
    pub process_name: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitContextFileEntry {
    pub path: String,
    pub index_status: String,
    pub worktree_status: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitContextStatus {
    pub branch: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub has_remote: bool,
    pub files: Vec<GitContextFileEntry>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct WorktreeSetupConfig {
    #[serde(default)]
    pub copy_files: Vec<String>,
    #[serde(default)]
    pub setup_commands: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct WorktreeSetupReport {
    pub copied_files: Vec<String>,
    pub missing_files: Vec<String>,
    pub setup_commands: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateWorktreeResponse {
    pub worktree: WorktreeRecord,
    pub setup_report: WorktreeSetupReport,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitCommitSummary {
    pub hash: String,
    pub short_hash: String,
    pub subject: String,
    pub author: String,
    pub relative_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectScript {
    pub name: String,
    pub command: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitBranchInfo {
    pub name: String,
    pub is_current: bool,
    pub upstream: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitStashEntry {
    pub index: usize,
    pub reference: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptTemplate {
    pub id: String,
    pub title: String,
    pub category: String,
    pub body: String,
    pub is_builtin: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavePromptTemplateInput {
    pub id: Option<String>,
    pub title: String,
    pub category: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusBackupBundle {
    pub version: u32,
    pub exported_at: DateTime<Utc>,
    pub settings: AppSettings,
    #[serde(default)]
    pub agent_profiles: Vec<AgentProfile>,
    #[serde(default)]
    pub prompt_templates: Vec<PromptTemplate>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportBackupReport {
    pub restored_settings: bool,
    pub imported_agents: usize,
    pub imported_prompts: usize,
}
