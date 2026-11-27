import { ArrowRight, ArrowUpRight, Plus } from 'lucide-react';

import {
  Badge,
  Button,
  MissionStatusBadge,
  SessionStateBadge,
  SpotlightCard,
} from '@/design-system/primitives';
import { formatRelativeTime } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import { useSessionLabels } from '@/features/sessions/useSessionLabels';

function Stat({
  label,
  value,
  suffix,
  onClick,
}: {
  label: string;
  value: number;
  suffix?: string;
  onClick: () => void;
}) {
  return (
    <SpotlightCard as="button" onClick={onClick} className="group rounded-[12px] px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-[#8E8E9C] group-hover:text-[#D4D4DC] transition-colors">
          {label}
        </span>
        <ArrowUpRight
          className="w-3.5 h-3.5 text-[#7F7F8E] opacity-65 group-hover:opacity-100 group-hover:text-[#FFFFFF] transition-[opacity,color,transform] duration-150"
          aria-hidden="true"
        />
      </div>
      <div className="mt-2.5 text-[28px] leading-none font-semibold tracking-[-0.03em] text-[#F4F4F6] tabular-nums">
        {value}
        {suffix && <span className="text-[14px] text-[#7F7F8E] font-normal">{suffix}</span>}
      </div>
    </SpotlightCard>
  );
}

function SectionHeader({
  title,
  count,
  action,
  onAction,
}: {
  title: string;
  count?: number;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
      <div className="flex items-center gap-2">
        <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">{title}</h2>
        {count !== undefined && (
          <span className="font-mono text-[11px] text-[#7F7F8E] tabular-nums">{count}</span>
        )}
      </div>
      <button
        type="button"
        onClick={onAction}
        className="flex items-center gap-1 text-[12px] text-[#8E8E9C] hover:text-[#FFFFFF] cursor-pointer transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
      >
        {action}
        <ArrowRight className="w-3 h-3" aria-hidden="true" />
      </button>
    </div>
  );
}

export function CommandCenterView() {
  const {
    workspaces,
    activeWorkspaceId,
    detectedAgents,
    missions,
    sessions,
    worktrees,
    approvals,
    setActiveNav,
    selectMission,
    addWorkspaceWithPicker,
    setBottomTab,
    selectSession,
  } = useNexusStore();

  const labelFor = useSessionLabels();
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const installedAgents = detectedAgents.filter((a) => a.installed);
  const activeWorktrees = worktrees.filter((w) => w.status !== 'cleaned');
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const activeSessions = sessions.filter((s) => s.runtime_state === 'running');

  return (
    <div className="h-full overflow-y-auto overscroll-contain nx-ambient-canvas">
      <div className="max-w-6xl mx-auto px-8 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#F4F4F6] leading-tight">
              Command Overview
            </h1>
            <p className="text-[13px] text-[#9A9AA8] mt-1 truncate">
              {activeWorkspace
                ? `Agents, parallel worktrees and DAG missions for ${activeWorkspace.name}.`
                : 'Add a local Git repository to start orchestrating coding agents.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="secondary" onClick={() => void addWorkspaceWithPicker()}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add repository
            </Button>
            <button
              type="button"
              onClick={() => setActiveNav('orchestration')}
              className="nx-btn-hero h-8 px-3.5 rounded-[7px] inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer"
            >
              New mission
            </button>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Stat
            label="Workspaces"
            value={workspaces.length}
            onClick={() => setActiveNav('workspaces')}
          />
          <Stat
            label="Agents installed"
            value={installedAgents.length}
            suffix={` / ${detectedAgents.length}`}
            onClick={() => setActiveNav('agents')}
          />
          <Stat
            label="Running sessions"
            value={activeSessions.length}
            onClick={() => setActiveNav('sessions')}
          />
          <Stat
            label="Active worktrees"
            value={activeWorktrees.length}
            onClick={() => setActiveNav('git_worktrees')}
          />
          <Stat
            label="Awaiting approval"
            value={pendingApprovals.length}
            onClick={() => setBottomTab('approvals')}
          />
        </div>

        <div className="mt-7 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="nx-surface rounded-[12px] overflow-hidden">
            <SectionHeader
              title="Missions"
              count={missions.length}
              action="Open studio"
              onAction={() => setActiveNav('orchestration')}
            />
            {missions.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-[12.5px] text-[#8A8A8A]">
                  No missions yet for this workspace.
                </p>
              </div>
            ) : (
              <div className="p-2 space-y-0.5">
                {missions.slice(0, 8).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveNav('orchestration');
                      void selectMission(m.id);
                    }}
                    className="w-full px-3 py-2.5 rounded-[8px] flex items-center justify-between gap-3 text-left cursor-pointer group hover:bg-white/[0.045] transition-colors focus-visible:outline-none focus-visible:bg-white/[0.06]"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#EDEDED] group-hover:text-[#FFFFFF] truncate">
                        {m.name}
                      </div>
                      <div className="text-[11.5px] text-[#8A8A8A] mt-0.5">
                        Up to {m.max_concurrency} parallel · {formatRelativeTime(m.updated_at)}
                      </div>
                    </div>
                    <MissionStatusBadge status={m.status} />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="nx-surface rounded-[12px] overflow-hidden">
            <SectionHeader
              title="Recent sessions"
              count={sessions.length}
              action="View all"
              onAction={() => setActiveNav('sessions')}
            />
            {sessions.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-[12.5px] text-[#8A8A8A]">No agent sessions have run yet.</p>
              </div>
            ) : (
              <div className="p-2 space-y-0.5">
                {sessions.slice(0, 8).map((s) => {
                  const label = labelFor(s);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        selectSession(s.id);
                        setActiveNav('sessions');
                      }}
                      className="w-full px-3 py-2.5 rounded-[8px] flex items-center justify-between gap-3 text-left cursor-pointer group hover:bg-white/[0.045] transition-colors focus-visible:outline-none focus-visible:bg-white/[0.06]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-medium text-[#EDEDED] group-hover:text-[#FFFFFF] truncate">
                            {label.task ?? label.agent}
                          </span>
                          {s.model && <Badge tone="neutral">{s.model}</Badge>}
                        </div>
                        <div className="text-[11.5px] text-[#8A8A8A] mt-0.5 truncate">
                          {label.task ? `${label.agent} · ` : ''}
                          {formatRelativeTime(s.started_at)}
                          {s.metrics.cost_usd > 0 && ` · $${s.metrics.cost_usd.toFixed(2)}`}
                        </div>
                      </div>
                      <SessionStateBadge state={s.runtime_state} />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
