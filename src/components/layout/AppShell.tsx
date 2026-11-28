import React, { useEffect, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Activity,
  BarChart3,
  Bot,
  ChevronDown,
  ChevronRight,
  Code2,
  Command,
  Database,
  ExternalLink,
  FileDiff,
  FolderGit2,
  GitBranch,
  Globe,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Terminal,
  Trash2,
  Workflow,
} from 'lucide-react';

import { cn } from '@/design-system/cn';
import { AgentProviderIcon } from '@/design-system/icons';
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  NexusMark,
  StatusDot,
  Tip,
  TooltipProvider,
} from '@/design-system/primitives';
import { useNexusStore, type BottomPanelTab } from '@/stores/useNexusStore';
import { workbenchContextKey } from '@/features/workbench/layoutTree';
import { BottomDock } from '@/components/layout/BottomDock';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { ShortcutsDialog } from '@/components/layout/ShortcutsDialog';
import { BestOfDialog } from '@/features/best-of/BestOfDialog';
import { sendFeedback } from '@/lib/feedback';
import { Toaster } from '@/components/feedback/Toaster';
import { WindowControls } from '@/components/layout/WindowControls';
import { NewWorktreeModal } from '@/features/workbench/NewWorktreeModal';
import type { NavSection, WorktreeRecord } from '@/types/nexus';

const NAV_TITLES: Record<NavSection, string> = {
  workbench: 'Workspace',
  orchestration: 'Orchestration',
  command_center: 'Overview',
  workspaces: 'Repositories',
  agents: 'Agents',
  sessions: 'Sessions',
  terminals: 'Terminals',
  git_worktrees: 'Worktrees',
  code_review: 'Code Review',
  editor: 'Editor',
  usage: 'Usage',
  settings: 'Settings',
};

const MORE_MENU_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'command_center', label: 'Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'sessions', label: 'Sessions', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'git_worktrees', label: 'Worktrees', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { id: 'code_review', label: 'Code Review', icon: <FileDiff className="w-3.5 h-3.5" /> },
  { id: 'editor', label: 'Editor', icon: <Code2 className="w-3.5 h-3.5" /> },
  { id: 'terminals', label: 'Terminals', icon: <Terminal className="w-3.5 h-3.5" /> },
  { id: 'workspaces', label: 'Repositories', icon: <FolderGit2 className="w-3.5 h-3.5" /> },
  { id: 'agents', label: 'Agents', icon: <Bot className="w-3.5 h-3.5" /> },
  { id: 'usage', label: 'Usage', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-3.5 h-3.5" /> },
];

export function AppShell({
  center,
  inspector,
}: {
  center: React.ReactNode;
  inspector?: React.ReactNode;
}) {
  const {
    activeNav,
    setActiveNav,
    sidebarCollapsed,
    setSidebarCollapsed,
    rightInspectorOpen,
    setRightInspectorOpen,
    setRightContextTab,
    bottomPanelOpen,
    setBottomPanelOpen,
    bottomTab,
    setBottomTab,
    inspectorWidth,
    setInspectorWidth,
    bottomHeight,
    setBottomHeight,
    openCommandPalette,
    newWorktreeModalWorkspaceId,
    openNewWorktreeModal,
    workspaces,
    activeWorkspaceId,
    activeWorktreeId,
    selectWorktreeContext,
    addWorkspaceWithPicker,
    workspaceGitStatus,
    gitInfo,
    detectedAgents,
    sessions,
    worktrees,
    terminals,
    events,
    approvals,
    unreadContexts,
    openContextExternally,
    openPreviewInWorkbench,
    listeningPorts,
    workbenchByContext,
    closeWorkbenchTab,
    openDiffInWorkbench,
    cleanupWorktree,
    syncActiveContext,
    error,
    clearError,
    recoveryReport,
    dismissedRecovery,
    dismissRecovery,
    recoverMission,
    isTauri,
  } = useNexusStore();

  const [worktreeFilter, setWorktreeFilter] = useState('');
  const [collapsedRepos, setCollapsedRepos] = useState<Record<string, boolean>>({});
  const [pendingRemoveWt, setPendingRemoveWt] = useState<WorktreeRecord | null>(null);
  const [removingWt, setRemovingWt] = useState(false);
  const [pendingCloseDirtyTab, setPendingCloseDirtyTab] = useState<{
    ctxKey: string;
    paneId: string;
    tabId: string;
    path: string;
  } | null>(null);
  const lastFocusSyncRef = useRef(0);
  const draggingRight = useRef(false);
  const draggingBottom = useRef(false);

  // Auto-refresh active Git status, diff, and worktrees when returning focus to NEXUS
  useEffect(() => {
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 2500) return;
      lastFocusSyncRef.current = now;
      void syncActiveContext();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [syncActiveContext]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (inInput) return;

      const key = e.key.toLowerCase();
      if (key === '1' && !e.shiftKey) {
        e.preventDefault();
        setActiveNav('workbench');
      } else if (key === '2' && !e.shiftKey) {
        e.preventDefault();
        setActiveNav('orchestration');
      } else if (key === 'b') {
        e.preventDefault();
        setSidebarCollapsed(!sidebarCollapsed);
      } else if (key === 'j') {
        e.preventDefault();
        openCommandPalette('worktrees');
      } else if (e.shiftKey && key === 'f') {
        e.preventDefault();
        setActiveNav('workbench');
        setRightContextTab('search');
      } else if (e.shiftKey && key === 'n' && activeWorkspaceId) {
        e.preventDefault();
        openNewWorktreeModal(activeWorkspaceId);
      } else if (key === 'w' && !e.shiftKey && activeNav === 'workbench' && activeWorkspaceId) {
        const ctxKey = workbenchContextKey(activeWorkspaceId, activeWorktreeId);
        const ctx = workbenchByContext[ctxKey];
        const pane = ctx?.panes[ctx.focusedPaneId];
        const tab = pane?.tabs.find((t) => t.id === pane.activeTabId) ?? pane?.tabs[0];
        if (pane && tab) {
          e.preventDefault();
          if (tab.kind === 'file' && tab.dirty) {
            setPendingCloseDirtyTab({ ctxKey, paneId: pane.id, tabId: tab.id, path: tab.path });
          } else {
            void closeWorkbenchTab(ctxKey, pane.id, tab.id);
          }
        }
      } else if (e.key === '`') {
        e.preventDefault();
        setBottomPanelOpen(!bottomPanelOpen);
      } else if (key === 'i') {
        e.preventDefault();
        setRightInspectorOpen(!rightInspectorOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    activeNav,
    activeWorkspaceId,
    activeWorktreeId,
    bottomPanelOpen,
    closeWorkbenchTab,
    openCommandPalette,
    openNewWorktreeModal,
    rightInspectorOpen,
    setActiveNav,
    setBottomPanelOpen,
    setRightContextTab,
    setRightInspectorOpen,
    setSidebarCollapsed,
    sidebarCollapsed,
    workbenchByContext,
  ]);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const activeWorktree = activeWorktreeId
    ? (worktrees.find((w) => w.id === activeWorktreeId) ?? null)
    : null;
  const activeGit = activeWorkspaceId ? workspaceGitStatus[activeWorkspaceId] : undefined;
  const runningSessions = sessions.filter((s) => s.runtime_state === 'running').length;
  const installedAgents = detectedAgents.filter((a) => a.installed);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
  const totalCostUsd = sessions.reduce((acc, s) => acc + s.metrics.cost_usd, 0);

  const hasInterruptedRecovery =
    !dismissedRecovery &&
    recoveryReport !== null &&
    (recoveryReport.interrupted_mission_ids.length > 0 ||
      recoveryReport.interrupted_task_ids.length > 0);

  const toggleDockTab = (tab: BottomPanelTab) => {
    if (bottomPanelOpen && bottomTab === tab) {
      setBottomPanelOpen(false);
    } else {
      setBottomTab(tab);
    }
  };

  const toggleRepo = (wsId: string) => {
    setCollapsedRepos((prev) => ({ ...prev, [wsId]: !prev[wsId] }));
  };

  const startRightResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRight.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRight.current) return;
      setInspectorWidth(window.innerWidth - ev.clientX);
    };
    const onUp = () => {
      draggingRight.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startBottomResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingBottom.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!draggingBottom.current) return;
      setBottomHeight(window.innerHeight - 28 - ev.clientY);
    };
    const onUp = () => {
      draggingBottom.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const q = worktreeFilter.trim().toLowerCase();
  const isPrimaryMode = activeNav === 'workbench' || activeNav === 'orchestration';

  return (
    <TooltipProvider>
      <div className="h-screen w-screen flex flex-col bg-[#060608] text-[#F4F4F6] overflow-hidden select-none">
        {/* Frameless Titlebar */}
        <header
          data-tauri-drag-region
          className="h-11 px-3 flex items-center justify-between gap-3 bg-[#060608] shrink-0"
        >
          {/* Left: Brand + Precision Mode Switcher */}
          <div className="flex items-center gap-2.5 min-w-0">
            <Tip label="Toggle sidebar" shortcut="Ctrl+B">
              <button
                type="button"
                aria-label="Toggle sidebar"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="flex items-center gap-2.5 pr-1 rounded-[7px] cursor-pointer group shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <span className="group-hover:scale-[1.04] transition-transform duration-150">
                  <NexusMark size="sm" />
                </span>
                <span
                  translate="no"
                  className="text-[12.5px] font-semibold tracking-[0.14em] text-[#F4F4F6]"
                >
                  NEXUS
                </span>
              </button>
            </Tip>

            <span className="w-px h-4 bg-white/[0.11] shrink-0" aria-hidden="true" />

            {/* Top-Level Mode Switcher */}
            <nav
              aria-label="Primary views"
              className="flex items-center gap-0.5 bg-[#0D0D12] border border-white/[0.11] p-0.5 rounded-[9px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
            >
              <button
                type="button"
                aria-current={activeNav === 'workbench' ? 'page' : undefined}
                onClick={() => setActiveNav('workbench')}
                className={cn(
                  'h-7 px-3 rounded-[7px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                  activeNav === 'workbench'
                    ? 'bg-gradient-to-b from-[#FFFFFF] to-[#EAEAEF] text-[#060608] font-semibold shadow-[0_2px_10px_rgba(255,255,255,0.18)]'
                    : 'text-[#9A9AA8] font-medium hover:text-[#FFFFFF] hover:bg-white/[0.06]',
                )}
              >
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Workspace</span>
              </button>
              <button
                type="button"
                aria-current={activeNav === 'orchestration' ? 'page' : undefined}
                onClick={() => setActiveNav('orchestration')}
                className={cn(
                  'h-7 px-3 rounded-[7px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                  activeNav === 'orchestration'
                    ? 'bg-gradient-to-b from-[#FFFFFF] to-[#EAEAEF] text-[#060608] font-semibold shadow-[0_2px_10px_rgba(255,255,255,0.18)]'
                    : 'text-[#9A9AA8] font-medium hover:text-[#FFFFFF] hover:bg-white/[0.06]',
                )}
              >
                <Workflow className="w-3.5 h-3.5" aria-hidden="true" />
                <span>DAG</span>
              </button>

              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="More views"
                    title="All views"
                    className={cn(
                      'h-7 px-2.5 rounded-[7px] text-[12px] inline-flex items-center gap-1 cursor-pointer transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      !isPrimaryMode
                        ? 'bg-[#F4F4F6] text-[#060608] font-semibold'
                        : 'text-[#9A9AA8] font-medium hover:text-[#FFFFFF] hover:bg-white/[0.06]',
                    )}
                  >
                    {!isPrimaryMode ? (
                      <>
                        <span>{NAV_TITLES[activeNav]}</span>
                        <ChevronDown className="w-3 h-3 opacity-75" aria-hidden="true" />
                      </>
                    ) : (
                      <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    sideOffset={7}
                    align="start"
                    className="z-50 w-56 rounded-[12px] bg-[#131318] border border-white/[0.14] shadow-[0_22px_54px_rgba(0,0,0,0.88)] p-1.5"
                  >
                    <div className="px-2.5 py-1 text-[11px] font-medium text-[#7F7F8E]">Views</div>
                    {MORE_MENU_ITEMS.map((item) => (
                      <DropdownMenu.Item
                        key={item.id}
                        onSelect={() => setActiveNav(item.id)}
                        className={cn(
                          'flex items-center gap-2.5 px-2.5 py-1.5 rounded-[7px] text-[12px] outline-none cursor-pointer data-[highlighted]:bg-white/[0.1] data-[highlighted]:text-white',
                          activeNav === item.id
                            ? 'text-white bg-white/[0.08] font-medium'
                            : 'text-[#D4D4DC]',
                        )}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </DropdownMenu.Item>
                    ))}
                    {activeWorkspace && (
                      <>
                        <DropdownMenu.Separator className="h-px bg-white/[0.09] my-1.5" />
                        <DropdownMenu.Item
                          onSelect={() =>
                            openPreviewInWorkbench({
                              workspaceId: activeWorkspace.id,
                              worktreeId: activeWorktreeId,
                              url: listeningPorts[0]?.url ?? 'http://localhost:5173',
                            })
                          }
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-[7px] text-[12px] text-[#D4D4DC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.1] data-[highlighted]:text-white"
                        >
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Open Live Preview</span>
                        </DropdownMenu.Item>
                      </>
                    )}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </nav>
          </div>

          {/* Center: Command & Worktree Jump Pill */}
          <button
            type="button"
            aria-label="Open command palette"
            onClick={() => openCommandPalette('all')}
            className="hidden md:flex items-center justify-between w-[330px] lg:w-[390px] h-8 px-3.5 bg-[#0F0F15] border border-white/[0.11] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] hover:border-white/[0.24] hover:bg-[#16161E] rounded-full text-[12px] text-[#9A9AA8] hover:text-[#F4F4F6] cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
          >
            <span className="flex items-center gap-2 truncate">
              <Command className="w-3.5 h-3.5 text-[#8A8A98] shrink-0" aria-hidden="true" />
              <span className="truncate">Jump to file, worktree, or command…</span>
            </span>
            <span className="flex items-center gap-1 shrink-0 ml-2">
              <kbd className="nx-kbd text-[10.5px] px-1.5 py-[1px] rounded-full text-[#D4D4DC]">
                Ctrl P
              </kbd>
              <kbd className="nx-kbd text-[10.5px] px-1.5 py-[1px] rounded-full text-[#D4D4DC]">
                Ctrl K
              </kbd>
            </span>
          </button>

          {/* Right: Context Pill, Telemetry, Panel Controls & Native Window Controls */}
          <div className="flex items-center gap-2 h-full shrink-0">
            {activeWorkspace && (
              <Tip label="Switch worktree" shortcut="Ctrl+J">
                <button
                  type="button"
                  aria-label="Switch active worktree"
                  onClick={() => openCommandPalette('worktrees')}
                  className="hidden xl:flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#0F0F14] border border-white/[0.1] hover:border-white/[0.2] transition-colors max-w-[230px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                >
                  <span className="text-[11.5px] font-medium text-[#F4F4F6] truncate max-w-[100px]">
                    {activeWorkspace.name}
                  </span>
                  <span className="text-white/[0.22]" aria-hidden="true">
                    /
                  </span>
                  <span className="font-mono text-[11px] text-[#A4A4B2] flex items-center gap-1 truncate max-w-[110px]">
                    <GitBranch className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {activeWorktree
                        ? activeWorktree.branch_name.replace(/^nexus\//, '')
                        : (activeGit?.current_branch ?? activeWorkspace.default_branch ?? 'main')}
                    </span>
                  </span>
                </button>
              </Tip>
            )}

            {gitInfo && !gitInfo.installed && <Badge tone="rose">Git missing</Badge>}

            {runningSessions > 0 && (
              <button
                type="button"
                aria-label={`${runningSessions} running sessions`}
                onClick={() => setActiveNav('sessions')}
                className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <Badge tone="cyan">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)] animate-pulse"
                    aria-hidden="true"
                  />
                  {runningSessions} running
                </Badge>
              </button>
            )}

            <div className="flex items-center gap-0.5 pl-1">
              <Tip label="Toggle sidebar" shortcut="Ctrl+B">
                <button
                  type="button"
                  aria-label="Toggle left sidebar"
                  aria-pressed={!sidebarCollapsed}
                  onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                  className={cn(
                    'w-7 h-7 flex items-center justify-center rounded-[7px] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    !sidebarCollapsed
                      ? 'bg-white/[0.11] text-[#FFFFFF]'
                      : 'text-[#8E8E9C] hover:text-[#FFFFFF] hover:bg-white/[0.07]',
                  )}
                >
                  <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </Tip>
              <Tip label="Toggle bottom dock" shortcut="Ctrl+`">
                <button
                  type="button"
                  aria-label="Toggle bottom dock"
                  aria-pressed={bottomPanelOpen}
                  onClick={() => setBottomPanelOpen(!bottomPanelOpen)}
                  className={cn(
                    'w-7 h-7 flex items-center justify-center rounded-[7px] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    bottomPanelOpen
                      ? 'bg-white/[0.11] text-[#FFFFFF]'
                      : 'text-[#8E8E9C] hover:text-[#FFFFFF] hover:bg-white/[0.07]',
                  )}
                >
                  <PanelBottom className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </Tip>
              <Tip label="Toggle right panel" shortcut="Ctrl+I">
                <button
                  type="button"
                  aria-label="Toggle right context panel"
                  aria-pressed={Boolean(rightInspectorOpen && inspector)}
                  disabled={!inspector}
                  onClick={() => setRightInspectorOpen(!rightInspectorOpen)}
                  className={cn(
                    'w-7 h-7 flex items-center justify-center rounded-[7px] cursor-pointer transition-colors disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    rightInspectorOpen && inspector
                      ? 'bg-white/[0.11] text-[#FFFFFF]'
                      : 'text-[#8E8E9C] hover:text-[#FFFFFF] hover:bg-white/[0.07]',
                  )}
                >
                  <PanelRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </Tip>
            </div>
            {isTauri && <WindowControls />}
          </div>
        </header>

        {/* System Notices */}
        {!isTauri && (
          <div className="mx-2 mb-1.5 px-3.5 py-1.5 rounded-[8px] bg-[#131318] border border-white/[0.09] text-[11.5px] text-[#A4A4B2]">
            Browser preview mode — open{' '}
            <code className="font-mono text-[#F4F4F6]">nexus-desktop.exe</code> for full native
            execution.
          </div>
        )}

        {hasInterruptedRecovery && recoveryReport && (
          <div className="mx-2 mb-1.5 px-3.5 py-2 rounded-[8px] bg-[#131318] border border-[#FBBF24]/30 text-[12px] text-[#F4F4F6] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
              <span>
                Recovered interrupted run: {recoveryReport.interrupted_mission_ids.length}{' '}
                mission(s), {recoveryReport.interrupted_task_ids.length} task(s) halted safely with{' '}
                {recoveryReport.preserved_worktrees} worktree(s) preserved.
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {recoveryReport.interrupted_mission_ids[0] && (
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => void recoverMission(recoveryReport.interrupted_mission_ids[0]!)}
                >
                  Resume
                </Button>
              )}
              <Button size="xs" variant="ghost" onClick={dismissRecovery}>
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {error && (
          <div className="mx-2 mb-1.5">
            <ErrorBanner message={error} onDismiss={clearError} />
          </div>
        )}

        {/* Main Body: Worktree-First Left Sidebar + Inset Workspace Sheet */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <aside
            aria-label="Workspaces and worktrees"
            className={cn(
              'bg-[#060608] flex flex-col shrink-0 transition-[width] duration-150',
              sidebarCollapsed ? 'w-13' : 'w-[264px]',
            )}
          >
            {sidebarCollapsed ? (
              /* Collapsed Compact Icon Rail */
              <div className="flex-1 flex flex-col items-center py-2 gap-1.5">
                <Tip label="Workspace (Split Panes)" side="right">
                  <button
                    type="button"
                    aria-label="Workspace"
                    onClick={() => setActiveNav('workbench')}
                    className={cn(
                      'w-9 h-9 rounded-[9px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      activeNav === 'workbench'
                        ? 'bg-white/[0.14] text-white'
                        : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.07]',
                    )}
                  >
                    <Terminal className="w-4 h-4" aria-hidden="true" />
                  </button>
                </Tip>
                <Tip label="Orchestration (DAG)" side="right">
                  <button
                    type="button"
                    aria-label="DAG Studio"
                    onClick={() => setActiveNav('orchestration')}
                    className={cn(
                      'w-9 h-9 rounded-[9px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      activeNav === 'orchestration'
                        ? 'bg-white/[0.14] text-white'
                        : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.07]',
                    )}
                  >
                    <Workflow className="w-4 h-4" aria-hidden="true" />
                  </button>
                </Tip>
                <Tip label="Jump to worktree" shortcut="Ctrl+J" side="right">
                  <button
                    type="button"
                    aria-label="Jump to worktree"
                    onClick={() => openCommandPalette('worktrees')}
                    className="w-9 h-9 rounded-[9px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <GitBranch className="w-4 h-4" aria-hidden="true" />
                  </button>
                </Tip>
                <Tip label="Agents" side="right">
                  <button
                    type="button"
                    aria-label="Agents"
                    onClick={() => setActiveNav('agents')}
                    className={cn(
                      'w-9 h-9 rounded-[9px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      activeNav === 'agents'
                        ? 'bg-white/[0.14] text-white'
                        : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.07]',
                    )}
                  >
                    <Bot className="w-4 h-4" aria-hidden="true" />
                  </button>
                </Tip>
                <div className="mt-auto flex flex-col items-center gap-1 pb-2">
                  <Tip label="Add repository" side="right">
                    <button
                      type="button"
                      aria-label="Add local repository"
                      onClick={() => void addWorkspaceWithPicker()}
                      className="w-9 h-9 rounded-[9px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="Settings" side="right">
                    <button
                      type="button"
                      aria-label="Settings"
                      onClick={() => setActiveNav('settings')}
                      className={cn(
                        'w-9 h-9 rounded-[9px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        activeNav === 'settings'
                          ? 'bg-white/[0.14] text-white'
                          : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.07]',
                      )}
                    >
                      <Settings className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </Tip>
                </div>
              </div>
            ) : (
              <>
                {/* Sidebar Search + Quick New Worktree */}
                <div className="px-2.5 pt-1 pb-2.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-3.5 h-3.5 text-[#7F7F8E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        value={worktreeFilter}
                        onChange={(e) => setWorktreeFilter(e.target.value)}
                        aria-label="Filter worktrees"
                        placeholder="Filter worktrees…"
                        spellCheck={false}
                        autoComplete="off"
                        className="w-full h-8 pl-8 pr-2.5 bg-[#0F0F14] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/55 rounded-[8px] text-[12px] text-[#F4F4F6] placeholder:text-[#747484] focus:outline-none transition-colors"
                      />
                    </div>
                    {activeWorkspace && (
                      <Tip label={`New isolated worktree in ${activeWorkspace.name}`}>
                        <button
                          type="button"
                          aria-label={`New isolated worktree in ${activeWorkspace.name}`}
                          onClick={() => openNewWorktreeModal(activeWorkspace.id)}
                          className="w-8 h-8 rounded-[8px] bg-[#14141A] border border-white/[0.12] hover:bg-[#F4F4F6] hover:text-[#060608] hover:border-[#FFFFFF] flex items-center justify-center text-[#E4E4EC] cursor-pointer transition-[background-color,border-color,color] duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </Tip>
                    )}
                  </div>
                </div>

                {/* Live Worktrees & Repositories List */}
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-0.5 space-y-3">
                  <div className="px-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#7F7F8E]">Worktrees</span>
                    <span className="font-mono text-[11px] text-[#7F7F8E] tabular-nums">
                      {workspaces.length}
                    </span>
                  </div>

                  {workspaces.length === 0 ? (
                    <div className="p-4 rounded-[12px] nx-surface space-y-3 text-center">
                      <p className="text-[12px] text-[#A4A4B2] leading-relaxed">
                        Add a local Git repository to launch agents and isolated worktrees.
                      </p>
                      <Button
                        size="sm"
                        variant="primary"
                        className="w-full"
                        onClick={() => void addWorkspaceWithPicker()}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add repository
                      </Button>
                    </div>
                  ) : (
                    workspaces.map((ws) => {
                      const git = workspaceGitStatus[ws.id];
                      const repoWorktrees = worktrees.filter(
                        (w) => w.workspace_id === ws.id && w.status !== 'cleaned',
                      );
                      const filteredWorktrees = q
                        ? repoWorktrees.filter(
                            (w) =>
                              w.branch_name.toLowerCase().includes(q) ||
                              ws.name.toLowerCase().includes(q),
                          )
                        : repoWorktrees;
                      const primaryBranch = git?.current_branch ?? ws.default_branch ?? 'main';
                      const showPrimary =
                        !q ||
                        ws.name.toLowerCase().includes(q) ||
                        primaryBranch.toLowerCase().includes(q);
                      if (!showPrimary && filteredWorktrees.length === 0) return null;

                      const collapsed = Boolean(collapsedRepos[ws.id]);
                      const rootTerms = terminals.filter(
                        (t) => t.workspace_id === ws.id && !t.worktree_id && t.running,
                      ).length;
                      const primarySelected =
                        activeNav === 'workbench' &&
                        activeWorkspaceId === ws.id &&
                        activeWorktreeId === null;
                      const primaryDirty =
                        (git?.changed_files_count ?? 0) + (git?.untracked_files_count ?? 0);
                      const primaryUnread = unreadContexts[workbenchContextKey(ws.id, null)];

                      return (
                        <div key={ws.id} className="space-y-1">
                          {/* Repository Group Header */}
                          <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-[7px] hover:bg-white/[0.05] transition-colors">
                            <button
                              type="button"
                              aria-expanded={!collapsed}
                              onClick={() => toggleRepo(ws.id)}
                              className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                            >
                              {collapsed ? (
                                <ChevronRight
                                  className="w-3.5 h-3.5 text-[#7F7F8E] shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  className="w-3.5 h-3.5 text-[#7F7F8E] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <FolderGit2
                                className="w-3.5 h-3.5 text-[#9A9AA8] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-[12.5px] font-semibold text-[#F4F4F6] truncate">
                                {ws.name}
                              </span>
                              <span className="font-mono text-[11px] px-1.5 py-[1px] rounded-full bg-white/[0.06] text-[#9A9AA8] tabular-nums">
                                {repoWorktrees.length + 1}
                              </span>
                            </button>

                            <Tip label={`New worktree in ${ws.name}`}>
                              <button
                                type="button"
                                aria-label={`New worktree in ${ws.name}`}
                                onClick={() => openNewWorktreeModal(ws.id)}
                                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.11] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </Tip>
                          </div>

                          {!collapsed && (
                            <div className="space-y-1 pl-1">
                              {/* Primary Checkout Row */}
                              {showPrimary && (
                                <div
                                  className={cn(
                                    'group relative rounded-[9px] border transition-[background-color,border-color,box-shadow] duration-150',
                                    primarySelected
                                      ? 'bg-[#171720] border-white/[0.17] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-[#38BDF8]'
                                      : 'bg-transparent border-transparent hover:bg-[#111117] hover:border-white/[0.08]',
                                  )}
                                >
                                  <button
                                    type="button"
                                    aria-current={primarySelected ? 'true' : undefined}
                                    onClick={() => void selectWorktreeContext(ws.id, null)}
                                    className="w-full px-2.5 py-2 text-left cursor-pointer rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <StatusDot
                                          kind={
                                            rootTerms > 0
                                              ? 'live'
                                              : primaryDirty > 0
                                                ? 'held'
                                                : 'done'
                                          }
                                        />
                                        <span
                                          className={cn(
                                            'text-[12.5px] font-medium truncate',
                                            primarySelected ? 'text-[#FFFFFF]' : 'text-[#E4E4EC]',
                                          )}
                                        >
                                          {primaryBranch}
                                        </span>
                                        <span className="px-1.5 py-[1px] rounded-full bg-white/[0.06] border border-white/[0.09] text-[11px] text-[#9A9AA8] shrink-0">
                                          primary
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#9A9AA8] shrink-0 tabular-nums group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity">
                                        {primaryUnread && (
                                          <span
                                            title={
                                              primaryUnread === 'approval'
                                                ? 'Approval requested'
                                                : primaryUnread === 'error'
                                                  ? 'Run finished with an error'
                                                  : 'Completed'
                                            }
                                            className={cn(
                                              'w-2 h-2 rounded-full shrink-0',
                                              primaryUnread === 'error'
                                                ? 'bg-[#F87171]'
                                                : primaryUnread === 'approval'
                                                  ? 'bg-[#FBBF24]'
                                                  : 'bg-[#34D399]',
                                            )}
                                          />
                                        )}
                                        {primaryDirty > 0 && (
                                          <span
                                            className="flex items-center gap-0.5 text-[#FCD34D]"
                                            title={`${primaryDirty} changed file${primaryDirty === 1 ? '' : 's'}`}
                                          >
                                            <FileDiff className="w-3 h-3" aria-hidden="true" />
                                            {primaryDirty}
                                          </span>
                                        )}
                                        {rootTerms > 0 && (
                                          <span
                                            className="flex items-center gap-0.5 text-[#7DD3FC]"
                                            title={`${rootTerms} open terminal${rootTerms === 1 ? '' : 's'}`}
                                          >
                                            <Terminal className="w-3 h-3" aria-hidden="true" />
                                            {rootTerms}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </button>

                                  {/* Primary Hover & Focus Quick Actions */}
                                  <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity bg-[#191920] border border-white/[0.14] rounded-[6px] p-0.5">
                                    <Tip label="Open in File Explorer">
                                      <button
                                        type="button"
                                        aria-label={`Open ${ws.name} in File Explorer`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void openContextExternally(ws.id, 'explorer', null);
                                        }}
                                        className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                      >
                                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                      </button>
                                    </Tip>
                                    <Tip label="Review diff">
                                      <button
                                        type="button"
                                        aria-label={`Review diff in ${ws.name}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void openDiffInWorkbench(ws.id, null);
                                        }}
                                        className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                      >
                                        <FileDiff className="w-3 h-3" aria-hidden="true" />
                                      </button>
                                    </Tip>
                                  </div>
                                </div>
                              )}

                              {/* Isolated Worktree Rows */}
                              {filteredWorktrees.map((wt) => {
                                const selected =
                                  activeNav === 'workbench' && activeWorktreeId === wt.id;
                                const shortName = wt.branch_name.replace(/^nexus\//, '');
                                const wtTerms = terminals.filter(
                                  (t) => t.worktree_id === wt.id && t.running,
                                ).length;
                                const wtRunningSession = sessions.some(
                                  (s) => s.worktree_id === wt.id && s.runtime_state === 'running',
                                );
                                const wtUnread = unreadContexts[workbenchContextKey(ws.id, wt.id)];
                                const dotKind =
                                  wtTerms > 0 || wtRunningSession
                                    ? 'live'
                                    : wt.status === 'conflicted'
                                      ? 'error'
                                      : wt.status === 'dirty'
                                        ? 'held'
                                        : 'done';

                                return (
                                  <div
                                    key={wt.id}
                                    className={cn(
                                      'group relative rounded-[9px] border transition-[background-color,border-color,box-shadow] duration-150',
                                      selected
                                        ? 'bg-[#171720] border-white/[0.17] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-[#38BDF8]'
                                        : 'bg-transparent border-transparent hover:bg-[#111117] hover:border-white/[0.08]',
                                    )}
                                  >
                                    <button
                                      type="button"
                                      aria-current={selected ? 'true' : undefined}
                                      onClick={() => void selectWorktreeContext(ws.id, wt.id)}
                                      className="w-full px-2.5 py-2 text-left cursor-pointer rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <StatusDot kind={dotKind} />
                                          <span
                                            className={cn(
                                              'text-[12.5px] font-medium truncate',
                                              selected ? 'text-[#FFFFFF]' : 'text-[#E4E4EC]',
                                            )}
                                          >
                                            {shortName}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#9A9AA8] shrink-0 tabular-nums group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity">
                                          {wtUnread && (
                                            <span
                                              title={
                                                wtUnread === 'approval'
                                                  ? 'Approval requested'
                                                  : wtUnread === 'error'
                                                    ? 'Run finished with an error'
                                                    : 'Completed'
                                              }
                                              className={cn(
                                                'w-2 h-2 rounded-full shrink-0',
                                                wtUnread === 'error'
                                                  ? 'bg-[#F87171]'
                                                  : wtUnread === 'approval'
                                                    ? 'bg-[#FBBF24]'
                                                    : 'bg-[#34D399]',
                                              )}
                                            />
                                          )}
                                          {wt.changed_files_count > 0 && (
                                            <span
                                              className="flex items-center gap-0.5 text-[#FCD34D]"
                                              title={`${wt.changed_files_count} changed file${wt.changed_files_count === 1 ? '' : 's'}`}
                                            >
                                              <FileDiff className="w-3 h-3" aria-hidden="true" />
                                              {wt.changed_files_count}
                                            </span>
                                          )}
                                          {wtTerms > 0 && (
                                            <span
                                              className="flex items-center gap-0.5 text-[#7DD3FC]"
                                              title={`${wtTerms} open terminal${wtTerms === 1 ? '' : 's'}`}
                                            >
                                              <Terminal className="w-3 h-3" aria-hidden="true" />
                                              {wtTerms}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="pl-3.5 mt-0.5 font-mono text-[11px] text-[#7F7F8E] truncate">
                                        {wt.branch_name}
                                      </div>
                                    </button>

                                    {/* Hover & Focus quick actions */}
                                    <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity bg-[#191920] border border-white/[0.14] rounded-[6px] p-0.5">
                                      <Tip label="Open in File Explorer">
                                        <button
                                          type="button"
                                          aria-label={`Open ${shortName} in File Explorer`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void openContextExternally(ws.id, 'explorer', wt.id);
                                          }}
                                          className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                        >
                                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                        </button>
                                      </Tip>
                                      <Tip label="Review diff">
                                        <button
                                          type="button"
                                          aria-label={`Review diff in ${shortName}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void openDiffInWorkbench(ws.id, wt.id);
                                          }}
                                          className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                        >
                                          <FileDiff className="w-3 h-3" aria-hidden="true" />
                                        </button>
                                      </Tip>
                                      <Tip label="Remove worktree">
                                        <button
                                          type="button"
                                          aria-label={`Remove worktree ${shortName}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPendingRemoveWt(wt);
                                          }}
                                          className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#A4A4B2] hover:text-[#FCA5A5] hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                                        >
                                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                                        </button>
                                      </Tip>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Pinned Utility Dock */}
                <div className="p-2.5 border-t border-white/[0.08] flex items-center justify-between gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void addWorkspaceWithPicker()}
                    className="flex-1 h-8 px-3 rounded-[8px] bg-[#131318] border border-white/[0.11] hover:bg-[#1C1C23] hover:border-white/[0.2] text-[12px] font-medium text-[#E4E4EC] hover:text-white flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Repo</span>
                  </button>

                  <Tip label={`Agents (${installedAgents.length}/${detectedAgents.length})`}>
                    <button
                      type="button"
                      aria-label="Open Agents"
                      onClick={() => setActiveNav('agents')}
                      className={cn(
                        'w-8 h-8 rounded-[8px] border flex items-center justify-center cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        activeNav === 'agents'
                          ? 'bg-white/[0.14] border-white/[0.2] text-white'
                          : 'bg-[#0F0F14] border-white/[0.08] text-[#9A9AA8] hover:text-white hover:bg-[#191920] hover:border-white/[0.16]',
                      )}
                    >
                      <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="Usage">
                    <button
                      type="button"
                      aria-label="Open Usage"
                      onClick={() => setActiveNav('usage')}
                      className={cn(
                        'w-8 h-8 rounded-[8px] border flex items-center justify-center cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        activeNav === 'usage'
                          ? 'bg-white/[0.14] border-white/[0.2] text-white'
                          : 'bg-[#0F0F14] border-white/[0.08] text-[#9A9AA8] hover:text-white hover:bg-[#191920] hover:border-white/[0.16]',
                      )}
                    >
                      <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="Settings">
                    <button
                      type="button"
                      aria-label="Open Settings"
                      onClick={() => setActiveNav('settings')}
                      className={cn(
                        'w-8 h-8 rounded-[8px] border flex items-center justify-center cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        activeNav === 'settings'
                          ? 'bg-white/[0.14] border-white/[0.2] text-white'
                          : 'bg-[#0F0F14] border-white/[0.08] text-[#9A9AA8] hover:text-white hover:bg-[#191920] hover:border-white/[0.16]',
                      )}
                    >
                      <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="Send feedback">
                    <button
                      type="button"
                      aria-label="Send feedback"
                      onClick={() => void sendFeedback()}
                      className="w-8 h-8 rounded-[8px] border flex items-center justify-center cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 bg-[#0F0F14] border-white/[0.08] text-[#9A9AA8] hover:text-white hover:bg-[#191920] hover:border-white/[0.16]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </Tip>
                </div>
              </>
            )}
          </aside>

          {/* Inset Precision Workspace Sheet */}
          <div className="flex-1 min-w-0 min-h-0 pr-2 pb-1.5 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col rounded-[14px] nx-sheet overflow-hidden">
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <main className="flex-1 min-w-0 min-h-0 overflow-hidden bg-[#0E0E12] select-text">
                  {center}
                </main>

                {rightInspectorOpen && inspector && (
                  <>
                    <div
                      onMouseDown={startRightResize}
                      role="separator"
                      aria-orientation="vertical"
                      aria-label="Resize right panel"
                      className="w-[3px] bg-transparent hover:bg-white/30 cursor-col-resize shrink-0 transition-colors"
                    />
                    <aside
                      style={{ width: inspectorWidth }}
                      className="bg-[#101015] border-l border-white/[0.085] shrink-0 overflow-hidden flex flex-col select-text"
                    >
                      {inspector}
                    </aside>
                  </>
                )}
              </div>

              {bottomPanelOpen && (
                <>
                  <div
                    onMouseDown={startBottomResize}
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize bottom dock"
                    className="h-[3px] bg-transparent hover:bg-white/30 cursor-row-resize shrink-0 transition-colors"
                  />
                  <section
                    style={{ height: bottomHeight }}
                    className="shrink-0 overflow-hidden select-text"
                  >
                    <BottomDock />
                  </section>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Bottom Status Bar */}
        <footer className="h-8 px-3 bg-[#060608] flex items-center justify-between text-[11px] text-[#9A9AA8] shrink-0">
          <div className="flex items-center gap-3 min-w-0 font-mono">
            <span className="flex items-center gap-1.5 text-[#A4A4B2]">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#34D399] shadow-[0_0_6px_rgba(52,211,153,0.7)]"
                aria-hidden="true"
              />
              <Database className="w-3 h-3 text-[#7F7F8E]" aria-hidden="true" />
              <span>SQLite WAL</span>
            </span>

            <button
              type="button"
              onClick={() => setActiveNav('agents')}
              className="hidden sm:flex items-center gap-2 text-[#A4A4B2] hover:text-white cursor-pointer tabular-nums transition-colors truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              {installedAgents.length > 0 ? (
                <span className="inline-flex items-center gap-2.5 truncate">
                  {installedAgents.map((a) => (
                    <span key={a.profile_id} className="inline-flex items-center gap-1.5 shrink-0">
                      <AgentProviderIcon provider={a.provider} className="w-3 h-3 shrink-0" />
                      <span>
                        {a.version ? `${a.agent_name} ${a.version.split(' ')[0]}` : a.agent_name}
                      </span>
                    </span>
                  ))}
                </span>
              ) : (
                <>
                  <Bot className="w-3 h-3 text-[#8E8E9C] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {installedAgents.length}/{detectedAgents.length} agents
                  </span>
                </>
              )}
            </button>

            {totalCostUsd > 0 && (
              <button
                type="button"
                onClick={() => setActiveNav('usage')}
                className="hidden md:flex items-center gap-1 text-[#A4A4B2] hover:text-white cursor-pointer tabular-nums rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <span>${totalCostUsd.toFixed(2)}</span>
              </button>
            )}
          </div>

          {/* Right Quick Dock Pills */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-pressed={bottomPanelOpen && bottomTab === 'terminals'}
              onClick={() => toggleDockTab('terminals')}
              className={cn(
                'h-5.5 px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                bottomPanelOpen && bottomTab === 'terminals'
                  ? 'bg-white/[0.14] border-white/[0.22] text-white'
                  : 'bg-[#0F0F14] border-white/[0.09] text-[#A4A4B2] hover:text-white hover:border-white/[0.18]',
              )}
            >
              <Terminal className="w-3 h-3" aria-hidden="true" />
              <span>Terminals</span>
              <span className="font-mono text-[11px] opacity-85 tabular-nums">
                {terminals.length}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={bottomPanelOpen && bottomTab === 'events'}
              onClick={() => toggleDockTab('events')}
              className={cn(
                'h-5.5 px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                bottomPanelOpen && bottomTab === 'events'
                  ? 'bg-white/[0.14] border-white/[0.22] text-white'
                  : 'bg-[#0F0F14] border-white/[0.09] text-[#A4A4B2] hover:text-white hover:border-white/[0.18]',
              )}
            >
              <Activity className="w-3 h-3" aria-hidden="true" />
              <span>Events</span>
              <span className="font-mono text-[11px] opacity-85 tabular-nums">{events.length}</span>
            </button>

            <button
              type="button"
              aria-pressed={bottomPanelOpen && bottomTab === 'approvals'}
              onClick={() => toggleDockTab('approvals')}
              className={cn(
                'h-5.5 px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                pendingApprovals > 0
                  ? 'bg-[#FBBF24]/[0.16] text-[#FDE68A] border-[#FBBF24]/40 font-semibold'
                  : bottomPanelOpen && bottomTab === 'approvals'
                    ? 'bg-white/[0.14] border-white/[0.22] text-white'
                    : 'bg-[#0F0F14] border-white/[0.09] text-[#A4A4B2] hover:text-white hover:border-white/[0.18]',
              )}
            >
              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
              <span>Approvals</span>
              <span className="font-mono text-[11px] opacity-85 tabular-nums">
                {pendingApprovals}
              </span>
            </button>
          </div>
        </footer>

        <CommandPalette />
        <ShortcutsDialog />
        <BestOfDialog />
        <Toaster />
        <NewWorktreeModal
          open={newWorktreeModalWorkspaceId !== null}
          workspaceId={newWorktreeModalWorkspaceId}
          onOpenChange={(open) => {
            if (!open) openNewWorktreeModal(null);
          }}
        />
        <ConfirmDialog
          open={pendingRemoveWt !== null}
          onOpenChange={(open) => {
            if (!open) setPendingRemoveWt(null);
          }}
          title="Remove worktree"
          description={
            pendingRemoveWt?.status === 'dirty'
              ? 'This worktree has uncommitted changes. Removing it will permanently discard those changes and delete its branch.'
              : 'Remove this isolated Git worktree directory and delete its local branch?'
          }
          detail={pendingRemoveWt ? `${pendingRemoveWt.branch_name} — ${pendingRemoveWt.path}` : undefined}
          confirmLabel={pendingRemoveWt?.status === 'dirty' ? 'Force remove' : 'Remove worktree'}
          danger
          busy={removingWt}
          onConfirm={async () => {
            if (!pendingRemoveWt) return;
            setRemovingWt(true);
            try {
              await cleanupWorktree(
                pendingRemoveWt.id,
                true,
                pendingRemoveWt.status === 'dirty',
                null,
              );
              setPendingRemoveWt(null);
            } finally {
              setRemovingWt(false);
            }
          }}
        />
        <ConfirmDialog
          open={pendingCloseDirtyTab !== null}
          onOpenChange={(open) => {
            if (!open) setPendingCloseDirtyTab(null);
          }}
          title="Close unsaved file"
          description="This file has unsaved changes. Closing the tab will discard your edits."
          detail={pendingCloseDirtyTab?.path}
          confirmLabel="Discard & close"
          danger
          onConfirm={async () => {
            if (!pendingCloseDirtyTab) return;
            const { ctxKey, paneId, tabId } = pendingCloseDirtyTab;
            setPendingCloseDirtyTab(null);
            await closeWorkbenchTab(ctxKey, paneId, tabId);
          }}
        />
      </div>
    </TooltipProvider>
  );
}
