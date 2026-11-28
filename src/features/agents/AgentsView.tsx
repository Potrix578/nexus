import { useMemo, useState } from 'react';
import { Check, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';

import {
  Button,
  ConfirmDialog,
  FieldLabel,
  Input,
  ModalDialog,
  NexusSelect,
  PageHeader,
  SessionStateBadge,
  StatusDot,
  Textarea,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { AgentProviderIcon } from '@/design-system/icons';
import { PROVIDER_LABELS } from '@/features/sessions/useSessionLabels';
import { formatRelativeTime } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import type { AgentProfile, AgentProvider } from '@/types/nexus';

export function AgentsView() {
  const {
    detectedAgents,
    agentProfiles,
    detectingAgents,
    refreshAgents,
    saveAgentProfile,
    deleteAgentProfile,
    sessions,
    missionDetail,
    workspaces,
    activeWorkspaceId,
    activeWorktreeId,
    worktrees,
    events,
    launchAgentInWorkbench,
    setActiveNav,
  } = useNexusStore();

  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingDeleteProfile, setPendingDeleteProfile] = useState<AgentProfile | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [provider, setProvider] = useState<AgentProvider>('generic_cli');
  const [displayName, setDisplayName] = useState('');
  const [exeOverride, setExeOverride] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [argsLine, setArgsLine] = useState('');
  const [envLine, setEnvLine] = useState('');

  const detectedMap = useMemo(
    () => new Map(detectedAgents.map((d) => [d.profile_id, d])),
    [detectedAgents],
  );
  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const wtMap = useMemo(() => new Map(worktrees.map((w) => [w.id, w])), [worktrees]);
  const taskMap = useMemo(
    () => new Map((missionDetail?.tasks ?? []).map((t) => [t.id, t])),
    [missionDetail],
  );

  const activeProfileId = selectedProfileId ?? agentProfiles[0]?.id ?? null;
  const activeProfile = agentProfiles.find((p) => p.id === activeProfileId) ?? null;
  const activeDetected = activeProfile ? (detectedMap.get(activeProfile.id) ?? null) : null;

  const latestSessionForProfile = (profileId: string) =>
    sessions.find((s) => s.agent_profile_id === profileId) ?? null;

  const openCreateModal = () => {
    setEditId(null);
    setProvider('generic_cli');
    setDisplayName('');
    setExeOverride('');
    setDefaultModel('');
    setArgsLine('');
    setEnvLine('');
    setModalOpen(true);
  };

  const openEditModal = (profileId: string) => {
    const p = agentProfiles.find((x) => x.id === profileId);
    if (!p) return;
    setEditId(p.id);
    setProvider(p.provider);
    setDisplayName(p.display_name);
    setExeOverride(p.executable_override ?? '');
    setDefaultModel(p.default_model ?? '');
    setArgsLine(p.default_args.join('\n'));
    setEnvLine(p.env_allowlist.join(', '));
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!displayName.trim()) return;
    const default_args = argsLine
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const env_allowlist = envLine
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const saved = await saveAgentProfile({
      id: editId,
      provider,
      display_name: displayName.trim(),
      executable_override: exeOverride.trim() || null,
      default_model: defaultModel.trim() || null,
      default_args,
      env_allowlist,
      enabled: true,
    });
    if (saved) setModalOpen(false);
  };

  const activeSession = activeProfile ? latestSessionForProfile(activeProfile.id) : null;
  const activeEvents = activeSession
    ? events.filter((e) => e.session_id === activeSession.id).slice(-25)
    : [];

  const installedCount = detectedAgents.filter((d) => d.installed).length;
  const capabilityLabels: Array<[boolean | undefined, string]> = activeDetected
    ? [
        [activeDetected.capabilities.supports_structured_stream, 'Structured output'],
        [activeDetected.capabilities.supports_resume, 'Resume sessions'],
        [activeDetected.capabilities.supports_model_selection, 'Choose model'],
        [activeDetected.capabilities.supports_permission_mode, 'Permission modes'],
        [activeDetected.capabilities.supports_interrupt, 'Interrupt'],
        [activeDetected.capabilities.supports_pty_interactive, 'Interactive PTY'],
      ]
    : [];

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Agents"
        subtitle="Locally installed coding agent CLIs detected on this machine."
        meta={`${installedCount} of ${agentProfiles.length} installed`}
      >
        <Button
          size="sm"
          variant="secondary"
          disabled={detectingAgents}
          onClick={() => void refreshAgents()}
        >
          <RefreshCw className={cn('w-3.5 h-3.5', detectingAgents && 'animate-spin')} aria-hidden="true" />
          {detectingAgents ? 'Detecting…' : 'Re-detect'}
        </Button>
        <Button size="sm" variant="primary" onClick={openCreateModal}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add agent
        </Button>
      </PageHeader>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-auto overscroll-contain p-6 nx-ambient-canvas">
          <div className="nx-surface rounded-[12px] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11.5px] text-[#8E8E9C] border-b border-white/[0.08] bg-[#101015]">
                  <th className="py-2.5 pl-4 pr-4 font-medium">Agent</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium">Executable</th>
                  <th className="py-2.5 pr-4 font-medium">Activity</th>
                  <th className="py-2.5 pr-3 font-medium" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {agentProfiles.map((profile) => {
                  const det = detectedMap.get(profile.id);
                  const sess = latestSessionForProfile(profile.id);
                  const selected = profile.id === activeProfileId;
                  return (
                    <tr
                      key={profile.id}
                      onClick={() => setSelectedProfileId(profile.id)}
                      aria-selected={selected}
                      className={cn(
                        'group cursor-pointer transition-colors',
                        selected ? 'bg-white/[0.065]' : 'hover:bg-white/[0.035]',
                      )}
                    >
                      <td className="py-3 pl-4 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-[7px] bg-[#16161E] border border-white/[0.1] flex items-center justify-center shrink-0">
                            <AgentProviderIcon provider={profile.provider} className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div
                              className={cn(
                                'text-[13px] truncate',
                                selected ? 'text-[#FFFFFF] font-medium' : 'text-[#ECECF2]',
                              )}
                            >
                              {profile.display_name}
                            </div>
                            {(profile.is_custom ||
                              PROVIDER_LABELS[profile.provider] !== profile.display_name) && (
                              <div className="text-[11.5px] text-[#7F7F8E] mt-0.5 truncate">
                                {PROVIDER_LABELS[profile.provider] ?? profile.provider}
                                {profile.is_custom && ' · custom'}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 text-[12px]">
                          <StatusDot kind={det?.installed ? 'done' : 'idle'} />
                          <span className={det?.installed ? 'text-[#E4E4EC]' : 'text-[#8E8E9C]'}>
                            {det?.installed ? 'Installed' : 'Not installed'}
                          </span>
                          {det?.version && (
                            <span className="font-mono text-[11px] text-[#7F7F8E]">
                              {det.version}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 pr-4 max-w-0 w-[34%]">
                        <div
                          className="font-mono text-[11.5px] text-[#8E8E9C] truncate"
                          title={det?.executable_path ?? profile.executable_override ?? undefined}
                        >
                          {det?.executable_path ?? profile.executable_override ?? '—'}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        {sess ? (
                          <SessionStateBadge state={sess.runtime_state} />
                        ) : (
                          <span className="text-[12px] text-[#7F7F8E]">Idle</span>
                        )}
                      </td>
                      <td className="py-3 pr-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {det?.installed && (activeWorkspaceId ?? workspaces[0]?.id) && (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => {
                                const targetWsId = activeWorkspaceId ?? workspaces[0]?.id;
                                if (!targetWsId) return;
                                setActiveNav('workbench');
                                void launchAgentInWorkbench({
                                  workspaceId: targetWsId,
                                  worktreeId: activeWorktreeId,
                                  profileId: profile.id,
                                });
                              }}
                            >
                              <Play className="w-3 h-3 fill-current" />
                              Launch
                            </Button>
                          )}
                          <Button size="xs" variant="ghost" onClick={() => openEditModal(profile.id)}>
                            Edit
                          </Button>
                          {profile.is_custom && (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteProfile(profile)}
                              className="w-6.5 h-6.5 flex items-center justify-center rounded-[6px] text-[#8E8E9C] hover:text-[#FCA5A5] hover:bg-white/[0.07] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                              title="Delete agent"
                              aria-label={`Delete ${profile.display_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {activeProfile && (
          <aside className="w-[360px] border-l border-white/[0.08] bg-[#101015] overflow-y-auto overscroll-contain p-4 space-y-3 shrink-0">
            <div className="nx-surface rounded-[12px] p-4">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[8px] bg-[#16161E] border border-white/[0.12] flex items-center justify-center shrink-0">
                  <AgentProviderIcon provider={activeProfile.provider} className="w-4.5 h-4.5" />
                </span>
                <h2 className="text-[15.5px] font-semibold tracking-[-0.02em] text-[#F4F4F6] truncate">
                  {activeProfile.display_name}
                </h2>
              </div>
              <p className="text-[12px] text-[#9A9AA8] mt-0.5">
                {[
                  PROVIDER_LABELS[activeProfile.provider] !== activeProfile.display_name
                    ? (PROVIDER_LABELS[activeProfile.provider] ?? activeProfile.provider)
                    : null,
                  activeDetected?.installed
                    ? activeDetected.version
                      ? `Version ${activeDetected.version}`
                      : 'Installed'
                    : 'Not installed',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="font-mono text-[11px] text-[#8E8E9C] mt-2.5 break-all bg-[#0A0A0D] border border-white/[0.08] rounded-[7px] px-2.5 py-1.5">
                {activeDetected?.executable_path ?? 'Not found on this machine'}
              </p>
              {activeDetected?.detection_error && (
                <p className="text-[12px] text-[#FCA5A5] mt-2">{activeDetected.detection_error}</p>
              )}
            </div>

            {capabilityLabels.length > 0 && (
              <section className="nx-surface rounded-[12px] p-4">
                <h3 className="text-[12px] font-medium text-[#8E8E9C] mb-2.5">Capabilities</h3>
                <ul className="grid grid-cols-2 gap-y-2 gap-x-3">
                  {capabilityLabels.map(([on, label]) => (
                    <li
                      key={label}
                      className={cn(
                        'flex items-center gap-1.5 text-[12px]',
                        on ? 'text-[#E4E4EC]' : 'text-[#7F7F8E] line-through decoration-[#4C4C59]',
                      )}
                    >
                      <Check
                        className={cn('w-3.5 h-3.5 shrink-0', on ? 'text-[#BBBBBB]' : 'opacity-0')}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="nx-surface rounded-[11px] p-4">
              <h3 className="text-[11.5px] font-medium text-[#8A8A8A] mb-2.5">Latest session</h3>
              {activeSession ? (
                <dl className="space-y-2 text-[12px]">
                  {(
                    [
                      ['State', <SessionStateBadge key="s" state={activeSession.runtime_state} />],
                      [
                        'Task',
                        activeSession.task_id
                          ? (taskMap.get(activeSession.task_id)?.title ??
                            activeSession.task_id.slice(0, 10))
                          : '—',
                      ],
                      [
                        'Workspace',
                        wsMap.get(activeSession.workspace_id)?.name ?? activeSession.workspace_id,
                      ],
                      [
                        'Worktree',
                        activeSession.worktree_id
                          ? (wtMap.get(activeSession.worktree_id)?.branch_name ?? 'attached')
                          : '—',
                      ],
                      ['Started', formatRelativeTime(activeSession.started_at)],
                    ] as Array<[string, React.ReactNode]>
                  ).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-4">
                      <dt className="text-[#8A8A8A] shrink-0">{k}</dt>
                      <dd className="text-[#E5E5E5] truncate text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-[12px] text-[#808080]">Hasn’t run yet.</p>
              )}
            </section>

            <section className="nx-surface rounded-[11px] p-4">
              <h3 className="text-[11.5px] font-medium text-[#8A8A8A] mb-2.5">Recent events</h3>
              {activeEvents.length === 0 ? (
                <p className="text-[12px] text-[#808080]">Nothing yet.</p>
              ) : (
                <ol className="space-y-2.5">
                  {activeEvents
                    .slice(-8)
                    .reverse()
                    .map((ev) => (
                      <li key={ev.event_id} className="grid grid-cols-[10px_1fr] gap-x-2.5">
                        <span className="pt-[6px]">
                          <span className="block w-1.5 h-1.5 rounded-full bg-white/35" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12px] text-[#E5E5E5] truncate">{ev.message}</div>
                          <div className="text-[11px] text-[#808080]">
                            {ev.kind.replace(/_/g, ' ')} · {formatRelativeTime(ev.timestamp)}
                          </div>
                        </div>
                      </li>
                    ))}
                </ol>
              )}
            </section>
          </aside>
        )}
      </div>

      {/* Register / Configure Agent Modal */}
      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editId ? 'Edit agent' : 'Add agent'}
        description="Point NEXUS at a CLI. In arguments, {{prompt}}, {{worktree}} and {{model}} are replaced per argument, never through a shell."
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Name</FieldLabel>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Aider"
              />
            </div>
            <div>
              <FieldLabel>Adapter</FieldLabel>
              <NexusSelect
                value={provider}
                onValueChange={(v) => setProvider(v as AgentProvider)}
                disabled={Boolean(editId)}
                options={[
                  { value: 'generic_cli', label: 'Generic CLI' },
                  { value: 'antigravity_cli', label: 'Antigravity CLI (agy)' },
                  { value: 'claude_code', label: 'Claude Code' },
                  { value: 'codex', label: 'OpenAI Codex' },
                  { value: 'gemini_cli', label: 'Gemini CLI' },
                  { value: 'opencode', label: 'OpenCode' },
                ]}
              />
            </div>
          </div>
          <div>
            <FieldLabel hint="Optional">Executable</FieldLabel>
            <Input
              value={exeOverride}
              onChange={(e) => setExeOverride(e.target.value)}
              placeholder="Found on PATH when empty"
              className="font-mono"
            />
          </div>
          <div>
            <FieldLabel hint="Optional">Default model</FieldLabel>
            <Input
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              placeholder="sonnet"
            />
          </div>
          <div>
            <FieldLabel hint="One per line">Arguments</FieldLabel>
            <Textarea
              rows={3}
              value={argsLine}
              onChange={(e) => setArgsLine(e.target.value)}
              placeholder={'--yes\n{{prompt}}'}
              className="font-mono text-[12px]"
            />
          </div>
          <div>
            <FieldLabel hint="Comma-separated">Environment variables passed through</FieldLabel>
            <Input
              value={envLine}
              onChange={(e) => setEnvLine(e.target.value)}
              placeholder="ANTHROPIC_API_KEY, OPENAI_API_KEY"
              className="font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!displayName.trim()}
              onClick={() => void handleSave()}
            >
              Save
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={pendingDeleteProfile !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteProfile(null);
        }}
        title="Delete custom agent"
        description="Remove this custom agent profile from NEXUS?"
        detail={pendingDeleteProfile?.display_name}
        confirmLabel="Delete agent"
        danger
        onConfirm={async () => {
          if (!pendingDeleteProfile) return;
          await deleteAgentProfile(pendingDeleteProfile.id);
          setPendingDeleteProfile(null);
        }}
      />
    </div>
  );
}
