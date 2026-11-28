import { useMemo, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { AlertTriangle, ArrowRight, Columns2, FileDiff, GitMerge, RefreshCw } from 'lucide-react';

import {
  Button,
  EmptyState,
  NexusSelect,
  PageHeader,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { FileTypeIcon } from '@/design-system/icons';
import { formatRelativeTime } from '@/design-system/format';
import { NEXUS_MONACO_THEME } from '@/lib/monaco';
import { useNexusStore } from '@/stores/useNexusStore';

export function CodeReviewView() {
  const {
    worktrees,
    selectedWorktreeId,
    activeDiffReport,
    loadingDiff,
    openWorktreeDiff,
    openDiffInWorkbench,
    integrateWorktree,
    approvals,
    missionDetail,
    settings,
  } = useNexusStore();

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [integrating, setIntegrating] = useState(false);

  const reviewableWorktrees = useMemo(
    () => worktrees.filter((w) => w.status !== 'cleaned'),
    [worktrees],
  );
  const withChanges = useMemo(
    () =>
      reviewableWorktrees
        .filter((w) => w.changed_files_count > 0)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [reviewableWorktrees],
  );
  const taskTitles = useMemo(
    () => new Map((missionDetail?.tasks ?? []).map((t) => [t.id, t.title])),
    [missionDetail],
  );

  const activeFile = useMemo(() => {
    if (!activeDiffReport || activeDiffReport.files.length === 0) return null;
    return (
      activeDiffReport.files.find((f) => f.path === selectedFilePath) ??
      activeDiffReport.files[0] ??
      null
    );
  }, [activeDiffReport, selectedFilePath]);

  const approvedMerge = useMemo(() => {
    if (!activeDiffReport) return null;
    return (
      approvals.find(
        (a) =>
          a.status === 'approved' &&
          a.kind === 'git_integration' &&
          a.payload['worktree_id'] === activeDiffReport.worktree_id,
      ) ?? null
    );
  }, [activeDiffReport, approvals]);

  const handleIntegrate = async () => {
    if (!activeDiffReport) return;
    setIntegrating(true);
    await integrateWorktree(
      activeDiffReport.worktree_id,
      activeDiffReport.base_branch,
      `NEXUS task integration: ${activeDiffReport.branch_name}`,
      approvedMerge?.id ?? null,
    );
    setIntegrating(false);
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0B0E]">
      <PageHeader
        title="Code Review"
        subtitle={
          activeDiffReport
            ? `${activeDiffReport.branch_name} compared with ${activeDiffReport.base_branch} @ ${activeDiffReport.base_commit.slice(0, 7)}`
            : 'Inspect what an agent changed before merging it.'
        }
      >
        {activeDiffReport && (
          <>
            <div className="w-60">
              <NexusSelect
                value={selectedWorktreeId ?? ''}
                onValueChange={(val) => {
                  if (val) {
                    setSelectedFilePath(null);
                    void openWorktreeDiff(val, false);
                  }
                }}
                options={reviewableWorktrees.map((w) => ({
                  value: w.id,
                  label: w.branch_name,
                  hint: `${w.changed_files_count} file${w.changed_files_count === 1 ? '' : 's'}`,
                }))}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const wt = worktrees.find((w) => w.id === activeDiffReport.worktree_id);
                if (wt) {
                  void openDiffInWorkbench(wt.workspace_id, wt.id, activeFile?.path);
                }
              }}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Annotate in Workspace
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={loadingDiff}
              onClick={() => void openWorktreeDiff(activeDiffReport.worktree_id, false)}
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loadingDiff && 'animate-spin')} />
              Reload
            </Button>
            <Button
              size="sm"
              variant={approvedMerge ? 'primary' : 'secondary'}
              disabled={integrating || activeDiffReport.has_conflicts}
              onClick={() => void handleIntegrate()}
            >
              <GitMerge className="w-3.5 h-3.5" />
              {approvedMerge
                ? `Merge → ${activeDiffReport.base_branch}`
                : `Request merge → ${activeDiffReport.base_branch}`}
            </Button>
          </>
        )}
      </PageHeader>

      {activeDiffReport?.has_conflicts && (
        <div className="px-6 py-2 bg-[#1A0C0E] border-b border-[#451A20] text-[12px] text-[#FCA5A5] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0" />
          <span>
            Merge conflict with {activeDiffReport.base_branch}:{' '}
            {activeDiffReport.conflict_files.join(', ')}. Resolve in a worktree terminal first.
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {!activeDiffReport ? (
          withChanges.length > 0 ? (
            // Show the candidates instead of making people discover the dropdown first.
            <div className="flex-1 overflow-y-auto overscroll-contain nx-ambient-canvas">
              <div className="max-w-2xl mx-auto px-6 pt-14 pb-10">
                <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[#F4F4F6]">
                  Ready for review
                </h2>
                <p className="mt-1 text-[13px] text-[#9A9AA8]">
                  {withChanges.length === 1
                    ? 'One worktree has changes.'
                    : `${withChanges.length} worktrees have changes.`}{' '}
                  Pick one to see its diff side by side.
                </p>
                <ul className="mt-6 space-y-2">
                  {withChanges.map((w) => {
                    const taskTitle = w.task_id ? taskTitles.get(w.task_id) : undefined;
                    return (
                      <li key={w.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFilePath(null);
                            void openWorktreeDiff(w.id, false);
                          }}
                          className="group w-full nx-surface-interactive rounded-[12px] px-4 py-3 flex items-center gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                        >
                          <FileDiff className="w-4 h-4 text-[#8E8E9C] group-hover:text-white shrink-0 transition-colors" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13.5px] font-medium text-[#F4F4F6] truncate">
                              {taskTitle ?? w.branch_name}
                            </div>
                            <div className="mt-0.5 text-[12px] text-[#8E8E9C] truncate">
                              <span className="font-mono">{w.branch_name}</span>
                              {' · '}
                              {formatRelativeTime(w.created_at)}
                            </div>
                          </div>
                          <span className="text-[12px] text-[#A4A4B2] tabular-nums shrink-0">
                            {w.changed_files_count} file{w.changed_files_count === 1 ? '' : 's'}
                          </span>
                          <ArrowRight className="w-4 h-4 text-[#7F7F8E] group-hover:text-white group-hover:translate-x-0.5 transition-[color,transform] shrink-0" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center nx-ambient-canvas">
              <EmptyState
                icon={<FileDiff className="w-5 h-5 text-[#F4F4F6]" aria-hidden="true" />}
                title="Nothing to review yet"
                description="When an agent changes files in a worktree, it shows up here so you can check the diff before merging."
              />
            </div>
          )
        ) : activeDiffReport.files.length === 0 ? (
          <div className="flex-1 flex items-center justify-center nx-ambient-canvas">
            <EmptyState
              icon={<FileDiff className="w-5 h-5 text-[#8E8E9C]" aria-hidden="true" />}
              title="No changes in this worktree"
              description={`Worktree ${activeDiffReport.branch_name} is clean relative to ${activeDiffReport.base_commit.slice(0, 7)}.`}
            />
          </div>
        ) : (
          <>
            <div className="w-64 border-r border-white/[0.08] bg-[#101015] overflow-y-auto overscroll-contain p-2.5 space-y-1 shrink-0">
              <div className="px-2.5 py-1.5 text-[11.5px] font-medium text-[#8E8E9C]">
                Changed files ({activeDiffReport.files.length})
              </div>
              {activeDiffReport.files.map((f) => {
                const selected = activeFile?.path === f.path;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFilePath(f.path)}
                    className={cn(
                      'w-full px-2.5 py-2 rounded-[7px] text-left cursor-pointer border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      selected
                        ? 'bg-[#1D1D25] text-[#FFFFFF] border-white/[0.15]'
                        : 'text-[#A4A4B2] border-transparent hover:bg-white/[0.045] hover:text-[#F4F4F6]',
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileTypeIcon path={f.path} className="w-3.5 h-3.5" />
                      <span className="font-mono text-[11.5px] truncate">{f.path}</span>
                    </div>
                    <div className="flex items-center justify-between mt-0.5 text-[11px] font-mono tabular-nums">
                      <span className="uppercase text-[#7F7F8E]">{f.status}</span>
                      <span>
                        <span className="text-[#D1D1D1]">+{f.insertions}</span>{' '}
                        <span className="text-[#FCA5A5]">-{f.deletions}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-w-0 h-full bg-[#0A0A0D]">
              {activeFile && (
                <DiffEditor
                  height="100%"
                  theme={NEXUS_MONACO_THEME}
                  language={activeFile.language}
                  original={activeFile.original_content}
                  modified={activeFile.modified_content}
                  options={{
                    readOnly: true,
                    renderSideBySide: true,
                    minimap: { enabled: false },
                    fontSize: settings?.editor_font_size ?? 13,
                    fontFamily:
                      "'Geist Mono Variable', 'JetBrains Mono Variable', Consolas, monospace",
                    scrollBeyondLastLine: false,
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
