import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FilePlus,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  Minus,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';

import {
  Badge,
  Button,
  ConfirmDialog,
  FieldLabel,
  Input,
  ModalDialog,
  SessionStateBadge,
  StatusDot,
  Tip,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import {
  AgentProviderIcon,
  AgentsTabIcon,
  DiffChangesIcon,
  ExplorerTabIcon,
  FileTypeIcon,
  FolderTypeIcon,
  GitChangesTabIcon,
  LivePortsTabIcon,
  PreviewWindowIcon,
  PromptLibraryTabIcon,
  SearchCodeTabIcon,
  SplitRightIcon,
} from '@/design-system/icons';
import { formatRelativeTime } from '@/design-system/format';
import { formatIpcError, nexusApi } from '@/services/ipc';
import { useNexusStore, type RightContextTab } from '@/stores/useNexusStore';
import { workbenchContextKey } from '@/features/workbench/layoutTree';
import { PromptLibraryPanel } from '@/features/workbench/PromptLibraryPanel';
import type {
  GitBranchInfo,
  GitCommitSummary,
  GitContextFileEntry,
  GitStashEntry,
  WorkspaceFileEntry,
  WorkspaceSearchMatch,
} from '@/types/nexus';

export function RightContextRail() {
  const {
    workspaces,
    activeWorkspaceId,
    activeWorktreeId,
    worktrees,
    rightContextTab,
    setRightContextTab,
    contextDiffs,
    gitContextStatus,
    listeningPorts,
    refreshContextDiff,
    refreshGitContextStatus,
    refreshListeningPorts,
    refreshWorkspaceGit,
    refreshWorktrees,
    openFileInWorkbench,
    openDiffInWorkbench,
    openCommitDiffInWorkbench,
    openPreviewInWorkbench,
    launchAgentInWorkbench,
    openShellInWorkbench,
    openContextExternally,
    detectedAgents,
    sessions,
    setError,
  } = useNexusStore();

  // Expandable File Tree + CRUD state
  const [rootEntries, setRootEntries] = useState<WorkspaceFileEntry[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [dirChildren, setDirChildren] = useState<Record<string, WorkspaceFileEntry[]>>({});
  const [loadingDirs, setLoadingDirs] = useState<Record<string, boolean>>({});
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [fileOpModal, setFileOpModal] = useState<{
    kind: 'new_file' | 'new_dir' | 'rename';
    fromPath?: string;
    initialValue: string;
  } | null>(null);
  const [fileOpInput, setFileOpInput] = useState('');
  const [fileOpBusy, setFileOpBusy] = useState(false);
  const [pendingDeletePath, setPendingDeletePath] = useState<{
    path: string;
    isDir: boolean;
  } | null>(null);

  // Search tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [searchResults, setSearchResults] = useState<WorkspaceSearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Git changes, branches, stashes & history tab state
  const [loadingChanges, setLoadingChanges] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [gitBusy, setGitBusy] = useState(false);
  const [gitNotice, setGitNotice] = useState<string | null>(null);
  const [recentCommits, setRecentCommits] = useState<GitCommitSummary[]>([]);
  const [branches, setBranches] = useState<GitBranchInfo[]>([]);
  const [stashes, setStashes] = useState<GitStashEntry[]>([]);
  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [pendingDiscard, setPendingDiscard] = useState<{ path: string; untracked: boolean } | null>(
    null,
  );

  // Ports tab state
  const [scanningPorts, setScanningPorts] = useState(false);
  const [customUrl, setCustomUrl] = useState('');

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const activeWt = activeWorktreeId
    ? (worktrees.find((w) => w.id === activeWorktreeId) ?? null)
    : null;
  const ctxKey = activeWs ? workbenchContextKey(activeWs.id, activeWt?.id ?? null) : null;
  const diffReport = ctxKey ? (contextDiffs[ctxKey] ?? null) : null;
  const gitStatus = ctxKey ? (gitContextStatus[ctxKey] ?? null) : null;
  const installedAgents = detectedAgents.filter((a) => a.installed);
  const wsSessions = activeWs
    ? sessions.filter((s) => s.workspace_id === activeWs.id).slice(0, 8)
    : [];

  // Reset expanded tree state when context changes
  useEffect(() => {
    setExpandedDirs({});
    setDirChildren({});
    setLoadingDirs({});
    setRecentCommits([]);
    setBranches([]);
    setStashes([]);
  }, [activeWorkspaceId, activeWorktreeId]);

  // Focus search input when switching to Search tab (`Ctrl+Shift+F`)
  useEffect(() => {
    if (rightContextTab === 'search') {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [rightContextTab]);

  // Load root files & Git status badges for Files tab
  useEffect(() => {
    if (!activeWs || rightContextTab !== 'files') return;
    let mounted = true;
    setLoadingFiles(true);
    void Promise.all([
      nexusApi.listWorkspaceFiles(activeWs.id, undefined, activeWt?.id ?? null),
      refreshGitContextStatus(activeWs.id, activeWt?.id ?? null),
    ])
      .then(([list]) => {
        if (mounted) {
          setRootEntries(list);
          setLoadingFiles(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(formatIpcError(err));
          setLoadingFiles(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [activeWs, activeWt?.id, refreshGitContextStatus, rightContextTab, setError]);

  const toggleDirectory = useCallback(
    async (dirPath: string) => {
      if (!activeWs) return;
      const willExpand = !expandedDirs[dirPath];
      setExpandedDirs((prev) => ({ ...prev, [dirPath]: willExpand }));
      if (willExpand && !dirChildren[dirPath]) {
        setLoadingDirs((prev) => ({ ...prev, [dirPath]: true }));
        try {
          const children = await nexusApi.listWorkspaceFiles(
            activeWs.id,
            dirPath,
            activeWt?.id ?? null,
          );
          setDirChildren((prev) => ({ ...prev, [dirPath]: children }));
        } catch (err) {
          setError(formatIpcError(err));
        } finally {
          setLoadingDirs((prev) => ({ ...prev, [dirPath]: false }));
        }
      }
    },
    [activeWs, activeWt?.id, dirChildren, expandedDirs, setError],
  );

  // Debounced Rust workspace search
  useEffect(() => {
    if (!activeWs || rightContextTab !== 'search') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void nexusApi
        .searchWorkspaceFiles(activeWs.id, trimmed, {
          caseSensitive,
          worktreeId: activeWt?.id ?? null,
          limit: 200,
        })
        .then((matches) => {
          if (!cancelled) {
            setSearchResults(matches);
            setSearching(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setError(formatIpcError(err));
            setSearching(false);
          }
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeWs, activeWt?.id, caseSensitive, rightContextTab, searchQuery, setError]);

  // Load Git changes, porcelain status, branches, stashes & recent commits when on Changes tab
  useEffect(() => {
    if (!activeWs || rightContextTab !== 'changes') return;
    let mounted = true;
    setLoadingChanges(true);
    void Promise.all([
      refreshContextDiff(activeWs.id, activeWt?.id ?? null),
      refreshGitContextStatus(activeWs.id, activeWt?.id ?? null),
      nexusApi
        .gitRecentCommits(activeWs.id, activeWt?.id ?? null, 8)
        .then((commits) => {
          if (mounted) setRecentCommits(commits);
        })
        .catch(() => {}),
      nexusApi
        .gitListBranches(activeWs.id, activeWt?.id ?? null)
        .then((list) => {
          if (mounted) setBranches(list);
        })
        .catch(() => {}),
      nexusApi
        .gitListStashes(activeWs.id, activeWt?.id ?? null)
        .then((list) => {
          if (mounted) setStashes(list);
        })
        .catch(() => {}),
    ]).finally(() => {
      if (mounted) setLoadingChanges(false);
    });
    return () => {
      mounted = false;
    };
  }, [activeWs, activeWt?.id, refreshContextDiff, refreshGitContextStatus, rightContextTab]);

  // Refresh listening ports when opening Ports tab
  useEffect(() => {
    if (rightContextTab !== 'ports') return;
    let mounted = true;
    setScanningPorts(true);
    void refreshListeningPorts().finally(() => {
      if (mounted) setScanningPorts(false);
    });
    return () => {
      mounted = false;
    };
  }, [refreshListeningPorts, rightContextTab]);

  const groupedSearch = useMemo(() => {
    const map = new Map<string, WorkspaceSearchMatch[]>();
    for (const m of searchResults) {
      const list = map.get(m.path);
      if (list) list.push(m);
      else map.set(m.path, [m]);
    }
    return Array.from(map.entries());
  }, [searchResults]);

  const stagedFiles = useMemo(
    () => (gitStatus?.files ?? []).filter((f) => f.staged),
    [gitStatus],
  );
  const unstagedFiles = useMemo(
    () => (gitStatus?.files ?? []).filter((f) => f.unstaged || f.untracked),
    [gitStatus],
  );

  const fileStatusMap = useMemo(() => {
    const map = new Map<string, GitContextFileEntry>();
    for (const f of gitStatus?.files ?? []) {
      map.set(f.path, f);
    }
    return map;
  }, [gitStatus]);

  const dirtyFolderSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of gitStatus?.files ?? []) {
      const parts = f.path.split('/');
      for (let i = 1; i < parts.length; i++) {
        set.add(parts.slice(0, i).join('/'));
      }
    }
    return set;
  }, [gitStatus]);

  if (!activeWs) {
    return null;
  }

  const flashNotice = (msg: string) => {
    setGitNotice(msg);
    setTimeout(() => setGitNotice(null), 2600);
  };

  const syncGitState = async () => {
    await Promise.all([
      refreshGitContextStatus(activeWs.id, activeWt?.id ?? null),
      refreshContextDiff(activeWs.id, activeWt?.id ?? null),
      refreshWorkspaceGit(activeWs.id),
      refreshWorktrees(),
      nexusApi
        .gitRecentCommits(activeWs.id, activeWt?.id ?? null, 8)
        .then(setRecentCommits)
        .catch(() => {}),
      nexusApi
        .gitListBranches(activeWs.id, activeWt?.id ?? null)
        .then(setBranches)
        .catch(() => {}),
      nexusApi
        .gitListStashes(activeWs.id, activeWt?.id ?? null)
        .then(setStashes)
        .catch(() => {}),
    ]);
  };

  const handleStage = async (paths: string[]) => {
    setGitBusy(true);
    try {
      await nexusApi.gitStageFiles(activeWs.id, paths, activeWt?.id ?? null);
      await syncGitState();
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleUnstage = async (paths: string[]) => {
    setGitBusy(true);
    try {
      await nexusApi.gitUnstageFiles(activeWs.id, paths, activeWt?.id ?? null);
      await syncGitState();
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleDiscard = async (path: string, untracked: boolean) => {
    setGitBusy(true);
    try {
      await nexusApi.gitDiscardFile(activeWs.id, path, untracked, activeWt?.id ?? null);
      await syncGitState();
      flashNotice(`Discarded ${path.split('/').pop()}`);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMsg.trim() || gitBusy) return;
    setGitBusy(true);
    try {
      const sha = await nexusApi.gitCommitChanges(activeWs.id, commitMsg.trim(), {
        worktreeId: activeWt?.id ?? null,
        stageAllIfEmpty: true,
      });
      setCommitMsg('');
      await syncGitState();
      flashNotice(`Committed ${sha}`);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handlePush = async () => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const msg = await nexusApi.gitPushBranch(activeWs.id, activeWt?.id ?? null);
      await syncGitState();
      flashNotice(msg.slice(0, 60));
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleFetch = async () => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      await nexusApi.gitFetchRemote(activeWs.id, activeWt?.id ?? null);
      await syncGitState();
      flashNotice('Fetched remote updates');
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handlePull = async () => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const msg = await nexusApi.gitPullBranch(activeWs.id, activeWt?.id ?? null);
      await syncGitState();
      flashNotice(msg.slice(0, 60) || 'Pulled latest changes');
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleOpenPr = async () => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      await nexusApi.gitOpenPullRequest(activeWs.id, activeWt?.id ?? null);
      flashNotice('Opened Pull Request in browser');
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleCheckoutBranch = async (branchName: string) => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      await nexusApi.gitCheckoutBranch(activeWs.id, branchName, activeWt?.id ?? null);
      await syncGitState();
      await reloadFileTree();
      flashNotice(`Switched to ${branchName}`);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleCreateBranch = async () => {
    if (!newBranchName.trim() || gitBusy) return;
    setGitBusy(true);
    try {
      const created = await nexusApi.gitCreateBranch(activeWs.id, newBranchName.trim(), {
        worktreeId: activeWt?.id ?? null,
      });
      setNewBranchOpen(false);
      setNewBranchName('');
      await syncGitState();
      flashNotice(`Created & switched to ${created}`);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleStashPush = async () => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const msg = await nexusApi.gitStashPush(
        activeWs.id,
        commitMsg.trim() || null,
        activeWt?.id ?? null,
      );
      await syncGitState();
      flashNotice(msg.slice(0, 60));
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const handleStashPop = async (reference?: string) => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const msg = await nexusApi.gitStashPop(activeWs.id, reference ?? null, activeWt?.id ?? null);
      await syncGitState();
      flashNotice(msg.slice(0, 60));
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setGitBusy(false);
    }
  };

  const reloadFileTree = async () => {
    setLoadingFiles(true);
    const openPaths = Object.entries(expandedDirs)
      .filter(([, isOpen]) => isOpen)
      .map(([path]) => path);
    try {
      const [root, , ...childPairs] = await Promise.all([
        nexusApi.listWorkspaceFiles(activeWs.id, undefined, activeWt?.id ?? null),
        refreshGitContextStatus(activeWs.id, activeWt?.id ?? null),
        ...openPaths.map(async (dir) => {
          const children = await nexusApi
            .listWorkspaceFiles(activeWs.id, dir, activeWt?.id ?? null)
            .catch(() => [] as WorkspaceFileEntry[]);
          return [dir, children] as const;
        }),
      ]);
      setRootEntries(root);
      if (childPairs.length > 0) {
        setDirChildren((prev) => {
          const next = { ...prev };
          for (const [dir, children] of childPairs) {
            next[dir] = children;
          }
          return next;
        });
      }
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setLoadingFiles(false);
    }
  };

  const openFileOp = (
    kind: 'new_file' | 'new_dir' | 'rename',
    initialValue: string,
    fromPath?: string,
  ) => {
    setFileOpModal({ kind, initialValue, fromPath });
    setFileOpInput(initialValue);
  };

  const handleFileOpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileOpModal || !fileOpInput.trim() || fileOpBusy) return;
    setFileOpBusy(true);
    try {
      const val = fileOpInput.trim();
      if (fileOpModal.kind === 'new_file') {
        const created = await nexusApi.createWorkspaceFile(
          activeWs.id,
          val,
          '',
          activeWt?.id ?? null,
        );
        setFileOpModal(null);
        await reloadFileTree();
        openFileInWorkbench(activeWs.id, activeWt?.id ?? null, created);
      } else if (fileOpModal.kind === 'new_dir') {
        await nexusApi.createWorkspaceDir(activeWs.id, val, activeWt?.id ?? null);
        setFileOpModal(null);
        await reloadFileTree();
      } else if (fileOpModal.kind === 'rename' && fileOpModal.fromPath) {
        await nexusApi.renameWorkspacePath(
          activeWs.id,
          fileOpModal.fromPath,
          val,
          activeWt?.id ?? null,
        );
        setFileOpModal(null);
        await reloadFileTree();
      }
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setFileOpBusy(false);
    }
  };

  const handleRefresh = () => {
    if (rightContextTab === 'files') {
      void reloadFileTree();
    } else if (rightContextTab === 'changes') {
      setLoadingChanges(true);
      void syncGitState().finally(() => setLoadingChanges(false));
    } else if (rightContextTab === 'ports') {
      setScanningPorts(true);
      void refreshListeningPorts().finally(() => setScanningPorts(false));
    }
  };

  const renderTreeNodes = (nodes: WorkspaceFileEntry[], depth: number): React.ReactNode =>
    nodes.map((entry) => {
      const isExpanded = Boolean(expandedDirs[entry.path]);
      const isLoadingDir = Boolean(loadingDirs[entry.path]);
      const children = dirChildren[entry.path] ?? [];
      const gitEntry = !entry.is_dir ? fileStatusMap.get(entry.path) : undefined;
      const folderDirty = entry.is_dir && dirtyFolderSet.has(entry.path);
      const statusChar = gitEntry
        ? gitEntry.untracked
          ? 'U'
          : gitEntry.staged && gitEntry.index_status && gitEntry.index_status !== ' '
            ? gitEntry.index_status
            : gitEntry.worktree_status || 'M'
        : null;

      return (
        <div key={entry.path}>
          <div className="group relative flex items-center rounded-[6px] hover:bg-white/[0.06] transition-colors">
            <button
              type="button"
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              onClick={() => {
                if (entry.is_dir) {
                  void toggleDirectory(entry.path);
                } else {
                  openFileInWorkbench(activeWs.id, activeWt?.id ?? null, entry.path);
                }
              }}
              className="flex-1 min-w-0 pr-2 py-1.5 rounded-[6px] text-left flex items-center gap-1.5 text-[#B4B4C2] group-hover:text-[#FFFFFF] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              {entry.is_dir ? (
                <>
                  {isExpanded ? (
                    <ChevronDown className="w-3 h-3 text-[#7F7F8E] shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-[#7F7F8E] shrink-0" aria-hidden="true" />
                  )}
                  <FolderTypeIcon name={entry.name} open={isExpanded} className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span className="w-3 shrink-0" aria-hidden="true" />
                  <FileTypeIcon path={entry.path} className="w-3.5 h-3.5" />
                </>
              )}
              <span
                className={cn(
                  'font-mono text-[11.5px] truncate flex-1',
                  gitEntry && (gitEntry.untracked ? 'text-[#6EE7B7]' : 'text-[#FCD34D]'),
                )}
              >
                {entry.name}
              </span>
              {folderDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#FBBF24] shrink-0 group-hover:hidden"
                  title="Contains modified files"
                  aria-hidden="true"
                />
              )}
              {statusChar && (
                <span
                  className={cn(
                    'font-mono text-[11px] font-semibold shrink-0 group-hover:hidden',
                    gitEntry?.untracked
                      ? 'text-[#34D399]'
                      : statusChar === 'D'
                        ? 'text-[#F87171]'
                        : 'text-[#FBBF24]',
                  )}
                >
                  {statusChar}
                </span>
              )}
            </button>

            <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 pr-1 shrink-0">
              {entry.is_dir && (
                <>
                  <Tip label="New file inside folder">
                    <button
                      type="button"
                      aria-label={`New file in ${entry.path}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openFileOp('new_file', `${entry.path}/`);
                      }}
                      className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <FilePlus className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="New subfolder">
                    <button
                      type="button"
                      aria-label={`New subfolder in ${entry.path}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openFileOp('new_dir', `${entry.path}/`);
                      }}
                      className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <FolderPlus className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </Tip>
                </>
              )}
              <Tip label="Rename">
                <button
                  type="button"
                  aria-label={`Rename ${entry.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openFileOp('rename', entry.path, entry.path);
                  }}
                  className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                </button>
              </Tip>
              <Tip label="Delete">
                <button
                  type="button"
                  aria-label={`Delete ${entry.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDeletePath({ path: entry.path, isDir: entry.is_dir });
                  }}
                  className="w-5.5 h-5.5 rounded-[4px] flex items-center justify-center text-[#8E8E9C] hover:text-[#FCA5A5] hover:bg-white/[0.12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </Tip>
            </div>
          </div>
          {entry.is_dir && isExpanded && (
            <div className="space-y-0.5">
              {isLoadingDir ? (
                <div
                  style={{ paddingLeft: `${26 + depth * 14}px` }}
                  className="py-1 text-[11px] font-mono text-[#7F7F8E]"
                >
                  Loading…
                </div>
              ) : children.length === 0 ? (
                <div
                  style={{ paddingLeft: `${26 + depth * 14}px` }}
                  className="py-1 text-[11px] font-mono text-[#7F7F8E]"
                >
                  Empty
                </div>
              ) : (
                renderTreeNodes(children, depth + 1)
              )}
            </div>
          )}
        </div>
      );
    });

  const totalChanged = gitStatus?.files.length ?? diffReport?.files.length ?? 0;

  return (
    <div className="h-full flex flex-col bg-[#101015] text-[#F4F4F6]">
      {/* Compact Icon Tab Strip (Files · Search · Changes · Ports · Agents · Prompts) */}
      <div className="h-10 px-2 flex items-center justify-between border-b border-white/[0.08] bg-[#0E0E12] shrink-0">
        <div role="tablist" aria-label="Context rail panels" className="flex items-center gap-1">
          {(
            [
              ['files', 'Files', undefined, <ExplorerTabIcon key="f" className="w-4 h-4" />],
              [
                'search',
                'Search (Ctrl+Shift+F)',
                undefined,
                <SearchCodeTabIcon key="s" className="w-4 h-4" />,
              ],
              [
                'changes',
                'Git Changes',
                totalChanged > 0 ? totalChanged : undefined,
                <GitChangesTabIcon key="c" className="w-4 h-4" />,
              ],
              [
                'ports',
                'Listening Ports & Preview',
                listeningPorts.length > 0 ? listeningPorts.length : undefined,
                <LivePortsTabIcon key="p" className="w-4 h-4" />,
              ],
              ['agents', 'Agents', undefined, <AgentsTabIcon key="a" className="w-4 h-4" />],
              [
                'prompts',
                'Prompt Library',
                undefined,
                <PromptLibraryTabIcon key="pr" className="w-4 h-4" />,
              ],
            ] as Array<[RightContextTab, string, number | undefined, React.ReactNode]>
          ).map(([id, label, count, icon]) => {
            const active = rightContextTab === id;
            return (
              <Tip key={id} label={label}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={label}
                  onClick={() => setRightContextTab(id)}
                  className={cn(
                    'h-7.5 px-2 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    active
                      ? 'bg-[#1F1F2A] border border-white/[0.18] text-[#FFFFFF] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                      : 'border border-transparent text-[#A2A2B4] hover:text-[#FFFFFF] hover:bg-white/[0.07]',
                  )}
                >
                  {icon}
                  {count !== undefined && (
                    <span
                      className={cn(
                        'font-mono text-[10.5px] leading-none px-1.5 py-[2px] rounded-full tabular-nums font-medium',
                        id === 'changes'
                          ? 'bg-[#FBBF24]/20 text-[#FDE68A]'
                          : 'bg-[#38BDF8]/22 text-[#BAE6FD]',
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              </Tip>
            );
          })}
        </div>

        {(rightContextTab === 'files' ||
          rightContextTab === 'changes' ||
          rightContextTab === 'ports') && (
          <Tip label="Refresh">
            <button
              type="button"
              aria-label="Refresh panel"
              onClick={handleRefresh}
              className="w-6.5 h-6.5 rounded-[7px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <RefreshCw
                className={cn(
                  'w-3 h-3',
                  (loadingFiles || loadingChanges || scanningPorts) && 'animate-spin',
                )}
                aria-hidden="true"
              />
            </button>
          </Tip>
        )}
      </div>

      {/* Context Subheader with Live Branch Switcher */}
      <div className="px-3 py-2 border-b border-white/[0.075] bg-[#0D0D11] flex items-center justify-between gap-2 shrink-0">
        <DropdownMenu.Root
          onOpenChange={(open) => {
            if (open) {
              void nexusApi
                .gitListBranches(activeWs.id, activeWt?.id ?? null)
                .then(setBranches)
                .catch(() => {});
            }
          }}
        >
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label="Switch or create Git branch"
              title="Switch or create Git branch"
              className="flex items-center gap-1.5 min-w-0 px-1.5 py-0.5 -ml-1.5 rounded-[6px] font-mono text-[11.5px] text-[#C8C8D4] hover:bg-white/[0.07] hover:text-white cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <GitBranch className="w-3 h-3 text-[#8E8E9C] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {activeWt
                  ? activeWt.branch_name
                  : (gitStatus?.branch ?? activeWs.default_branch ?? activeWs.name)}
              </span>
              <ChevronDown className="w-3 h-3 text-[#7F7F8E] shrink-0" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              sideOffset={6}
              align="start"
              className="z-50 w-56 max-h-72 overflow-y-auto overscroll-contain rounded-[12px] bg-[#131318] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.88)] p-1.5"
            >
              <div className="px-2 py-1 text-[11px] font-medium text-[#7F7F8E]">
                Local branches ({branches.length})
              </div>
              {branches.map((b) => (
                <DropdownMenu.Item
                  key={b.name}
                  disabled={gitBusy || b.is_current}
                  onSelect={() => void handleCheckoutBranch(b.name)}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] font-mono text-[11.5px] text-[#D4D4DC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white data-[disabled]:opacity-75"
                >
                  <span className="truncate">{b.name}</span>
                  {b.is_current && <Check className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />}
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Separator className="h-px bg-white/[0.08] my-1" />
              <DropdownMenu.Item
                onSelect={() => {
                  setNewBranchName('');
                  setNewBranchOpen(true);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#F4F4F6] outline-none cursor-pointer data-[highlighted]:bg-white/[0.1]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create new branch…</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <div className="flex items-center gap-1.5 shrink-0">
          {gitStatus && gitStatus.ahead > 0 && (
            <Tip label={`${gitStatus.ahead} commit(s) ahead of upstream`}>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-[2px] rounded-full bg-[#34D399]/[0.12] border border-[#34D399]/30 font-mono text-[11px] text-[#A7F3D0] tabular-nums">
                <ArrowUp className="w-2.5 h-2.5" aria-hidden="true" />
                {gitStatus.ahead}
              </span>
            </Tip>
          )}
          {gitStatus && gitStatus.behind > 0 && (
            <Tip label={`${gitStatus.behind} commit(s) behind upstream`}>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-[2px] rounded-full bg-[#FBBF24]/[0.12] border border-[#FBBF24]/30 font-mono text-[11px] text-[#FDE68A] tabular-nums">
                <ArrowDown className="w-2.5 h-2.5" aria-hidden="true" />
                {gitStatus.behind}
              </span>
            </Tip>
          )}
          <Badge tone={activeWt ? 'cyan' : 'neutral'} className="text-[11px]">
            {activeWt ? 'worktree' : 'primary'}
          </Badge>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Open externally"
                title="Open externally (Explorer, VS Code, Cursor)"
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                sideOffset={6}
                align="end"
                className="z-50 w-44 rounded-[12px] bg-[#131318] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.88)] p-1.5"
              >
                <div className="px-2 py-1 text-[11px] font-medium text-[#7F7F8E]">
                  Open {activeWt ? 'worktree' : 'repository'} in
                </div>
                <DropdownMenu.Item
                  onSelect={() =>
                    void openContextExternally(activeWs.id, 'explorer', activeWt?.id ?? null)
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#D4D4DC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <ExplorerTabIcon className="w-3.5 h-3.5 text-[#8E8E9C]" />
                  <span>File Explorer</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() =>
                    void openContextExternally(activeWs.id, 'vscode', activeWt?.id ?? null)
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#D4D4DC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#8E8E9C]" aria-hidden="true" />
                  <span>VS Code</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() =>
                    void openContextExternally(activeWs.id, 'cursor', activeWt?.id ?? null)
                  }
                  className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[12px] text-[#D4D4DC] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#8E8E9C]" aria-hidden="true" />
                  <span>Cursor</span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {/* 1. EXPANDABLE FILE TREE + CRUD */}
        {rightContextTab === 'files' && (
          <div className="p-2 space-y-1">
            <div className="flex items-center justify-between gap-1 px-1 pb-1 border-b border-white/[0.07]">
              <span className="text-[11px] font-medium text-[#7F7F8E]">Explorer</span>
              <div className="flex items-center gap-0.5">
                <Tip label="New file">
                  <button
                    type="button"
                    aria-label="New file in root"
                    onClick={() => openFileOp('new_file', '')}
                    className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.09] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <FilePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </Tip>
                <Tip label="New folder">
                  <button
                    type="button"
                    aria-label="New folder in root"
                    onClick={() => openFileOp('new_dir', '')}
                    className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.09] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </Tip>
              </div>
            </div>
            <div className="space-y-0.5">
              {rootEntries.length === 0 && !loadingFiles ? (
                <div className="py-8 text-center text-[12px] text-[#7F7F8E]">Empty folder</div>
              ) : (
                renderTreeNodes(rootEntries, 0)
              )}
            </div>
          </div>
        )}

        {/* 2. SEARCH (Ctrl+Shift+F) */}
        {rightContextTab === 'search' && (
          <div className="p-2.5 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#808080] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search in worktree…"
                  spellCheck={false}
                  className="w-full h-8 pl-8 pr-2 bg-[#070707] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/55 rounded-[7px] text-[12px] text-[#FAFAFA] placeholder:text-[#7A7A7A] focus:outline-none transition-colors"
                />
              </div>
              <Tip label="Match case">
                <button
                  type="button"
                  onClick={() => setCaseSensitive((v) => !v)}
                  className={cn(
                    'h-8 px-2 rounded-[7px] border font-mono text-[11px] cursor-pointer transition-colors shrink-0',
                    caseSensitive
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-[#0C0C0C] border-white/[0.1] text-[#808080] hover:text-white',
                  )}
                >
                  Aa
                </button>
              </Tip>
            </div>

            {searchQuery.trim().length < 2 ? (
              <div className="py-8 text-center text-[11.5px] text-[#808080]">
                Type at least 2 characters to search files in this {activeWt ? 'worktree' : 'repo'}.
              </div>
            ) : searching ? (
              <div className="py-6 text-center text-[11.5px] text-[#8A8A8A]">Searching…</div>
            ) : searchResults.length === 0 ? (
              <div className="py-8 text-center text-[11.5px] text-[#808080]">
                No matches for “{searchQuery.trim()}”.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="px-1 text-[11px] font-mono text-[#808080] tabular-nums">
                  {searchResults.length} match{searchResults.length === 1 ? '' : 'es'} in{' '}
                  {groupedSearch.length} file{groupedSearch.length === 1 ? '' : 's'}
                </div>
                {groupedSearch.map(([filePath, matches]) => (
                  <div key={filePath} className="space-y-0.5">
                    <div className="px-1.5 py-0.5 flex items-center gap-1.5 min-w-0">
                      <FileTypeIcon path={filePath} className="w-3.5 h-3.5" />
                      <span className="font-mono text-[11px] font-medium text-[#D4D4DC] truncate">
                        {filePath}
                      </span>
                    </div>
                    {matches.map((m) => (
                      <button
                        key={`${m.path}:${m.line_number}:${m.column}`}
                        type="button"
                        onClick={() =>
                          openFileInWorkbench(activeWs.id, activeWt?.id ?? null, m.path, {
                            line: m.line_number,
                          })
                        }
                        className="w-full px-2 py-1 rounded-[6px] text-left hover:bg-white/[0.06] cursor-pointer transition-colors flex items-start gap-2"
                      >
                        <span className="font-mono text-[11px] text-[#808080] tabular-nums shrink-0 pt-[1px]">
                          {m.line_number}
                        </span>
                        <span className="font-mono text-[11px] text-[#9C9C9C] hover:text-white truncate">
                          {m.line_text}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. GIT CHANGES (Stage / Unstage / Discard / Commit / Pull / Push / PR) */}
        {rightContextTab === 'changes' && (
          <div className="p-2.5 space-y-3">
            {/* Commit Box */}
            <form onSubmit={(e) => void handleCommit(e)} className="space-y-2">
              <textarea
                rows={2}
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleCommit(e);
                  }
                }}
                placeholder="Commit message (Ctrl+Enter)…"
                className="w-full px-2.5 py-2 bg-[#070707] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/55 rounded-[7px] text-[12px] text-[#FAFAFA] placeholder:text-[#7A7A7A] focus:outline-none resize-none transition-colors"
              />
              <div className="flex items-center gap-1.5">
                <Button
                  type="submit"
                  size="xs"
                  variant="primary"
                  className="flex-1"
                  disabled={gitBusy || !commitMsg.trim() || totalChanged === 0}
                >
                  <GitCommitHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  {stagedFiles.length > 0
                    ? `Commit staged (${stagedFiles.length})`
                    : 'Commit all'}
                </Button>
              </div>

              {gitStatus?.has_remote && (
                <div className="grid grid-cols-4 gap-1 pt-0.5">
                  <Tip label="Fetch all remotes">
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={gitBusy}
                      onClick={() => void handleFetch()}
                      className="px-1.5"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Fetch</span>
                    </Button>
                  </Tip>
                  <Tip
                    label={
                      gitStatus.behind > 0
                        ? `Pull ${gitStatus.behind} incoming commit(s)`
                        : 'Pull current branch'
                    }
                  >
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={gitBusy}
                      onClick={() => void handlePull()}
                      className="px-1.5"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>Pull{gitStatus.behind > 0 ? ` ${gitStatus.behind}` : ''}</span>
                    </Button>
                  </Tip>
                  <Tip
                    label={
                      gitStatus.ahead > 0
                        ? `Push ${gitStatus.ahead} commit(s) to origin`
                        : 'Push current branch to origin'
                    }
                  >
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={gitBusy}
                      onClick={() => void handlePush()}
                      className="px-1.5"
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                      <span>Push{gitStatus.ahead > 0 ? ` ${gitStatus.ahead}` : ''}</span>
                    </Button>
                  </Tip>
                  <Tip label="Open Pull Request / Merge Request in browser">
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={gitBusy}
                      onClick={() => void handleOpenPr()}
                      className="px-1.5"
                    >
                      <GitPullRequest className="w-3 h-3" aria-hidden="true" />
                      <span>PR</span>
                    </Button>
                  </Tip>
                </div>
              )}
            </form>

            {gitNotice && (
              <div className="px-2.5 py-1.5 rounded-[7px] bg-white/[0.08] border border-white/[0.14] text-[11px] text-white flex items-center gap-1.5">
                <Check className="w-3 h-3 shrink-0" />
                <span className="truncate">{gitNotice}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
              <span className="text-[11px] text-[#8E8E9C]">
                {totalChanged} change{totalChanged === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-1">
                {totalChanged > 0 && (
                  <>
                    <Tip label="Stash all changes (including untracked)">
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={gitBusy}
                        onClick={() => void handleStashPush()}
                      >
                        <Archive className="w-3 h-3" aria-hidden="true" />
                        Stash
                      </Button>
                    </Tip>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => void openDiffInWorkbench(activeWs.id, activeWt?.id ?? null)}
                    >
                      <DiffChangesIcon className="w-3.5 h-3.5" />
                      Diff
                    </Button>
                  </>
                )}
              </div>
            </div>

            {totalChanged === 0 ? (
              <div className="py-8 text-center text-[12px] text-[#808080]">
                Working tree is clean.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Staged Changes */}
                {stagedFiles.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11.5px] font-medium text-[#A3A3A3]">
                        Staged ({stagedFiles.length})
                      </span>
                      <button
                        type="button"
                        disabled={gitBusy}
                        onClick={() => void handleUnstage([])}
                        className="text-[11px] text-[#8A8A8A] hover:text-white cursor-pointer"
                      >
                        Unstage all
                      </button>
                    </div>
                    {stagedFiles.map((f) => (
                      <div
                        key={`staged:${f.path}`}
                        className="group px-2 py-1.5 rounded-[7px] bg-[#111111] border border-white/[0.08] hover:border-white/[0.16] flex items-center justify-between gap-1.5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void openDiffInWorkbench(activeWs.id, activeWt?.id ?? null, f.path)
                          }
                          className="flex-1 min-w-0 text-left cursor-pointer flex items-center gap-1.5"
                        >
                          <FileTypeIcon path={f.path} className="w-3.5 h-3.5" />
                          <div className="font-mono text-[11px] text-[#FAFAFA] truncate">
                            {f.path}
                          </div>
                        </button>
                        <span className="font-mono text-[11px] text-[#FFFFFF] shrink-0">
                          {f.index_status}
                        </span>
                        <Tip label="Unstage">
                          <button
                            type="button"
                            disabled={gitBusy}
                            onClick={() => void handleUnstage([f.path])}
                            className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#8A8A8A] hover:text-white hover:bg-white/[0.1] cursor-pointer shrink-0"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        </Tip>
                      </div>
                    ))}
                  </div>
                )}

                {/* Unstaged & Untracked Changes */}
                {unstagedFiles.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11.5px] font-medium text-[#8A8A8A]">
                        Changes ({unstagedFiles.length})
                      </span>
                      <button
                        type="button"
                        disabled={gitBusy}
                        onClick={() => void handleStage([])}
                        className="text-[11px] text-[#8A8A8A] hover:text-white cursor-pointer"
                      >
                        Stage all
                      </button>
                    </div>
                    {unstagedFiles.map((f) => (
                      <div
                        key={`unstaged:${f.path}`}
                        className="group px-2 py-1.5 rounded-[7px] bg-[#0F0F0F] border border-white/[0.06] hover:border-white/[0.15] flex items-center justify-between gap-1 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void openDiffInWorkbench(activeWs.id, activeWt?.id ?? null, f.path)
                          }
                          className="flex-1 min-w-0 text-left cursor-pointer flex items-center gap-1.5"
                        >
                          <FileTypeIcon path={f.path} className="w-3.5 h-3.5" />
                          <div className="font-mono text-[11px] text-[#D4D4D4] group-hover:text-white truncate">
                            {f.path}
                          </div>
                        </button>
                        <span className="font-mono text-[11px] text-[#A3A3A3] shrink-0">
                          {f.untracked ? 'U' : f.worktree_status}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Tip label="Stage file">
                            <button
                              type="button"
                              aria-label={`Stage ${f.path}`}
                              disabled={gitBusy}
                              onClick={() => void handleStage([f.path])}
                              className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.1] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </Tip>
                          <Tip label={f.untracked ? 'Delete untracked file' : 'Discard changes'}>
                            <button
                              type="button"
                              aria-label={
                                f.untracked
                                  ? `Delete untracked file ${f.path}`
                                  : `Discard changes in ${f.path}`
                              }
                              disabled={gitBusy}
                              onClick={() =>
                                setPendingDiscard({ path: f.path, untracked: f.untracked })
                              }
                              className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#8E8E9C] hover:text-[#FCA5A5] hover:bg-white/[0.1] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                            >
                              <Undo2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </Tip>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Saved Stashes */}
            {stashes.length > 0 && (
              <div className="space-y-1.5 pt-3 border-t border-white/[0.08]">
                <div className="flex items-center justify-between px-1">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#8E8E9C]">
                    <Archive className="w-3 h-3" aria-hidden="true" />
                    Stashes ({stashes.length})
                  </span>
                </div>
                <div className="space-y-1">
                  {stashes.slice(0, 5).map((st) => (
                    <div
                      key={st.reference}
                      className="px-2 py-1.5 rounded-[7px] bg-[#131318] border border-white/[0.07] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11.5px] text-[#E4E4EC] truncate">{st.message}</div>
                        <div className="font-mono text-[10px] text-[#7F7F8E]">{st.reference}</div>
                      </div>
                      <Tip label={`Pop ${st.reference}`}>
                        <Button
                          size="xs"
                          variant="secondary"
                          disabled={gitBusy}
                          onClick={() => void handleStashPop(st.reference)}
                        >
                          <ArchiveRestore className="w-3 h-3" aria-hidden="true" />
                          Pop
                        </Button>
                      </Tip>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Commits History (Click to inspect commit diff) */}
            {recentCommits.length > 0 && (
              <div className="space-y-1.5 pt-3 border-t border-white/[0.08]">
                <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-[#8E8E9C]">
                  <History className="w-3 h-3" aria-hidden="true" />
                  <span>Recent commits</span>
                </div>
                <div className="space-y-1">
                  {recentCommits.map((c) => (
                    <button
                      key={c.hash}
                      type="button"
                      onClick={() =>
                        void openCommitDiffInWorkbench(
                          activeWs.id,
                          activeWt?.id ?? null,
                          c.hash,
                          `${c.short_hash} · ${c.subject.slice(0, 20)}`,
                        )
                      }
                      title={`Inspect diff for ${c.short_hash}: ${c.subject} (${c.author}, ${c.relative_time})`}
                      className="w-full text-left px-2 py-1.5 rounded-[7px] bg-[#131318] border border-white/[0.07] hover:border-white/[0.18] hover:bg-[#191920] space-y-0.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <div className="text-[11.5px] text-[#E4E4EC] truncate">{c.subject}</div>
                      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-[#7F7F8E]">
                        <span className="truncate">
                          <span className="text-[#A4A4B2]">{c.short_hash}</span> · {c.author}
                        </span>
                        <span className="shrink-0">{c.relative_time}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. LISTENING PORTS & LIVE PREVIEW */}
        {rightContextTab === 'ports' && (
          <div className="p-2.5 space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!customUrl.trim()) return;
                openPreviewInWorkbench({
                  workspaceId: activeWs.id,
                  worktreeId: activeWt?.id ?? null,
                  url: customUrl.trim(),
                  splitDirection: 'vertical',
                });
                setCustomUrl('');
              }}
              className="flex items-center gap-1.5"
            >
              <Input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Port or URL (e.g. 5173)"
                className="h-8 font-mono text-[11.5px]"
              />
              <Button type="submit" size="xs" variant="primary" disabled={!customUrl.trim()}>
                Open
              </Button>
            </form>

            <div className="space-y-1.5">
              <div className="px-1 text-[11px] font-medium text-[#8A8A8A]">
                Detected local servers ({listeningPorts.length})
              </div>
              {listeningPorts.length === 0 ? (
                <div className="p-4 rounded-[9px] nx-surface text-center space-y-1">
                  <p className="text-[12px] text-[#8C8C8C]">No dev servers detected yet.</p>
                  <p className="text-[11px] text-[#808080]">
                    Start a dev server in any terminal (e.g. <code className="font-mono">npm run dev</code>) and click Refresh.
                  </p>
                </div>
              ) : (
                listeningPorts.map((p) => (
                  <div
                    key={p.port}
                    className="p-2.5 rounded-[9px] nx-surface flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-[12px] text-[#FAFAFA]">
                        <StatusDot kind="live" />
                        <span>localhost:{p.port}</span>
                      </div>
                      <div className="font-mono text-[11px] text-[#808080] truncate mt-0.5">
                        {p.process_name} · PID {p.pid}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Tip label={`Open ${p.url} in Preview tab`}>
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() =>
                            openPreviewInWorkbench({
                              workspaceId: activeWs.id,
                              worktreeId: activeWt?.id ?? null,
                              url: p.url,
                              title: `localhost:${p.port}`,
                            })
                          }
                        >
                          <PreviewWindowIcon className="w-3.5 h-3.5" />
                          View
                        </Button>
                      </Tip>
                      <Tip label={`Split Preview ${p.url} side by side`}>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() =>
                            openPreviewInWorkbench({
                              workspaceId: activeWs.id,
                              worktreeId: activeWt?.id ?? null,
                              url: p.url,
                              title: `localhost:${p.port}`,
                              splitDirection: 'vertical',
                            })
                          }
                        >
                          <SplitRightIcon className="w-3.5 h-3.5" />
                        </Button>
                      </Tip>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 5. AGENTS */}
        {rightContextTab === 'agents' && (
          <div className="p-3 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#8A8A8A]">
                  Quick launch in this {activeWt ? 'worktree' : 'repo'}
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    void openShellInWorkbench({
                      workspaceId: activeWs.id,
                      worktreeId: activeWt?.id ?? null,
                    })
                  }
                >
                  <Terminal className="w-3 h-3" />
                  Shell
                </Button>
              </div>

              {installedAgents.length === 0 ? (
                <div className="p-3 rounded-[9px] nx-surface text-[12px] text-[#8A8A8A]">
                  No coding agent CLIs detected on PATH yet. Install Antigravity CLI (agy), Claude
                  Code, Codex, or OpenCode.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {installedAgents.map((agent) => (
                    <div
                      key={agent.profile_id}
                      className="p-2.5 rounded-[9px] nx-surface flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <AgentProviderIcon provider={agent.provider} className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-[12.5px] font-medium text-[#FAFAFA] truncate">
                            {agent.agent_name}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#808080] truncate mt-0.5">
                          {agent.version ?? agent.executable_path ?? 'ready'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Tip label={`Open ${agent.agent_name} in pane`}>
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() =>
                              void launchAgentInWorkbench({
                                workspaceId: activeWs.id,
                                worktreeId: activeWt?.id ?? null,
                                profileId: agent.profile_id,
                              })
                            }
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Run
                          </Button>
                        </Tip>
                        <Tip label={`Split & run ${agent.agent_name} side by side`}>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() =>
                              void launchAgentInWorkbench({
                                workspaceId: activeWs.id,
                                worktreeId: activeWt?.id ?? null,
                                profileId: agent.profile_id,
                                splitDirection: 'vertical',
                              })
                            }
                          >
                            <SplitRightIcon className="w-3.5 h-3.5" />
                          </Button>
                        </Tip>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-white/[0.065]">
              <span className="text-[11px] font-medium text-[#8A8A8A]">Recent runs</span>
              {wsSessions.length === 0 ? (
                <p className="text-[12px] text-[#808080]">No structured mission runs yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {wsSessions.map((s) => (
                    <div
                      key={s.id}
                      className="px-2.5 py-2 rounded-[8px] bg-[#101010] border border-white/[0.06] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] text-[#E5E5E5] truncate">
                          {s.model ?? s.provider}
                        </div>
                        <div className="text-[11px] text-[#808080]">
                          {formatRelativeTime(s.started_at)}
                        </div>
                      </div>
                      <SessionStateBadge state={s.runtime_state} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {/* 6. PROMPT LIBRARY */}
        {rightContextTab === 'prompts' && (
          <PromptLibraryPanel workspaceId={activeWs.id} worktreeId={activeWt?.id ?? null} />
        )}
      </div>

      {/* Create File / Folder / Rename Modal */}
      <ModalDialog
        open={fileOpModal !== null}
        onOpenChange={(open) => {
          if (!open) setFileOpModal(null);
        }}
        title={
          fileOpModal?.kind === 'new_file'
            ? 'New file'
            : fileOpModal?.kind === 'new_dir'
              ? 'New folder'
              : 'Rename path'
        }
        description="Relative to the active workspace or worktree root."
        widthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleFileOpSubmit(e)} className="space-y-4">
          <div>
            <FieldLabel>Relative path</FieldLabel>
            <Input
              autoFocus
              value={fileOpInput}
              onChange={(e) => setFileOpInput(e.target.value)}
              placeholder={
                fileOpModal?.kind === 'new_dir' ? 'e.g. src/components' : 'e.g. src/utils/helper.ts'
              }
              className="font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFileOpModal(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!fileOpInput.trim() || fileOpBusy}
            >
              {fileOpBusy
                ? 'Saving…'
                : fileOpModal?.kind === 'rename'
                  ? 'Rename'
                  : 'Create'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Create Git Branch Modal */}
      <ModalDialog
        open={newBranchOpen}
        onOpenChange={setNewBranchOpen}
        title="Create new Git branch"
        description="Creates and checks out a new local branch from the current HEAD."
        widthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateBranch();
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel>Branch name</FieldLabel>
            <Input
              autoFocus
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="e.g. feat/new-sidebar"
              className="font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewBranchOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!newBranchName.trim() || gitBusy}
            >
              {gitBusy ? 'Creating…' : 'Create & checkout'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={pendingDeletePath !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeletePath(null);
        }}
        title={pendingDeletePath?.isDir ? 'Delete folder' : 'Delete file'}
        description={
          pendingDeletePath?.isDir
            ? 'Permanently delete this folder and all files inside it? This cannot be undone.'
            : 'Permanently delete this file from disk? This cannot be undone.'
        }
        detail={pendingDeletePath?.path}
        confirmLabel={pendingDeletePath?.isDir ? 'Delete folder' : 'Delete file'}
        danger
        busy={fileOpBusy}
        onConfirm={async () => {
          if (!pendingDeletePath) return;
          setFileOpBusy(true);
          try {
            await nexusApi.deleteWorkspacePath(
              activeWs.id,
              pendingDeletePath.path,
              activeWt?.id ?? null,
            );
            setPendingDeletePath(null);
            await reloadFileTree();
          } catch (err) {
            setError(formatIpcError(err));
          } finally {
            setFileOpBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={pendingDiscard !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDiscard(null);
        }}
        title={pendingDiscard?.untracked ? 'Delete untracked file' : 'Discard file changes'}
        description={
          pendingDiscard?.untracked
            ? 'Permanently delete this untracked file from disk? This cannot be undone.'
            : 'Revert all unstaged edits in this file back to HEAD? Uncommitted changes will be lost.'
        }
        detail={pendingDiscard?.path}
        confirmLabel={pendingDiscard?.untracked ? 'Delete file' : 'Discard changes'}
        danger
        busy={gitBusy}
        onConfirm={async () => {
          if (!pendingDiscard) return;
          await handleDiscard(pendingDiscard.path, pendingDiscard.untracked);
          setPendingDiscard(null);
        }}
      />
    </div>
  );
}
