import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';

import { Button, FieldLabel, Input, ModalDialog, Textarea } from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { AgentProviderIcon } from '@/design-system/icons';
import { useNexusStore } from '@/stores/useNexusStore';
import { planBestOf, useBestOfDialog } from '@/features/best-of/bestOf';
import { IssueImport } from '@/features/github/IssueImport';

/** Write a task once, pick 2+ agents, and NEXUS runs it on all of them in separate worktrees. */
export function BestOfDialog() {
  const { open, setOpen } = useBestOfDialog();
  const {
    activeWorkspaceId,
    workspaces,
    agentProfiles,
    detectedAgents,
    createMission,
    createTask,
    startMission,
    setActiveNav,
    selectMission,
  } = useNexusStore();

  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const installed = useMemo(() => {
    const ok = new Set(detectedAgents.filter((d) => d.installed).map((d) => d.profile_id));
    return agentProfiles.filter((p) => ok.has(p.id));
  }, [agentProfiles, detectedAgents]);

  const workspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const ready = Boolean(workspace) && title.trim() && prompt.trim() && picked.length >= 2;

  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const run = async () => {
    if (!ready || !workspace) return;
    setBusy(true);
    try {
      const agents = installed
        .filter((p) => picked.includes(p.id))
        .map((p) => ({ profileId: p.id, name: p.display_name }));
      const plan = planBestOf(title, prompt, agents);
      const mission = await createMission({
        workspace_id: workspace.id,
        name: plan.missionName,
        description: prompt.trim(),
        max_concurrency: plan.maxConcurrency,
      });
      if (!mission) return;
      for (const task of plan.tasks) {
        await createTask({ mission_id: mission.id, ...task });
      }
      await selectMission(mission.id);
      setActiveNav('orchestration');
      await startMission(mission.id);
      setOpen(false);
      setTitle('');
      setPrompt('');
      setPicked([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={setOpen}
      title="Best of N"
      description="Run the same task on several agents at once, each in its own worktree, then keep the result you like best."
      widthClass="max-w-xl"
    >
      <div className="space-y-4">
        <IssueImport
          onImport={(issue) => {
            setTitle(issue.title);
            setPrompt(issue.prompt);
          }}
        />
        <div>
          <FieldLabel>Task</FieldLabel>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a Redis rate limiter"
          />
        </div>
        <div>
          <FieldLabel hint="Every agent gets exactly this">Prompt</FieldLabel>
          <Textarea
            rows={5}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe what to build and how to know it works."
          />
        </div>
        <div>
          <FieldLabel hint={`${picked.length} selected, pick at least 2`}>Agents</FieldLabel>
          {installed.length < 2 ? (
            <p className="text-[12.5px] text-[#9A9AA8]">
              Best of N needs at least two installed agents. Install another agent CLI, then
              re-detect agents.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Agents">
              {installed.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(p.id)}
                    className={cn(
                      'h-11 px-3 rounded-[9px] border flex items-center justify-between gap-2 text-[13px] text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      on
                        ? 'bg-white/[0.1] border-white/40 text-white'
                        : 'bg-[#0F0F14] border-white/[0.1] text-[#C4C4CC] hover:border-white/[0.22]',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <AgentProviderIcon provider={p.provider} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{p.display_name}</span>
                    </span>
                    <span
                      className={cn(
                        'w-4.5 h-4.5 rounded-full flex items-center justify-center shrink-0',
                        on ? 'bg-white text-black' : 'border border-white/25',
                      )}
                    >
                      {on && <Check className="w-3 h-3" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {!workspace && (
          <p className="text-[12.5px] text-[#F87171]">Add or select a repository first.</p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ready || busy} onClick={() => void run()}>
            {busy ? 'Starting…' : `Run on ${Math.max(picked.length, 2)} agents`}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
