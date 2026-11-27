import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileDiff,
  GitBranch,
  Link2,
  Play,
  RotateCcw,
  Save,
  Send,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';

import {
  Badge,
  Button,
  FieldLabel,
  Input,
  NexusSelect,
  NumberStepper,
  SegmentedTabs,
  SessionStateBadge,
  TaskStateBadge,
  Textarea,
} from '@/design-system/primitives';
import { formatDurationMs } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import type { TaskApprovalMode, TaskExecutionMode, TaskPriority } from '@/types/nexus';

export function TaskInspector() {
  const {
    missionDetail,
    selectedTaskId,
    selectTask,
    agentProfiles,
    detectedAgents,
    sessions,
    worktrees,
    events,
    liveStreamBySession,
    updateTask,
    deleteTask,
    retryTask,
    cancelTask,
    pauseTask,
    resumeTask,
    addDependency,
    removeDependency,
    openTerminal,
    openWorktreeDiff,
    terminateSession,
    resumeSession,
    workspaces,
    activeWorkspaceId,
  } = useNexusStore();

  const [tab, setTab] = useState<'config' | 'session'>('config');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [executionMode, setExecutionMode] = useState<TaskExecutionMode>('write_isolated');
  const [agentProfileId, setAgentProfileId] = useState<string>('');
  const [modelOverride, setModelOverride] = useState('');
  const [maxRetries, setMaxRetries] = useState(1);
  const [retryBackoffSecs, setRetryBackoffSecs] = useState(5);
  const [timeoutSecs, setTimeoutSecs] = useState('');
  const [approvalMode, setApprovalMode] = useState<TaskApprovalMode>('inherit');
  const [newUpstreamId, setNewUpstreamId] = useState('');
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const task = useMemo(
    () => missionDetail?.tasks.find((t) => t.id === selectedTaskId) ?? null,
    [missionDetail, selectedTaskId],
  );

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description);
    setPrompt(task.prompt);
    setPriority(task.priority);
    setExecutionMode(task.execution_mode);
    setAgentProfileId(task.agent_profile_id ?? '');
    setModelOverride(task.model_override ?? '');
    setMaxRetries(task.max_retries);
    setRetryBackoffSecs(task.retry_backoff_secs);
    setTimeoutSecs(task.timeout_secs ? String(task.timeout_secs) : '');
    setApprovalMode(task.approval_mode);
  }, [task]);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;

  if (!missionDetail || !task) {
    return null;
  }

  const session = sessions.find((s) => s.id === task.current_session_id) ?? null;
  const worktree = worktrees.find((w) => w.id === task.current_worktree_id) ?? null;
  const detectedMap = new Map(detectedAgents.map((d) => [d.profile_id, d]));
  const selectedDetected = agentProfileId ? detectedMap.get(agentProfileId) : undefined;

  const upstreamDeps = missionDetail.dependencies.filter((d) => d.downstream_task_id === task.id);
  const candidateUpstreams = missionDetail.tasks.filter(
    (other) =>
      other.id !== task.id && !upstreamDeps.some((d) => d.upstream_task_id === other.id),
  );

  const taskEvents = events.filter(
    (ev) => ev.task_id === task.id || (session && ev.session_id === session.id),
  );
  const liveDelta = session ? liveStreamBySession[session.id] ?? '' : '';
  const isRunning = task.state === 'running';

  const agentOptions = [
    { value: '', label: 'Unassigned' },
    ...agentProfiles.map((p) => {
      const det = detectedMap.get(p.id);
      return {
        value: p.id,
        label: p.display_name,
        hint: det ? (det.installed ? 'installed' : 'missing') : undefined,
      };
    }),
  ];

  const handleSave = async () => {
    setSaving(true);
    await updateTask(task.id, {
      title,
      description,
      prompt,
      priority,
      execution_mode: executionMode,
      agent_profile_id: agentProfileId || null,
      model_override: modelOverride.trim() || null,
      max_retries: Number(maxRetries) || 0,
      retry_backoff_secs: Number(retryBackoffSecs) || 5,
      timeout_secs: timeoutSecs.trim() ? Number(timeoutSecs) : null,
      approval_mode: approvalMode,
    });
    setSaving(false);
  };

  return (
    <div className="h-full flex flex-col bg-[#0A0A0A]">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.065] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[#808080]">#{task.id.slice(0, 8)}</span>
              <TaskStateBadge state={task.state} />
            </div>
            <div className="text-[14px] font-semibold tracking-[-0.02em] text-[#FAFAFA] truncate mt-1">
              {task.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => selectTask(null)}
            className="p-1 text-[#808080] hover:text-white rounded-[6px] hover:bg-white/[0.07] cursor-pointer transition-colors"
            aria-label="Close inspector"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <SegmentedTabs<'config' | 'session'>
          value={tab}
          onChange={setTab}
          className="w-full grid grid-cols-2"
          items={[
            { value: 'config', label: 'Configure' },
            { value: 'session', label: 'Activity', count: taskEvents.length },
          ]}
        />
      </div>

      {/* Quick Action Bar */}
      {(task.state === 'failed' ||
        task.state === 'cancelled' ||
        task.state === 'running' ||
        task.state === 'waiting_approval' ||
        task.state === 'pending' ||
        task.state === 'ready' ||
        (worktree && worktree.status !== 'cleaned')) && (
        <div className="px-4 py-2 border-b border-white/[0.06] bg-[#0D0D0D] flex items-center flex-wrap gap-1.5 shrink-0">
          {(task.state === 'failed' || task.state === 'cancelled') && (
            <Button size="xs" variant="primary" onClick={() => void retryTask(task.id)}>
              <RotateCcw className="w-3 h-3" />
              Retry
            </Button>
          )}
          {(task.state === 'running' || task.state === 'waiting_approval') && (
            <Button size="xs" variant="danger" onClick={() => void cancelTask(task.id)}>
              <Square className="w-3 h-3" />
              Cancel
            </Button>
          )}
          {(task.state === 'pending' || task.state === 'ready') && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() => void (task.paused ? resumeTask(task.id) : pauseTask(task.id))}
            >
              <Play className="w-3 h-3" />
              {task.paused ? 'Resume' : 'Pause'}
            </Button>
          )}
          {worktree && worktree.status !== 'cleaned' && (
            <>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => void openWorktreeDiff(worktree.id, true)}
              >
                <FileDiff className="w-3 h-3" />
                Diff ({worktree.changed_files_count})
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() =>
                  void openTerminal({
                    cwd: worktree.path,
                    title: `wt:${task.title.slice(0, 14)}`,
                    workspaceId: activeWorkspace?.id ?? null,
                    taskId: task.id,
                    worktreeId: worktree.id,
                  })
                }
              >
                <Terminal className="w-3 h-3" />
                Shell
              </Button>
            </>
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {tab === 'config' ? (
          <>
            {task.last_error && (
              <div className="p-3 rounded-[9px] bg-[#1B0C0E] border border-[#451A20] text-[12px] text-[#FCA5A5]">
                <div className="font-semibold text-[#F87171] text-[11px] uppercase tracking-wider mb-0.5">
                  Last error
                </div>
                {task.last_error}
              </div>
            )}

            <div className="p-3.5 rounded-[10px] nx-surface space-y-3">
              <div>
                <FieldLabel>Title</FieldLabel>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} disabled={isRunning} />
              </div>

              <div>
                <FieldLabel>Summary</FieldLabel>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional summary shown on canvas node"
                  disabled={isRunning}
                />
              </div>

              <div>
                <FieldLabel hint="Delivered to agent">Prompt / instruction</FieldLabel>
                <Textarea
                  rows={5}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the engineering task, files, and checks…"
                  className="font-mono text-[12px]"
                  disabled={isRunning}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-[10px] nx-surface space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <FieldLabel>Agent</FieldLabel>
                  <NexusSelect
                    value={agentProfileId}
                    onValueChange={setAgentProfileId}
                    options={agentOptions}
                    disabled={isRunning}
                  />
                </div>
                <div>
                  <FieldLabel>Model</FieldLabel>
                  <Input
                    value={modelOverride}
                    onChange={(e) => setModelOverride(e.target.value)}
                    placeholder={selectedDetected?.default_model ?? 'default'}
                    list="nexus-model-suggestions"
                    disabled={isRunning}
                  />
                  <datalist id="nexus-model-suggestions">
                    {(selectedDetected?.available_models ?? []).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <FieldLabel>Priority</FieldLabel>
                  <NexusSelect
                    value={priority}
                    onValueChange={(v) => setPriority(v as TaskPriority)}
                    disabled={isRunning}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'normal', label: 'Normal' },
                      { value: 'high', label: 'High' },
                      { value: 'critical', label: 'Critical' },
                    ]}
                  />
                </div>
                <div>
                  <FieldLabel>Isolation</FieldLabel>
                  <NexusSelect
                    value={executionMode}
                    onValueChange={(v) => setExecutionMode(v as TaskExecutionMode)}
                    disabled={isRunning}
                    options={[
                      { value: 'write_isolated', label: 'Isolated worktree' },
                      { value: 'read_only', label: 'Read-only' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldLabel>Retries</FieldLabel>
                  <NumberStepper value={maxRetries} min={0} max={10} onChange={setMaxRetries} />
                </div>
                <div>
                  <FieldLabel>Backoff (s)</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={300}
                    value={retryBackoffSecs}
                    onChange={(e) => setRetryBackoffSecs(Number(e.target.value))}
                    disabled={isRunning}
                    className="font-mono"
                  />
                </div>
                <div>
                  <FieldLabel>Timeout (s)</FieldLabel>
                  <Input
                    type="number"
                    min={10}
                    placeholder="none"
                    value={timeoutSecs}
                    onChange={(e) => setTimeoutSecs(e.target.value)}
                    disabled={isRunning}
                    className="font-mono"
                  />
                </div>
              </div>

              <div>
                <FieldLabel>Approval gate</FieldLabel>
                <NexusSelect
                  value={approvalMode}
                  onValueChange={(v) => setApprovalMode(v as TaskApprovalMode)}
                  disabled={isRunning}
                  options={[
                    { value: 'inherit', label: 'Inherit mission policy' },
                    { value: 'always_ask', label: 'Always require approval' },
                    { value: 'auto_in_worktree', label: 'Auto-allow in worktree' },
                  ]}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-[10px] nx-surface space-y-2.5">
              <FieldLabel hint="Must succeed first">Dependencies</FieldLabel>
              {upstreamDeps.length === 0 ? (
                <div className="text-[12px] text-[#808080]">No upstream dependencies.</div>
              ) : (
                <div className="space-y-1.5">
                  {upstreamDeps.map((dep) => {
                    const upTask = missionDetail.tasks.find((t) => t.id === dep.upstream_task_id);
                    return (
                      <div
                        key={dep.id}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-[#070707] border border-white/[0.07] text-[12px]"
                      >
                        <span className="truncate flex items-center gap-2 text-[#E5E5E5]">
                          <Link2 className="w-3 h-3 text-[#8A8A8A] shrink-0" />
                          {upTask?.title ?? dep.upstream_task_id}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeDependency(dep.id)}
                          className="text-[#808080] hover:text-[#F87171] cursor-pointer"
                          title="Remove dependency"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {candidateUpstreams.length > 0 && (
                <div className="flex items-center gap-1.5 pt-1">
                  <div className="flex-1">
                    <NexusSelect
                      value={newUpstreamId}
                      onValueChange={setNewUpstreamId}
                      options={[
                        { value: '', label: 'Link upstream task…' },
                        ...candidateUpstreams.map((c) => ({ value: c.id, label: c.title })),
                      ]}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!newUpstreamId}
                    onClick={() => {
                      if (!newUpstreamId) return;
                      void addDependency(newUpstreamId, task.id);
                      setNewUpstreamId('');
                    }}
                  >
                    Link
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                size="sm"
                variant="danger"
                disabled={isRunning}
                onClick={() => void deleteTask(task.id)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={isRunning || saving}
                onClick={() => void handleSave()}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {session ? (
              <div className="p-3.5 rounded-[10px] nx-surface space-y-2.5 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[#FAFAFA] font-medium">{session.provider}</span>
                  <SessionStateBadge state={session.runtime_state} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-[#8C8C8C] tabular-nums">
                  <div>PID: {session.pid ?? '—'}</div>
                  <div>Exit: {session.exit_code ?? '—'}</div>
                  <div>Time: {formatDurationMs(session.metrics.duration_ms)}</div>
                  <div>Tools: {session.metrics.tool_calls}</div>
                  {session.metrics.input_tokens > 0 && (
                    <div>
                      Tokens: {session.metrics.input_tokens}/{session.metrics.output_tokens}
                    </div>
                  )}
                  {session.metrics.cost_usd > 0 && (
                    <div>Cost: ${session.metrics.cost_usd.toFixed(4)}</div>
                  )}
                </div>
                {worktree && (
                  <div className="pt-2 border-t border-white/[0.07] flex items-center gap-1.5 text-[11px] font-mono text-[#A3A3A3] truncate">
                    <GitBranch className="w-3 h-3 text-[#8A8A8A] shrink-0" />
                    <span className="truncate">{worktree.branch_name}</span>
                  </div>
                )}
                {session.runtime_state === 'running' && (
                  <Button
                    size="xs"
                    variant="danger"
                    onClick={() => void terminateSession(session.id)}
                  >
                    <Square className="w-3 h-3" />
                    Terminate
                  </Button>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-[10px] nx-surface text-[12px] text-[#808080] text-center">
                No agent session has run for this task yet.
              </div>
            )}

            {liveDelta && (
              <div className="p-3 rounded-[9px] bg-[#060606] border border-white/[0.14] font-mono text-[11.5px] text-[#FAFAFA] whitespace-pre-wrap max-h-44 overflow-y-auto">
                {liveDelta}
              </div>
            )}

            <div className="space-y-1.5">
              <FieldLabel>Structured events</FieldLabel>
              {taskEvents.length === 0 ? (
                <div className="text-[12px] text-[#808080]">No events yet.</div>
              ) : (
                <div className="space-y-1.5">
                  {taskEvents.slice(-60).map((ev) => {
                    const hasPayload = Object.keys(ev.payload).length > 0;
                    const expanded = Boolean(expandedEvents[ev.event_id]);
                    return (
                      <div
                        key={ev.event_id}
                        className="p-2.5 rounded-[8px] bg-[#060606] border border-white/[0.07] text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5">
                            {hasPayload && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedEvents((prev) => ({
                                    ...prev,
                                    [ev.event_id]: !prev[ev.event_id],
                                  }))
                                }
                                className="text-[#808080] hover:text-white cursor-pointer"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3 h-3" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                              </button>
                            )}
                            <Badge
                              tone={
                                ev.kind === 'error' || ev.kind === 'stderr'
                                  ? 'rose'
                                  : ev.kind === 'result'
                                    ? 'cyan'
                                    : 'neutral'
                              }
                            >
                              {ev.kind}
                            </Badge>
                          </div>
                          <span className="font-mono text-[11px] text-[#808080] tabular-nums">
                            {new Date(ev.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="text-[#E5E5E5] whitespace-pre-wrap break-words font-mono text-[11px]">
                          {ev.message}
                        </div>
                        {expanded && (
                          <pre className="mt-1.5 p-2 rounded-[6px] bg-[#000000] border border-white/[0.06] text-[11px] text-[#888888] overflow-x-auto max-h-40">
                            {JSON.stringify(ev.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {session?.external_session_id && session.runtime_state !== 'running' && (
              <div className="pt-3 border-t border-white/[0.07] space-y-1.5">
                <FieldLabel hint="Continues native thread">Resume session</FieldLabel>
                <div className="flex gap-1.5">
                  <Input
                    value={followUpPrompt}
                    onChange={(e) => setFollowUpPrompt(e.target.value)}
                    placeholder="Send follow-up instruction…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && followUpPrompt.trim()) {
                        void resumeSession(session.id, followUpPrompt.trim());
                        setFollowUpPrompt('');
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!followUpPrompt.trim()}
                    onClick={() => {
                      void resumeSession(session.id, followUpPrompt.trim());
                      setFollowUpPrompt('');
                    }}
                  >
                    <Send className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
