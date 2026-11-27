import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ArrowRight,
  Bot,
  Code2,
  Columns2,
  Database,
  FileDiff,
  FolderGit2,
  GitBranch,
  Globe,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Rows2,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';

import {
  Badge,
  Button,
  ConfirmDialog,
  Input,
  NexusMark,
  Skeleton,
  StatusDot,
  Tip,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { AgentProviderIcon, FileTypeIcon } from '@/design-system/icons';
import { LauncherActivity } from '@/features/workbench/LauncherActivity';
import { XtermPane } from '@/features/terminals/XtermPane';
import { WorkbenchPreviewTab } from '@/features/workbench/WorkbenchPreviewTab';
import {
  createEmptyWorkbenchState,
  workbenchContextKey,
  type ContextWorkbenchState,
  type SplitDirection,
  type SplitNode,
  type WorkbenchPane,
  type WorkbenchTab,
} from '@/features/workbench/layoutTree';
import { nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { ProjectScript } from '@/types/nexus';

const WorkbenchFileTab = lazy(() =>
  import('@/features/workbench/WorkbenchFileTab').then((m) => ({ default: m.WorkbenchFileTab })),
);
const WorkbenchDiffTab = lazy(() =>
  import('@/features/workbench/WorkbenchDiffTab').then((m) => ({ default: m.WorkbenchDiffTab })),
);

function TabFallback() {
  return (
    <div
      className="h-full flex flex-col bg-[#0A0A0D] p-5 gap-3"
      role="status"
      aria-label="Loading editor"
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-6 w-24" />
      </div>
      <div className="space-y-2.5 pt-2">
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3.5 w-5/6" />
        <Skeleton className="h-3.5 w-3/5" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>
    </div>
  );
}

function PaneSurface({
  contextKey,
  workspaceId,
  worktreeId,
  pane,
  focused,
  isOnlyPane,
  isMaximized = false,
}: {
  contextKey: string;
  workspaceId: string;
  worktreeId: string | null;
  pane: WorkbenchPane;
  focused: boolean;
  isOnlyPane: boolean;
  isMaximized?: boolean;
}) {
  const {
    workspaces,
    worktrees,
    workspaceGitStatus,
    detectedAgents,
    terminals,
    listeningPorts,
    focusWorkbenchPane,
    selectWorkbenchTab,
    closeWorkbenchTab,
    renameWorkbenchTab,
    moveWorkbenchTab,
    applySplitPreset,
    toggleMaximizePane,
    openShellInWorkbench,
    runCommandInWorkbench,
    restartTerminal,
    launchAgentInWorkbench,
    openDiffInWorkbench,
    openPreviewInWorkbench,
    openNewWorktreeModal,
    setActiveNav,
  } = useNexusStore();

  const [scripts, setScripts] = useState<ProjectScript[]>([]);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingCloseTab, setPendingCloseTab] = useState<WorkbenchTab | null>(null);
  const [dragOverPane, setDragOverPane] = useState(false);

  useEffect(() => {
    let active = true;
    void nexusApi
      .detectProjectScripts(workspaceId, worktreeId)
      .then((found) => {
        if (active) setScripts(found);
      })
      .catch(() => {
        if (active) setScripts([]);
      });
    return () => {
      active = false;
    };
  }, [workspaceId, worktreeId]);

  const activeWs = workspaces.find((w) => w.id === workspaceId) ?? null;
  const activeWt = worktreeId ? (worktrees.find((w) => w.id === worktreeId) ?? null) : null;
  const gitStatus = workspaceGitStatus[workspaceId];
  const installedAgents = detectedAgents.filter((a) => a.installed);
  const activeTab: WorkbenchTab | null =
    pane.tabs.find((t) => t.id === pane.activeTabId) ?? pane.tabs[0] ?? null;

  const terminalMap = new Map(terminals.map((t) => [t.id, t]));
  const defaultPreviewUrl = listeningPorts[0]?.url ?? 'http://localhost:5173';
  const changedFilesCount = activeWt
    ? activeWt.changed_files_count
    : (gitStatus?.changed_files_count ?? 0) + (gitStatus?.untracked_files_count ?? 0);
  const repoWorktreeCount = worktrees.filter(
    (w) => w.workspace_id === workspaceId && w.status !== 'cleaned',
  ).length;
  const primaryAgent = installedAgents[0] ?? null;
  const secondaryAgents = installedAgents.slice(1);
  const activeBranchName = activeWt
    ? activeWt.branch_name
    : (gitStatus?.current_branch ?? activeWs?.default_branch ?? 'main');

  const handleSplit = (direction: SplitDirection) => {
    void openShellInWorkbench({
      workspaceId,
      worktreeId,
      paneId: pane.id,
      splitDirection: direction,
    });
  };

  const handlePaneDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/x-nexus-tab')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!dragOverPane) setDragOverPane(true);
  };

  const handlePaneDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOverPane(false);
    }
  };

  const handlePaneDrop = (e: React.DragEvent) => {
    setDragOverPane(false);
    const raw = e.dataTransfer.getData('application/x-nexus-tab');
    if (!raw) return;
    e.preventDefault();
    try {
      const payload = JSON.parse(raw) as {
        contextKey: string;
        fromPaneId: string;
        tabId: string;
      };
      if (payload.contextKey === contextKey && payload.fromPaneId !== pane.id) {
        moveWorkbenchTab(contextKey, payload.fromPaneId, payload.tabId, pane.id);
      }
    } catch {
      // Ignore malformed drag payloads
    }
  };

  return (
    <div
      onMouseDown={() => focusWorkbenchPane(contextKey, pane.id)}
      onDragOver={handlePaneDragOver}
      onDragLeave={handlePaneDragLeave}
      onDrop={handlePaneDrop}
      className={cn(
        'h-full w-full flex flex-col min-w-0 min-h-0 bg-[#0E0E12] relative',
        !isOnlyPane && focused && 'ring-1 ring-inset ring-white/[0.18]',
        dragOverPane && 'ring-2 ring-inset ring-[#38BDF8]/80',
      )}
    >
      {!isOnlyPane && (
        <div
          className={cn(
            'h-[2px] w-full shrink-0 transition-colors',
            focused ? 'bg-[#F4F4F6]/80' : 'bg-transparent',
          )}
        />
      )}

      {/* Pane Tab Strip */}
      <div className="h-10 px-2.5 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#101015] shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar flex-1">
          {pane.tabs.length === 0 ? (
            <div className="flex items-center gap-2 px-1.5 min-w-0 text-[12px] text-[#A4A4B2]">
              <GitBranch className="w-3.5 h-3.5 text-[#7F7F8E] shrink-0" aria-hidden="true" />
              <span className="font-mono text-[#E4E4EC] truncate">{activeBranchName}</span>
            </div>
          ) : (
            pane.tabs.map((tab) => {
              const isSelected = tab.id === activeTab?.id;
              const term = tab.kind === 'terminal' ? terminalMap.get(tab.terminalId) : undefined;
              return (
                <div
                  key={tab.id}
                  draggable={renamingTabId !== tab.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/x-nexus-tab',
                      JSON.stringify({ contextKey, fromPaneId: pane.id, tabId: tab.id }),
                    );
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  className={cn(
                    'group h-7.5 pl-2.5 pr-1 rounded-[7px] border flex items-center gap-1.5 max-w-[210px] shrink-0 transition-[background-color,border-color,color] duration-150',
                    isSelected
                      ? 'bg-[#1A1A22] border-white/[0.16] text-[#FFFFFF]'
                      : 'bg-transparent border-transparent text-[#9A9AA8] hover:bg-white/[0.05] hover:text-[#F4F4F6]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectWorkbenchTab(contextKey, pane.id, tab.id)}
                    onDoubleClick={() => {
                      if (tab.kind === 'terminal') {
                        setRenamingTabId(tab.id);
                        setRenameDraft(tab.title);
                      }
                    }}
                    title={tab.kind === 'terminal' ? 'Double-click to rename terminal' : tab.title}
                    className="flex items-center gap-1.5 min-w-0 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    {tab.kind === 'terminal' ? (
                      tab.isAgent ? (
                        <Bot className="w-3.5 h-3.5 shrink-0 text-[#F4F4F6]" aria-hidden="true" />
                      ) : (
                        <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )
                    ) : tab.kind === 'diff' ? (
                      <FileDiff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : tab.kind === 'preview' ? (
                      <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <FileTypeIcon path={tab.path} className="w-3.5 h-3.5" />
                    )}
                    {tab.kind === 'terminal' && term && (
                      <StatusDot kind={term.running ? 'live' : 'idle'} />
                    )}
                    {tab.kind === 'file' && tab.dirty && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#FBBF24] shrink-0"
                        title="Unsaved changes"
                        aria-label="Unsaved changes"
                      />
                    )}
                    {renamingTabId === tab.id ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        aria-label="Rename terminal tab"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => {
                          if (renameDraft.trim()) {
                            renameWorkbenchTab(contextKey, pane.id, tab.id, renameDraft);
                          }
                          setRenamingTabId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (renameDraft.trim()) {
                              renameWorkbenchTab(contextKey, pane.id, tab.id, renameDraft);
                            }
                            setRenamingTabId(null);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setRenamingTabId(null);
                          }
                        }}
                        className="w-24 bg-[#0A0A0D] border border-white/30 rounded px-1 text-[11.5px] text-white focus:outline-none"
                      />
                    ) : (
                      <span className="text-[11.5px] font-medium truncate">{tab.title}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (tab.kind === 'file' && tab.dirty) {
                        setPendingCloseTab(tab);
                      } else {
                        void closeWorkbenchTab(contextKey, pane.id, tab.id);
                      }
                    }}
                    aria-label={`Close ${tab.title}`}
                    className={cn(
                      'w-4.5 h-4.5 rounded-[4px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.1] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      isSelected
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                    )}
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}

          {/* Add Tab Menu (+) */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Open new tab"
                title="New tab (Agent, Terminal, Preview, or Changes)"
                className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                sideOffset={6}
                align="start"
                className="z-50 w-56 rounded-[12px] bg-[#131318] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.86)] p-1.5"
              >
                {installedAgents.length > 0 && (
                  <>
                    <div className="px-2 py-1 text-[11px] font-medium text-[#7F7F8E]">
                      Launch agent
                    </div>
                    {installedAgents.map((a) => (
                      <DropdownMenu.Item
                        key={a.profile_id}
                        onSelect={() =>
                          void launchAgentInWorkbench({
                            workspaceId,
                            worktreeId,
                            profileId: a.profile_id,
                            paneId: pane.id,
                          })
                        }
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#F4F4F6] outline-none cursor-pointer data-[highlighted]:bg-white/[0.1]"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <AgentProviderIcon provider={a.provider} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{a.agent_name}</span>
                        </span>
                        {a.version && (
                          <span className="font-mono text-[11px] text-[#7F7F8E] shrink-0">
                            {a.version.split(' ')[0]}
                          </span>
                        )}
                      </DropdownMenu.Item>
                    ))}
                    <DropdownMenu.Separator className="h-px bg-white/[0.08] my-1" />
                  </>
                )}
                <DropdownMenu.Item
                  onSelect={() =>
                    void openShellInWorkbench({
                      workspaceId,
                      worktreeId,
                      paneId: pane.id,
                    })
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  New terminal shell
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() =>
                    openPreviewInWorkbench({
                      workspaceId,
                      worktreeId,
                      url: defaultPreviewUrl,
                      paneId: pane.id,
                    })
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  Preview Browser ({defaultPreviewUrl.replace(/^https?:\/\//, '')})
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() =>
                    void openDiffInWorkbench(workspaceId, worktreeId, undefined, pane.id)
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <FileDiff className="w-3.5 h-3.5" aria-hidden="true" />
                  All Changes (Diff)
                </DropdownMenu.Item>
                {scripts.length > 0 && (
                  <>
                    <DropdownMenu.Separator className="h-px bg-white/[0.08] my-1" />
                    <div className="px-2 py-1 text-[11px] font-medium text-[#7F7F8E]">
                      Project scripts
                    </div>
                    {scripts.slice(0, 8).map((sc) => (
                      <DropdownMenu.Item
                        key={`${sc.source}:${sc.name}`}
                        onSelect={() =>
                          void runCommandInWorkbench({
                            workspaceId,
                            worktreeId,
                            title: sc.name,
                            command: sc.command,
                            paneId: pane.id,
                          })
                        }
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Play className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
                          <span className="font-mono text-[11.5px] truncate">{sc.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#7F7F8E] shrink-0">
                          {sc.source}
                        </span>
                      </DropdownMenu.Item>
                    ))}
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>

        {/* Pane Split, Preview & Quick Diff Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <Tip label="Open Preview Browser">
            <button
              type="button"
              aria-label="Open Preview Browser"
              onClick={() =>
                openPreviewInWorkbench({
                  workspaceId,
                  worktreeId,
                  url: defaultPreviewUrl,
                  paneId: pane.id,
                  splitDirection: pane.tabs.length > 0 ? 'vertical' : undefined,
                })
              }
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </Tip>
          <Tip label="All Changes (Diff)">
            <button
              type="button"
              aria-label="Open all Git changes"
              onClick={() => void openDiffInWorkbench(workspaceId, worktreeId, undefined, pane.id)}
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <FileDiff className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </Tip>
          <Tip label="Split right" shortcut="Ctrl+D">
            <button
              type="button"
              aria-label="Split pane right"
              onClick={() => handleSplit('vertical')}
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </Tip>
          <Tip label="Split down" shortcut="Ctrl+Shift+D">
            <button
              type="button"
              aria-label="Split pane down"
              onClick={() => handleSplit('horizontal')}
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <Rows2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </Tip>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Split layout presets"
                title="Split layout presets"
                className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                sideOffset={6}
                align="end"
                className="z-50 w-56 rounded-[12px] bg-[#131318] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.86)] p-1.5"
              >
                <div className="px-2 py-1 text-[11px] font-medium text-[#7F7F8E]">
                  Split layout presets
                </div>
                <DropdownMenu.Item
                  onSelect={() => void applySplitPreset(workspaceId, worktreeId, 'agent_preview')}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    Agent + Live Preview
                  </span>
                  <span className="font-mono text-[10.5px] text-[#7F7F8E]">1×2</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void applySplitPreset(workspaceId, worktreeId, 'editor_terminal')}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Code2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    Editor + Terminal
                  </span>
                  <span className="font-mono text-[10.5px] text-[#7F7F8E]">1×2</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void applySplitPreset(workspaceId, worktreeId, 'grid_2x2')}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#E4E4EC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <span className="flex items-center gap-2">
                    <LayoutGrid className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                    2×2 Terminal Grid
                  </span>
                  <span className="font-mono text-[10.5px] text-[#7F7F8E]">4 panes</span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          {dragOverPane && (
            <span className="ml-1 px-1.5 py-0.5 rounded-[5px] bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[10.5px] font-medium text-[#7DD3FC]">
              Drop tab
            </span>
          )}
          {(!isOnlyPane || isMaximized) && (
            <Tip
              label={isMaximized ? 'Restore split layout' : 'Maximize pane'}
              shortcut="Ctrl+Shift+Z"
            >
              <button
                type="button"
                aria-label={isMaximized ? 'Restore split layout' : 'Maximize pane'}
                onClick={() => toggleMaximizePane(contextKey, pane.id)}
                className={cn(
                  'w-6.5 h-6.5 rounded-[6px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                  isMaximized
                    ? 'bg-white/[0.14] text-white'
                    : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.08]',
                )}
              >
                {isMaximized ? (
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </Tip>
          )}
        </div>
      </div>

      {/* Pane Body */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {!activeTab ? (
          <div className="h-full w-full flex items-start justify-center px-6 sm:px-10 pt-[7vh] pb-10 nx-ambient-canvas overflow-y-auto overscroll-contain">
            <div className="w-full max-w-[820px] space-y-7">
              {/* Architectural Workspace Header (No outer nested card box) */}
              <header className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={activeWt ? 'cyan' : 'emerald'}>
                    <StatusDot kind={activeWt ? 'live' : 'done'} />
                    {activeWt ? 'Isolated Worktree' : 'Primary Checkout'}
                  </Badge>
                  <span className="font-mono text-[11px] px-2.5 py-[3px] rounded-full bg-[#14141A] border border-white/[0.1] text-[#D4D4DC] inline-flex items-center gap-1.5">
                    <GitBranch className="w-3 h-3 text-[#8E8E9C]" aria-hidden="true" />
                    {activeBranchName}
                  </span>
                  {changedFilesCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void openDiffInWorkbench(workspaceId, worktreeId, undefined, pane.id)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-[3px] rounded-full bg-[#FBBF24]/[0.1] hover:bg-[#FBBF24]/[0.18] border border-[#FBBF24]/30 text-[11px] font-mono text-[#FCD34D] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]/50"
                    >
                      <FileDiff className="w-3 h-3" aria-hidden="true" />
                      {changedFilesCount} modified
                    </button>
                  )}
                </div>

                <div className="min-w-0">
                  <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#F4F4F6] leading-[1.15] truncate">
                    {activeWt
                      ? activeWt.branch_name.replace(/^nexus\//, '')
                      : (activeWs?.name ?? 'Workspace')}
                  </h1>
                  <p className="font-mono text-[12px] text-[#7F7F8E] truncate mt-1.5">
                    {activeWt ? activeWt.path : activeWs?.root_path}
                  </p>
                </div>

                {/* Primary Decisive Action Row */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {primaryAgent ? (
                    <button
                      type="button"
                      onClick={() =>
                        void launchAgentInWorkbench({
                          workspaceId,
                          worktreeId,
                          profileId: primaryAgent.profile_id,
                          paneId: pane.id,
                        })
                      }
                      className="nx-btn-hero h-10 px-4.5 rounded-[9px] inline-flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer"
                    >
                      <AgentProviderIcon provider={primaryAgent.provider} monochrome className="w-4 h-4 shrink-0" />
                      <span>Launch {primaryAgent.agent_name}</span>
                      {primaryAgent.version && (
                        <span className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-black/10 text-black/75">
                          {primaryAgent.version.split(' ')[0]}
                        </span>
                      )}
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void openShellInWorkbench({
                          workspaceId,
                          worktreeId,
                          paneId: pane.id,
                        })
                      }
                      className="nx-btn-hero h-10 px-4.5 rounded-[9px] inline-flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer"
                    >
                      <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Open Interactive Shell</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  )}

                  {primaryAgent && (
                    <Button
                      size="md"
                      variant="secondary"
                      className="h-10 px-3.5 rounded-[9px]"
                      onClick={() =>
                        void openShellInWorkbench({
                          workspaceId,
                          worktreeId,
                          paneId: pane.id,
                        })
                      }
                    >
                      <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                      Interactive Shell
                    </Button>
                  )}

                  <Button
                    size="md"
                    variant="secondary"
                    className="h-10 px-3.5 rounded-[9px]"
                    onClick={() => handleSplit('vertical')}
                  >
                    <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Split Pane
                  </Button>

                  {secondaryAgents.map((agent) => (
                    <Button
                      key={agent.profile_id}
                      size="md"
                      variant="ghost"
                      className="h-10 px-3 rounded-[9px] border border-white/[0.09] hover:border-white/[0.18]"
                      onClick={() =>
                        void launchAgentInWorkbench({
                          workspaceId,
                          worktreeId,
                          profileId: agent.profile_id,
                          paneId: pane.id,
                        })
                      }
                    >
                      <AgentProviderIcon provider={agent.provider} className="w-3.5 h-3.5 shrink-0" />
                      {agent.agent_name}
                    </Button>
                  ))}
                </div>
                {/* Auto-Detected Project Scripts Strip */}
                {scripts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-medium text-[#7F7F8E] mr-1">Run:</span>
                    {scripts.slice(0, 8).map((sc) => (
                      <Tip key={`${sc.source}:${sc.name}`} label={sc.command}>
                        <button
                          type="button"
                          onClick={() =>
                            void runCommandInWorkbench({
                              workspaceId,
                              worktreeId,
                              title: sc.name,
                              command: sc.command,
                              paneId: pane.id,
                            })
                          }
                          className="h-7 px-2.5 rounded-full bg-[#14141A] border border-white/[0.1] hover:border-white/[0.24] hover:bg-[#1D1D25] text-[11.5px] font-mono text-[#D4D4DC] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                        >
                          <Play className="w-2.5 h-2.5 text-[#34D399] fill-current shrink-0" aria-hidden="true" />
                          <span>{sc.name}</span>
                        </button>
                      </Tip>
                    ))}
                  </div>
                )}
              </header>

              {/* Single Hairline-Divided Live Telemetry Strip (No Nested Cards) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/[0.085] border border-white/[0.1] rounded-[12px] overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    void openDiffInWorkbench(workspaceId, worktreeId, undefined, pane.id)
                  }
                  className="bg-[#121217] hover:bg-[#17171E] px-4 py-3.5 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-[#1A1A22] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#8E8E9C]">
                    <span>Changes</span>
                    <FileDiff
                      className={cn(
                        'w-3.5 h-3.5',
                        changedFilesCount > 0 ? 'text-[#FBBF24]' : 'text-[#7F7F8E]',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-[#F4F4F6] tabular-nums leading-none">
                    {changedFilesCount}
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#7F7F8E]">
                    {changedFilesCount > 0 ? 'Review diff' : 'Working tree clean'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openNewWorktreeModal(workspaceId)}
                  className="bg-[#121217] hover:bg-[#17171E] px-4 py-3.5 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-[#1A1A22] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#8E8E9C]">
                    <span>Worktrees</span>
                    <GitBranch className="w-3.5 h-3.5 text-[#7F7F8E]" aria-hidden="true" />
                  </div>
                  <div className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-[#F4F4F6] tabular-nums leading-none">
                    {repoWorktreeCount}
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#7F7F8E]">New isolated branch</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveNav('agents')}
                  className="bg-[#121217] hover:bg-[#17171E] px-4 py-3.5 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-[#1A1A22] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#8E8E9C]">
                    <span>Agents Ready</span>
                    <Bot
                      className={cn(
                        'w-3.5 h-3.5',
                        installedAgents.length > 0 ? 'text-[#34D399]' : 'text-[#7F7F8E]',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-[#F4F4F6] tabular-nums leading-none">
                    {installedAgents.length}
                    <span className="text-[13px] font-normal text-[#7F7F8E]">
                      /{detectedAgents.length}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#7F7F8E] truncate">
                    {primaryAgent?.agent_name ?? 'Configure CLIs'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    openPreviewInWorkbench({
                      workspaceId,
                      worktreeId,
                      url: defaultPreviewUrl,
                      paneId: pane.id,
                    })
                  }
                  className="bg-[#121217] hover:bg-[#17171E] px-4 py-3.5 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-[#1A1A22] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#8E8E9C]">
                    <span>Local Servers</span>
                    <Globe
                      className={cn(
                        'w-3.5 h-3.5',
                        listeningPorts.length > 0 ? 'text-[#38BDF8]' : 'text-[#7F7F8E]',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-[#F4F4F6] tabular-nums leading-none">
                    {listeningPorts.length}
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#7F7F8E] font-mono truncate">
                    {listeningPorts[0] ? `localhost:${listeningPorts[0].port}` : 'Open preview'}
                  </div>
                </button>
              </div>

              {/* Compact Precision Command Rows (Replaces generic 4-card icon bento) */}
              <section aria-label="Workflows" className="space-y-2">
                <h2 className="text-[12px] font-medium text-[#8E8E9C] px-0.5">Workflows</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void openDiffInWorkbench(workspaceId, worktreeId, undefined, pane.id)
                    }
                    className="group nx-surface-interactive rounded-[12px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[8px] bg-[#191920] border border-white/[0.1] flex items-center justify-center text-[#E4E4EC] group-hover:bg-[#F4F4F6] group-hover:text-[#060608] transition-colors shrink-0">
                        <FileDiff className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F4F4F6]">
                          Review Changes
                        </div>
                        <p className="text-[11.5px] text-[#8E8E9C] truncate">
                          Inspect diffs side by side and send inline feedback to agents.
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-[#0A0A0D] border border-white/[0.1] text-[#A4A4B2] shrink-0 tabular-nums">
                      {changedFilesCount > 0 ? `${changedFilesCount} files` : 'Diff'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openNewWorktreeModal(workspaceId)}
                    className="group nx-surface-interactive rounded-[12px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[8px] bg-[#191920] border border-white/[0.1] flex items-center justify-center text-[#E4E4EC] group-hover:bg-[#F4F4F6] group-hover:text-[#060608] transition-colors shrink-0">
                        <GitBranch className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F4F4F6]">New Worktree</div>
                        <p className="text-[11.5px] text-[#8E8E9C] truncate">
                          Isolated Git branch with automatic .env copy & setup.
                        </p>
                      </div>
                    </div>
                    <kbd className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-[#0A0A0D] border border-white/[0.1] text-[#A4A4B2] shrink-0">
                      Ctrl+Shift+N
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openPreviewInWorkbench({
                        workspaceId,
                        worktreeId,
                        url: defaultPreviewUrl,
                        paneId: pane.id,
                      })
                    }
                    className="group nx-surface-interactive rounded-[12px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[8px] bg-[#191920] border border-white/[0.1] flex items-center justify-center text-[#E4E4EC] group-hover:bg-[#F4F4F6] group-hover:text-[#060608] transition-colors shrink-0">
                        <Globe className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F4F4F6]">Live Preview</div>
                        <p className="text-[11.5px] text-[#8E8E9C] truncate">
                          Inspect localhost apps in Desktop, Tablet & Mobile frames.
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-[#0A0A0D] border border-white/[0.1] text-[#A4A4B2] truncate max-w-[100px] shrink-0">
                      {defaultPreviewUrl.replace(/^https?:\/\//, '')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveNav('orchestration')}
                    className="group nx-surface-interactive rounded-[12px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[8px] bg-[#191920] border border-white/[0.1] flex items-center justify-center text-[#E4E4EC] group-hover:bg-[#F4F4F6] group-hover:text-[#060608] transition-colors shrink-0">
                        <Workflow className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F4F4F6]">DAG Studio</div>
                        <p className="text-[11.5px] text-[#8E8E9C] truncate">
                          Compose parallel multi-agent pipelines with 1-click templates.
                        </p>
                      </div>
                    </div>
                    <kbd className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-[#0A0A0D] border border-white/[0.1] text-[#A4A4B2] shrink-0">
                      Ctrl+2
                    </kbd>
                  </button>
                </div>
              </section>

              <LauncherActivity workspaceId={workspaceId} paneId={pane.id} />

              {/* Quiet Keyboard Shortcut Footer */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-white/[0.075] text-[11px] text-[#8E8E9C]">
                <span className="flex items-center gap-1.5">
                  <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                    Ctrl+P
                  </kbd>
                  Quick open file
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                    Ctrl+D
                  </kbd>
                  Split pane
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                    Ctrl+J
                  </kbd>
                  Jump worktree
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                    Ctrl+Shift+F
                  </kbd>
                  Search worktree
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                    Ctrl+K
                  </kbd>
                  Command palette
                </span>
              </div>
            </div>
          </div>
        ) : activeTab.kind === 'terminal' ? (
          (() => {
            const term = terminalMap.get(activeTab.terminalId);
            if (!term) {
              return (
                <div className="h-full flex items-center justify-center bg-[#09090C] text-[12px] text-[#8E8E9C]">
                  Terminal session closed.
                </div>
              );
            }
            return (
              <XtermPane
                key={term.id}
                terminalId={term.id}
                createdAt={term.created_at}
                running={term.running}
                onRestart={() => void restartTerminal(term.id)}
                autoFocus={focused}
              />
            );
          })()
        ) : activeTab.kind === 'preview' ? (
          <WorkbenchPreviewTab key={activeTab.id} initialUrl={activeTab.url} />
        ) : activeTab.kind === 'file' ? (
          <Suspense fallback={<TabFallback />}>
            <WorkbenchFileTab
              key={`${activeTab.workspaceId}:${activeTab.worktreeId ?? 'root'}:${activeTab.path}`}
              workspaceId={activeTab.workspaceId}
              worktreeId={activeTab.worktreeId}
              path={activeTab.path}
              initialLine={activeTab.initialLine}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<TabFallback />}>
            <WorkbenchDiffTab
              key={`${activeTab.workspaceId}:${activeTab.worktreeId ?? 'root'}:${activeTab.commitHash ?? 'diff'}`}
              workspaceId={activeTab.workspaceId}
              worktreeId={activeTab.worktreeId}
              initialFilePath={activeTab.initialFilePath}
              commitHash={activeTab.commitHash}
            />
          </Suspense>
        )}
      </div>

      <ConfirmDialog
        open={pendingCloseTab !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCloseTab(null);
        }}
        title="Close unsaved file"
        description="This file has unsaved changes. Closing the tab will discard your edits."
        detail={pendingCloseTab?.kind === 'file' ? pendingCloseTab.path : pendingCloseTab?.title}
        confirmLabel="Discard & close"
        danger
        onConfirm={async () => {
          if (!pendingCloseTab) return;
          const tabId = pendingCloseTab.id;
          setPendingCloseTab(null);
          await closeWorkbenchTab(contextKey, pane.id, tabId);
        }}
      />
    </div>
  );
}

function SplitTreeView({
  node,
  state,
  contextKey,
  workspaceId,
  worktreeId,
  isRoot,
}: {
  node: SplitNode;
  state: ContextWorkbenchState;
  contextKey: string;
  workspaceId: string;
  worktreeId: string | null;
  isRoot?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const setWorkbenchSplitRatio = useNexusStore((s) => s.setWorkbenchSplitRatio);

  if (node.kind === 'pane') {
    const pane = state.panes[node.paneId];
    if (!pane) return null;
    return (
      <PaneSurface
        contextKey={contextKey}
        workspaceId={workspaceId}
        worktreeId={worktreeId}
        pane={pane}
        focused={state.focusedPaneId === pane.id}
        isOnlyPane={Boolean(isRoot)}
      />
    );
  }

  const isVertical = node.direction === 'vertical';

  const handleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = isVertical
        ? (ev.clientX - rect.left) / rect.width
        : (ev.clientY - rect.top) / rect.height;
      setWorkbenchSplitRatio(contextKey, node.id, ratio);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'h-full w-full flex min-w-0 min-h-0 overflow-hidden',
        isVertical ? 'flex-row' : 'flex-col',
      )}
    >
      <div
        style={{ flexBasis: `${node.ratio * 100}%` }}
        className="min-w-0 min-h-0 shrink-0 grow-0 overflow-hidden"
      >
        <SplitTreeView
          node={node.first}
          state={state}
          contextKey={contextKey}
          workspaceId={workspaceId}
          worktreeId={worktreeId}
        />
      </div>

      <div
        onMouseDown={handleDragStart}
        role="separator"
        aria-orientation={isVertical ? 'vertical' : 'horizontal'}
        aria-label="Resize split panes"
        className={cn(
          'shrink-0 bg-white/[0.08] hover:bg-white/35 transition-colors',
          isVertical ? 'w-[3px] cursor-col-resize' : 'h-[3px] cursor-row-resize',
        )}
      />

      <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
        <SplitTreeView
          node={node.second}
          state={state}
          contextKey={contextKey}
          workspaceId={workspaceId}
          worktreeId={worktreeId}
        />
      </div>
    </div>
  );
}

export function WorkbenchView() {
  const {
    workspaces,
    activeWorkspaceId,
    activeWorktreeId,
    workbenchByContext,
    maximizedPaneByContext,
    toggleMaximizePane,
    cycleWorkbenchTab,
    addWorkspaceWithPicker,
    addWorkspaceByPath,
    openShellInWorkbench,
    gitInfo,
    detectedAgents,
  } = useNexusStore();

  const [quickRepoPath, setQuickRepoPath] = useState('');
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  useEffect(() => {
    if (!activeWs) return;
    const ctxKey = workbenchContextKey(activeWs.id, activeWorktreeId);
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();

      if (key === 'tab') {
        e.preventDefault();
        cycleWorkbenchTab(ctxKey, e.shiftKey ? -1 : 1);
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;

      if (key === 'd') {
        e.preventDefault();
        void openShellInWorkbench({
          workspaceId: activeWs.id,
          worktreeId: activeWorktreeId,
          splitDirection: e.shiftKey ? 'horizontal' : 'vertical',
        });
      } else if (e.shiftKey && key === 'z') {
        e.preventDefault();
        toggleMaximizePane(ctxKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeWs, activeWorktreeId, cycleWorkbenchTab, openShellInWorkbench, toggleMaximizePane]);

  if (!activeWs) {
    const installedAgents = detectedAgents.filter((a) => a.installed);
    return (
      <div className="h-full flex items-center justify-center nx-ambient-canvas p-8 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-[540px] space-y-6">
          <div className="flex items-start gap-4">
            <NexusMark size="lg" />
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#F4F4F6] leading-tight">
                Open a repository in NEXUS
              </h1>
              <p className="text-[13px] text-[#9A9AA8] mt-1 leading-relaxed">
                Run Antigravity CLI, Claude Code, Codex & OpenCode side by side in isolated Git
                worktrees.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-px bg-white/[0.085] border border-white/[0.1] rounded-[12px] overflow-hidden">
            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E9C]">
                <GitBranch className="w-3 h-3" aria-hidden="true" />
                <span>Git CLI</span>
              </div>
              <div className="font-mono text-[11.5px] text-[#F4F4F6] mt-1 truncate">
                {gitInfo?.installed ? (gitInfo.version ?? 'Ready') : 'Not found'}
              </div>
            </div>

            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E9C]">
                <Bot className="w-3 h-3" aria-hidden="true" />
                <span>Detected CLIs</span>
              </div>
              <div className="font-mono text-[11.5px] text-[#F4F4F6] mt-1 truncate">
                {installedAgents.length > 0
                  ? installedAgents.map((a) => a.agent_name).join(', ')
                  : `${installedAgents.length}/${detectedAgents.length}`}
              </div>
            </div>

            <div className="p-3.5 bg-[#121217]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E9C]">
                <Database className="w-3 h-3" aria-hidden="true" />
                <span>Engine</span>
              </div>
              <div className="font-mono text-[11.5px] text-[#F4F4F6] mt-1 truncate">
                Rust · Local WAL
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void addWorkspaceWithPicker()}
              className="nx-btn-hero w-full h-10.5 rounded-[9px] inline-flex items-center justify-center gap-2 text-[13px] font-semibold cursor-pointer"
            >
              <FolderGit2 className="w-4 h-4" aria-hidden="true" />
              Browse local Git repository
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickRepoPath.trim()) return;
                void addWorkspaceByPath(quickRepoPath.trim());
                setQuickRepoPath('');
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={quickRepoPath}
                onChange={(e) => setQuickRepoPath(e.target.value)}
                aria-label="Local repository path"
                placeholder="Or paste repository path (e.g. C:\Users\…\project)…"
                spellCheck={false}
                autoComplete="off"
                className="font-mono text-[12px]"
              />
              <Button type="submit" variant="secondary" size="md" disabled={!quickRepoPath.trim()}>
                Open
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const ctxKey = workbenchContextKey(activeWs.id, activeWorktreeId);
  const state = workbenchByContext[ctxKey] ?? createEmptyWorkbenchState();
  const maximizedPaneId = maximizedPaneByContext[ctxKey] ?? null;
  const maximizedPane = maximizedPaneId ? (state.panes[maximizedPaneId] ?? null) : null;

  return (
    <div className="h-full w-full overflow-hidden bg-[#0A0A0D]">
      {maximizedPane ? (
        <PaneSurface
          contextKey={ctxKey}
          workspaceId={activeWs.id}
          worktreeId={activeWorktreeId}
          pane={maximizedPane}
          focused
          isOnlyPane={false}
          isMaximized
        />
      ) : (
        <SplitTreeView
          node={state.root}
          state={state}
          contextKey={ctxKey}
          workspaceId={activeWs.id}
          worktreeId={activeWorktreeId}
          isRoot
        />
      )}
    </div>
  );
}
