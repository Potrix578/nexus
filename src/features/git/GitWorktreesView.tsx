import { useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  ExternalLink,
  FileDiff,
  GitBranch,
  GitMerge,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';

import {
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  WorktreeStatusBadge,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { formatRelativeTime } from '@/design-system/format';
import { nexusApi, formatIpcError } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { WorktreeRecord } from '@/types/nexus';

const rowAction =
  'w-7 h-7 flex items-center justify-center rounded-[7px] text-[#8E8E9C] hover:text-[#FFFFFF] hover:bg-white/[0.08] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45';

export function GitWorktreesView() {
  const {
    worktrees,
    refreshWorktrees,
    openWorktreeDiff,
    selectWorktreeContext,
    openContextExternally,
    openNewWorktreeModal,
    cleanupWorktree,
    openTerminal,
    workspaces,
    activeWorkspaceId,
    approvals,
    setError,
  } = useNexusStore();

  const [conflictMap, setConflictMap] = useState<Record<string, { has: boolean; files: string[] }>>(
    {},
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingRemoveWt, setPendingRemoveWt] = useState<WorktreeRecord | null>(null);

  const wsMap = new Map(workspaces.map((w) => [w.id, w]));
  const activeCount = worktrees.filter((w) => w.status !== 'cleaned').length;
  const activeWsId = activeWorkspaceId ?? workspaces[0]?.id ?? null;

  const handleCheckConflicts = async (wtId: string) => {
    setBusyId(wtId);
    try {
      const [has, files] = await nexusApi.checkWorktreeConflicts(wtId);
      setConflictMap((prev) => ({ ...prev, [wtId]: { has, files } }));
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCleanup = async (wtId: string, force: boolean) => {
    setBusyId(wtId);
    const approvedForce = force
      ? (approvals.find(
          (a) =>
            a.status === 'approved' &&
            a.kind === 'worktree_force_delete' &&
            a.payload['worktree_id'] === wtId,
        )?.id ?? null)
      : null;
    await cleanupWorktree(wtId, true, force, approvedForce);
    setBusyId(null);
  };

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Worktrees"
        subtitle="Isolated Git branches so multiple agents work in parallel with zero conflicts."
        meta={`${activeCount} active`}
      >
        <Button size="sm" variant="secondary" onClick={() => void refreshWorktrees()}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </Button>
        {activeWsId && (
          <Button size="sm" variant="primary" onClick={() => openNewWorktreeModal(activeWsId)}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Worktree
          </Button>
        )}
      </PageHeader>

      <div className="flex-1 overflow-auto overscroll-contain nx-ambient-canvas">
        {worktrees.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={<GitBranch className="w-5 h-5 text-[#F4F4F6]" aria-hidden="true" />}
              title="No isolated worktrees yet"
              description="Create a dedicated Git worktree to run agents in parallel without touching your primary branch."
              action={
                activeWsId ? (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => openNewWorktreeModal(activeWsId)}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Create first worktree
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="p-6">
            <div className="nx-surface rounded-[12px] overflow-hidden">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11.5px] text-[#8E8E9C] border-b border-white/[0.08] bg-[#101015]">
                    <th className="py-2.5 pl-4 pr-4 font-medium">Branch</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Changes</th>
                    <th className="py-2.5 pr-4 font-medium">Base</th>
                    <th className="py-2.5 pr-4 font-medium">Created</th>
                    <th className="py-2.5 pr-3 font-medium" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {worktrees.map((wt) => {
                    const conflict = conflictMap[wt.id];
                    const cleaned = wt.status === 'cleaned';
                    const ws = wsMap.get(wt.workspace_id);
                    return (
                      <tr
                        key={wt.id}
                        className={cn(
                          'group hover:bg-white/[0.035] transition-colors',
                          cleaned && 'opacity-45',
                        )}
                      >
                        <td className="py-3 pl-4 pr-4 max-w-0 w-[40%]">
                          <div className="font-mono text-[12.5px] text-[#F4F4F6] truncate">
                            {wt.branch_name}
                          </div>
                          <div
                            className="font-mono text-[11px] text-[#7F7F8E] truncate mt-0.5"
                            title={wt.path}
                          >
                            {wt.path}
                          </div>
                          {conflict && (
                            <div
                              className={cn(
                                'flex items-center gap-1.5 text-[11.5px] mt-1',
                                conflict.has ? 'text-[#FCA5A5]' : 'text-[#D1D1D1]',
                              )}
                            >
                              {conflict.has ? (
                                <>
                                  <AlertTriangle className="w-3 h-3 shrink-0 text-[#F87171]" aria-hidden="true" />
                                  <span className="truncate">
                                    Conflicts in {conflict.files.join(', ') || 'merge'}
                                  </span>
                                </>
                              ) : (
                                'Merges cleanly'
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <WorktreeStatusBadge status={wt.status} />
                        </td>
                        <td className="py-3 pr-4 text-[#A4A4B2] tabular-nums whitespace-nowrap">
                          {wt.changed_files_count === 0
                            ? '—'
                            : `${wt.changed_files_count} file${wt.changed_files_count === 1 ? '' : 's'}`}
                        </td>
                        <td className="py-3 pr-4 text-[#9A9AA8] whitespace-nowrap">
                          {wt.base_branch}
                          <span className="font-mono text-[11px] text-[#7F7F8E] ml-1.5">
                            {wt.base_commit.slice(0, 7)}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-[#9A9AA8] whitespace-nowrap">
                          {formatRelativeTime(wt.created_at)}
                        </td>
                        <td className="py-3 pr-3">
                          {!cleaned && (
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                className={rowAction}
                                title="Open in Split Workspace"
                                aria-label="Open in Split Workspace"
                                onClick={() => void selectWorktreeContext(wt.workspace_id, wt.id)}
                              >
                                <Columns2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className={rowAction}
                                title="Open in File Explorer"
                                aria-label="Open in File Explorer"
                                onClick={() =>
                                  void openContextExternally(wt.workspace_id, 'explorer', wt.id)
                                }
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className={rowAction}
                                title="Review changes"
                                aria-label="Review changes"
                                onClick={() => void openWorktreeDiff(wt.id, true)}
                              >
                                <FileDiff className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className={rowAction}
                                title="Check merge conflicts"
                                aria-label="Check merge conflicts"
                                disabled={busyId === wt.id}
                                onClick={() => void handleCheckConflicts(wt.id)}
                              >
                                <GitMerge className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className={rowAction}
                                title="Open terminal here"
                                aria-label="Open terminal here"
                                onClick={() =>
                                  void openTerminal({
                                    cwd: wt.path,
                                    title: wt.branch_name.split('/').pop() ?? 'worktree',
                                    workspaceId: ws?.id ?? wt.workspace_id,
                                    worktreeId: wt.id,
                                  })
                                }
                              >
                                <Terminal className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className={cn(rowAction, 'hover:text-[#FCA5A5]')}
                                title="Remove worktree"
                                aria-label="Remove worktree"
                                disabled={busyId === wt.id}
                                onClick={() => setPendingRemoveWt(wt)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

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
        busy={pendingRemoveWt !== null && busyId === pendingRemoveWt.id}
        onConfirm={async () => {
          if (!pendingRemoveWt) return;
          await handleCleanup(pendingRemoveWt.id, pendingRemoveWt.status === 'dirty');
          setPendingRemoveWt(null);
        }}
      />
    </div>
  );
}
