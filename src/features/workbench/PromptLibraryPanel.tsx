import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Radio,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';

import {
  Badge,
  Button,
  ConfirmDialog,
  FieldLabel,
  Input,
  ModalDialog,
  NexusSelect,
  Textarea,
  Tip,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { useNexusStore } from '@/stores/useNexusStore';
import type { PromptTemplate } from '@/types/nexus';

const CATEGORIES = ['all', 'review', 'testing', 'debugging', 'refactor', 'git', 'custom'] as const;

export function PromptLibraryPanel({
  workspaceId,
  worktreeId,
}: {
  workspaceId: string;
  worktreeId: string | null;
}) {
  const {
    promptTemplates,
    savePromptTemplate,
    deletePromptTemplate,
    terminals,
    sendPromptToTerminal,
    broadcastPromptToTerminals,
  } = useNexusStore();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [targetTermId, setTargetTermId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [tplCategory, setTplCategory] = useState('custom');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<PromptTemplate | null>(null);

  const liveTerminals = useMemo(() => {
    const live = terminals.filter((t) => t.running);
    const scoped = live.filter(
      (t) =>
        t.workspace_id === workspaceId &&
        (worktreeId ? t.worktree_id === worktreeId : !t.worktree_id),
    );
    return scoped.length > 0 ? scoped : live;
  }, [terminals, workspaceId, worktreeId]);

  const effectiveTermId = liveTerminals.some((t) => t.id === targetTermId)
    ? targetTermId
    : (liveTerminals[0]?.id ?? '');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return promptTemplates.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.body.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [promptTemplates, category, query]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2400);
  };

  const openNew = () => {
    setEditId(null);
    setTitle('');
    setTplCategory('custom');
    setBody('');
    setEditorOpen(true);
  };

  const openEdit = (tpl: PromptTemplate) => {
    setEditId(tpl.id);
    setTitle(tpl.title);
    setTplCategory(tpl.category);
    setBody(tpl.body);
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !body.trim() || saving) return;
    setSaving(true);
    const saved = await savePromptTemplate({
      id: editId,
      title: title.trim(),
      category: tplCategory,
      body: body.trim(),
    });
    setSaving(false);
    if (saved) {
      setEditorOpen(false);
      flash(editId ? 'Updated prompt' : 'Saved prompt');
    }
  };

  const handleSendOne = async (tpl: PromptTemplate) => {
    if (!effectiveTermId) {
      await navigator.clipboard?.writeText(tpl.body).catch(() => {});
      flash('Copied prompt (open an agent terminal to send directly)');
      return;
    }
    const ok = await sendPromptToTerminal(effectiveTermId, tpl.body);
    if (ok) flash(`Sent "${tpl.title}"`);
  };

  const handleBroadcast = async (tpl: PromptTemplate) => {
    const allLive = terminals.filter((t) => t.running).map((t) => t.id);
    if (allLive.length === 0) return;
    const count = await broadcastPromptToTerminals(allLive, tpl.body);
    flash(`Broadcast to ${count} terminal${count === 1 ? '' : 's'}`);
  };

  const handleCopy = (tpl: PromptTemplate) => {
    void navigator.clipboard?.writeText(tpl.body).then(() => {
      setCopiedId(tpl.id);
      setTimeout(() => setCopiedId(null), 1600);
    });
  };

  const allLiveCount = terminals.filter((t) => t.running).length;

  return (
    <div className="p-2.5 space-y-3">
      {/* Header + New Prompt */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-[#7F7F8E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter prompt templates"
            placeholder="Filter prompts…"
            spellCheck={false}
            autoComplete="off"
            className="w-full h-8 pl-8 pr-2 bg-[#0A0A0D] border border-white/[0.11] hover:border-white/[0.2] focus:border-white/60 rounded-[8px] text-[12px] text-[#F4F4F6] placeholder:text-[#747484] focus:outline-none transition-colors"
          />
        </div>
        <Tip label="New prompt template">
          <Button size="xs" variant="primary" className="h-8 px-2.5" onClick={openNew}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New
          </Button>
        </Tip>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={cn(
              'px-2 py-0.5 rounded-full text-[10.5px] font-medium capitalize cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
              category === cat
                ? 'bg-[#F4F4F6] text-[#060608]'
                : 'bg-[#14141A] border border-white/[0.08] text-[#8E8E9C] hover:text-white',
            )}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Target Terminal Selector */}
      {liveTerminals.length > 0 && (
        <div className="flex items-center gap-2 px-1">
          <span className="text-[11px] text-[#7F7F8E] shrink-0">Target:</span>
          <div className="flex-1 min-w-0">
            <NexusSelect
              ariaLabel="Target terminal for prompt"
              value={effectiveTermId}
              onValueChange={setTargetTermId}
              className="h-7 text-[11.5px]"
              options={liveTerminals.map((t) => ({ value: t.id, label: t.title }))}
            />
          </div>
        </div>
      )}

      {notice && (
        <div className="px-2.5 py-1.5 rounded-[7px] bg-[#34D399]/[0.1] border border-[#34D399]/30 text-[11px] text-[#A7F3D0] flex items-center gap-1.5">
          <Check className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
          <span className="truncate">{notice}</span>
        </div>
      )}

      {/* Templates List */}
      {filtered.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <Sparkles className="w-5 h-5 text-[#7F7F8E] mx-auto" aria-hidden="true" />
          <p className="text-[12px] text-[#8E8E9C]">No prompts match this filter.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              className="p-2.5 rounded-[10px] nx-surface space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[#F4F4F6] truncate">
                    {tpl.title}
                  </div>
                  <Badge tone="neutral" className="mt-1 capitalize text-[9.5px]">
                    {tpl.category}
                  </Badge>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <Tip label="Copy prompt">
                    <button
                      type="button"
                      aria-label={`Copy ${tpl.title}`}
                      onClick={() => handleCopy(tpl)}
                      className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.09] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      {copiedId === tpl.id ? (
                        <Check className="w-3 h-3 text-[#34D399]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                    </button>
                  </Tip>
                  <Tip label="Edit prompt">
                    <button
                      type="button"
                      aria-label={`Edit ${tpl.title}`}
                      onClick={() => openEdit(tpl)}
                      className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#8E8E9C] hover:text-white hover:bg-white/[0.09] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </Tip>
                  {!tpl.is_builtin && (
                    <Tip label="Delete prompt">
                      <button
                        type="button"
                        aria-label={`Delete ${tpl.title}`}
                        onClick={() => setPendingDelete(tpl)}
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#8E8E9C] hover:text-[#FCA5A5] hover:bg-white/[0.09] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </Tip>
                  )}
                </div>
              </div>

              <p className="text-[11.5px] text-[#9A9AA8] line-clamp-3 leading-relaxed">
                {tpl.body}
              </p>

              <div className="flex items-center gap-1.5 pt-0.5">
                <Button
                  size="xs"
                  variant="primary"
                  className="flex-1"
                  onClick={() => void handleSendOne(tpl)}
                >
                  <Send className="w-3 h-3" aria-hidden="true" />
                  {effectiveTermId ? 'Send to terminal' : 'Copy prompt'}
                </Button>
                {allLiveCount > 1 && (
                  <Tip label={`Broadcast to all ${allLiveCount} running terminals`}>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => void handleBroadcast(tpl)}
                    >
                      <Radio className="w-3 h-3" aria-hidden="true" />
                      All ({allLiveCount})
                    </Button>
                  </Tip>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Prompt Modal */}
      <ModalDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editId ? 'Edit prompt template' : 'New prompt template'}
        description="Persisted in local SQLite. Reusable across terminals, broadcast runs, and DAG tasks."
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Title</FieldLabel>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Security & auth audit"
              />
            </div>
            <div>
              <FieldLabel>Category</FieldLabel>
              <NexusSelect
                value={tplCategory}
                onValueChange={setTplCategory}
                options={[
                  { value: 'custom', label: 'Custom' },
                  { value: 'review', label: 'Review' },
                  { value: 'testing', label: 'Testing' },
                  { value: 'debugging', label: 'Debugging' },
                  { value: 'refactor', label: 'Refactor' },
                  { value: 'git', label: 'Git' },
                ]}
              />
            </div>
          </div>
          <div>
            <FieldLabel>Prompt instruction</FieldLabel>
            <Textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write reusable engineering instructions to dispatch to agents…"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!title.trim() || !body.trim() || saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saving…' : 'Save prompt'}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete prompt template"
        description="Permanently delete this saved prompt template?"
        detail={pendingDelete?.title}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          if (!pendingDelete) return;
          await deletePromptTemplate(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
