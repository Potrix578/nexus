import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  Check,
  ChevronUp,
  Code2,
  Columns2,
  GitBranch,
  RotateCcw,
  Save,
} from 'lucide-react';

import { Badge, Button, EmptyState, PageHeader } from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { FileTypeIcon, FolderTypeIcon } from '@/design-system/icons';
import { NEXUS_MONACO_THEME } from '@/lib/monaco';
import { formatIpcError, nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { WorkspaceFileEntry } from '@/types/nexus';

function inferLanguage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    rs: 'rust',
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    css: 'css',
    html: 'html',
    sql: 'sql',
    toml: 'ini',
    yml: 'yaml',
    yaml: 'yaml',
    py: 'python',
    go: 'go',
    sh: 'shell',
    ps1: 'powershell',
  };
  return map[ext] ?? 'plaintext';
}

export function EditorView() {
  const {
    workspaces,
    worktrees,
    activeWorkspaceId,
    activeWorktreeId,
    settings,
    openFileInWorkbench,
    refreshGitContextStatus,
    refreshContextDiff,
    refreshWorkspaceGit,
    refreshWorktrees,
    setError,
  } = useNexusStore();

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const activeWt = activeWorktreeId
    ? (worktrees.find((w) => w.id === activeWorktreeId && w.workspace_id === activeWs?.id) ?? null)
    : null;

  const [currentDir, setCurrentDir] = useState<string>('');
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>([]);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [original, setOriginal] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const isDirty = openFile !== null && content !== original;

  // Reset folder & open file when workspace or worktree switches
  useEffect(() => {
    setCurrentDir('');
    setOpenFile(null);
    setOriginal('');
    setContent('');
  }, [activeWorkspaceId, activeWorktreeId]);

  useEffect(() => {
    if (!activeWs) {
      setEntries([]);
      setOpenFile(null);
      return;
    }
    void nexusApi
      .listWorkspaceFiles(activeWs.id, currentDir || undefined, activeWt?.id ?? null)
      .then(setEntries)
      .catch((err) => setError(formatIpcError(err)));
  }, [activeWs, activeWt?.id, currentDir, setError]);

  const handleOpen = async (entry: WorkspaceFileEntry) => {
    if (!activeWs) return;
    if (entry.is_dir) {
      setCurrentDir(entry.path);
      return;
    }
    try {
      const text = await nexusApi.readWorkspaceFile(activeWs.id, entry.path, activeWt?.id ?? null);
      setOpenFile(entry.path);
      setOriginal(text);
      setContent(text);
    } catch (err) {
      setError(formatIpcError(err));
    }
  };

  const handleSave = useCallback(async () => {
    if (!activeWs || !openFile || saving || content === original) return;
    setSaving(true);
    try {
      await nexusApi.writeWorkspaceFile(activeWs.id, openFile, content, activeWt?.id ?? null);
      setOriginal(content);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
      void refreshGitContextStatus(activeWs.id, activeWt?.id ?? null);
      void refreshContextDiff(activeWs.id, activeWt?.id ?? null);
      void refreshWorkspaceGit(activeWs.id);
      void refreshWorktrees();
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setSaving(false);
    }
  }, [
    activeWs,
    activeWt?.id,
    content,
    openFile,
    original,
    refreshContextDiff,
    refreshGitContextStatus,
    refreshWorkspaceGit,
    refreshWorktrees,
    saving,
    setError,
  ]);

  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (!openFile) return;
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openFile]);

  const handleMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void saveRef.current();
    });
  };

  const goParent = () => {
    if (!currentDir) return;
    const parts = currentDir.split('/');
    parts.pop();
    setCurrentDir(parts.join('/'));
  };

  if (!activeWs) {
    return (
      <div className="h-full flex items-center justify-center nx-ambient-canvas">
        <EmptyState
          icon={<Code2 className="w-5 h-5 text-[#F4F4F6]" aria-hidden="true" />}
          title="Select a workspace"
          description="Register and select a local repository to browse and edit files."
        />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Editor"
        subtitle={openFile ?? (currentDir || (activeWt ? activeWt.path : activeWs.root_path))}
        meta={
          <span className="inline-flex items-center gap-1">
            <GitBranch className="w-2.5 h-2.5" aria-hidden="true" />
            {activeWt ? activeWt.branch_name.replace(/^nexus\//, '') : activeWs.name}
          </span>
        }
      >
        {openFile && (
          <>
            {isDirty && <Badge tone="amber">Unsaved</Badge>}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openFileInWorkbench(activeWs.id, activeWt?.id ?? null, openFile)}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              Open in Workspace
            </Button>
            {isDirty && (
              <Button size="sm" variant="ghost" onClick={() => setContent(original)}>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Revert
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={!isDirty || saving}
              onClick={() => void handleSave()}
            >
              {savedFlash ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {savedFlash ? 'Saved' : 'Save (Ctrl+S)'}
            </Button>
          </>
        )}
      </PageHeader>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="w-64 border-r border-white/[0.08] bg-[#101015] overflow-y-auto overscroll-contain p-2.5 space-y-0.5 shrink-0">
          {currentDir && (
            <Button
              size="xs"
              variant="ghost"
              onClick={goParent}
              className="w-full justify-start mb-1.5"
            >
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              .. ({currentDir})
            </Button>
          )}
          {entries.map((entry) => (
            <button
              key={entry.path}
              type="button"
              onClick={() => void handleOpen(entry)}
              className={cn(
                'w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                openFile === entry.path
                  ? 'bg-[#1D1D25] border border-white/[0.15] text-[#FFFFFF]'
                  : 'border border-transparent text-[#A4A4B2] hover:bg-white/[0.05] hover:text-[#FFFFFF]',
              )}
            >
              {entry.is_dir ? (
                <FolderTypeIcon name={entry.name} className="w-3.5 h-3.5" />
              ) : (
                <FileTypeIcon path={entry.path} className="w-3.5 h-3.5" />
              )}
              <span className="truncate font-mono text-[11.5px]">{entry.name}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 min-w-0 bg-[#0A0A0D]">
          {openFile ? (
            <Editor
              height="100%"
              theme={NEXUS_MONACO_THEME}
              language={inferLanguage(openFile)}
              value={content}
              onChange={(v) => setContent(v ?? '')}
              onMount={handleMount}
              options={{
                readOnly: false,
                fontSize: settings?.editor_font_size ?? 13,
                fontFamily:
                  "'Geist Mono Variable', 'JetBrains Mono Variable', Consolas, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-[13px] text-[#8E8E9C] nx-ambient-canvas">
              Select a file from the explorer to inspect or edit it (Ctrl+S to save).
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
