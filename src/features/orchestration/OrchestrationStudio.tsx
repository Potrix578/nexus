import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Connection,
  type Edge,
  type NodeChange,
  applyNodeChanges,
} from '@xyflow/react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Copy,
  Database,
  FolderGit2,
  GitBranch,
  History,
  LayoutGrid,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Workflow,
} from 'lucide-react';

import {
  Button,
  ConfirmDialog,
  EmptyState,
  FieldLabel,
  Input,
  MissionStatusBadge,
  ModalDialog,
  NexusMark,
  NexusSelect,
  NumberStepper,
  Textarea,
  Tip,
} from '@/design-system/primitives';
import { formatRelativeTime } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import { TaskNode, type NexusTaskNode, type TaskNodeData } from '@/features/orchestration/TaskNode';
import { DAG_TEMPLATES } from '@/features/orchestration/dagTemplates';
import { BestOfCompare } from '@/features/best-of/BestOfCompare';
import { BudgetControl } from '@/features/budget/BudgetControl';
import { IssueImport } from '@/features/github/IssueImport';
import { isBestOfMission, useBestOfDialog } from '@/features/best-of/bestOf';
import {
  computeDagLayout,
  hasOverlappingNodes,
  wouldCreateCycle,
} from '@/features/orchestration/dagUtils';
import type { ApprovalPolicy, Task, TaskExecutionMode, TaskPriority } from '@/types/nexus';

const NODE_TYPES = { taskNode: TaskNode };

export function OrchestrationStudio() {
  const {
    workspaces,
    activeWorkspaceId,
    addWorkspaceWithPicker,
    addWorkspaceByPath,
    gitInfo,
    missions,
    activeMissionId,
    missionDetail,
    selectedTaskId,
    selectMission,
    selectTask,
    createMission,
    createMissionFromTemplate,
    updateMission,
    deleteMission,
    cloneMission,
    createTask,
    saveTaskPositions,
    addDependency,
    removeDependency,
    startMission,
    recoverMission,
    pauseMission,
    resumeMission,
    stopMission,
    pauseTask,
    resumeTask,
    retryTask,
    cancelTask,
    agentProfiles,
    detectedAgents,
    worktrees,
    liveStreamBySession,
    promptTemplates,
    openWorktreeDiff,
    setError,
  } = useNexusStore();

  const [newMissionOpen, setNewMissionOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [showGraph, setShowGraph] = useState(false);
  const missionIdForView = missionDetail?.mission.id;
  useEffect(() => setShowGraph(false), [missionIdForView]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingMission, setDeletingMission] = useState(false);
  const [dragPositions, setDragPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [measuredSizes, setMeasuredSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [quickRepoPath, setQuickRepoPath] = useState('');
  const [quickMissionName, setQuickMissionName] = useState('');
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);

  const [mName, setMName] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mConcurrency, setMConcurrency] = useState(3);
  const [mApproval, setMApproval] = useState<ApprovalPolicy>('ask_before_run');

  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tPrompt, setTPrompt] = useState('');
  const [tAgentId, setTAgentId] = useState('');
  const [tModel, setTModel] = useState('');
  const [tPriority, setTPriority] = useState<TaskPriority>('normal');
  const [tMode, setTMode] = useState<TaskExecutionMode>('write_isolated');
  const [tRetries, setTRetries] = useState(1);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;

  const detectedMap = useMemo(
    () => new Map(detectedAgents.map((d) => [d.profile_id, d])),
    [detectedAgents],
  );
  const profileMap = useMemo(() => new Map(agentProfiles.map((p) => [p.id, p])), [agentProfiles]);
  const worktreeMap = useMemo(() => new Map(worktrees.map((w) => [w.id, w])), [worktrees]);

  const installedAgents = useMemo(
    () => detectedAgents.filter((d) => d.installed),
    [detectedAgents],
  );

  const handleTogglePause = useCallback(
    (task: Task) => {
      if (task.paused) void resumeTask(task.id);
      else void pauseTask(task.id);
    },
    [pauseTask, resumeTask],
  );

  const nodes = useMemo<NexusTaskNode[]>(() => {
    if (!missionDetail) return [];
    return missionDetail.tasks.map((task) => {
      const profile = task.agent_profile_id ? profileMap.get(task.agent_profile_id) : undefined;
      const detected = task.agent_profile_id ? detectedMap.get(task.agent_profile_id) : undefined;
      const rawStream =
        task.state === 'running' && task.current_session_id
          ? (liveStreamBySession[task.current_session_id] ?? '')
          : '';
      const liveStreamSnippet = rawStream.trim()
        ? rawStream.trim().slice(-160).replace(/\s+/g, ' ')
        : null;
      const pos = dragPositions[task.id] ?? { x: task.pos_x, y: task.pos_y };
      return {
        id: task.id,
        type: 'taskNode',
        position: pos,
        measured: measuredSizes[task.id],
        selected: task.id === selectedTaskId,
        data: {
          task,
          agentName: profile?.display_name ?? 'Unassigned',
          agentProvider: profile?.provider ?? null,
          agentInstalled: detected ? detected.installed : null,
          liveStreamSnippet,
          worktree: task.current_worktree_id
            ? (worktreeMap.get(task.current_worktree_id) ?? null)
            : null,
          onRetry: (id) => void retryTask(id),
          onCancel: (id) => void cancelTask(id),
          onTogglePause: handleTogglePause,
          onInspectDiff: (wtId) => void openWorktreeDiff(wtId, true),
        },
      };
    });
  }, [
    cancelTask,
    detectedMap,
    dragPositions,
    handleTogglePause,
    liveStreamBySession,
    measuredSizes,
    missionDetail,
    openWorktreeDiff,
    profileMap,
    retryTask,
    selectedTaskId,
    worktreeMap,
  ]);

  const edges = useMemo<Edge[]>(() => {
    if (!missionDetail) return [];
    const taskStateMap = new Map(missionDetail.tasks.map((t) => [t.id, t.state]));
    return missionDetail.dependencies.map((dep) => {
      const upState = taskStateMap.get(dep.upstream_task_id);
      const downState = taskStateMap.get(dep.downstream_task_id);
      const satisfied = upState === 'succeeded';
      const failed = upState === 'failed' || upState === 'cancelled';
      const activeFlow = satisfied && downState === 'running';
      const stroke = activeFlow
        ? '#38BDF8'
        : satisfied
          ? '#34D399'
          : failed
            ? '#F87171'
            : '#3D3D4A';

      return {
        id: dep.id,
        source: dep.upstream_task_id,
        target: dep.downstream_task_id,
        animated: activeFlow,
        style: { stroke, strokeWidth: activeFlow ? 2.1 : 1.6 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
          width: 15,
          height: 15,
        },
      };
    });
  }, [missionDetail]);

  const onNodesChange = useCallback(
    (changes: NodeChange<NexusTaskNode>[]) => {
      // Controlled nodes must get React Flow's measured size back, otherwise it keeps every
      // node `visibility: hidden` and draws no edges (the canvas looks empty).
      const sizes: Record<string, { width: number; height: number }> = {};
      for (const c of changes) {
        if (c.type === 'dimensions' && c.dimensions) sizes[c.id] = c.dimensions;
      }
      if (Object.keys(sizes).length > 0) {
        setMeasuredSizes((prev) => ({ ...prev, ...sizes }));
      }

      if (!changes.some((c) => c.type === 'position')) return;
      const next = applyNodeChanges(changes, nodes);
      const posUpdates: Record<string, { x: number; y: number }> = {};
      for (const n of next) {
        posUpdates[n.id] = n.position;
      }
      setDragPositions((prev) => ({ ...prev, ...posUpdates }));
    },
    [nodes],
  );

  const onNodeDragStop = useCallback(
    (_: React.MouseEvent | MouseEvent | TouchEvent, node: NexusTaskNode) => {
      void saveTaskPositions([
        { task_id: node.id, pos_x: node.position.x, pos_y: node.position.y },
      ]);
    },
    [saveTaskPositions],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || !missionDetail) return;
      if (
        wouldCreateCycle(
          missionDetail.tasks,
          missionDetail.dependencies,
          connection.source,
          connection.target,
        )
      ) {
        setError('Cannot connect tasks: this dependency would introduce a cycle in the DAG.');
        return;
      }
      void addDependency(connection.source, connection.target);
    },
    [addDependency, missionDetail, setError],
  );

  const onEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      for (const e of deleted) {
        void removeDependency(e.id);
      }
    },
    [removeDependency],
  );

  const applyLayout = useCallback(() => {
    if (!missionDetail || missionDetail.tasks.length === 0) return;
    const updates = computeDagLayout(
      missionDetail.tasks,
      missionDetail.dependencies,
      measuredSizes,
    );
    const nextMap: Record<string, { x: number; y: number }> = {};
    for (const u of updates) nextMap[u.task_id] = { x: u.pos_x, y: u.pos_y };
    setDragPositions(nextMap);
    setLayoutNonce((n) => n + 1); // remounts the canvas so fitView frames the new layout
    void saveTaskPositions(updates);
  }, [measuredSizes, missionDetail, saveTaskPositions]);

  const handleAutoLayout = applyLayout;

  // Positions saved by the old fixed-spacing layout overlap the larger cards. Once every card
  // has been measured, re-lay out such a mission once instead of showing a pile of cards.
  const overlapCheckedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!missionDetail) return;
    const missionId = missionDetail.mission.id;
    if (overlapCheckedFor.current === missionId) return;
    const { tasks } = missionDetail;
    if (tasks.length === 0 || tasks.some((t) => !measuredSizes[t.id])) return;
    overlapCheckedFor.current = missionId;
    const positions = tasks.map((t) => ({
      id: t.id,
      ...(dragPositions[t.id] ?? { x: t.pos_x, y: t.pos_y }),
    }));
    if (hasOverlappingNodes(positions, measuredSizes)) applyLayout();
  }, [applyLayout, dragPositions, measuredSizes, missionDetail]);

  const handleCreateMission = async (overrideName?: string, overrideDesc?: string) => {
    const finalName = (overrideName ?? mName).trim();
    if (!activeWorkspace || !finalName) return;
    const created = await createMission({
      workspace_id: activeWorkspace.id,
      name: finalName,
      description: (overrideDesc ?? mDesc).trim(),
      max_concurrency: mConcurrency,
      approval_policy: mApproval,
    });
    if (created) {
      setNewMissionOpen(false);
      setMName('');
      setMDesc('');
      setQuickMissionName('');
    }
  };

  const handleCreateFromTemplate = async (templateId: string) => {
    if (!activeWorkspace || creatingTemplateId) return;
    setCreatingTemplateId(templateId);
    try {
      const created = await createMissionFromTemplate(activeWorkspace.id, templateId);
      if (created) {
        setDragPositions({});
        setLayoutNonce((n) => n + 1);
      }
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const openNewTaskModal = () => {
    const defaultAgent =
      detectedAgents.find((d) => d.installed)?.profile_id ?? agentProfiles[0]?.id ?? '';
    setTAgentId(defaultAgent);
    setNewTaskOpen(true);
  };

  const handleCreateTask = async () => {
    if (!activeMissionId || !tTitle.trim()) return;
    const defaultInstalled = detectedAgents.find((d) => d.installed)?.profile_id ?? null;
    await createTask({
      mission_id: activeMissionId,
      title: tTitle.trim(),
      description: tDesc.trim(),
      prompt: tPrompt.trim(),
      agent_profile_id: tAgentId || defaultInstalled,
      model_override: tModel.trim() || null,
      priority: tPriority,
      execution_mode: tMode,
      max_retries: tRetries,
    });
    setNewTaskOpen(false);
    setTTitle('');
    setTDesc('');
    setTPrompt('');
    setTModel('');
  };

  const agentOptions = useMemo(
    () => [
      { value: '', label: 'Select agent…' },
      ...agentProfiles.map((p) => {
        const det = detectedMap.get(p.id);
        return {
          value: p.id,
          label: p.display_name,
          hint: det ? (det.installed ? 'installed' : 'missing') : undefined,
        };
      }),
    ],
    [agentProfiles, detectedMap],
  );

  // ---------------------------------------------------------------------------
  // State 1: No Repository Registered — Modern Monochrome Onboarding Studio
  // ---------------------------------------------------------------------------
  if (!activeWorkspace) {
    return (
      <div className="h-full flex items-center justify-center nx-ambient-canvas p-6 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-[540px] space-y-6">
          <div className="space-y-3">
            <NexusMark size="lg" />
            <h1 className="text-[23px] font-semibold tracking-[-0.025em] text-[#F4F4F6] pt-1 leading-tight">
              Orchestrate coding agents in isolated worktrees
            </h1>
            <p className="text-[13px] text-[#9A9AA8] leading-relaxed">
              Connect a local Git repository to compose task DAGs, run real CLI agents concurrently
              on separate branches, and review diffs side-by-side before merging.
            </p>
          </div>

          {/* Live Local System Readiness (100% real backend checks) */}
          <div className="grid grid-cols-3 gap-px bg-white/[0.085] border border-white/[0.1] rounded-[12px] overflow-hidden">
            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center justify-between text-[11px] text-[#8E8E9C]">
                <span>Git CLI</span>
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${gitInfo?.installed ? 'text-[#34D399]' : 'text-[#7F7F8E]'}`}
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 font-mono text-[11.5px] text-[#F4F4F6] truncate">
                {gitInfo?.installed
                  ? (gitInfo.version?.replace(/^git version\s+/i, '') ?? 'Ready')
                  : 'Not found'}
              </div>
            </div>

            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center justify-between text-[11px] text-[#8E8E9C]">
                <span>Agents</span>
                <Bot className="w-3.5 h-3.5 text-[#A4A4B2]" aria-hidden="true" />
              </div>
              <div className="mt-1.5 font-mono text-[11.5px] text-[#F4F4F6] truncate">
                {installedAgents.length > 0
                  ? `${installedAgents[0]!.agent_name}${installedAgents.length > 1 ? ` +${installedAgents.length - 1}` : ''}`
                  : '0 detected'}
              </div>
            </div>

            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center justify-between text-[11px] text-[#8E8E9C]">
                <span>Engine</span>
                <Database className="w-3.5 h-3.5 text-[#A4A4B2]" aria-hidden="true" />
              </div>
              <div className="mt-1.5 font-mono text-[11.5px] text-[#F4F4F6]">SQLite WAL</div>
            </div>
          </div>

          {/* Actions: Native Picker + Quick Path Input */}
          <div className="space-y-3 pt-1">
            <Button
              variant="primary"
              size="md"
              className="w-full h-10 text-[13px]"
              onClick={() => void addWorkspaceWithPicker()}
            >
              <FolderGit2 className="w-4 h-4" aria-hidden="true" />
              Select local Git repository
            </Button>

            <div className="flex items-center gap-2">
              <Input
                value={quickRepoPath}
                onChange={(e) => setQuickRepoPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickRepoPath.trim()) {
                    void addWorkspaceByPath(quickRepoPath.trim());
                    setQuickRepoPath('');
                  }
                }}
                aria-label="Local repository path"
                placeholder="Or paste a local repository path and press Enter…"
                spellCheck={false}
                autoComplete="off"
                className="font-mono text-[12px] h-9"
              />
              <Button
                variant="secondary"
                size="md"
                disabled={!quickRepoPath.trim()}
                onClick={() => {
                  void addWorkspaceByPath(quickRepoPath.trim());
                  setQuickRepoPath('');
                }}
              >
                Open
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const mission = missionDetail?.mission ?? null;
  const bestOf = isBestOfMission(mission?.name);
  const tasks = missionDetail?.tasks ?? [];
  const totalTasks = tasks.length;
  const succeededCount = tasks.filter((t) => t.state === 'succeeded').length;
  const runningCount = tasks.filter((t) => t.state === 'running').length;
  const waitingCount = tasks.filter(
    (t) => t.state === 'waiting_approval' || t.state === 'blocked',
  ).length;
  const failedCount = tasks.filter((t) => t.state === 'failed').length;

  const pct = (n: number) => (totalTasks > 0 ? `${(n / totalTasks) * 100}%` : '0%');

  const missionSelectOptions = missions.map((m) => ({
    value: m.id,
    label: m.name,
    hint: m.status,
  }));

  return (
    <div className="h-full flex flex-col relative bg-[#0E0E12]">
      {/* State 2: Workspace Selected, No Mission Yet */}
      {!mission ? (
        <div className="flex-1 flex items-center justify-center nx-ambient-canvas p-6 overflow-y-auto overscroll-contain">
          <div className="w-full max-w-[580px] space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-[12px] bg-[#16161C] border border-white/[0.12] text-[#F4F4F6] flex items-center justify-center shrink-0">
                <Workflow className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-[21px] font-semibold tracking-[-0.025em] text-[#F4F4F6] leading-tight">
                  Start a mission in {activeWorkspace.name}
                </h2>
                <p className="text-[12.5px] text-[#9A9AA8] mt-0.5">
                  Each writing task automatically runs inside an isolated Git worktree.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Input
                autoFocus
                aria-label="New mission name"
                value={quickMissionName}
                onChange={(e) => setQuickMissionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickMissionName.trim()) {
                    void handleCreateMission(quickMissionName);
                  }
                }}
                placeholder="Mission name, e.g. Refactor API layer + tests…"
                className="h-10"
              />
              <button
                type="button"
                disabled={!quickMissionName.trim()}
                onClick={() => void handleCreateMission(quickMissionName)}
                className="nx-btn-hero h-10 px-4 rounded-[9px] inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer shrink-0 disabled:opacity-35 disabled:pointer-events-none"
              >
                Create
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#8E8E9C]">
                <Sparkles className="w-3.5 h-3.5 text-[#E4E4EC]" aria-hidden="true" />
                <span>One-click DAG templates</span>
              </div>
              <div className="space-y-2">
                {DAG_TEMPLATES.map((tpl) => {
                  const busy = creatingTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={creatingTemplateId !== null}
                      onClick={() => void handleCreateFromTemplate(tpl.id)}
                      className="w-full p-3.5 rounded-[12px] nx-surface-interactive text-left cursor-pointer disabled:opacity-50 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#F4F4F6]">
                          {busy ? 'Creating workflow…' : tpl.name}
                        </span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#A4A4B2] shrink-0">
                          {tpl.tasks.length} tasks · {tpl.edges.length} edges
                        </span>
                      </div>
                      <p className="text-[12px] text-[#8E8E9C] mt-1 leading-snug">{tpl.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
              <span className="text-[12px] text-[#8E8E9C]">Need custom concurrency?</span>
              <Button variant="secondary" size="sm" onClick={() => setNewMissionOpen(true)}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Full configuration…
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* State 3: Active Mission Full-Bleed DAG Canvas with Floating Glass-Obsidian Chrome */
        <div className="flex-1 min-h-0 relative">
          {/* Floating Top Mission Bar */}
          <div className="absolute top-3.5 left-3.5 right-3.5 z-20 pointer-events-none flex items-center justify-between gap-3">
            <div className="pointer-events-auto nx-glass-bar rounded-[11px] h-11 px-2.5 flex items-center gap-2.5 max-w-full">
              <div className="w-52">
                <NexusSelect
                  value={activeMissionId ?? ''}
                  onValueChange={(val) => {
                    setDragPositions({});
                    void selectMission(val || null);
                  }}
                  options={
                    missionSelectOptions.length > 0
                      ? missionSelectOptions
                      : [{ value: '', label: 'No missions' }]
                  }
                />
              </div>

              <Tip label="New mission">
                <Button
                  size="xs"
                  variant="secondary"
                  aria-label="New mission"
                  onClick={() => setNewMissionOpen(true)}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </Tip>

              <Button
                size="xs"
                variant="secondary"
                onClick={() => useBestOfDialog.getState().setOpen(true)}
                title="Run one task on several agents and keep the best result"
              >
                <Trophy className="w-3 h-3" />
                <span className="hidden sm:inline">Best of N</span>
              </Button>
              {bestOf && (
                <Button size="xs" variant="secondary" onClick={() => setShowGraph((v) => !v)}>
                  {showGraph ? 'Compare' : 'Graph'}
                </Button>
              )}

              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={creatingTemplateId !== null}
                    title="Create a ready-to-run DAG mission from a template"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span className="hidden sm:inline">Templates</span>
                    <ChevronDown className="w-3 h-3 opacity-70" />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    sideOffset={6}
                    align="start"
                    className="z-50 w-72 rounded-[10px] bg-[#111111] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.88)] p-1.5"
                  >
                    <div className="px-2 py-1 text-[11px] font-medium text-[#808080]">
                      One-click DAG templates
                    </div>
                    {DAG_TEMPLATES.map((tpl) => (
                      <DropdownMenu.Item
                        key={tpl.id}
                        onSelect={() => void handleCreateFromTemplate(tpl.id)}
                        className="px-2.5 py-2 rounded-[7px] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-[#FAFAFA]">{tpl.name}</span>
                          <span className="font-mono text-[11px] text-[#808080]">
                            {tpl.tasks.length} tasks
                          </span>
                        </div>
                        <div className="text-[11px] text-[#7A7A7A] leading-snug">{tpl.summary}</div>
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>

              <MissionStatusBadge status={mission.status} />

              <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-white/[0.08]">
                <span className="text-[11px] text-[#8A8A8A]">Parallel</span>
                <NumberStepper
                  value={mission.max_concurrency}
                  min={1}
                  max={16}
                  onChange={(next) => void updateMission(mission.id, { max_concurrency: next })}
                />
              </div>

              <div className="hidden lg:flex items-center pl-2 border-l border-white/[0.08]">
                <BudgetControl missionId={mission.id} />
              </div>

              <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-white/[0.08]">
                <div className="w-20 h-1.5 bg-white/[0.08] rounded-full overflow-hidden flex">
                  <div
                    className="h-full bg-[#34D399] transition-[width] duration-300"
                    style={{ width: pct(succeededCount) }}
                  />
                  <div
                    className="h-full bg-[#38BDF8] transition-[width] duration-300"
                    style={{ width: pct(runningCount) }}
                  />
                  <div
                    className="h-full bg-[#FBBF24] transition-[width] duration-300"
                    style={{ width: pct(waitingCount) }}
                  />
                  <div
                    className="h-full bg-[#F87171] transition-[width] duration-300"
                    style={{ width: pct(failedCount) }}
                  />
                </div>
                <span className="font-mono text-[11px] text-[#A4A4B2] tabular-nums">
                  {succeededCount}/{totalTasks}
                </span>
              </div>
            </div>

            <div className="pointer-events-auto nx-glass-bar rounded-[11px] h-11 px-2 flex items-center gap-1.5 shrink-0">
              <Tip label="Clone mission">
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label="Clone mission"
                  onClick={() => void cloneMission(mission.id)}
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </Tip>
              <Tip label="Run history">
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label="Mission run history"
                  onClick={() => setHistoryOpen(true)}
                >
                  <History className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </Tip>
              {mission.status !== 'running' && mission.status !== 'paused' && (
                <Tip label="Delete mission">
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label="Delete mission"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#8E8E9C] hover:text-[#F87171]" aria-hidden="true" />
                  </Button>
                </Tip>
              )}
              <div className="w-px h-4 bg-white/[0.09] mx-0.5" />
              {mission.status === 'running' ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void pauseMission(mission.id)}
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void stopMission(mission.id)}>
                    <Square className="w-3.5 h-3.5" />
                    Stop
                  </Button>
                </>
              ) : mission.status === 'paused' ? (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void resumeMission(mission.id)}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void stopMission(mission.id)}>
                    <Square className="w-3.5 h-3.5" />
                    Stop
                  </Button>
                </>
              ) : (
                <>
                  {(mission.status === 'interrupted' || mission.status === 'failed') && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void recoverMission(mission.id)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Resume
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={totalTasks === 0}
                    onClick={() => void startMission(mission.id)}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run mission
                  </Button>
                </>
              )}
            </div>
          </div>

          {bestOf && !showGraph ? (
            <BestOfCompare onShowGraph={() => setShowGraph(true)} />
          ) : (
            <>
          {/* React Flow Canvas */}
          <ReactFlow
            key={`${missionDetail?.mission.id ?? 'none'}:${layoutNonce}`}
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onEdgesDelete={onEdgesDelete}
            onNodeClick={(_, node) => selectTask(node.id)}
            onPaneClick={() => selectTask(null)}
            fitView
            // Pixel padding only clears the floating toolbar (top) and action pill (bottom);
            // the old 30% padding shrank the cards to ~0.7× and made their text unreadable.
            fitViewOptions={{
              padding: { top: '84px', bottom: '84px', left: '48px', right: '48px' },
              maxZoom: 1.05,
            }}
            deleteKeyCode={['Delete', 'Backspace']}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.1} color="#1E1E1E" />
            <Controls showInteractive={false} />
            <MiniMap
              nodeColor={(n) => {
                const st = (n.data as TaskNodeData | undefined)?.task.state;
                if (st === 'running') return '#38BDF8';
                if (st === 'succeeded') return '#34D399';
                if (st === 'failed') return '#F87171';
                if (st === 'waiting_approval') return '#FBBF24';
                return '#3A3A46';
              }}
              maskColor="rgba(6, 6, 8, 0.78)"
            />
          </ReactFlow>
            </>
          )}

          {/* Floating Bottom-Center Studio Action Pill */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto nx-glass-bar rounded-full px-2 py-1.5 flex items-center gap-1.5">
            <Button
              size="sm"
              variant={totalTasks === 0 ? 'primary' : 'secondary'}
              className="rounded-full"
              onClick={openNewTaskModal}
            >
              <Plus className="w-3.5 h-3.5" />
              Add task
            </Button>

            {totalTasks > 0 && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  onClick={handleAutoLayout}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Auto-layout
                </Button>
                <span className="h-4 w-px bg-white/[0.09] mx-1" />
                <span className="px-2 font-mono text-[11px] text-[#7A7A7A] tabular-nums">
                  {totalTasks} task{totalTasks === 1 ? '' : 's'} ·{' '}
                  {missionDetail?.dependencies.length ?? 0} edge
                  {(missionDetail?.dependencies.length ?? 0) === 1 ? '' : 's'}
                </span>
              </>
            )}
          </div>

          {totalTasks === 0 && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="pointer-events-auto">
                <EmptyState
                  icon={<GitBranch className="w-5 h-5 text-white" />}
                  title="Build your execution graph"
                  description="Add tasks and drag from a node's right handle to another node's left handle to connect dependencies. Independent tasks run in parallel inside isolated worktrees."
                  action={
                    <Button variant="primary" size="md" onClick={openNewTaskModal}>
                      <Plus className="w-3.5 h-3.5" />
                      Add first task
                    </Button>
                  }
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Mission Modal */}
      <ModalDialog
        open={newMissionOpen}
        onOpenChange={setNewMissionOpen}
        title="New mission"
        description={`Configure an orchestration DAG in ${activeWorkspace.name}`}
      >
        <div className="space-y-4">
          <div>
            <FieldLabel>Mission name</FieldLabel>
            <Input
              autoFocus
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="e.g. Implement OAuth2 + Integration Tests"
            />
          </div>
          <div>
            <FieldLabel>Objective</FieldLabel>
            <Textarea
              rows={3}
              value={mDesc}
              onChange={(e) => setMDesc(e.target.value)}
              placeholder="High-level context and acceptance goals…"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Max concurrency</FieldLabel>
              <NumberStepper
                value={mConcurrency}
                min={1}
                max={16}
                onChange={setMConcurrency}
                suffix="parallel"
              />
            </div>
            <div>
              <FieldLabel>Approval policy</FieldLabel>
              <NexusSelect
                value={mApproval}
                onValueChange={(v) => setMApproval(v as ApprovalPolicy)}
                options={[
                  { value: 'ask_before_run', label: 'Ask before launch', hint: 'default' },
                  { value: 'allow_isolated_worktree', label: 'Auto-allow in worktree' },
                  { value: 'deny', label: 'Deny execution' },
                ]}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.07]">
            <Button variant="ghost" onClick={() => setNewMissionOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!mName.trim()}
              onClick={() => void handleCreateMission()}
            >
              Create mission
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Create Task Modal */}
      <ModalDialog
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
        title="Add task"
        description="Configure an autonomous coding agent task for this mission DAG."
      >
        <div className="space-y-4">
          <IssueImport
            onImport={(issue) => {
              setTTitle(issue.title);
              setTPrompt(issue.prompt);
            }}
          />
          <div>
            <FieldLabel>Title</FieldLabel>
            <Input
              autoFocus
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="e.g. Refactor auth middleware"
            />
          </div>
          <div>
            <FieldLabel>Summary</FieldLabel>
            <Input
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              placeholder="Optional summary shown on the canvas node"
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-[12px] font-medium text-[#B4B4C2]">Instruction / prompt</label>
              {promptTemplates.length > 0 && (
                <div className="w-52">
                  <NexusSelect
                    ariaLabel="Insert from Prompt Library"
                    value=""
                    placeholder="Insert from library…"
                    className="h-7 text-[11px]"
                    onValueChange={(tplId) => {
                      const found = promptTemplates.find((p) => p.id === tplId);
                      if (found) {
                        setTPrompt((prev) => (prev.trim() ? `${prev}\n\n${found.body}` : found.body));
                        if (!tTitle.trim()) setTTitle(found.title);
                      }
                    }}
                    options={[
                      { value: '', label: 'Insert from library…' },
                      ...promptTemplates.map((p) => ({
                        value: p.id,
                        label: p.title,
                        hint: p.category,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
            <Textarea
              rows={4}
              value={tPrompt}
              onChange={(e) => setTPrompt(e.target.value)}
              className="font-mono text-[12px]"
              placeholder="Explicit engineering instructions, files to touch, and tests to run…"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Coding agent</FieldLabel>
              <NexusSelect
                value={tAgentId}
                onValueChange={setTAgentId}
                options={agentOptions}
                placeholder="Select agent…"
              />
            </div>
            <div>
              <FieldLabel>Model override</FieldLabel>
              <Input
                value={tModel}
                onChange={(e) => setTModel(e.target.value)}
                placeholder="e.g. sonnet, opus, o4-mini"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <FieldLabel>Priority</FieldLabel>
              <NexusSelect
                value={tPriority}
                onValueChange={(v) => setTPriority(v as TaskPriority)}
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'normal', label: 'Normal' },
                  { value: 'high', label: 'High' },
                  { value: 'critical', label: 'Critical' },
                ]}
              />
            </div>
            <div>
              <FieldLabel>Isolation</FieldLabel>
              <NexusSelect
                value={tMode}
                onValueChange={(v) => setTMode(v as TaskExecutionMode)}
                options={[
                  { value: 'write_isolated', label: 'Isolated worktree' },
                  { value: 'read_only', label: 'Read-only' },
                ]}
              />
            </div>
            <div>
              <FieldLabel>Max retries</FieldLabel>
              <NumberStepper value={tRetries} min={0} max={10} onChange={setTRetries} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.07]">
            <Button variant="ghost" onClick={() => setNewTaskOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!tTitle.trim()}
              onClick={() => void handleCreateTask()}
            >
              Add task
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Run History Modal */}
      <ModalDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Run history"
        description={mission ? `Persisted runs for ${mission.name}` : undefined}
        widthClass="max-w-2xl"
      >
        {!missionDetail || missionDetail.runs.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[#808080]">
            No runs recorded for this mission yet.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-[10px] overflow-hidden">
            {missionDetail.runs.map((run) => (
              <div
                key={run.id}
                className="px-4 py-3 bg-[#090909] flex items-center justify-between gap-3 text-[12px]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[#FAFAFA]">Run #{run.run_number}</span>
                  <MissionStatusBadge status={run.status} />
                  <span className="text-[11px] text-[#808080] font-mono">
                    {formatRelativeTime(run.started_at)}
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-[#FAFAFA]">{run.succeeded_tasks} ok</span>
                  <span className="text-[#F87171]">{run.failed_tasks} fail</span>
                  <span className="text-[#808080]">{run.cancelled_tasks} cancel</span>
                  <span className="text-[#888888]">/ {run.total_tasks}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>

      <ConfirmDialog
        open={confirmDeleteOpen && mission !== null}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete mission"
        description="Permanently delete this mission, its DAG tasks, dependencies, and recorded run history?"
        detail={mission ? `${mission.name} (${totalTasks} task${totalTasks === 1 ? '' : 's'})` : undefined}
        confirmLabel="Delete mission"
        danger
        busy={deletingMission}
        onConfirm={async () => {
          if (!mission) return;
          setDeletingMission(true);
          try {
            await deleteMission(mission.id);
            setConfirmDeleteOpen(false);
          } finally {
            setDeletingMission(false);
          }
        }}
      />
    </div>
  );
}
