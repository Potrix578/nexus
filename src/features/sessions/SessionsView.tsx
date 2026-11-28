import { useEffect, useMemo, useState } from 'react';
import { Activity, Check, Copy, RefreshCw, Search, Send, Square } from 'lucide-react';

import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  SessionStateBadge,
  StatusDot,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { AgentProviderIcon } from '@/design-system/icons';
import { formatDurationMs, formatRelativeTime } from '@/design-system/format';
import { nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { ExecutionEventRecord, SessionRuntimeState } from '@/types/nexus';
import { useSessionLabels } from '@/features/sessions/useSessionLabels';

const DOT_BY_STATE: Record<SessionRuntimeState, React.ComponentProps<typeof StatusDot>['kind']> = {
  starting: 'ready',
  running: 'live',
  waiting_approval: 'held',
  idle: 'idle',
  completed: 'done',
  failed: 'error',
  cancelled: 'idle',
  interrupted: 'held',
};

export function SessionsView() {
  const {
    sessions,
    selectedSessionId,
    selectSession,
    refreshSessions,
    terminateSession,
    resumeSession,
    liveStreamBySession,
  } = useNexusStore();

  const labelFor = useSessionLabels();
  const [sessionEvents, setSessionEvents] = useState<ExecutionEventRecord[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);
  const [stateFilter, setStateFilter] = useState<'all' | 'running' | 'completed' | 'failed'>('all');
  const [eventQuery, setEventQuery] = useState('');

  const filteredSessions = useMemo(() => {
    if (stateFilter === 'all') return sessions;
    return sessions.filter((s) => {
      if (stateFilter === 'running') {
        return s.runtime_state === 'running' || s.runtime_state === 'starting' || s.runtime_state === 'waiting_approval';
      }
      if (stateFilter === 'failed') {
        return s.runtime_state === 'failed' || s.runtime_state === 'interrupted';
      }
      return s.runtime_state === 'completed';
    });
  }, [sessions, stateFilter]);

  const activeSession =
    filteredSessions.find((s) => s.id === selectedSessionId) ?? filteredSessions[0] ?? null;

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    if (!q) return sessionEvents;
    return sessionEvents.filter(
      (ev) => ev.message.toLowerCase().includes(q) || ev.kind.toLowerCase().includes(q),
    );
  }, [sessionEvents, eventQuery]);

  useEffect(() => {
    if (!activeSession) {
      setSessionEvents([]);
      return;
    }
    void nexusApi
      .queryExecutionEvents({ sessionId: activeSession.id, limit: 200 })
      .then(setSessionEvents)
      .catch(() => {});
  }, [activeSession]);

  const activeLabel = activeSession ? labelFor(activeSession) : null;
  const metricsLine = activeSession
    ? [
        activeSession.pid ? `PID ${activeSession.pid}` : null,
        formatDurationMs(activeSession.metrics.duration_ms),
        `${activeSession.metrics.tool_calls} tool calls`,
        activeSession.metrics.cost_usd > 0 ? `$${activeSession.metrics.cost_usd.toFixed(2)}` : null,
        activeSession.exit_code !== null ? `exit ${activeSession.exit_code}` : null,
      ].filter(Boolean)
    : [];

  const handleCopyMarkdown = () => {
    if (!activeSession || !activeLabel) return;
    const lines = [
      `# NEXUS Session Report — ${activeLabel.task ?? activeLabel.agent}`,
      '',
      `- **Agent**: ${activeLabel.agent}${activeSession.model ? ` (${activeSession.model})` : ''}`,
      `- **State**: ${activeSession.runtime_state}`,
      `- **Metrics**: ${metricsLine.join(' · ') || 'n/a'}`,
      `- **Started**: ${activeSession.started_at}`,
      '',
    ];
    const stream = liveStreamBySession[activeSession.id];
    if (stream) {
      lines.push('## Output', '', '```', stream.trim(), '```', '');
    }
    if (sessionEvents.length > 0) {
      lines.push('## Events', '');
      for (const ev of sessionEvents) {
        lines.push(`- \`${ev.timestamp}\` **${ev.kind}**: ${ev.message}`);
      }
    }
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
    });
  };

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Sessions"
        subtitle="Every structured agent run, with its real-time events, metrics, and output."
        meta={sessions.length}
      >
        <Button size="sm" variant="secondary" onClick={() => void refreshSessions()}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </PageHeader>

      {sessions.length === 0 ? (
        <div className="flex-1 flex items-center justify-center nx-ambient-canvas">
          <EmptyState
            icon={<Activity className="w-5 h-5 text-[#F4F4F6]" aria-hidden="true" />}
            title="No sessions yet"
            description="Start a mission in DAG Studio and every real agent run shows up here."
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-72 border-r border-white/[0.08] bg-[#101015] flex flex-col shrink-0">
            <div className="p-2 border-b border-white/[0.08] flex items-center gap-1">
              {(['all', 'running', 'completed', 'failed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStateFilter(f)}
                  className={cn(
                    'flex-1 h-6.5 rounded-[6px] text-[11px] font-medium capitalize cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    stateFilter === f
                      ? 'bg-[#F4F4F6] text-[#060608]'
                      : 'text-[#8E8E9C] hover:text-white hover:bg-white/[0.06]',
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 space-y-1">
              {filteredSessions.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-[#7F7F8E]">
                  No {stateFilter} sessions.
                </div>
              ) : (
                filteredSessions.map((s) => {
                  const selected = s.id === activeSession?.id;
                  const label = labelFor(s);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => selectSession(s.id)}
                      className={cn(
                        'w-full text-left px-3 py-2.5 rounded-[8px] border cursor-pointer transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        selected
                          ? 'bg-[#191920] border-white/[0.16]'
                          : 'border-transparent hover:bg-white/[0.05]',
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusDot kind={DOT_BY_STATE[s.runtime_state]} />
                        <span
                          className={cn(
                            'text-[12.5px] truncate',
                            selected ? 'text-[#FFFFFF] font-medium' : 'text-[#E4E4EC]',
                          )}
                        >
                          {label.task ?? label.agent}
                        </span>
                      </div>
                      <div className="pl-3.5 mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#8E8E9C] min-w-0">
                        <AgentProviderIcon provider={s.provider} className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {label.agent} · {formatRelativeTime(s.started_at)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {activeSession && activeLabel && (
            <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0E0E12]">
              <div className="px-6 py-4 border-b border-white/[0.08] bg-[#101015] flex items-start justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AgentProviderIcon
                      provider={activeSession.provider}
                      className="w-4 h-4 shrink-0"
                    />
                    <h2 className="text-[15.5px] font-semibold tracking-[-0.02em] text-[#F4F4F6] truncate">
                      {activeLabel.task ?? activeLabel.agent}
                    </h2>
                    <SessionStateBadge state={activeSession.runtime_state} />
                  </div>
                  <div className="mt-1 text-[12px] text-[#8E8E9C] tabular-nums truncate">
                    {[activeLabel.agent, activeSession.model, ...metricsLine]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative hidden md:block">
                    <Search
                      className="w-3.5 h-3.5 text-[#7F7F8E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      value={eventQuery}
                      onChange={(e) => setEventQuery(e.target.value)}
                      aria-label="Filter session events"
                      placeholder="Filter events…"
                      spellCheck={false}
                      autoComplete="off"
                      className="h-8 w-44 pl-8 pr-2.5 rounded-[7px] bg-[#0A0A0D] border border-white/[0.11] text-[12px] text-[#F4F4F6] placeholder:text-[#747484] focus:outline-none focus:border-white/55"
                    />
                  </div>
                  <Button size="sm" variant="secondary" onClick={handleCopyMarkdown}>
                    {copiedReport ? (
                      <Check className="w-3.5 h-3.5 text-[#BBBBBB]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiedReport ? 'Copied MD' : 'Export MD'}
                  </Button>
                  {activeSession.runtime_state === 'running' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void terminateSession(activeSession.id)}
                    >
                      <Square className="w-3.5 h-3.5" aria-hidden="true" />
                      Terminate
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
                {liveStreamBySession[activeSession.id] && (
                  <div className="nx-surface rounded-[12px] p-4">
                    <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#E4E4EC] mb-2.5">
                      <StatusDot kind="live" />
                      Live output
                    </div>
                    <pre className="p-3 rounded-[8px] bg-[#0A0A0D] border border-white/[0.08] font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words text-[#ECECF2]">
                      {liveStreamBySession[activeSession.id]}
                    </pre>
                  </div>
                )}

                {filteredEvents.length === 0 ? (
                  <p className="py-8 text-[13px] text-[#8E8E9C]">
                    {eventQuery.trim() ? 'No events match your filter.' : 'No events recorded yet.'}
                  </p>
                ) : (
                  <ol className="divide-y divide-white/[0.055]">
                    {filteredEvents.map((ev) => {
                      const isError = ev.kind === 'error' || ev.kind.endsWith('_failed');
                      const isTool = ev.kind === 'tool_use';
                      return (
                        <li
                          key={ev.event_id}
                          className="grid grid-cols-[64px_12px_1fr] gap-x-3 py-2.5"
                        >
                          <span className="font-mono text-[11px] text-[#7F7F8E] tabular-nums leading-5">
                            {new Date(ev.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                              hour12: false,
                            })}
                          </span>
                          <span className="flex justify-center pt-[7px]">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'w-1.5 h-1.5 rounded-full',
                                isError
                                  ? 'bg-[#F87171]'
                                  : isTool
                                    ? 'bg-[#B1B1B1]'
                                    : 'bg-white/35',
                              )}
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono leading-5 text-[#8E8E9C]">
                              {ev.kind.replace(/_/g, ' ')}
                            </div>
                            <div
                              className={cn(
                                'whitespace-pre-wrap break-words',
                                isTool ? 'font-mono text-[12px]' : 'text-[12.5px]',
                                isError ? 'text-[#FCA5A5]' : 'text-[#E4E4EC]',
                              )}
                            >
                              {ev.message}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {activeSession.external_session_id && activeSession.runtime_state !== 'running' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!followUp.trim()) return;
                    void resumeSession(activeSession.id, followUp.trim());
                    setFollowUp('');
                  }}
                  className="px-6 py-3 border-t border-white/[0.085] bg-[#0E0E12] flex items-center gap-2 shrink-0"
                >
                  <Input
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    placeholder="Send a follow-up to resume this session (Enter)…"
                  />
                  <Button type="submit" variant="primary" disabled={!followUp.trim()}>
                    <Send className="w-3.5 h-3.5" />
                    Resume
                  </Button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
