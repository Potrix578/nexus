import { useEffect, useMemo, useRef, useState } from 'react';
import { DiffEditor, type DiffOnMount } from '@monaco-editor/react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  FileDiff,
  GitMerge,
  MessageSquarePlus,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';

import {
  Badge,
  Button,
  EmptyState,
  NexusSelect,
  Textarea,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { FileTypeIcon } from '@/design-system/icons';
import { NEXUS_MONACO_THEME } from '@/lib/monaco';
import { formatIpcError, nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import {
  formatDiffReviewPrompt,
  type DiffReviewAnnotation,
} from '@/features/workbench/diffReviewFormat';
import { workbenchContextKey } from '@/features/workbench/layoutTree';

export function WorkbenchDiffTab({
  workspaceId,
  worktreeId,
  initialFilePath,
  commitHash,
}: {
  workspaceId: string;
  worktreeId: string | null;
  initialFilePath?: string;
  commitHash?: string;
}) {
  const {
    contextDiffs,
    commitDiffs,
    refreshContextDiff,
    integrateWorktree,
    approvals,
    terminals,
    settings,
    focusTerminalInWorkbench,
    setError,
  } = useNexusStore();

  const ctxKey = workbenchContextKey(workspaceId, worktreeId);
  const commitCacheKey = commitHash ? `${ctxKey}:${commitHash}` : null;
  const [localCommitReport, setLocalCommitReport] = useState(
    () => (commitCacheKey ? (commitDiffs[commitCacheKey] ?? null) : null),
  );
  const report = commitHash
    ? (commitDiffs[commitCacheKey!] ?? localCommitReport)
    : (contextDiffs[ctxKey] ?? null);

  const [selectedPath, setSelectedPath] = useState<string | null>(initialFilePath ?? null);
  const [loading, setLoading] = useState(false);
  const [integrating, setIntegrating] = useState(false);

  // Inline diff annotation state
  const [cursorLine, setCursorLine] = useState<number>(1);
  const [composerOpen, setComposerOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [annotations, setAnnotations] = useState<DiffReviewAnnotation[]>([]);
  const [targetTerminalId, setTargetTerminalId] = useState<string>('');
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const modifiedEditorRef = useRef<ReturnType<Parameters<DiffOnMount>[0]['getModifiedEditor']> | null>(
    null,
  );

  // Live terminals eligible to receive review feedback (prefer terminals inside the same worktree/workspace)
  const runningTerminals = useMemo(() => {
    const live = terminals.filter((t) => t.running);
    const scoped = live.filter(
      (t) =>
        t.workspace_id === workspaceId &&
        (worktreeId ? t.worktree_id === worktreeId : !t.worktree_id),
    );
    return scoped.length > 0 ? scoped : live;
  }, [terminals, workspaceId, worktreeId]);

  const effectiveTerminalId =
    runningTerminals.some((t) => t.id === targetTerminalId)
      ? targetTerminalId
      : (runningTerminals[0]?.id ?? '');

  useEffect(() => {
    if (initialFilePath) {
      setSelectedPath(initialFilePath);
    }
  }, [initialFilePath]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (commitHash) {
      void nexusApi
        .gitInspectCommitDiff(workspaceId, commitHash, worktreeId)
        .then((res) => {
          if (active) setLocalCommitReport(res);
        })
        .catch((err) => {
          if (active) setError(formatIpcError(err));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      void refreshContextDiff(workspaceId, worktreeId).finally(() => {
        if (active) setLoading(false);
      });
    }
    return () => {
      active = false;
    };
  }, [commitHash, workspaceId, worktreeId, refreshContextDiff, setError]);

  const activeFile = useMemo(() => {
    if (!report || report.files.length === 0) return null;
    return report.files.find((f) => f.path === selectedPath) ?? report.files[0] ?? null;
  }, [report, selectedPath]);

  const approvedMerge = useMemo(() => {
    if (!worktreeId) return null;
    return (
      approvals.find(
        (a) =>
          a.status === 'approved' &&
          a.kind === 'git_integration' &&
          a.payload['worktree_id'] === worktreeId,
      ) ?? null
    );
  }, [approvals, worktreeId]);

  const handleReload = async () => {
    setLoading(true);
    if (commitHash) {
      try {
        const res = await nexusApi.gitInspectCommitDiff(workspaceId, commitHash, worktreeId);
        setLocalCommitReport(res);
      } catch (err) {
        setError(formatIpcError(err));
      }
    } else {
      await refreshContextDiff(workspaceId, worktreeId);
    }
    setLoading(false);
  };

  const handleIntegrate = async () => {
    if (!worktreeId || !report) return;
    setIntegrating(true);
    await integrateWorktree(
      worktreeId,
      report.base_branch,
      `NEXUS worktree integration: ${report.branch_name}`,
      approvedMerge?.id ?? null,
    );
    setIntegrating(false);
  };

  const handleDiffMount: DiffOnMount = (editor) => {
    const mod = editor.getModifiedEditor();
    modifiedEditorRef.current = mod;
    mod.onDidChangeCursorPosition((ev) => {
      setCursorLine(ev.position.lineNumber);
    });
  };

  const addAnnotation = () => {
    if (!activeFile || !commentDraft.trim()) return;
    const lines = activeFile.modified_content.split('\n');
    const codeLine = lines[cursorLine - 1] ?? '';
    const next: DiffReviewAnnotation = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      filePath: activeFile.path,
      lineNumber: cursorLine,
      codeLine,
      comment: commentDraft.trim(),
    };
    setAnnotations((prev) => [...prev, next]);
    setCommentDraft('');
    setComposerOpen(false);
  };

  const handleSendToAgent = async () => {
    const prompt = formatDiffReviewPrompt(annotations);
    if (!prompt) return;

    if (!effectiveTerminalId) {
      try {
        await navigator.clipboard.writeText(prompt);
        setSentNotice('Copied review prompt (open an agent terminal to send directly)');
        setTimeout(() => setSentNotice(null), 2600);
      } catch {
        setError('Open an agent terminal in this worktree first to send review comments.');
      }
      return;
    }

    try {
      await nexusApi.writeTerminal(effectiveTerminalId, `${prompt}\r`);
      setAnnotations([]);
      setSentNotice('Sent review comments to agent');
      setTimeout(() => setSentNotice(null), 2200);
      focusTerminalInWorkbench(effectiveTerminalId);
    } catch (err) {
      setError(formatIpcError(err));
    }
  };

  const handleCopyReview = async () => {
    const prompt = formatDiffReviewPrompt(annotations);
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setSentNotice('Copied review prompt');
      setTimeout(() => setSentNotice(null), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#000000]">
      {/* Top Diff Toolbar */}
      <div className="h-9.5 px-3 flex items-center justify-between gap-2 border-b border-white/[0.065] bg-[#080808] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileDiff className="w-3.5 h-3.5 text-[#FAFAFA] shrink-0" />
          <span className="text-[12px] font-medium text-[#FAFAFA] truncate">
            {report
              ? `${report.files.length} changed file${report.files.length === 1 ? '' : 's'}`
              : 'All Changes'}
          </span>
          {report && (
            <Badge tone="neutral" className="font-mono hidden md:inline-flex">
              {report.branch_name} vs {report.base_commit.slice(0, 7)}
            </Badge>
          )}
          {sentNotice && (
            <Badge tone="cyan" className="shrink-0">
              <Check className="w-3 h-3" />
              {sentNotice}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeFile && (
            <Button
              size="xs"
              variant={composerOpen ? 'primary' : 'secondary'}
              onClick={() => setComposerOpen((v) => !v)}
              title="Comment on the currently selected line in the diff"
            >
              <MessageSquarePlus className="w-3 h-3" />
              Comment L{cursorLine}
            </Button>
          )}
          <Button size="xs" variant="secondary" disabled={loading} onClick={() => void handleReload()}>
            <RefreshCw className={cn('w-3 h-3', loading && 'animate-spin')} />
            Refresh
          </Button>
          {!commitHash && worktreeId && report && report.files.length > 0 && (
            <Button
              size="xs"
              variant={approvedMerge ? 'primary' : 'secondary'}
              disabled={integrating || report.has_conflicts}
              onClick={() => void handleIntegrate()}
            >
              <GitMerge className="w-3 h-3" />
              {approvedMerge ? `Merge → ${report.base_branch}` : 'Request merge'}
            </Button>
          )}
        </div>
      </div>

      {/* Inline Comment Composer */}
      {composerOpen && activeFile && (
        <div className="px-3.5 py-2.5 border-b border-white/[0.09] bg-[#0E0E0E] space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquarePlus className="w-3.5 h-3.5 text-white shrink-0" />
              <span className="font-mono text-[#FAFAFA] truncate">
                {activeFile.path}:{cursorLine}
              </span>
              <span className="text-[#808080] hidden sm:inline">
                (click any line in the right-hand diff pane to target it)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="text-[#808080] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              rows={2}
              autoFocus
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  addAnnotation();
                }
              }}
              placeholder="Write review feedback for the agent (Ctrl+Enter to queue)…"
              className="text-[12px] py-2"
            />
            <Button
              size="sm"
              variant="primary"
              disabled={!commentDraft.trim()}
              onClick={addAnnotation}
            >
              Add note
            </Button>
          </div>
        </div>
      )}

      {/* Queued Review Comments -> Send directly to Agent Terminal */}
      {annotations.length > 0 && (
        <div className="px-3.5 py-2 border-b border-white/[0.09] bg-[#0B0B0B] space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="cyan">
                <Bot className="w-3 h-3" />
                {annotations.length} review comment{annotations.length === 1 ? '' : 's'} queued
              </Badge>
              {runningTerminals.length > 0 && (
                <div className="w-44">
                  <NexusSelect
                    value={effectiveTerminalId}
                    onValueChange={setTargetTerminalId}
                    className="h-7 text-[11.5px]"
                    options={runningTerminals.map((t) => ({
                      value: t.id,
                      label: t.title,
                    }))}
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => void handleCopyReview()}>
                <Copy className="w-3 h-3" />
                Copy
              </Button>
              <Button size="xs" variant="primary" onClick={() => void handleSendToAgent()}>
                <Send className="w-3 h-3" />
                {effectiveTerminalId ? 'Send to Agent' : 'Copy Review'}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {annotations.map((ann) => (
              <div
                key={ann.id}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-[#141414] border border-white/[0.1] text-[11px] shrink-0 max-w-[300px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPath(ann.filePath);
                    setCursorLine(ann.lineNumber);
                    modifiedEditorRef.current?.revealLineInCenter(ann.lineNumber);
                  }}
                  className="font-mono text-[#FAFAFA] hover:underline cursor-pointer shrink-0"
                >
                  {ann.filePath.split('/').pop()}:{ann.lineNumber}
                </button>
                <span className="text-[#8C8C8C] truncate">{ann.comment}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAnnotations((prev) => prev.filter((item) => item.id !== ann.id))
                  }
                  className="text-[#808080] hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {report?.has_conflicts && (
        <div className="px-3 py-1.5 bg-[#1A0C0E] border-b border-[#451A20] text-[11.5px] text-[#FCA5A5] flex items-center gap-2 shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
          <span className="truncate">
            Conflicts with {report.base_branch}: {report.conflict_files.join(', ')}
          </span>
        </div>
      )}

      {!report || report.files.length === 0 ? (
        <div className="flex-1 flex items-center justify-center bg-[#080808] nx-spotlight">
          <EmptyState
            icon={<FileDiff className="w-5 h-5 text-[#8A8A8A]" />}
            title={loading ? 'Inspecting Git changes…' : 'Working tree is clean'}
            description="Edit files with an agent or terminal and click Refresh to inspect side-by-side diffs and annotate changes."
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-52 border-r border-white/[0.065] bg-[#090909] overflow-y-auto p-1.5 space-y-0.5 shrink-0">
            {report.files.map((f) => {
              const selected = activeFile?.path === f.path;
              const fileCommentCount = annotations.filter((a) => a.filePath === f.path).length;
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedPath(f.path)}
                  className={cn(
                    'w-full px-2 py-1.5 rounded-[6px] text-left cursor-pointer border transition-colors',
                    selected
                      ? 'bg-white/[0.08] text-white border-white/[0.14]'
                      : 'text-[#8C8C8C] border-transparent hover:bg-white/[0.04] hover:text-[#FAFAFA]',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <FileTypeIcon path={f.path} className="w-3.5 h-3.5" />
                      <span className="font-mono text-[11px] truncate">{f.path}</span>
                    </span>
                    {fileCommentCount > 0 && (
                      <span className="px-1.5 py-[1px] rounded-full bg-white text-black font-mono text-[11px] font-semibold shrink-0">
                        {fileCommentCount}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-0.5 text-[11px] font-mono tabular-nums">
                    <span className="uppercase text-[#808080]">{f.status}</span>
                    <span>
                      <span className="text-[#FAFAFA]">+{f.insertions}</span>{' '}
                      <span className="text-[#F87171]">-{f.deletions}</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-w-0 h-full bg-[#000000]">
            {activeFile && (
              <DiffEditor
                height="100%"
                theme={NEXUS_MONACO_THEME}
                language={activeFile.language}
                original={activeFile.original_content}
                modified={activeFile.modified_content}
                onMount={handleDiffMount}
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
        </div>
      )}
    </div>
  );
}
