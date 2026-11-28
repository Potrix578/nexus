import { create } from 'zustand';

import { formatIpcError, isTauriRuntime, nexusApi } from '@/services/ipc';
import {
  playNotificationSound,
  sendDesktopNotification,
  type NotificationTone,
} from '@/lib/notifications';
import { DAG_TEMPLATES } from '@/features/orchestration/dagTemplates';
import { emitTerminalOutput } from '@/stores/terminalOutputBus';
import { dismissToast, toast } from '@/stores/toastStore';
import {
  disposeTerminal,
  markTerminalExited,
  setAllTerminalsFontSize,
} from '@/features/terminals/terminalRegistry';
import {
  collectPaneIds,
  createEmptyWorkbenchState,
  moveTabBetweenPanes,
  nextLayoutId,
  removePaneNode,
  sanitizeWorkbenchForStorage,
  splitPaneNode,
  updateSplitRatio,
  workbenchContextKey,
  type ContextWorkbenchState,
  type SplitDirection,
  type SplitPreset,
  type WorkbenchTab,
} from '@/features/workbench/layoutTree';
import type {
  AgentProfile,
  AgentProvider,
  AgentSession,
  ApprovalDecisionScope,
  ApprovalPolicy,
  ApprovalRequest,
  AppSettings,
  AppTheme,
  DetectedAgent,
  ExecutionEventRecord,
  ExternalOpenTarget,
  GitContextStatus,
  GitInstallationInfo,
  GitRepoStatus,
  ImportBackupReport,
  ListeningPortInfo,
  Mission,
  MissionDetail,
  NavSection,
  NexusBackupBundle,
  NexusEvent,
  PromptTemplate,
  RecoveryReport,
  SavePromptTemplateInput,
  TaskApprovalMode,
  TaskExecutionMode,
  TaskPriority,
  TerminalInfo,
  Workspace,
  WorkspacePermissionPolicy,
  WorktreeDiffReport,
  WorktreeRecord,
} from '@/types/nexus';

export { subscribeTerminalOutput } from '@/stores/terminalOutputBus';

const manuallyClosedTerminals = new Set<string>();

const UI_PREFS_STORAGE_KEY = 'nexus.ui.prefs.v1';
const WORKBENCH_TABS_STORAGE_KEY = 'nexus.workbench.tabs.v1';

function loadWorkbenchTabs(): Record<string, ContextWorkbenchState> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(WORKBENCH_TABS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ContextWorkbenchState>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveWorkbenchTabs(map: Record<string, ContextWorkbenchState>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = sanitizeWorkbenchForStorage(map);
    window.localStorage.setItem(WORKBENCH_TABS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

interface PersistedUiPrefs {
  sidebarCollapsed?: boolean;
  rightInspectorOpen?: boolean;
  rightContextTab?: RightContextTab;
  inspectorWidth?: number;
  bottomHeight?: number;
  lastWorkspaceId?: string | null;
  lastWorktreeId?: string | null;
  theme?: AppTheme;
}

export function applyDocumentTheme(theme?: string | null): void {
  if (typeof document === 'undefined') return;
  const resolved: AppTheme =
    theme === 'midnight' || theme === 'high_contrast' ? theme : 'obsidian';
  document.documentElement.dataset.theme = resolved;
}

function loadUiPrefs(): PersistedUiPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedUiPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveUiPrefs(patch: Partial<PersistedUiPrefs>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = loadUiPrefs();
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

const initialPrefs = loadUiPrefs();
if (initialPrefs.theme) {
  applyDocumentTheme(initialPrefs.theme);
}

export type BottomPanelTab = 'terminals' | 'events' | 'approvals';
export type CommandPaletteMode = 'all' | 'worktrees' | 'files';
export type RightContextTab = 'files' | 'search' | 'changes' | 'ports' | 'agents' | 'prompts';

function insertTabIntoWorkbench(
  prevMap: Record<string, ContextWorkbenchState>,
  ctxKey: string,
  tab: WorkbenchTab,
  opts?: { paneId?: string; splitDirection?: SplitDirection },
): Record<string, ContextWorkbenchState> {
  const base = prevMap[ctxKey] ?? createEmptyWorkbenchState();
  const targetPaneId =
    opts?.paneId && base.panes[opts.paneId] ? opts.paneId : base.focusedPaneId;

  if (opts?.splitDirection) {
    const newPaneId = nextLayoutId('pane');
    const nextRoot = splitPaneNode(base.root, targetPaneId, newPaneId, opts.splitDirection);
    return {
      ...prevMap,
      [ctxKey]: {
        root: nextRoot,
        panes: {
          ...base.panes,
          [newPaneId]: {
            id: newPaneId,
            tabs: [tab],
            activeTabId: tab.id,
          },
        },
        focusedPaneId: newPaneId,
      },
    };
  }

  const pane = base.panes[targetPaneId] ?? Object.values(base.panes)[0]!;
  return {
    ...prevMap,
    [ctxKey]: {
      ...base,
      panes: {
        ...base.panes,
        [pane.id]: {
          ...pane,
          tabs: [...pane.tabs, tab],
          activeTabId: tab.id,
        },
      },
      focusedPaneId: pane.id,
    },
  };
}

function removeTabFromContext(
  ctx: ContextWorkbenchState,
  paneId: string,
  tabId: string,
): ContextWorkbenchState {
  const pane = ctx.panes[paneId];
  if (!pane) return ctx;
  const remainingTabs = pane.tabs.filter((t) => t.id !== tabId);
  const paneCount = Object.keys(ctx.panes).length;

  if (remainingTabs.length === 0 && paneCount > 1) {
    const nextRoot = removePaneNode(ctx.root, paneId);
    if (nextRoot) {
      const nextPanes = { ...ctx.panes };
      delete nextPanes[paneId];
      const nextIds = collectPaneIds(nextRoot);
      const nextFocused =
        ctx.focusedPaneId === paneId ? (nextIds[0] ?? Object.keys(nextPanes)[0]!) : ctx.focusedPaneId;
      return {
        root: nextRoot,
        panes: nextPanes,
        focusedPaneId: nextFocused,
      };
    }
  }

  const nextActive =
    pane.activeTabId === tabId ? (remainingTabs[remainingTabs.length - 1]?.id ?? null) : pane.activeTabId;
  return {
    ...ctx,
    panes: {
      ...ctx.panes,
      [paneId]: {
        ...pane,
        tabs: remainingTabs,
        activeTabId: nextActive,
      },
    },
  };
}

function stripTerminalFromWorkbench(
  prevMap: Record<string, ContextWorkbenchState>,
  terminalId: string,
): Record<string, ContextWorkbenchState> {
  let changed = false;
  const nextMap: Record<string, ContextWorkbenchState> = {};
  for (const [key, ctx] of Object.entries(prevMap)) {
    let cur = ctx;
    for (const pane of Object.values(ctx.panes)) {
      const matching = pane.tabs.filter(
        (t) => t.kind === 'terminal' && t.terminalId === terminalId,
      );
      for (const tab of matching) {
        cur = removeTabFromContext(cur, pane.id, tab.id);
        changed = true;
      }
    }
    nextMap[key] = cur;
  }
  return changed ? nextMap : prevMap;
}

interface NexusStoreState {
  // Environment & Lifecycle
  isTauri: boolean;
  bootstrapped: boolean;
  loading: boolean;
  error: string | null;
  gitInfo: GitInstallationInfo | null;
  settings: AppSettings | null;
  recoveryReport: RecoveryReport | null;
  dismissedRecovery: boolean;

  // Layout & Navigation
  activeNav: NavSection;
  sidebarCollapsed: boolean;
  rightInspectorOpen: boolean;
  rightContextTab: RightContextTab;
  bottomPanelOpen: boolean;
  bottomTab: BottomPanelTab;
  inspectorWidth: number;
  bottomHeight: number;
  commandPaletteOpen: boolean;
  commandPaletteMode: CommandPaletteMode;
  newWorktreeModalWorkspaceId: string | null;

  // Workspaces & Active Worktree Context
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeWorktreeId: string | null;
  workspaceGitStatus: Record<string, GitRepoStatus>;

  // Workbench Split Panes, Context Diffs, Git Status, Ports & Unread
  workbenchByContext: Record<string, ContextWorkbenchState>;
  maximizedPaneByContext: Record<string, string | null>;
  contextDiffs: Record<string, WorktreeDiffReport>;
  commitDiffs: Record<string, WorktreeDiffReport>;
  gitContextStatus: Record<string, GitContextStatus>;
  listeningPorts: ListeningPortInfo[];
  unreadContexts: Record<string, NotificationTone>;
  promptTemplates: PromptTemplate[];

  // Agents
  detectedAgents: DetectedAgent[];
  agentProfiles: AgentProfile[];
  detectingAgents: boolean;

  // Missions & Orchestration
  missions: Mission[];
  activeMissionId: string | null;
  missionDetail: MissionDetail | null;
  selectedTaskId: string | null;

  // Sessions & Events
  sessions: AgentSession[];
  selectedSessionId: string | null;
  events: ExecutionEventRecord[];
  liveStreamBySession: Record<string, string>;

  // Git & Worktrees / Review
  worktrees: WorktreeRecord[];
  selectedWorktreeId: string | null;
  activeDiffReport: WorktreeDiffReport | null;
  loadingDiff: boolean;

  // Terminals
  terminals: TerminalInfo[];
  activeTerminalId: string | null;

  // Approvals
  approvals: ApprovalRequest[];

  // Actions
  clearError: () => void;
  setError: (msg: string) => void;
  setActiveNav: (nav: NavSection) => void;
  setSidebarCollapsed: (v: boolean) => void;
  setRightInspectorOpen: (v: boolean) => void;
  setRightContextTab: (tab: RightContextTab) => void;
  setBottomPanelOpen: (v: boolean) => void;
  setBottomTab: (tab: BottomPanelTab) => void;
  setInspectorWidth: (w: number) => void;
  setBottomHeight: (h: number) => void;
  setCommandPaletteOpen: (v: boolean) => void;
  openCommandPalette: (mode?: CommandPaletteMode) => void;
  openNewWorktreeModal: (workspaceId: string | null) => void;
  clearContextUnread: (contextKey: string) => void;
  openContextExternally: (
    workspaceId: string,
    targetApp: ExternalOpenTarget,
    worktreeId?: string | null,
  ) => Promise<void>;
  createMissionFromTemplate: (workspaceId: string, templateId: string) => Promise<Mission | null>;
  dismissRecovery: () => void;

  bootstrap: () => Promise<() => void>;
  handleEvent: (event: NexusEvent) => void;

  // Workspace & Worktree-first actions
  refreshWorkspaces: () => Promise<void>;
  selectWorkspace: (workspaceId: string | null) => Promise<void>;
  selectWorktreeContext: (workspaceId: string, worktreeId: string | null) => Promise<void>;
  createWorktree: (input: {
    workspaceId: string;
    name: string;
    baseBranch?: string | null;
    launchAgentProfileId?: string | null;
    openShell?: boolean;
  }) => Promise<WorktreeRecord | null>;
  addWorkspaceByPath: (path: string, name?: string) => Promise<Workspace | null>;
  addWorkspaceWithPicker: () => Promise<Workspace | null>;
  removeWorkspace: (workspaceId: string) => Promise<void>;
  updateWorkspacePolicy: (workspaceId: string, policy: WorkspacePermissionPolicy) => Promise<void>;
  refreshWorkspaceGit: (workspaceId: string) => Promise<void>;

  // Workbench Split Pane actions
  refreshContextDiff: (
    workspaceId: string,
    worktreeId: string | null,
  ) => Promise<WorktreeDiffReport | null>;
  refreshGitContextStatus: (
    workspaceId: string,
    worktreeId: string | null,
  ) => Promise<GitContextStatus | null>;
  refreshListeningPorts: () => Promise<ListeningPortInfo[]>;
  launchAgentInWorkbench: (input: {
    workspaceId: string;
    worktreeId: string | null;
    profileId: string;
    paneId?: string;
    splitDirection?: SplitDirection;
  }) => Promise<TerminalInfo | null>;
  openShellInWorkbench: (input: {
    workspaceId: string;
    worktreeId: string | null;
    title?: string;
    paneId?: string;
    splitDirection?: SplitDirection;
  }) => Promise<TerminalInfo | null>;
  runCommandInWorkbench: (input: {
    workspaceId: string;
    worktreeId: string | null;
    title: string;
    command: string;
    paneId?: string;
    splitDirection?: SplitDirection;
  }) => Promise<TerminalInfo | null>;
  restartTerminal: (terminalId: string) => Promise<TerminalInfo | null>;
  openFileInWorkbench: (
    workspaceId: string,
    worktreeId: string | null,
    path: string,
    opts?: { line?: number; paneId?: string },
  ) => void;
  openDiffInWorkbench: (
    workspaceId: string,
    worktreeId: string | null,
    initialFilePath?: string,
    paneId?: string,
  ) => Promise<void>;
  openCommitDiffInWorkbench: (
    workspaceId: string,
    worktreeId: string | null,
    commitHash: string,
    shortTitle: string,
    paneId?: string,
  ) => Promise<void>;
  openPreviewInWorkbench: (input: {
    workspaceId: string;
    worktreeId: string | null;
    url: string;
    title?: string;
    paneId?: string;
    splitDirection?: SplitDirection;
  }) => void;
  focusTerminalInWorkbench: (terminalId: string) => void;
  focusWorkbenchPane: (contextKey: string, paneId: string) => void;
  selectWorkbenchTab: (contextKey: string, paneId: string, tabId: string) => void;
  closeWorkbenchTab: (contextKey: string, paneId: string, tabId: string) => Promise<void>;
  setWorkbenchSplitRatio: (contextKey: string, splitId: string, ratio: number) => void;
  toggleMaximizePane: (contextKey: string, paneId?: string) => void;
  renameWorkbenchTab: (contextKey: string, paneId: string, tabId: string, nextTitle: string) => void;
  setWorkbenchFileDirty: (
    workspaceId: string,
    worktreeId: string | null,
    path: string,
    dirty: boolean,
  ) => void;
  cycleWorkbenchTab: (contextKey: string, direction?: 1 | -1) => void;
  moveWorkbenchTab: (
    contextKey: string,
    fromPaneId: string,
    tabId: string,
    toPaneId: string,
  ) => void;
  applySplitPreset: (
    workspaceId: string,
    worktreeId: string | null,
    preset: SplitPreset,
  ) => Promise<void>;
  syncActiveContext: () => Promise<void>;

  // Prompt Library
  refreshPromptTemplates: () => Promise<void>;
  savePromptTemplate: (input: SavePromptTemplateInput) => Promise<PromptTemplate | null>;
  deletePromptTemplate: (id: string) => Promise<void>;
  sendPromptToTerminal: (terminalId: string, text: string) => Promise<boolean>;
  broadcastPromptToTerminals: (terminalIds: string[], text: string) => Promise<number>;

  // Agent actions
  refreshAgents: () => Promise<void>;
  saveAgentProfile: (input: {
    id?: string | null;
    provider: AgentProvider;
    display_name: string;
    executable_override: string | null;
    default_model: string | null;
    default_args: string[];
    env_allowlist: string[];
    enabled: boolean;
  }) => Promise<AgentProfile | null>;
  deleteAgentProfile: (profileId: string) => Promise<void>;

  // Mission & Task actions
  refreshMissions: (workspaceId?: string | null) => Promise<void>;
  selectMission: (missionId: string | null) => Promise<void>;
  refreshActiveMission: () => Promise<void>;
  selectTask: (taskId: string | null) => void;
  createMission: (input: {
    workspace_id: string;
    name: string;
    description: string;
    max_concurrency?: number;
    approval_policy?: ApprovalPolicy;
    base_branch?: string | null;
  }) => Promise<Mission | null>;
  updateMission: (
    missionId: string,
    input: {
      name?: string;
      description?: string;
      max_concurrency?: number;
      approval_policy?: ApprovalPolicy;
      base_branch?: string;
    },
  ) => Promise<void>;
  deleteMission: (missionId: string) => Promise<void>;
  cloneMission: (missionId: string) => Promise<Mission | null>;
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
  }) => Promise<void>;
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
  ) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  saveTaskPositions: (updates: Array<{ task_id: string; pos_x: number; pos_y: number }>) => Promise<void>;
  addDependency: (upstreamId: string, downstreamId: string) => Promise<void>;
  removeDependency: (dependencyId: string) => Promise<void>;

  // Orchestration execution actions
  startMission: (missionId: string) => Promise<void>;
  recoverMission: (missionId: string) => Promise<void>;
  pauseMission: (missionId: string) => Promise<void>;
  resumeMission: (missionId: string) => Promise<void>;
  stopMission: (missionId: string) => Promise<void>;
  pauseTask: (taskId: string) => Promise<void>;
  resumeTask: (taskId: string) => Promise<void>;
  retryTask: (taskId: string) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;

  // Sessions & Events
  refreshSessions: () => Promise<void>;
  selectSession: (sessionId: string | null) => void;
  refreshEvents: (missionId?: string | null) => Promise<void>;
  terminateSession: (sessionId: string) => Promise<void>;
  resumeSession: (sessionId: string, followUpPrompt: string) => Promise<void>;

  // Worktrees & Diff
  refreshWorktrees: () => Promise<void>;
  openWorktreeDiff: (worktreeId: string, navigateToReview?: boolean) => Promise<void>;
  cleanupWorktree: (
    worktreeId: string,
    deleteBranch: boolean,
    force: boolean,
    approvalId?: string | null,
  ) => Promise<boolean>;
  integrateWorktree: (
    worktreeId: string,
    targetBranch: string,
    commitMessage?: string,
    approvalId?: string | null,
  ) => Promise<boolean>;

  // Terminals
  openTerminal: (input: {
    cwd: string;
    title?: string;
    workspaceId?: string | null;
    taskId?: string | null;
    worktreeId?: string | null;
    program?: string | null;
    args?: string[] | null;
  }) => Promise<TerminalInfo | null>;
  closeTerminal: (terminalId: string) => Promise<void>;
  setActiveTerminalId: (terminalId: string | null) => void;

  // Approvals & Settings
  refreshApprovals: () => Promise<void>;
  resolveApproval: (approvalId: string, scope: ApprovalDecisionScope) => Promise<void>;
  updateSettings: (settings: AppSettings) => Promise<void>;
  exportBackup: () => Promise<NexusBackupBundle | null>;
  importBackup: (bundle: NexusBackupBundle) => Promise<ImportBackupReport | null>;
}

type TaskStateEvent = Extract<NexusEvent, { type: 'task_state_changed' }>;

/**
 * Raises a toast when a task finishes or fails, so background work is noticed from any view.
 * Intermediate states (ready, running, waiting) stay quiet to avoid a flood during a mission.
 */
function notifyTaskTransition(get: () => NexusStoreState, event: TaskStateEvent): void {
  if (event.new_state !== 'succeeded' && event.new_state !== 'failed') return;
  if (event.previous_state === event.new_state) return;
  const task = get().missionDetail?.tasks.find((t) => t.id === event.task_id);
  const title = task?.title ?? 'A task';
  const openTask = () => {
    get().setActiveNav('orchestration');
    get().selectTask(event.task_id);
  };

  if (event.new_state === 'succeeded') {
    const worktreeId = task?.current_worktree_id;
    toast({
      id: `task-${event.task_id}`,
      tone: 'success',
      title: `${title} finished`,
      actions: worktreeId
        ? [
            {
              label: 'Review changes',
              primary: true,
              onClick: () => void get().openWorktreeDiff(worktreeId, true),
            },
          ]
        : [{ label: 'Open', onClick: openTask }],
    });
  } else {
    toast({
      id: `task-${event.task_id}`,
      tone: 'error',
      title: `${title} failed`,
      description: event.reason ?? task?.last_error ?? undefined,
      duration: 9000,
      actions: [{ label: 'Open task', onClick: openTask }],
    });
  }
}

export const useNexusStore = create<NexusStoreState>((set, get) => ({
  isTauri: isTauriRuntime(),
  bootstrapped: false,
  loading: false,
  error: null,
  gitInfo: null,
  settings: null,
  recoveryReport: null,
  dismissedRecovery: false,

  activeNav: 'workbench',
  sidebarCollapsed: initialPrefs.sidebarCollapsed ?? false,
  rightInspectorOpen: initialPrefs.rightInspectorOpen ?? true,
  rightContextTab: initialPrefs.rightContextTab ?? 'files',
  bottomPanelOpen: false,
  bottomTab: 'events',
  inspectorWidth: initialPrefs.inspectorWidth ?? 312,
  bottomHeight: initialPrefs.bottomHeight ?? 230,
  commandPaletteOpen: false,
  commandPaletteMode: 'all',
  newWorktreeModalWorkspaceId: null,

  workspaces: [],
  activeWorkspaceId: null,
  activeWorktreeId: null,
  workspaceGitStatus: {},

  workbenchByContext: loadWorkbenchTabs(),
  maximizedPaneByContext: {},
  contextDiffs: {},
  commitDiffs: {},
  gitContextStatus: {},
  listeningPorts: [],
  unreadContexts: {},
  promptTemplates: [],

  detectedAgents: [],
  agentProfiles: [],
  detectingAgents: false,

  missions: [],
  activeMissionId: null,
  missionDetail: null,
  selectedTaskId: null,

  sessions: [],
  selectedSessionId: null,
  events: [],
  liveStreamBySession: {},

  worktrees: [],
  selectedWorktreeId: null,
  activeDiffReport: null,
  loadingDiff: false,

  terminals: [],
  activeTerminalId: null,

  approvals: [],

  clearError: () => set({ error: null }),
  setError: (msg) => set({ error: msg }),
  setActiveNav: (nav) => set({ activeNav: nav }),
  setSidebarCollapsed: (v) => {
    saveUiPrefs({ sidebarCollapsed: v });
    set({ sidebarCollapsed: v });
  },
  setRightInspectorOpen: (v) => {
    saveUiPrefs({ rightInspectorOpen: v });
    set({ rightInspectorOpen: v });
  },
  setRightContextTab: (tab) => {
    saveUiPrefs({ rightContextTab: tab, rightInspectorOpen: true });
    set({ rightContextTab: tab, rightInspectorOpen: true });
  },
  setBottomPanelOpen: (v) => set({ bottomPanelOpen: v }),
  setBottomTab: (tab) => set({ bottomTab: tab, bottomPanelOpen: true }),
  setInspectorWidth: (w) => {
    const clamped = Math.min(540, Math.max(240, w));
    saveUiPrefs({ inspectorWidth: clamped });
    set({ inspectorWidth: clamped });
  },
  setBottomHeight: (h) => {
    const clamped = Math.min(520, Math.max(140, h));
    saveUiPrefs({ bottomHeight: clamped });
    set({ bottomHeight: clamped });
  },
  setCommandPaletteOpen: (v) =>
    set((s) => ({
      commandPaletteOpen: v,
      commandPaletteMode: v ? s.commandPaletteMode : 'all',
    })),
  openCommandPalette: (mode = 'all') =>
    set({ commandPaletteOpen: true, commandPaletteMode: mode }),
  openNewWorktreeModal: (workspaceId) => set({ newWorktreeModalWorkspaceId: workspaceId }),
  clearContextUnread: (contextKey) =>
    set((s) => {
      if (!(contextKey in s.unreadContexts)) return s;
      const next = { ...s.unreadContexts };
      delete next[contextKey];
      return { unreadContexts: next };
    }),
  openContextExternally: async (workspaceId, targetApp, worktreeId = null) => {
    try {
      await nexusApi.openContextExternally(workspaceId, targetApp, worktreeId);
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },
  createMissionFromTemplate: async (workspaceId, templateId) => {
    const tpl = DAG_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return null;
    const defaultAgentId = get().detectedAgents.find((a) => a.installed)?.profile_id ?? null;
    try {
      const mission = await nexusApi.createMission({
        workspace_id: workspaceId,
        name: tpl.name,
        description: tpl.summary,
        max_concurrency: tpl.max_concurrency,
        approval_policy: 'ask_before_run',
      });
      const idByKey = new Map<string, string>();
      for (const taskDef of tpl.tasks) {
        const created = await nexusApi.createTask({
          mission_id: mission.id,
          title: taskDef.title,
          description: taskDef.description,
          prompt: taskDef.prompt,
          priority: taskDef.priority,
          execution_mode: taskDef.execution_mode,
          agent_profile_id: defaultAgentId,
          pos_x: taskDef.pos_x,
          pos_y: taskDef.pos_y,
        });
        idByKey.set(taskDef.key, created.id);
      }
      for (const [upKey, downKey] of tpl.edges) {
        const upId = idByKey.get(upKey);
        const downId = idByKey.get(downKey);
        if (upId && downId) {
          await nexusApi.addTaskDependency(mission.id, upId, downId);
        }
      }
      await get().refreshMissions(workspaceId);
      await get().selectMission(mission.id);
      return mission;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },
  dismissRecovery: () => set({ dismissedRecovery: true }),

  bootstrap: async () => {
    if (!isTauriRuntime()) {
      set({ bootstrapped: true, isTauri: false });
      return () => {};
    }

    set({ loading: true, error: null, isTauri: true });
    const unlisten = await nexusApi.subscribeEvents((ev) => get().handleEvent(ev));

    try {
      const [
        gitInfo,
        settings,
        recoveryReport,
        workspaces,
        profiles,
        approvals,
        terminals,
        promptTemplates,
      ] = await Promise.all([
        nexusApi.checkGitInstallation(),
        nexusApi.getSettings(),
        nexusApi.getStartupRecovery(),
        nexusApi.listWorkspaces(),
        nexusApi.listAgentProfiles(),
        nexusApi.listApprovals(false),
        nexusApi.listTerminals(),
        nexusApi.listPromptTemplates().catch(() => []),
      ]);

      const prefs = loadUiPrefs();
      if (settings.terminal_font_size) {
        setAllTerminalsFontSize(settings.terminal_font_size);
      }
      const restoredWsId =
        prefs.lastWorkspaceId && workspaces.some((w) => w.id === prefs.lastWorkspaceId)
          ? prefs.lastWorkspaceId
          : (workspaces[0]?.id ?? null);
      if (settings?.theme) {
        applyDocumentTheme(settings.theme);
        saveUiPrefs({ theme: settings.theme });
      }
      set({
        gitInfo,
        settings,
        recoveryReport,
        workspaces,
        activeWorkspaceId: restoredWsId,
        activeWorktreeId: null,
        agentProfiles: profiles,
        approvals,
        terminals,
        promptTemplates,
        activeTerminalId: terminals[0]?.id ?? null,
        bootstrapped: true,
        loading: false,
      });

      void get().refreshAgents();
      // Inspect Git status for every registered repository so the left Worktree sidebar is live
      for (const ws of workspaces) {
        void get().refreshWorkspaceGit(ws.id);
      }
      if (restoredWsId) {
        await get().refreshMissions(restoredWsId);
      } else {
        await get().refreshMissions(null);
      }
      await Promise.all([
        get().refreshSessions(),
        get().refreshWorktrees(),
        get().refreshEvents(),
        get().refreshListeningPorts(),
      ]);

      // Restore last active worktree if it still exists and isn't cleaned
      if (restoredWsId && prefs.lastWorktreeId) {
        const stillExists = get().worktrees.some(
          (w) =>
            w.id === prefs.lastWorktreeId &&
            w.workspace_id === restoredWsId &&
            w.status !== 'cleaned',
        );
        if (stillExists) {
          set({ activeWorktreeId: prefs.lastWorktreeId });
        }
      }
    } catch (err) {
      set({ error: formatIpcError(err), bootstrapped: true, loading: false });
    }

    return unlisten;
  },

  handleEvent: (event) => {
    switch (event.type) {
      case 'terminal_output': {
        emitTerminalOutput(event.terminal_id, event.data);
        return;
      }
      case 'terminal_exited': {
        const wasManuallyClosed = manuallyClosedTerminals.delete(event.terminal_id);
        const exitedTerm = get().terminals.find((t) => t.id === event.terminal_id);
        set((s) => {
          const nextUnread = { ...s.unreadContexts };
          if (!wasManuallyClosed && exitedTerm?.workspace_id) {
            const ctxKey = workbenchContextKey(exitedTerm.workspace_id, exitedTerm.worktree_id);
            const activeKey = s.activeWorkspaceId
              ? workbenchContextKey(s.activeWorkspaceId, s.activeWorktreeId)
              : null;
            if (ctxKey !== activeKey || s.activeNav !== 'workbench') {
              nextUnread[ctxKey] = event.exit_code && event.exit_code !== 0 ? 'error' : 'done';
            }
          }
          return {
            terminals: s.terminals.map((t) =>
              t.id === event.terminal_id ? { ...t, running: false } : t,
            ),
            unreadContexts: nextUnread,
          };
        });
        markTerminalExited(event.terminal_id, event.exit_code);
        return;
      }
      case 'agent_detection_updated': {
        set({ detectedAgents: event.agents, detectingAgents: false });
        return;
      }
      case 'mission_status_changed': {
        set((s) => ({
          missions: s.missions.map((m) =>
            m.id === event.mission_id ? { ...m, status: event.status } : m,
          ),
          missionDetail:
            s.missionDetail && s.missionDetail.mission.id === event.mission_id
              ? {
                  ...s.missionDetail,
                  mission: { ...s.missionDetail.mission, status: event.status },
                }
              : s.missionDetail,
        }));
        void get().refreshActiveMission();
        void get().refreshEvents();
        return;
      }
      case 'task_state_changed': {
        notifyTaskTransition(get, event);
        set((s) => ({
          missionDetail:
            s.missionDetail && s.missionDetail.mission.id === event.mission_id
              ? {
                  ...s.missionDetail,
                  tasks: s.missionDetail.tasks.map((t) =>
                    t.id === event.task_id
                      ? {
                          ...t,
                          state: event.new_state,
                          last_error:
                            event.new_state === 'failed'
                              ? event.reason ?? t.last_error
                              : event.new_state === 'running' || event.new_state === 'succeeded'
                                ? null
                                : t.last_error,
                        }
                      : t,
                  ),
                }
              : s.missionDetail,
        }));
        void get().refreshActiveMission();
        void get().refreshEvents();
        return;
      }
      case 'agent_session_started': {
        set((s) => ({
          sessions: [event.session, ...s.sessions.filter((x) => x.id !== event.session.id)],
        }));
        void get().refreshActiveMission();
        void get().refreshEvents();
        return;
      }
      case 'agent_session_event': {
        if (event.kind === 'assistant_delta') {
          set((s) => {
            const prev = s.liveStreamBySession[event.session_id] ?? '';
            const next = (prev + event.message).slice(-32000);
            return {
              liveStreamBySession: {
                ...s.liveStreamBySession,
                [event.session_id]: next,
              },
            };
          });
          return;
        }
        const synthetic: ExecutionEventRecord = {
          id: Date.now(),
          event_id: `${event.session_id}-${event.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: event.timestamp,
          category: 'agent',
          level: event.kind === 'error' || event.kind === 'stderr' ? 'warn' : 'info',
          workspace_id: null,
          mission_id: event.mission_id,
          mission_run_id: null,
          task_id: event.task_id,
          session_id: event.session_id,
          kind: event.kind,
          message: event.message,
          payload: event.payload,
        };
        set((s) => ({
          events: [...s.events.slice(-249), synthetic],
        }));
        return;
      }
      case 'agent_session_ended': {
        const failed = event.session.runtime_state === 'failed';
        const tone: NotificationTone = failed ? 'error' : 'done';
        const st = get();
        if (st.settings?.sound_notifications ?? true) {
          playNotificationSound(tone);
        }
        if (st.settings?.desktop_notifications ?? true) {
          sendDesktopNotification(
            failed ? 'NEXUS agent failed' : 'NEXUS agent completed',
            event.session.error_message ?? `Session finished (${event.session.runtime_state})`,
          );
        }
        set((s) => {
          const nextUnread = { ...s.unreadContexts };
          const ctxKey = workbenchContextKey(event.session.workspace_id, event.session.worktree_id);
          const activeKey = s.activeWorkspaceId
            ? workbenchContextKey(s.activeWorkspaceId, s.activeWorktreeId)
            : null;
          if (ctxKey !== activeKey || s.activeNav !== 'workbench') {
            nextUnread[ctxKey] = tone;
          }
          return {
            sessions: s.sessions.map((x) => (x.id === event.session.id ? event.session : x)),
            unreadContexts: nextUnread,
          };
        });
        void get().refreshWorktrees();
        void get().refreshEvents();
        void get().syncActiveContext();
        return;
      }
      case 'worktree_created':
      case 'worktree_updated': {
        set((s) => ({
          worktrees: [
            event.worktree,
            ...s.worktrees.filter((w) => w.id !== event.worktree.id),
          ],
        }));
        return;
      }
      case 'worktree_cleaned': {
        void get().refreshWorktrees();
        return;
      }
      case 'approval_requested': {
        const approval = event.approval;
        const st = get();
        if (st.settings?.sound_notifications ?? true) {
          playNotificationSound('approval');
        }
        if (st.settings?.desktop_notifications ?? true) {
          sendDesktopNotification(
            approval.title || 'NEXUS approval needed',
            approval.description || 'An agent action requires your confirmation.',
          );
        }
        toast({
          id: `approval-${approval.id}`,
          tone: 'attention',
          title: approval.title || 'Approval needed',
          description: approval.description || undefined,
          duration: null,
          actions: [
            {
              label: 'Approve',
              primary: true,
              onClick: () => void get().resolveApproval(approval.id, 'once'),
            },
            {
              label: 'Deny',
              onClick: () => void get().resolveApproval(approval.id, 'denied'),
            },
          ],
        });
        set((s) => {
          const nextUnread = { ...s.unreadContexts };
          if (approval.workspace_id) {
            const linkedWt = approval.task_id
              ? (s.worktrees.find((w) => w.task_id === approval.task_id)?.id ?? null)
              : null;
            const ctxKey = workbenchContextKey(approval.workspace_id, linkedWt);
            nextUnread[ctxKey] = 'approval';
          }
          return {
            approvals: [
              event.approval,
              ...s.approvals.filter((a) => a.id !== event.approval.id),
            ],
            unreadContexts: nextUnread,
            // No longer force the bottom panel open: the toast above already offers
            // Approve / Deny, and the status-bar counter opens the full list.
          };
        });
        return;
      }
      case 'approval_resolved': {
        dismissToast(`approval-${event.approval.id}`);
        set((s) => ({
          approvals: s.approvals.map((a) =>
            a.id === event.approval.id ? event.approval : a,
          ),
        }));
        return;
      }
      case 'recovery_detected': {
        set({ recoveryReport: event.report, dismissedRecovery: false });
        return;
      }
      case 'system_notification': {
        if (event.level === 'error') {
          set({ error: `${event.title}: ${event.message}` });
        }
        return;
      }
    }
  },

  refreshWorkspaces: async () => {
    try {
      const workspaces = await nexusApi.listWorkspaces();
      set({ workspaces });
      for (const ws of workspaces) {
        void get().refreshWorkspaceGit(ws.id);
      }
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  selectWorkspace: async (workspaceId) => {
    saveUiPrefs({ lastWorkspaceId: workspaceId, lastWorktreeId: null });
    set({
      activeWorkspaceId: workspaceId,
      activeWorktreeId: null,
      activeMissionId: null,
      missionDetail: null,
      selectedTaskId: null,
    });
    if (workspaceId) {
      void get().refreshWorkspaceGit(workspaceId);
    }
    await Promise.all([
      get().refreshMissions(workspaceId),
      get().refreshWorktrees(),
      get().refreshSessions(),
    ]);
  },

  selectWorktreeContext: async (workspaceId, worktreeId) => {
    saveUiPrefs({ lastWorkspaceId: workspaceId, lastWorktreeId: worktreeId });
    const prevWsId = get().activeWorkspaceId;
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    set((s) => {
      const nextUnread = { ...s.unreadContexts };
      delete nextUnread[ctxKey];
      return {
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        unreadContexts: nextUnread,
      };
    });
    if (prevWsId !== workspaceId) {
      void get().refreshWorkspaceGit(workspaceId);
      void get().refreshMissions(workspaceId);
      void get().refreshSessions();
    }
    void get().refreshContextDiff(workspaceId, worktreeId);
  },

  createWorktree: async (input) => {
    try {
      const { worktree: created, setup_report } = await nexusApi.createWorktree(
        input.workspaceId,
        input.name,
        input.baseBranch ?? null,
      );
      await get().refreshWorktrees();
      await get().selectWorktreeContext(input.workspaceId, created.id);

      if (input.launchAgentProfileId) {
        await get().launchAgentInWorkbench({
          workspaceId: input.workspaceId,
          worktreeId: created.id,
          profileId: input.launchAgentProfileId,
        });
      } else if (input.openShell) {
        await get().openShellInWorkbench({
          workspaceId: input.workspaceId,
          worktreeId: created.id,
        });
      }

      // If `.nexus.json` defines setup commands, run them visibly in a dedicated Setup pane
      if (setup_report.setup_commands.length > 0) {
        const setupTerm = await get().openShellInWorkbench({
          workspaceId: input.workspaceId,
          worktreeId: created.id,
          title: 'Setup',
          splitDirection:
            input.launchAgentProfileId || input.openShell ? 'vertical' : undefined,
        });
        if (setupTerm) {
          const joined = setup_report.setup_commands.join('; ');
          setTimeout(() => {
            void nexusApi.writeTerminal(setupTerm.id, `${joined}\r`);
          }, 500);
        }
      }

      return created;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  addWorkspaceByPath: async (path, name) => {
    try {
      const ws = await nexusApi.addWorkspace(path, name);
      await get().refreshWorkspaces();
      await get().selectWorkspace(ws.id);
      return ws;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  addWorkspaceWithPicker: async () => {
    const dir = await nexusApi.pickDirectory();
    if (!dir) return null;
    return get().addWorkspaceByPath(dir);
  },

  removeWorkspace: async (workspaceId) => {
    try {
      await nexusApi.removeWorkspace(workspaceId);
      const workspaces = await nexusApi.listWorkspaces();
      const nextId =
        get().activeWorkspaceId === workspaceId
          ? (workspaces[0]?.id ?? null)
          : get().activeWorkspaceId;
      set({ workspaces });
      await get().selectWorkspace(nextId);
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  updateWorkspacePolicy: async (workspaceId, policy) => {
    try {
      const updated = await nexusApi.updateWorkspacePolicy(workspaceId, policy);
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === workspaceId ? updated : w)),
      }));
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshWorkspaceGit: async (workspaceId) => {
    try {
      const status = await nexusApi.inspectWorkspaceGit(workspaceId);
      set((s) => ({
        workspaceGitStatus: { ...s.workspaceGitStatus, [workspaceId]: status },
      }));
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshContextDiff: async (workspaceId, worktreeId) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    try {
      const report = worktreeId
        ? await nexusApi.inspectWorktreeDiff(worktreeId)
        : await nexusApi.inspectWorkspaceDiff(workspaceId);
      set((s) => ({
        contextDiffs: { ...s.contextDiffs, [ctxKey]: report },
      }));
      return report;
    } catch {
      return null;
    }
  },

  refreshGitContextStatus: async (workspaceId, worktreeId) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    try {
      const status = await nexusApi.getGitContextStatus(workspaceId, worktreeId);
      set((s) => ({
        gitContextStatus: { ...s.gitContextStatus, [ctxKey]: status },
      }));
      return status;
    } catch {
      return null;
    }
  },

  refreshListeningPorts: async () => {
    try {
      const listeningPorts = await nexusApi.scanListeningPorts();
      set({ listeningPorts });
      return listeningPorts;
    } catch {
      return [];
    }
  },

  launchAgentInWorkbench: async ({
    workspaceId,
    worktreeId,
    profileId,
    paneId,
    splitDirection,
  }) => {
    const state = get();
    const ws = state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) return null;
    const wt = worktreeId ? state.worktrees.find((w) => w.id === worktreeId) : null;
    const detected = state.detectedAgents.find((a) => a.profile_id === profileId);
    const profile = state.agentProfiles.find((p) => p.id === profileId);
    const program = detected?.executable_path ?? profile?.executable_override;
    if (!program) {
      set({ error: `Agent '${profile?.display_name ?? profileId}' executable was not found.` });
      return null;
    }

    const cwd = wt?.path ?? ws.root_path;
    const title = detected?.agent_name ?? profile?.display_name ?? 'Agent';

    try {
      const info = await nexusApi.createTerminal({
        cwd,
        title,
        workspaceId,
        worktreeId,
        program,
        args: profile?.is_custom ? profile.default_args : [],
      });
      const ctxKey = workbenchContextKey(workspaceId, worktreeId);
      const tab: WorkbenchTab = {
        id: nextLayoutId('tab'),
        kind: 'terminal',
        terminalId: info.id,
        title: info.title,
        isAgent: true,
        agentProvider: detected?.provider ?? profile?.provider,
      };
      set((s) => ({
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        terminals: [...s.terminals, info],
        activeTerminalId: info.id,
        workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, {
          paneId,
          splitDirection,
        }),
      }));
      return info;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  openShellInWorkbench: async ({ workspaceId, worktreeId, title, paneId, splitDirection }) => {
    const state = get();
    const ws = state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) return null;
    const wt = worktreeId ? state.worktrees.find((w) => w.id === worktreeId) : null;
    const cwd = wt?.path ?? ws.root_path;
    const label =
      title ?? (wt ? wt.branch_name.replace(/^nexus\//, '') : ws.name);

    try {
      const info = await nexusApi.createTerminal({
        cwd,
        title: label,
        workspaceId,
        worktreeId,
      });
      const ctxKey = workbenchContextKey(workspaceId, worktreeId);
      const tab: WorkbenchTab = {
        id: nextLayoutId('tab'),
        kind: 'terminal',
        terminalId: info.id,
        title: info.title,
      };
      set((s) => ({
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        terminals: [...s.terminals, info],
        activeTerminalId: info.id,
        workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, {
          paneId,
          splitDirection,
        }),
      }));
      return info;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  runCommandInWorkbench: async ({
    workspaceId,
    worktreeId,
    title,
    command,
    paneId,
    splitDirection,
  }) => {
    const info = await get().openShellInWorkbench({
      workspaceId,
      worktreeId,
      title,
      paneId,
      splitDirection,
    });
    if (info) {
      setTimeout(() => {
        void nexusApi.writeTerminal(info.id, `${command}\r`).catch(() => {});
      }, 450);
    }
    return info;
  },

  restartTerminal: async (terminalId) => {
    const existing = get().terminals.find((t) => t.id === terminalId);
    if (!existing) return null;

    manuallyClosedTerminals.add(terminalId);
    await nexusApi.closeTerminal(terminalId).catch(() => {});
    disposeTerminal(terminalId);

    try {
      const next = await nexusApi.createTerminal({
        cwd: existing.cwd,
        title: existing.title,
        workspaceId: existing.workspace_id,
        taskId: existing.task_id,
        worktreeId: existing.worktree_id,
      });
      set((s) => {
        const nextWorkbench: Record<string, ContextWorkbenchState> = {};
        let wbChanged = false;
        for (const [key, ctx] of Object.entries(s.workbenchByContext)) {
          let ctxChanged = false;
          const nextPanes: ContextWorkbenchState['panes'] = {};
          for (const [pid, pane] of Object.entries(ctx.panes)) {
            const hasMatch = pane.tabs.some(
              (t) => t.kind === 'terminal' && t.terminalId === terminalId,
            );
            if (hasMatch) {
              ctxChanged = true;
              wbChanged = true;
              nextPanes[pid] = {
                ...pane,
                tabs: pane.tabs.map((t) =>
                  t.kind === 'terminal' && t.terminalId === terminalId
                    ? { ...t, terminalId: next.id, title: next.title }
                    : t,
                ),
              };
            } else {
              nextPanes[pid] = pane;
            }
          }
          nextWorkbench[key] = ctxChanged ? { ...ctx, panes: nextPanes } : ctx;
        }

        return {
          terminals: s.terminals.map((t) => (t.id === terminalId ? next : t)),
          activeTerminalId: s.activeTerminalId === terminalId ? next.id : s.activeTerminalId,
          workbenchByContext: wbChanged ? nextWorkbench : s.workbenchByContext,
        };
      });
      return next;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  openFileInWorkbench: (workspaceId, worktreeId, path, opts) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    const line = opts?.line;
    const paneId = opts?.paneId;
    set((s) => {
      const existing = s.workbenchByContext[ctxKey];
      if (existing) {
        for (const pane of Object.values(existing.panes)) {
          const found = pane.tabs.find((t) => t.kind === 'file' && t.path === path);
          if (found) {
            const updatedTabs =
              line !== undefined
                ? pane.tabs.map((t) =>
                    t.id === found.id && t.kind === 'file' ? { ...t, initialLine: line } : t,
                  )
                : pane.tabs;
            return {
              activeNav: 'workbench',
              activeWorkspaceId: workspaceId,
              activeWorktreeId: worktreeId,
              workbenchByContext: {
                ...s.workbenchByContext,
                [ctxKey]: {
                  ...existing,
                  focusedPaneId: pane.id,
                  panes: {
                    ...existing.panes,
                    [pane.id]: { ...pane, tabs: updatedTabs, activeTabId: found.id },
                  },
                },
              },
            };
          }
        }
      }
      const basename = path.split('/').pop() ?? path;
      const tab: WorkbenchTab = {
        id: nextLayoutId('tab'),
        kind: 'file',
        workspaceId,
        worktreeId,
        path,
        title: basename,
        initialLine: line,
      };
      return {
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, { paneId }),
      };
    });
  },

  openPreviewInWorkbench: ({ workspaceId, worktreeId, url, title, paneId, splitDirection }) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    const label = title ?? url.replace(/^https?:\/\//, '');
    const tab: WorkbenchTab = {
      id: nextLayoutId('tab'),
      kind: 'preview',
      url,
      title: label,
    };
    set((s) => ({
      activeNav: 'workbench',
      activeWorkspaceId: workspaceId,
      activeWorktreeId: worktreeId,
      workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, {
        paneId,
        splitDirection,
      }),
    }));
  },

  focusTerminalInWorkbench: (terminalId) =>
    set((s) => {
      for (const [ctxKey, ctx] of Object.entries(s.workbenchByContext)) {
        for (const pane of Object.values(ctx.panes)) {
          const tab = pane.tabs.find((t) => t.kind === 'terminal' && t.terminalId === terminalId);
          if (tab) {
            return {
              activeNav: 'workbench',
              activeTerminalId: terminalId,
              workbenchByContext: {
                ...s.workbenchByContext,
                [ctxKey]: {
                  ...ctx,
                  focusedPaneId: pane.id,
                  panes: {
                    ...ctx.panes,
                    [pane.id]: { ...pane, activeTabId: tab.id },
                  },
                },
              },
            };
          }
        }
      }
      return { activeTerminalId: terminalId };
    }),

  openDiffInWorkbench: async (workspaceId, worktreeId, initialFilePath, paneId) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    set((s) => {
      const existing = s.workbenchByContext[ctxKey];
      if (existing) {
        for (const pane of Object.values(existing.panes)) {
          const found = pane.tabs.find((t) => t.kind === 'diff');
          if (found && found.kind === 'diff') {
            const updatedTabs = initialFilePath
              ? pane.tabs.map((t) =>
                  t.id === found.id && t.kind === 'diff' ? { ...t, initialFilePath } : t,
                )
              : pane.tabs;
            return {
              activeNav: 'workbench',
              activeWorkspaceId: workspaceId,
              activeWorktreeId: worktreeId,
              workbenchByContext: {
                ...s.workbenchByContext,
                [ctxKey]: {
                  ...existing,
                  focusedPaneId: pane.id,
                  panes: {
                    ...existing.panes,
                    [pane.id]: { ...pane, tabs: updatedTabs, activeTabId: found.id },
                  },
                },
              },
            };
          }
        }
      }
      const tab: WorkbenchTab = {
        id: nextLayoutId('tab'),
        kind: 'diff',
        workspaceId,
        worktreeId,
        title: 'All Changes',
        initialFilePath,
      };
      return {
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, { paneId }),
      };
    });
    await get().refreshContextDiff(workspaceId, worktreeId);
  },

  openCommitDiffInWorkbench: async (workspaceId, worktreeId, commitHash, shortTitle, paneId) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    const cacheKey = `${ctxKey}:${commitHash}`;
    set((s) => {
      const existing = s.workbenchByContext[ctxKey];
      if (existing) {
        for (const pane of Object.values(existing.panes)) {
          const found = pane.tabs.find(
            (t) => t.kind === 'diff' && t.commitHash === commitHash,
          );
          if (found) {
            return {
              activeNav: 'workbench',
              activeWorkspaceId: workspaceId,
              activeWorktreeId: worktreeId,
              workbenchByContext: {
                ...s.workbenchByContext,
                [ctxKey]: {
                  ...existing,
                  focusedPaneId: pane.id,
                  panes: {
                    ...existing.panes,
                    [pane.id]: { ...pane, activeTabId: found.id },
                  },
                },
              },
            };
          }
        }
      }
      const tab: WorkbenchTab = {
        id: nextLayoutId('tab'),
        kind: 'diff',
        workspaceId,
        worktreeId,
        title: shortTitle,
        commitHash,
      };
      return {
        activeNav: 'workbench',
        activeWorkspaceId: workspaceId,
        activeWorktreeId: worktreeId,
        workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab, { paneId }),
      };
    });
    try {
      const report = await nexusApi.gitInspectCommitDiff(workspaceId, commitHash, worktreeId);
      set((s) => ({
        commitDiffs: { ...s.commitDiffs, [cacheKey]: report },
      }));
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  focusWorkbenchPane: (contextKey, paneId) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      if (!ctx || ctx.focusedPaneId === paneId || !ctx.panes[paneId]) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: { ...ctx, focusedPaneId: paneId },
        },
      };
    }),

  selectWorkbenchTab: (contextKey, paneId, tabId) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      const pane = ctx?.panes[paneId];
      if (!ctx || !pane) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: {
            ...ctx,
            focusedPaneId: paneId,
            panes: {
              ...ctx.panes,
              [paneId]: { ...pane, activeTabId: tabId },
            },
          },
        },
      };
    }),

  closeWorkbenchTab: async (contextKey, paneId, tabId) => {
    const ctx = get().workbenchByContext[contextKey];
    const pane = ctx?.panes[paneId];
    const tab = pane?.tabs.find((t) => t.id === tabId);
    if (!ctx || !pane || !tab) return;

    if (tab.kind === 'terminal') {
      await get().closeTerminal(tab.terminalId);
      return;
    }

    set((s) => {
      const cur = s.workbenchByContext[contextKey];
      if (!cur) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: removeTabFromContext(cur, paneId, tabId),
        },
      };
    });
  },

  setWorkbenchSplitRatio: (contextKey, splitId, ratio) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      if (!ctx) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: {
            ...ctx,
            root: updateSplitRatio(ctx.root, splitId, ratio),
          },
        },
      };
    }),

  toggleMaximizePane: (contextKey, paneId) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      if (!ctx) return s;
      const target = paneId ?? ctx.focusedPaneId;
      const current = s.maximizedPaneByContext[contextKey] ?? null;
      const next = current === target ? null : target;
      return {
        maximizedPaneByContext: { ...s.maximizedPaneByContext, [contextKey]: next },
      };
    }),

  renameWorkbenchTab: (contextKey, paneId, tabId, nextTitle) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) return;
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      const pane = ctx?.panes[paneId];
      if (!ctx || !pane) return s;
      const targetTab = pane.tabs.find((t) => t.id === tabId);
      if (!targetTab) return s;
      return {
        terminals:
          targetTab.kind === 'terminal'
            ? s.terminals.map((t) =>
                t.id === targetTab.terminalId ? { ...t, title: trimmed } : t,
              )
            : s.terminals,
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: {
            ...ctx,
            panes: {
              ...ctx.panes,
              [paneId]: {
                ...pane,
                tabs: pane.tabs.map((t) => (t.id === tabId ? { ...t, title: trimmed } : t)),
              },
            },
          },
        },
      };
    });
  },

  setWorkbenchFileDirty: (workspaceId, worktreeId, path, dirty) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    set((s) => {
      const ctx = s.workbenchByContext[ctxKey];
      if (!ctx) return s;
      let changed = false;
      const nextPanes: ContextWorkbenchState['panes'] = {};
      for (const [pid, pane] of Object.entries(ctx.panes)) {
        const hasTarget = pane.tabs.some(
          (t) => t.kind === 'file' && t.path === path && Boolean(t.dirty) !== dirty,
        );
        if (hasTarget) {
          changed = true;
          nextPanes[pid] = {
            ...pane,
            tabs: pane.tabs.map((t) =>
              t.kind === 'file' && t.path === path ? { ...t, dirty } : t,
            ),
          };
        } else {
          nextPanes[pid] = pane;
        }
      }
      if (!changed) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [ctxKey]: { ...ctx, panes: nextPanes },
        },
      };
    });
  },

  cycleWorkbenchTab: (contextKey, direction = 1) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      const pane = ctx?.panes[ctx.focusedPaneId];
      if (!ctx || !pane || pane.tabs.length <= 1) return s;
      const idx = Math.max(
        0,
        pane.tabs.findIndex((t) => t.id === pane.activeTabId),
      );
      const nextIdx = (idx + direction + pane.tabs.length) % pane.tabs.length;
      const nextTab = pane.tabs[nextIdx];
      if (!nextTab) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: {
            ...ctx,
            panes: {
              ...ctx.panes,
              [pane.id]: { ...pane, activeTabId: nextTab.id },
            },
          },
        },
      };
    }),

  moveWorkbenchTab: (contextKey, fromPaneId, tabId, toPaneId) =>
    set((s) => {
      const ctx = s.workbenchByContext[contextKey];
      if (!ctx) return s;
      const nextCtx = moveTabBetweenPanes(ctx, fromPaneId, tabId, toPaneId);
      if (nextCtx === ctx) return s;
      return {
        workbenchByContext: {
          ...s.workbenchByContext,
          [contextKey]: nextCtx,
        },
      };
    }),

  applySplitPreset: async (workspaceId, worktreeId, preset) => {
    const ctxKey = workbenchContextKey(workspaceId, worktreeId);
    set((s) => ({
      activeNav: 'workbench',
      activeWorkspaceId: workspaceId,
      activeWorktreeId: worktreeId,
      maximizedPaneByContext: { ...s.maximizedPaneByContext, [ctxKey]: null },
    }));

    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const wt = worktreeId ? get().worktrees.find((w) => w.id === worktreeId) : null;
    const cwd = wt?.path ?? ws?.root_path;
    if (!cwd) return;

    if (preset === 'agent_preview') {
      const firstPaneId = nextLayoutId('pane');
      const freshCtx: ContextWorkbenchState = {
        root: { kind: 'pane', paneId: firstPaneId },
        panes: { [firstPaneId]: { id: firstPaneId, tabs: [], activeTabId: null } },
        focusedPaneId: firstPaneId,
      };
      set((s) => ({
        workbenchByContext: { ...s.workbenchByContext, [ctxKey]: freshCtx },
      }));

      const primaryAgent = get().detectedAgents.find((a) => a.installed);
      if (primaryAgent) {
        await get().launchAgentInWorkbench({
          workspaceId,
          worktreeId,
          profileId: primaryAgent.profile_id,
          paneId: firstPaneId,
        });
      } else {
        await get().openShellInWorkbench({
          workspaceId,
          worktreeId,
          paneId: firstPaneId,
        });
      }

      const previewUrl = get().listeningPorts[0]?.url ?? 'http://localhost:5173';
      get().openPreviewInWorkbench({
        workspaceId,
        worktreeId,
        url: previewUrl,
        paneId: firstPaneId,
        splitDirection: 'vertical',
      });
      toast({ tone: 'success', title: 'Applied Agent + Preview layout' });
      return;
    }

    if (preset === 'editor_terminal') {
      const existingCtx = get().workbenchByContext[ctxKey];
      let targetFilePath: string | null = null;
      if (existingCtx) {
        for (const p of Object.values(existingCtx.panes)) {
          const fileTab = p.tabs.find((t) => t.kind === 'file');
          if (fileTab && fileTab.kind === 'file') {
            targetFilePath = fileTab.path;
            break;
          }
        }
      }
      if (!targetFilePath) {
        try {
          const files = await nexusApi.listWorkspaceFileIndex(workspaceId, worktreeId, 120);
          targetFilePath =
            files.find((f) => /^readme\.md$/i.test(f)) ??
            files.find((f) => f === 'package.json' || f === 'Cargo.toml') ??
            files.find((f) => /\.(tsx?|rs|py|go|md)$/i.test(f)) ??
            files[0] ??
            null;
        } catch {
          targetFilePath = null;
        }
      }

      const firstPaneId = nextLayoutId('pane');
      const freshCtx: ContextWorkbenchState = {
        root: { kind: 'pane', paneId: firstPaneId },
        panes: { [firstPaneId]: { id: firstPaneId, tabs: [], activeTabId: null } },
        focusedPaneId: firstPaneId,
      };
      set((s) => ({
        workbenchByContext: { ...s.workbenchByContext, [ctxKey]: freshCtx },
      }));

      if (targetFilePath) {
        get().openFileInWorkbench(workspaceId, worktreeId, targetFilePath, {
          paneId: firstPaneId,
        });
      } else {
        await get().openDiffInWorkbench(workspaceId, worktreeId, undefined, firstPaneId);
      }

      await get().openShellInWorkbench({
        workspaceId,
        worktreeId,
        paneId: firstPaneId,
        splitDirection: 'vertical',
      });
      toast({ tone: 'success', title: 'Applied Editor + Terminal layout' });
      return;
    }

    // 2x2 balanced terminal grid
    const [t1, t2, t3, t4] = await Promise.all([
      nexusApi.createTerminal({
        cwd,
        title: 'Shell 1',
        workspaceId,
        worktreeId,
      }),
      nexusApi.createTerminal({
        cwd,
        title: 'Shell 2',
        workspaceId,
        worktreeId,
      }),
      nexusApi.createTerminal({
        cwd,
        title: 'Shell 3',
        workspaceId,
        worktreeId,
      }),
      nexusApi.createTerminal({
        cwd,
        title: 'Shell 4',
        workspaceId,
        worktreeId,
      }),
    ]);

    const p1 = nextLayoutId('pane');
    const p2 = nextLayoutId('pane');
    const p3 = nextLayoutId('pane');
    const p4 = nextLayoutId('pane');
    const makeTermTab = (info: TerminalInfo): WorkbenchTab => ({
      id: nextLayoutId('tab'),
      kind: 'terminal',
      terminalId: info.id,
      title: info.title,
    });
    const tab1 = makeTermTab(t1);
    const tab2 = makeTermTab(t2);
    const tab3 = makeTermTab(t3);
    const tab4 = makeTermTab(t4);

    const gridCtx: ContextWorkbenchState = {
      root: {
        kind: 'split',
        id: nextLayoutId('split'),
        direction: 'horizontal',
        ratio: 0.5,
        first: {
          kind: 'split',
          id: nextLayoutId('split'),
          direction: 'vertical',
          ratio: 0.5,
          first: { kind: 'pane', paneId: p1 },
          second: { kind: 'pane', paneId: p2 },
        },
        second: {
          kind: 'split',
          id: nextLayoutId('split'),
          direction: 'vertical',
          ratio: 0.5,
          first: { kind: 'pane', paneId: p3 },
          second: { kind: 'pane', paneId: p4 },
        },
      },
      panes: {
        [p1]: { id: p1, tabs: [tab1], activeTabId: tab1.id },
        [p2]: { id: p2, tabs: [tab2], activeTabId: tab2.id },
        [p3]: { id: p3, tabs: [tab3], activeTabId: tab3.id },
        [p4]: { id: p4, tabs: [tab4], activeTabId: tab4.id },
      },
      focusedPaneId: p1,
    };

    set((s) => ({
      terminals: [...s.terminals, t1, t2, t3, t4],
      activeTerminalId: t1.id,
      workbenchByContext: { ...s.workbenchByContext, [ctxKey]: gridCtx },
    }));
    toast({ tone: 'success', title: 'Applied 2×2 Grid layout' });
  },

  syncActiveContext: async () => {
    const { isTauri, activeWorkspaceId, activeWorktreeId } = get();
    if (!isTauri || !activeWorkspaceId) return;
    await Promise.all([
      get().refreshWorkspaceGit(activeWorkspaceId),
      get().refreshGitContextStatus(activeWorkspaceId, activeWorktreeId),
      get().refreshContextDiff(activeWorkspaceId, activeWorktreeId),
      get().refreshWorktrees(),
    ]);
  },

  refreshPromptTemplates: async () => {
    try {
      const promptTemplates = await nexusApi.listPromptTemplates();
      set({ promptTemplates });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  savePromptTemplate: async (input) => {
    try {
      const saved = await nexusApi.savePromptTemplate(input);
      await get().refreshPromptTemplates();
      return saved;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  deletePromptTemplate: async (id) => {
    try {
      await nexusApi.deletePromptTemplate(id);
      await get().refreshPromptTemplates();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  sendPromptToTerminal: async (terminalId, text) => {
    const body = text.trim();
    if (!body) return false;
    try {
      await nexusApi.writeTerminal(terminalId, `${body}\r`);
      get().focusTerminalInWorkbench(terminalId);
      return true;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return false;
    }
  },

  broadcastPromptToTerminals: async (terminalIds, text) => {
    const body = text.trim();
    if (!body || terminalIds.length === 0) return 0;
    let sent = 0;
    for (const tid of terminalIds) {
      try {
        await nexusApi.writeTerminal(tid, `${body}\r`);
        sent += 1;
      } catch {
        // Continue broadcasting to other running terminals
      }
    }
    return sent;
  },

  refreshAgents: async () => {
    set({ detectingAgents: true });
    try {
      const [detectedAgents, agentProfiles] = await Promise.all([
        nexusApi.detectAgents(),
        nexusApi.listAgentProfiles(),
      ]);
      set({ detectedAgents, agentProfiles, detectingAgents: false });
    } catch (err) {
      set({ error: formatIpcError(err), detectingAgents: false });
    }
  },

  saveAgentProfile: async (input) => {
    try {
      const saved = await nexusApi.saveAgentProfile(input);
      await get().refreshAgents();
      return saved;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  deleteAgentProfile: async (profileId) => {
    try {
      await nexusApi.deleteAgentProfile(profileId);
      await get().refreshAgents();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshMissions: async (workspaceId) => {
    try {
      const wsId = workspaceId !== undefined ? workspaceId : get().activeWorkspaceId;
      const missions = await nexusApi.listMissions(wsId);
      const currentId = get().activeMissionId;
      const nextId =
        currentId && missions.some((m) => m.id === currentId)
          ? currentId
          : (missions[0]?.id ?? null);
      set({ missions, activeMissionId: nextId });
      if (nextId) {
        await get().selectMission(nextId);
      } else {
        set({ missionDetail: null, selectedTaskId: null });
      }
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  selectMission: async (missionId) => {
    set({ activeMissionId: missionId, selectedTaskId: null });
    if (!missionId) {
      set({ missionDetail: null });
      return;
    }
    try {
      const detail = await nexusApi.getMissionDetail(missionId);
      set({ missionDetail: detail });
      await get().refreshEvents(missionId);
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshActiveMission: async () => {
    const id = get().activeMissionId;
    if (!id) return;
    try {
      const detail = await nexusApi.getMissionDetail(id);
      set((s) => ({
        missionDetail: detail,
        missions: s.missions.map((m) => (m.id === id ? detail.mission : m)),
      }));
    } catch {
      // Silent refresh error when switching
    }
  },

  selectTask: (taskId) => {
    set({ selectedTaskId: taskId });
    if (taskId) set({ rightInspectorOpen: true });
  },

  createMission: async (input) => {
    try {
      const m = await nexusApi.createMission(input);
      const missions = await nexusApi.listMissions(get().activeWorkspaceId);
      set({ missions });
      await get().selectMission(m.id);
      return m;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  updateMission: async (missionId, input) => {
    try {
      const updated = await nexusApi.updateMission(missionId, input);
      set((s) => ({
        missions: s.missions.map((m) => (m.id === missionId ? updated : m)),
        missionDetail:
          s.missionDetail && s.missionDetail.mission.id === missionId
            ? { ...s.missionDetail, mission: updated }
            : s.missionDetail,
      }));
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  deleteMission: async (missionId) => {
    try {
      await nexusApi.deleteMission(missionId);
      await get().refreshMissions();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  cloneMission: async (missionId) => {
    try {
      const cloned = await nexusApi.cloneMission(missionId);
      const missions = await nexusApi.listMissions(get().activeWorkspaceId);
      set({ missions });
      await get().selectMission(cloned.id);
      toast({ tone: 'success', title: `Cloned mission as "${cloned.name}"` });
      return cloned;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  createTask: async (input) => {
    try {
      const created = await nexusApi.createTask(input);
      await get().refreshActiveMission();
      set({ selectedTaskId: created.id, rightInspectorOpen: true });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  updateTask: async (taskId, input) => {
    try {
      await nexusApi.updateTask(taskId, input);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  deleteTask: async (taskId) => {
    try {
      await nexusApi.deleteTask(taskId);
      if (get().selectedTaskId === taskId) set({ selectedTaskId: null });
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  saveTaskPositions: async (updates) => {
    try {
      await nexusApi.updateTaskPositions(updates);
      set((s) => {
        if (!s.missionDetail) return s;
        const posMap = new Map(updates.map((u) => [u.task_id, u]));
        return {
          missionDetail: {
            ...s.missionDetail,
            tasks: s.missionDetail.tasks.map((t) => {
              const p = posMap.get(t.id);
              return p ? { ...t, pos_x: p.pos_x, pos_y: p.pos_y } : t;
            }),
          },
        };
      });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  addDependency: async (upstreamId, downstreamId) => {
    const missionId = get().activeMissionId;
    if (!missionId) return;
    try {
      await nexusApi.addTaskDependency(missionId, upstreamId, downstreamId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  removeDependency: async (dependencyId) => {
    try {
      await nexusApi.removeTaskDependency(dependencyId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  startMission: async (missionId) => {
    try {
      await nexusApi.startMission(missionId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  recoverMission: async (missionId) => {
    try {
      await nexusApi.recoverMission(missionId);
      set({ dismissedRecovery: true });
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  pauseMission: async (missionId) => {
    try {
      await nexusApi.pauseMission(missionId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  resumeMission: async (missionId) => {
    try {
      await nexusApi.resumeMission(missionId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  stopMission: async (missionId) => {
    try {
      await nexusApi.stopMission(missionId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  pauseTask: async (taskId) => {
    try {
      await nexusApi.pauseTask(taskId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  resumeTask: async (taskId) => {
    try {
      await nexusApi.resumeTask(taskId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  retryTask: async (taskId) => {
    try {
      await nexusApi.retryTask(taskId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  cancelTask: async (taskId) => {
    try {
      await nexusApi.cancelTask(taskId);
      await get().refreshActiveMission();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshSessions: async () => {
    try {
      const sessions = await nexusApi.listSessions(get().activeWorkspaceId, 120);
      set({ sessions });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  selectSession: (sessionId) => set({ selectedSessionId: sessionId }),

  refreshEvents: async (missionId) => {
    try {
      const events = await nexusApi.queryExecutionEvents({
        missionId: missionId ?? null,
        limit: 200,
      });
      set({ events });
    } catch {
      // Ignore transient query errors
    }
  },

  terminateSession: async (sessionId) => {
    try {
      await nexusApi.terminateSession(sessionId);
      await get().refreshSessions();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  resumeSession: async (sessionId, followUpPrompt) => {
    try {
      const next = await nexusApi.resumeSession(sessionId, followUpPrompt);
      set((s) => ({
        sessions: [next, ...s.sessions],
        selectedSessionId: next.id,
      }));
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  refreshWorktrees: async () => {
    try {
      // Fetch worktrees across all registered repositories so the sidebar stays complete
      const worktrees = await nexusApi.listWorktrees(null);
      set({ worktrees });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  openWorktreeDiff: async (worktreeId, navigateToReview = true) => {
    set({ selectedWorktreeId: worktreeId, loadingDiff: true });
    if (navigateToReview) set({ activeNav: 'code_review' });
    try {
      const report = await nexusApi.inspectWorktreeDiff(worktreeId);
      set({ activeDiffReport: report, loadingDiff: false });
      await get().refreshWorktrees();
    } catch (err) {
      set({ error: formatIpcError(err), loadingDiff: false });
    }
  },

  cleanupWorktree: async (worktreeId, deleteBranch, force, approvalId) => {
    try {
      await nexusApi.cleanupWorktree(worktreeId, deleteBranch, force, approvalId);
      set((s) => ({
        selectedWorktreeId: s.selectedWorktreeId === worktreeId ? null : s.selectedWorktreeId,
        activeDiffReport: s.selectedWorktreeId === worktreeId ? null : s.activeDiffReport,
        activeWorktreeId: s.activeWorktreeId === worktreeId ? null : s.activeWorktreeId,
      }));
      await get().refreshWorktrees();
      return true;
    } catch (err) {
      set({ error: formatIpcError(err) });
      await get().refreshApprovals();
      return false;
    }
  },

  integrateWorktree: async (worktreeId, targetBranch, commitMessage, approvalId) => {
    try {
      await nexusApi.integrateWorktree(worktreeId, targetBranch, commitMessage, approvalId);
      await get().refreshWorktrees();
      const wsId = get().activeWorkspaceId;
      if (wsId) void get().refreshWorkspaceGit(wsId);
      return true;
    } catch (err) {
      set({ error: formatIpcError(err) });
      await get().refreshApprovals();
      return false;
    }
  },

  openTerminal: async (input) => {
    try {
      const info = await nexusApi.createTerminal(input);
      set((s) => {
        if (s.activeNav === 'workbench' && input.workspaceId) {
          const ctxKey = workbenchContextKey(input.workspaceId, input.worktreeId ?? null);
          const tab: WorkbenchTab = {
            id: nextLayoutId('tab'),
            kind: 'terminal',
            terminalId: info.id,
            title: info.title,
          };
          return {
            terminals: [...s.terminals, info],
            activeTerminalId: info.id,
            workbenchByContext: insertTabIntoWorkbench(s.workbenchByContext, ctxKey, tab),
          };
        }
        return {
          terminals: [...s.terminals, info],
          activeTerminalId: info.id,
          ...(s.activeNav === 'terminals'
            ? {}
            : { bottomPanelOpen: true, bottomTab: 'terminals' as const }),
        };
      });
      return info;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  closeTerminal: async (terminalId) => {
    manuallyClosedTerminals.add(terminalId);
    try {
      await nexusApi.closeTerminal(terminalId);
      disposeTerminal(terminalId);
      set((s) => {
        const remaining = s.terminals.filter((t) => t.id !== terminalId);
        return {
          terminals: remaining,
          activeTerminalId:
            s.activeTerminalId === terminalId ? (remaining[0]?.id ?? null) : s.activeTerminalId,
          workbenchByContext: stripTerminalFromWorkbench(s.workbenchByContext, terminalId),
        };
      });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  setActiveTerminalId: (terminalId) => set({ activeTerminalId: terminalId }),

  refreshApprovals: async () => {
    try {
      const approvals = await nexusApi.listApprovals(false);
      set({ approvals });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  resolveApproval: async (approvalId, scope) => {
    try {
      await nexusApi.resolveApproval(approvalId, scope);
      await get().refreshApprovals();
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  updateSettings: async (settings) => {
    try {
      const saved = await nexusApi.updateSettings(settings);
      if (saved.terminal_font_size) {
        setAllTerminalsFontSize(saved.terminal_font_size);
      }
      if (saved.theme) {
        applyDocumentTheme(saved.theme);
        saveUiPrefs({ theme: saved.theme });
      }
      set({ settings: saved });
    } catch (err) {
      set({ error: formatIpcError(err) });
    }
  },

  exportBackup: async () => {
    try {
      return await nexusApi.exportNexusBackup();
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },

  importBackup: async (bundle) => {
    try {
      const report = await nexusApi.importNexusBackup(bundle);
      const [settings, profiles, promptTemplates] = await Promise.all([
        nexusApi.getSettings(),
        nexusApi.listAgentProfiles(),
        nexusApi.listPromptTemplates(),
      ]);
      if (settings.terminal_font_size) {
        setAllTerminalsFontSize(settings.terminal_font_size);
      }
      if (settings.theme) {
        applyDocumentTheme(settings.theme);
        saveUiPrefs({ theme: settings.theme });
      }
      set({ settings, agentProfiles: profiles, promptTemplates });
      toast({
        tone: 'success',
        title: 'Backup imported',
        description: `${report.imported_agents} agents & ${report.imported_prompts} prompts restored.`,
      });
      return report;
    } catch (err) {
      set({ error: formatIpcError(err) });
      return null;
    }
  },
}));

// Persist non-terminal Workbench tabs (files, diffs, previews) across app restarts
let persistTabsTimer: ReturnType<typeof setTimeout> | null = null;
let lastWorkbenchRef = useNexusStore.getState().workbenchByContext;
useNexusStore.subscribe((state) => {
  if (state.workbenchByContext === lastWorkbenchRef) return;
  lastWorkbenchRef = state.workbenchByContext;
  if (persistTabsTimer) clearTimeout(persistTabsTimer);
  persistTabsTimer = setTimeout(() => {
    saveWorkbenchTabs(state.workbenchByContext);
  }, 250);
});
