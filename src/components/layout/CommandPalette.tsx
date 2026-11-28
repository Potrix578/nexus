import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity,
  BarChart3,
  Bot,
  Code2,
  Columns2,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Globe,
  Keyboard,
  Trophy,
  MessageSquare,
  LayoutDashboard,
  LayoutGrid,
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Rows2,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from 'lucide-react';

import { cn } from '@/design-system/cn';
import { checkForUpdates } from '@/lib/updates';
import { sendFeedback } from '@/lib/feedback';
import { useBestOfDialog } from '@/features/best-of/bestOf';
import { AgentProviderIcon, FileTypeIcon } from '@/design-system/icons';
import { workbenchContextKey } from '@/features/workbench/layoutTree';
import { nexusApi } from '@/services/ipc';
import { useShortcutsDialog } from '@/stores/shortcutsDialogStore';
import { useNexusStore } from '@/stores/useNexusStore';
import type { NavSection } from '@/types/nexus';

type Group = 'Files' | 'Worktrees' | 'Actions' | 'Go to' | 'Missions';
const GROUP_ORDER: Group[] = ['Files', 'Worktrees', 'Actions', 'Go to', 'Missions'];

interface PaletteAction {
  id: string;
  group: Group;
  label: string;
  hint?: string;
  current?: boolean;
  icon: React.ReactNode;
  run: () => void;
}

const icon = (Icon: React.ComponentType<{ className?: string }>) => <Icon className="w-4 h-4" />;

const NAV_TARGETS: Array<[NavSection, string, React.ReactNode]> = [
  ['workbench', 'Workspace (Split Panes)', icon(Terminal)],
  ['orchestration', 'Orchestration (DAG)', icon(Workflow)],
  ['command_center', 'Overview', icon(LayoutDashboard)],
  ['agents', 'Agents', icon(Bot)],
  ['sessions', 'Sessions', icon(Activity)],
  ['git_worktrees', 'Worktrees', icon(GitBranch)],
  ['code_review', 'Code Review', icon(FileDiff)],
  ['editor', 'Editor', icon(Code2)],
  ['terminals', 'Terminals', icon(Terminal)],
  ['workspaces', 'Repositories', icon(FolderGit2)],
  ['usage', 'Usage', icon(BarChart3)],
  ['settings', 'Settings', icon(Settings)],
];

function score(action: PaletteAction, words: string[]): number {
  const label = action.label.toLowerCase();
  const haystack = `${label} ${action.group.toLowerCase()} ${action.hint?.toLowerCase() ?? ''}`;
  const tokens = haystack.split(/[\s/\\&._-]+/);
  let total = 0;
  for (const w of words) {
    const hit = w.length < 3 ? tokens.some((t) => t.startsWith(w)) : haystack.includes(w);
    if (!hit) return -1;
    if (label.startsWith(w)) total += 4;
    else if (label.includes(` ${w}`)) total += 3;
    else if (label.includes(w)) total += 2;
    else total += 1;
  }
  return total;
}

export function CommandPalette() {
  const {
    commandPaletteOpen,
    commandPaletteMode,
    setCommandPaletteOpen,
    openCommandPalette,
    openNewWorktreeModal,
    activeNav,
    setActiveNav,
    workspaces,
    activeWorkspaceId,
    activeWorktreeId,
    workspaceGitStatus,
    worktrees,
    selectWorktreeContext,
    detectedAgents,
    launchAgentInWorkbench,
    openShellInWorkbench,
    openFileInWorkbench,
    openDiffInWorkbench,
    openPreviewInWorkbench,
    openContextExternally,
    toggleMaximizePane,
    applySplitPreset,
    listeningPorts,
    setRightContextTab,
    missions,
    selectMission,
    activeMissionId,
    startMission,
    cloneMission,
    refreshAgents,
    addWorkspaceWithPicker,
    sidebarCollapsed,
    setSidebarCollapsed,
    bottomPanelOpen,
    setBottomPanelOpen,
    rightInspectorOpen,
    setRightInspectorOpen,
    setBottomTab,
  } = useNexusStore();

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [fileIndex, setFileIndex] = useState<string[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const activeWs = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        if (commandPaletteOpen && commandPaletteMode === 'all') {
          setCommandPaletteOpen(false);
        } else {
          openCommandPalette('all');
        }
      } else if (key === 'p' && activeWs) {
        e.preventDefault();
        if (commandPaletteOpen && commandPaletteMode === 'files') {
          setCommandPaletteOpen(false);
        } else {
          openCommandPalette('files');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeWs, commandPaletteMode, commandPaletteOpen, openCommandPalette, setCommandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    setQuery('');
    setCursor(0);
  }, [commandPaletteMode, commandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen || commandPaletteMode !== 'files' || !activeWs) return;
    let active = true;
    setLoadingFiles(true);
    void nexusApi
      .listWorkspaceFileIndex(activeWs.id, activeWorktreeId, 2500)
      .then((paths) => {
        if (active) {
          setFileIndex(paths);
          setLoadingFiles(false);
        }
      })
      .catch(() => {
        if (active) {
          setFileIndex([]);
          setLoadingFiles(false);
        }
      });
    return () => {
      active = false;
    };
  }, [activeWs, activeWorktreeId, commandPaletteMode, commandPaletteOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];

    if (commandPaletteMode === 'files') {
      if (!activeWs) return list;
      for (const relPath of fileIndex) {
        const lastSlash = relPath.lastIndexOf('/');
        const name = lastSlash >= 0 ? relPath.slice(lastSlash + 1) : relPath;
        const dir = lastSlash >= 0 ? relPath.slice(0, lastSlash) : undefined;
        list.push({
          id: `file-${relPath}`,
          group: 'Files',
          label: name,
          hint: dir,
          icon: <FileTypeIcon path={relPath} className="w-4 h-4" />,
          run: () => openFileInWorkbench(activeWs.id, activeWorktreeId, relPath),
        });
      }
      return list;
    }

    // 1. Worktrees & Primary Checkouts (always included; sole group in `Ctrl+J` mode)
    for (const ws of workspaces) {
      const git = workspaceGitStatus[ws.id];
      const branch = git?.current_branch ?? ws.default_branch ?? 'primary';
      list.push({
        id: `wt-root-${ws.id}`,
        group: 'Worktrees',
        label: `${branch} (${ws.name})`,
        hint: 'primary checkout',
        current: activeNav === 'workbench' && activeWorkspaceId === ws.id && activeWorktreeId === null,
        icon: icon(FolderGit2),
        run: () => void selectWorktreeContext(ws.id, null),
      });

      const activeWts = worktrees.filter((w) => w.workspace_id === ws.id && w.status !== 'cleaned');
      for (const wt of activeWts) {
        list.push({
          id: `wt-${wt.id}`,
          group: 'Worktrees',
          label: wt.branch_name.replace(/^nexus\//, ''),
          hint: `${ws.name} · ${wt.branch_name}`,
          current: activeNav === 'workbench' && activeWorktreeId === wt.id,
          icon: icon(GitBranch),
          run: () => void selectWorktreeContext(ws.id, wt.id),
        });
      }
    }

    if (activeWs) {
      list.push({
        id: 'act-new-worktree',
        group: 'Actions',
        label: `New isolated worktree in ${activeWs.name}…`,
        icon: icon(Plus),
        run: () => openNewWorktreeModal(activeWs.id),
      });
    }

    if (commandPaletteMode === 'worktrees') {
      list.push({
        id: 'act-add-ws-wt',
        group: 'Actions',
        label: 'Add local repository…',
        icon: icon(FolderGit2),
        run: () => void addWorkspaceWithPicker(),
      });
      return list;
    }

    // 2. Workbench & Agent Quick Actions
    if (activeWs) {
      for (const agent of detectedAgents.filter((a) => a.installed)) {
        list.push({
          id: `act-launch-${agent.profile_id}`,
          group: 'Actions',
          label: `Launch ${agent.agent_name}`,
          hint: activeWorktreeId ? 'in active worktree' : activeWs.name,
          icon: <AgentProviderIcon provider={agent.provider} className="w-4 h-4" />,
          run: () =>
            void launchAgentInWorkbench({
              workspaceId: activeWs.id,
              worktreeId: activeWorktreeId,
              profileId: agent.profile_id,
            }),
        });
      }

      list.push(
        {
          id: 'act-quick-open-file',
          group: 'Actions',
          label: 'Quick open file…',
          hint: 'Ctrl+P',
          icon: icon(FileCode2),
          run: () => openCommandPalette('files'),
        },
        {
          id: 'act-new-term',
          group: 'Actions',
          label: 'New terminal shell',
          hint: activeWs.name,
          icon: icon(Terminal),
          run: () =>
            void openShellInWorkbench({
              workspaceId: activeWs.id,
              worktreeId: activeWorktreeId,
            }),
        },
        {
          id: 'act-split-v',
          group: 'Actions',
          label: 'Split terminal right',
          hint: 'Ctrl+D',
          icon: icon(Columns2),
          run: () =>
            void openShellInWorkbench({
              workspaceId: activeWs.id,
              worktreeId: activeWorktreeId,
              splitDirection: 'vertical',
            }),
        },
        {
          id: 'act-split-h',
          group: 'Actions',
          label: 'Split terminal down',
          hint: 'Ctrl+Shift+D',
          icon: icon(Rows2),
          run: () =>
            void openShellInWorkbench({
              workspaceId: activeWs.id,
              worktreeId: activeWorktreeId,
              splitDirection: 'horizontal',
            }),
        },
        {
          id: 'act-open-diff',
          group: 'Actions',
          label: 'Review All Changes (Diff)',
          hint: activeWs.name,
          icon: icon(FileDiff),
          run: () => void openDiffInWorkbench(activeWs.id, activeWorktreeId),
        },
        {
          id: 'act-open-preview',
          group: 'Actions',
          label: 'Open Preview Browser',
          hint: listeningPorts[0]?.url ?? 'http://localhost:5173',
          icon: icon(Globe),
          run: () =>
            openPreviewInWorkbench({
              workspaceId: activeWs.id,
              worktreeId: activeWorktreeId,
              url: listeningPorts[0]?.url ?? 'http://localhost:5173',
              splitDirection: 'vertical',
            }),
        },
        {
          id: 'act-search-worktree',
          group: 'Actions',
          label: 'Search in worktree',
          hint: 'Ctrl+Shift+F',
          icon: icon(Search),
          run: () => {
            setActiveNav('workbench');
            setRightContextTab('search');
          },
        },
        {
          id: 'act-show-ports',
          group: 'Actions',
          label: 'Show listening ports',
          hint: `${listeningPorts.length} active`,
          icon: icon(Radio),
          run: () => {
            setActiveNav('workbench');
            setRightContextTab('ports');
          },
        },
        {
          id: 'act-show-prompts',
          group: 'Actions',
          label: 'Open Prompt Library',
          hint: 'Send or broadcast prompts',
          icon: icon(Sparkles),
          run: () => {
            setActiveNav('workbench');
            setRightContextTab('prompts');
          },
        },
        {
          id: 'act-maximize-pane',
          group: 'Actions',
          label: 'Maximize / Restore active pane',
          hint: 'Ctrl+Shift+Z',
          icon: icon(Maximize2),
          run: () => {
            setActiveNav('workbench');
            toggleMaximizePane(workbenchContextKey(activeWs.id, activeWorktreeId));
          },
        },
        {
          id: 'act-preset-agent-preview',
          group: 'Actions',
          label: 'Layout preset: Agent + Live Preview',
          hint: '1×2 split',
          icon: icon(LayoutGrid),
          run: () => void applySplitPreset(activeWs.id, activeWorktreeId, 'agent_preview'),
        },
        {
          id: 'act-preset-editor-terminal',
          group: 'Actions',
          label: 'Layout preset: Editor + Terminal',
          hint: '1×2 split',
          icon: icon(LayoutGrid),
          run: () => void applySplitPreset(activeWs.id, activeWorktreeId, 'editor_terminal'),
        },
        {
          id: 'act-preset-grid-2x2',
          group: 'Actions',
          label: 'Layout preset: 2×2 Terminal Grid',
          hint: '4 panes',
          icon: icon(LayoutGrid),
          run: () => void applySplitPreset(activeWs.id, activeWorktreeId, 'grid_2x2'),
        },
        {
          id: 'act-open-explorer',
          group: 'Actions',
          label: 'Open in File Explorer',
          hint: activeWorktreeId ? 'active worktree' : activeWs.name,
          icon: icon(FolderOpen),
          run: () => void openContextExternally(activeWs.id, 'explorer', activeWorktreeId),
        },
        {
          id: 'act-open-vscode',
          group: 'Actions',
          label: 'Open in VS Code',
          hint: activeWorktreeId ? 'active worktree' : activeWs.name,
          icon: icon(Code2),
          run: () => void openContextExternally(activeWs.id, 'vscode', activeWorktreeId),
        },
        {
          id: 'act-open-cursor',
          group: 'Actions',
          label: 'Open in Cursor',
          hint: activeWorktreeId ? 'active worktree' : activeWs.name,
          icon: icon(ExternalLink),
          run: () => void openContextExternally(activeWs.id, 'cursor', activeWorktreeId),
        },
      );
    }

    if (activeMissionId) {
      const m = missions.find((x) => x.id === activeMissionId);
      list.push(
        {
          id: 'act-start-mission',
          group: 'Actions',
          label: 'Start DAG mission',
          hint: m?.name,
          icon: icon(Play),
          run: () => void startMission(activeMissionId),
        },
        {
          id: 'act-clone-mission',
          group: 'Actions',
          label: 'Clone active DAG mission',
          hint: m?.name,
          icon: icon(Copy),
          run: () => {
            setActiveNav('orchestration');
            void cloneMission(activeMissionId);
          },
        },
      );
    }

    list.push(
      {
        id: 'act-approvals',
        group: 'Actions',
        label: 'Show approvals',
        icon: icon(ShieldCheck),
        run: () => setBottomTab('approvals'),
      },
      {
        id: 'act-shortcuts',
        group: 'Actions',
        label: 'Keyboard shortcuts',
        icon: icon(Keyboard),
        run: () => useShortcutsDialog.getState().setOpen(true),
      },
      {
        id: 'act-best-of',
        group: 'Actions',
        label: 'Best of N: run one task on several agents…',
        icon: icon(Trophy),
        run: () => useBestOfDialog.getState().setOpen(true),
      },
      {
        id: 'act-check-updates',
        group: 'Actions',
        label: 'Check for updates',
        icon: icon(RefreshCw),
        run: () => void checkForUpdates({ silent: false }),
      },
      {
        id: 'act-feedback',
        group: 'Actions',
        label: 'Send feedback',
        icon: icon(MessageSquare),
        run: () => void sendFeedback(),
      },
      {
        id: 'act-add-ws',
        group: 'Actions',
        label: 'Add local repository…',
        icon: icon(FolderGit2),
        run: () => void addWorkspaceWithPicker(),
      },
      {
        id: 'act-detect-agents',
        group: 'Actions',
        label: 'Re-detect installed agents',
        icon: icon(RefreshCw),
        run: () => void refreshAgents(),
      },
      {
        id: 'act-toggle-sidebar',
        group: 'Actions',
        label: sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
        icon: icon(PanelLeft),
        run: () => setSidebarCollapsed(!sidebarCollapsed),
      },
      {
        id: 'act-toggle-bottom',
        group: 'Actions',
        label: bottomPanelOpen ? 'Hide bottom panel' : 'Show bottom panel',
        icon: icon(PanelBottom),
        run: () => setBottomPanelOpen(!bottomPanelOpen),
      },
      {
        id: 'act-toggle-inspector',
        group: 'Actions',
        label: rightInspectorOpen ? 'Hide right panel' : 'Show right panel',
        icon: icon(PanelRight),
        run: () => setRightInspectorOpen(!rightInspectorOpen),
      },
    );

    for (const [id, label, navIcon] of NAV_TARGETS) {
      list.push({
        id: `nav-${id}`,
        group: 'Go to',
        label,
        current: activeNav === id,
        icon: navIcon,
        run: () => setActiveNav(id),
      });
    }

    for (const m of missions) {
      list.push({
        id: `mission-${m.id}`,
        group: 'Missions',
        label: m.name,
        hint: m.status.replace(/_/g, ' '),
        current: m.id === activeMissionId,
        icon: icon(Workflow),
        run: () => {
          setActiveNav('orchestration');
          void selectMission(m.id);
        },
      });
    }

    return list;
  }, [
    activeMissionId,
    activeNav,
    activeWorkspaceId,
    activeWorktreeId,
    activeWs,
    addWorkspaceWithPicker,
    applySplitPreset,
    bottomPanelOpen,
    cloneMission,
    commandPaletteMode,
    detectedAgents,
    fileIndex,
    launchAgentInWorkbench,
    listeningPorts,
    missions,
    openCommandPalette,
    openContextExternally,
    openDiffInWorkbench,
    openFileInWorkbench,
    openNewWorktreeModal,
    openPreviewInWorkbench,
    openShellInWorkbench,
    refreshAgents,
    rightInspectorOpen,
    selectMission,
    selectWorktreeContext,
    setActiveNav,
    setBottomPanelOpen,
    setBottomTab,
    setRightContextTab,
    setRightInspectorOpen,
    setSidebarCollapsed,
    sidebarCollapsed,
    startMission,
    toggleMaximizePane,
    workspaceGitStatus,
    workspaces,
    worktrees,
  ]);

  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const byGroup = (a: PaletteAction, b: PaletteAction) =>
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (words.length === 0) {
      return commandPaletteMode === 'files'
        ? actions.slice(0, 60)
        : [...actions].sort(byGroup);
    }
    return actions
      .map((a, i) => ({ a, i, s: score(a, words) }))
      .filter((x) => x.s >= 0)
      .sort((x, y) => y.s - x.s || byGroup(x.a, y.a) || x.i - y.i)
      .slice(0, 40)
      .map((x) => x.a);
  }, [actions, commandPaletteMode, query]);

  const searching = query.trim().length > 0;
  const activeIndex = Math.min(cursor, Math.max(0, filtered.length - 1));
  const activeItem = filtered[activeIndex];

  useEffect(() => {
    if (!activeItem) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-id="${activeItem.id}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeItem]);

  const close = () => {
    setCommandPaletteOpen(false);
    setQuery('');
    setCursor(0);
  };

  const execute = (action: PaletteAction | undefined) => {
    if (!action) return;
    close();
    action.run();
  };

  return (
    <Dialog.Root
      open={commandPaletteOpen}
      onOpenChange={(v) => (v ? setCommandPaletteOpen(true) : close())}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[4px] nx-overlay-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[15%] z-50 w-[92vw] max-w-[580px] -translate-x-1/2 nx-elevated rounded-[14px] overflow-hidden focus:outline-none nx-palette-in"
        >
          <Dialog.Title className="sr-only">
            {commandPaletteMode === 'files'
              ? 'Quick open file'
              : commandPaletteMode === 'worktrees'
                ? 'Jump to worktree'
                : 'Command palette'}
          </Dialog.Title>
          <div className="flex items-center gap-3 px-4 h-12 border-b border-white/[0.08]">
            <Search className="w-4 h-4 text-[#8E8E9C] shrink-0" aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-label={
                commandPaletteMode === 'files'
                  ? 'Search files in workspace'
                  : 'Search worktrees and commands'
              }
              aria-controls="nexus-palette-list"
              aria-activedescendant={activeItem ? `palette-${activeItem.id}` : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setCursor((c) => (c + 1) % Math.max(1, filtered.length));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setCursor((c) => (c - 1 + filtered.length) % Math.max(1, filtered.length));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  execute(activeItem);
                }
              }}
              placeholder={
                commandPaletteMode === 'files'
                  ? `Quick open file in ${activeWs?.name ?? 'workspace'}…`
                  : commandPaletteMode === 'worktrees'
                    ? 'Jump to worktree…'
                    : 'Jump to file, worktree, agent, or command…'
              }
              spellCheck={false}
              autoComplete="off"
              className="flex-1 bg-transparent text-[14px] text-[#F4F4F6] placeholder:text-[#7F7F8E] focus:outline-none"
            />
          </div>

          <div
            ref={listRef}
            id="nexus-palette-list"
            role="listbox"
            className="max-h-[min(420px,55vh)] overflow-y-auto overscroll-contain p-1.5"
          >
            {commandPaletteMode === 'files' && loadingFiles ? (
              <div className="py-10 text-center text-[13px] text-[#8E8E9C]">
                Indexing workspace files…
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#8E8E9C]">
                {query.trim() ? `No results for “${query.trim()}”` : 'No files indexed.'}
              </div>
            ) : (
              filtered.map((item, i) => {
                const showHeading =
                  !searching && (i === 0 || filtered[i - 1]!.group !== item.group);
                const on = i === activeIndex;
                return (
                  <div key={item.id}>
                    {showHeading && (
                      <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-[#7F7F8E]">
                        {item.group}
                      </div>
                    )}
                    <div
                      id={`palette-${item.id}`}
                      data-id={item.id}
                      role="option"
                      aria-selected={on}
                      onMouseMove={() => setCursor(i)}
                      onClick={() => execute(item)}
                      className={cn(
                        'h-9 px-2.5 flex items-center gap-3 rounded-[7px] text-[13px] cursor-pointer transition-colors',
                        on ? 'bg-white/[0.1] text-[#FFFFFF]' : 'text-[#B4B4C2]',
                      )}
                    >
                      <span
                        className={cn('shrink-0', on ? 'text-[#FFFFFF]' : 'text-[#7F7F8E]')}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                      {item.current && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#B1B1B1] shrink-0"
                          aria-label="Active"
                        />
                      )}
                      <span className="ml-auto flex items-center gap-2 min-w-0 pl-3">
                        {item.hint && (
                          <span className="font-mono text-[11px] text-[#7F7F8E] truncate max-w-[220px]">
                            {item.hint}
                          </span>
                        )}
                        {searching && (
                          <span className="text-[11px] text-[#7F7F8E] shrink-0">{item.group}</span>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="h-9 px-4 flex items-center justify-between border-t border-white/[0.08] text-[11px] text-[#8A8A98]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                navigate
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>↵</Kbd>
                select
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>Esc</Kbd>
                close
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#7F7F8E]">
              {commandPaletteMode === 'files'
                ? `${fileIndex.length} files · Ctrl+K commands`
                : commandPaletteMode === 'worktrees'
                  ? 'Ctrl+K commands · Ctrl+P files'
                  : 'Ctrl+P files · Ctrl+J worktrees'}
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center font-mono text-[11px] text-[#A3A3A3] bg-[#161616] border border-white/[0.1] rounded">
      {children}
    </kbd>
  );
}
