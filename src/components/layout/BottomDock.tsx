import { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  Maximize2,
  Minimize2,
  Plus,
  Search,
} from 'lucide-react';

import { Badge, Button, SegmentedTabs, Tip } from '@/design-system/primitives';
import { formatRelativeTime } from '@/design-system/format';
import { cn } from '@/design-system/cn';
import { useNexusStore, type BottomPanelTab } from '@/stores/useNexusStore';
import { TerminalTabs } from '@/features/terminals/TerminalTabs';

const EVENT_CATEGORIES = ['all', 'mission', 'task', 'agent', 'session', 'git', 'security'] as const;

export function BottomDock() {
  const {
    bottomTab,
    setBottomTab,
    setBottomPanelOpen,
    bottomHeight,
    setBottomHeight,
    terminals,
    openTerminal,
    workspaces,
    activeWorkspaceId,
    events,
    approvals,
    resolveApproval,
  } = useNexusStore();

  const [eventFilter, setEventFilter] = useState<string>('all');
  const [eventQuery, setEventQuery] = useState('');

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals],
  );

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (eventFilter !== 'all' && ev.category !== eventFilter) return false;
      if (q && !ev.message.toLowerCase().includes(q) && !ev.kind.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [events, eventFilter, eventQuery]);

  const handleNewTerminal = () => {
    if (!activeWorkspace) return;
    void openTerminal({
      cwd: activeWorkspace.root_path,
      title: activeWorkspace.name,
      workspaceId: activeWorkspace.id,
    });
  };

  const isExpanded = bottomHeight >= 400;

  return (
    <div className="h-full flex flex-col bg-[#0A0A0D] border-t border-white/[0.09]">
      {/* Header */}
      <div className="h-10 px-3 flex items-center justify-between border-b border-white/[0.08] bg-[#101015] shrink-0">
        <SegmentedTabs<BottomPanelTab>
          value={bottomTab}
          onChange={setBottomTab}
          items={[
            { value: 'terminals', label: 'Terminals', count: terminals.length },
            { value: 'events', label: 'Events', count: events.length },
            { value: 'approvals', label: 'Approvals', count: pendingApprovals.length },
          ]}
        />

        <div className="flex items-center gap-2">
          {bottomTab === 'terminals' && (
            <Button
              size="xs"
              variant="secondary"
              onClick={handleNewTerminal}
              disabled={!activeWorkspace}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              New shell
            </Button>
          )}

          {bottomTab === 'events' && (
            <div className="flex items-center gap-2">
              <div className="hidden lg:flex items-center gap-0.5 bg-[#09090C] p-0.5 rounded-[7px] border border-white/[0.08]">
                {EVENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setEventFilter(cat)}
                    className={cn(
                      'px-2 py-0.5 rounded-[5px] text-[11px] font-medium capitalize cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                      eventFilter === cat
                        ? 'bg-[#F4F4F6] text-[#060608]'
                        : 'text-[#8E8E9C] hover:text-[#E4E4EA]',
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search
                  className="w-3 h-3 text-[#7F7F8E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  value={eventQuery}
                  onChange={(e) => setEventQuery(e.target.value)}
                  aria-label="Filter execution events"
                  placeholder="Filter…"
                  spellCheck={false}
                  autoComplete="off"
                  className="h-6.5 w-36 pl-7 pr-2.5 bg-[#09090C] border border-white/[0.1] rounded-full text-[11px] text-[#F4F4F6] placeholder:text-[#747484] focus:outline-none focus:border-white/55"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-0.5 pl-1 border-l border-white/[0.08]">
            <Tip label={isExpanded ? 'Restore height' : 'Expand dock'}>
              <button
                type="button"
                aria-label={isExpanded ? 'Restore dock height' : 'Expand dock height'}
                onClick={() => setBottomHeight(isExpanded ? 240 : 440)}
                className="w-6.5 h-6.5 flex items-center justify-center text-[#8E8E9C] hover:text-[#FFFFFF] rounded-[6px] hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                {isExpanded ? (
                  <Minimize2 className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            </Tip>
            <Tip label="Hide dock" shortcut="Ctrl+`">
              <button
                type="button"
                aria-label="Hide bottom dock"
                onClick={() => setBottomPanelOpen(false)}
                className="w-6.5 h-6.5 flex items-center justify-center text-[#8E8E9C] hover:text-[#FFFFFF] rounded-[6px] hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
              >
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </Tip>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden bg-[#09090C]">
        {bottomTab === 'terminals' && (
          <div className="h-full">
            {terminals.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[12px] text-[#8E8E9C] gap-3 bg-[#09090C]">
                <span>No active terminals.</span>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={handleNewTerminal}
                  disabled={!activeWorkspace}
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Open terminal
                </Button>
              </div>
            ) : (
              <TerminalTabs compact />
            )}
          </div>
        )}

        {bottomTab === 'events' && (
          <div className="h-full overflow-y-auto overscroll-contain font-mono text-[11.5px] divide-y divide-white/[0.05] bg-[#09090C]">
            {filteredEvents.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#7F7F8E] font-sans text-[12px]">
                No execution events yet.
              </div>
            ) : (
              [...filteredEvents].reverse().map((ev) => (
                <div
                  key={ev.event_id}
                  className="px-4 py-1.5 flex items-start gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <span className="text-[#7F7F8E] tabular-nums shrink-0 text-[11px] pt-[2px]">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                  <Badge
                    tone={
                      ev.level === 'error'
                        ? 'rose'
                        : ev.level === 'warn'
                          ? 'amber'
                          : ev.category === 'agent'
                            ? 'cyan'
                            : 'neutral'
                    }
                    className="shrink-0 capitalize text-[11px]"
                  >
                    {ev.category}
                  </Badge>
                  <span className="text-[#9494A3] shrink-0 text-[11px]">{ev.kind}</span>
                  <span className="text-[#E4E4EC] break-all flex-1">{ev.message}</span>
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'approvals' && (
          <div className="h-full overflow-y-auto overscroll-contain p-3.5 space-y-2 bg-[#09090C]">
            {approvals.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#7F7F8E] text-[12px]">
                No approval requests pending.
              </div>
            ) : (
              approvals.map((req) => (
                <div
                  key={req.id}
                  className={cn(
                    'flex items-center justify-between gap-3 px-4 py-3 rounded-[10px] border transition-colors',
                    req.status === 'pending'
                      ? 'nx-surface border-[#FBBF24]/30'
                      : 'bg-[#0E0E12] border-white/[0.06] opacity-60',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          req.status === 'pending'
                            ? 'amber'
                            : req.status === 'approved'
                              ? 'emerald'
                              : 'rose'
                        }
                      >
                        {req.status}
                      </Badge>
                      <span className="text-[12.5px] font-semibold text-[#F4F4F6] truncate">
                        {req.title}
                      </span>
                      <span className="text-[11px] text-[#7F7F8E] font-mono">
                        {formatRelativeTime(req.created_at)}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#9A9AA8] mt-0.5 truncate">{req.description}</p>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => void resolveApproval(req.id, 'once')}
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Approve once
                      </Button>
                      {req.mission_id && req.kind === 'task_execution' && (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => void resolveApproval(req.id, 'mission')}
                        >
                          <CheckCheck className="w-3 h-3" aria-hidden="true" />
                          Approve mission
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="danger"
                        onClick={() => void resolveApproval(req.id, 'denied')}
                      >
                        Deny
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
