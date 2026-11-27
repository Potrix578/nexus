import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { Check, RefreshCw, RotateCcw, Save } from 'lucide-react';

import { Button } from '@/design-system/primitives';
import { NEXUS_MONACO_THEME } from '@/lib/monaco';
import { formatIpcError, nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';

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

export function WorkbenchFileTab({
  workspaceId,
  worktreeId,
  path,
  initialLine,
}: {
  workspaceId: string;
  worktreeId: string | null;
  path: string;
  initialLine?: number;
}) {
  const refreshContextDiff = useNexusStore((s) => s.refreshContextDiff);
  const refreshGitContextStatus = useNexusStore((s) => s.refreshGitContextStatus);
  const refreshWorkspaceGit = useNexusStore((s) => s.refreshWorkspaceGit);
  const setWorkbenchFileDirty = useNexusStore((s) => s.setWorkbenchFileDirty);
  const editorFontSize = useNexusStore((s) => s.settings?.editor_font_size ?? 13);

  const [savedContent, setSavedContent] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;

  const dirty = content !== savedContent;

  useEffect(() => {
    setWorkbenchFileDirty(workspaceId, worktreeId, path, dirty);
    return () => {
      setWorkbenchFileDirty(workspaceId, worktreeId, path, false);
    };
  }, [dirty, path, setWorkbenchFileDirty, workspaceId, worktreeId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void nexusApi
      .readWorkspaceFile(workspaceId, path, worktreeId)
      .then((text) => {
        if (!active) return;
        setSavedContent(text);
        setContent(text);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatIpcError(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceId, worktreeId, path, reloadTick]);

  // Reveal target line when jumping from Worktree Search (`Ctrl+Shift+F`)
  useEffect(() => {
    if (!initialLine || loading || !editorRef.current) return;
    const ed = editorRef.current;
    ed.revealLineInCenter(initialLine);
    ed.setPosition({ lineNumber: initialLine, column: 1 });
    ed.focus();
  }, [initialLine, loading]);

  const handleSave = useCallback(async () => {
    const current = contentRef.current;
    setSaving(true);
    setError(null);
    try {
      await nexusApi.writeWorkspaceFile(workspaceId, path, current, worktreeId);
      setSavedContent(current);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1600);
      void refreshContextDiff(workspaceId, worktreeId);
      void refreshGitContextStatus(workspaceId, worktreeId);
      void refreshWorkspaceGit(workspaceId);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setSaving(false);
    }
  }, [
    path,
    refreshContextDiff,
    refreshGitContextStatus,
    refreshWorkspaceGit,
    workspaceId,
    worktreeId,
  ]);

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void saveRef.current();
    });
    if (initialLine) {
      editor.revealLineInCenter(initialLine);
      editor.setPosition({ lineNumber: initialLine, column: 1 });
      editor.focus();
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#000000]">
      <div className="h-9 px-3 flex items-center justify-between gap-2 border-b border-white/[0.065] bg-[#080808] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {dirty && <span className="w-2 h-2 rounded-full bg-white shrink-0" title="Unsaved changes" />}
          <span className="font-mono text-[11.5px] text-[#A3A3A3] truncate">{path}</span>
          {initialLine && (
            <span className="font-mono text-[11px] text-[#808080] shrink-0">:{initialLine}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {dirty && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setContent(savedContent)}
              title="Revert unsaved edits"
            >
              <RotateCcw className="w-3 h-3" />
              Revert
            </Button>
          )}
          <Button
            size="xs"
            variant={dirty ? 'primary' : 'secondary'}
            disabled={(!dirty && !justSaved) || saving}
            onClick={() => void handleSave()}
            title="Save file (Ctrl+S)"
          >
            {justSaved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
            {saving ? 'Saving…' : justSaved ? 'Saved' : 'Save'}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => setReloadTick((n) => n + 1)}
            title="Reload from disk"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {error && (
        <div className="px-3 py-1.5 bg-[#1A0C0E] border-b border-[#451A20] text-[11.5px] text-[#FCA5A5] shrink-0">
          {error}
        </div>
      )}

      <div className="flex-1 min-h-0">
        {loading ? (
          <div className="h-full flex items-center justify-center text-[12px] text-[#808080]">
            Loading {path}…
          </div>
        ) : (
          <Editor
            height="100%"
            theme={NEXUS_MONACO_THEME}
            language={inferLanguage(path)}
            value={content}
            onChange={(val) => setContent(val ?? '')}
            onMount={handleMount}
            options={{
              readOnly: false,
              fontSize: editorFontSize,
              fontFamily:
                "'Geist Mono Variable', 'JetBrains Mono Variable', Consolas, monospace",
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              tabSize: 2,
              smoothScrolling: true,
            }}
          />
        )}
      </div>
    </div>
  );
}
