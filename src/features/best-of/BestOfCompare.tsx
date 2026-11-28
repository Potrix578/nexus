import { FileDiff, GitMerge, Workflow } from 'lucide-react';

import { Button, TaskStateBadge } from '@/design-system/primitives';
import { AgentProviderIcon } from '@/design-system/icons';
import { formatDurationMs } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import { toast } from '@/stores/toastStore';
import { bestOfTitle } from '@/features/best-of/bestOf';

/**
 * Side-by-side results of a Best of N mission. Merging reuses Code Review (it already handles
 * protected-branch approvals); the other worktrees are kept until you remove them yourself.
 */
export function BestOfCompare({ onShowGraph }: { onShowGraph: () => void }) {
  const { missionDetail, sessions, worktrees, agentProfiles, openWorktreeDiff } = useNexusStore();
  if (!missionDetail) return null;

  const { mission, tasks } = missionDetail;
  const done = tasks.filter((t) => t.state === 'succeeded').length;
  const profileMap = new Map(agentProfiles.map((p) => [p.id, p]));

  const rows = tasks.map((task) => {
    const session = sessions
      .filter((s) => s.task_id === task.id)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
    const worktree = task.current_worktree_id
      ? worktrees.find((w) => w.id === task.current_worktree_id)
      : undefined;
    return { task, session, worktree };
  });

  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="max-w-6xl mx-auto px-6 pt-24 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12.5px] text-[#9A9AA8]">
              Best of {tasks.length} · {done} of {tasks.length} finished
            </p>
            <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-white truncate">
              {bestOfTitle(mission.name)}
            </h2>
            {mission.description && (
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-[#B4B4C2] line-clamp-3">
                {mission.description}
              </p>
            )}
          </div>
          <Button size="sm" variant="secondary" onClick={onShowGraph}>
            <Workflow className="w-3.5 h-3.5" />
            Show graph
          </Button>
        </div>

        <div
          className="mt-6 grid gap-3"
          style={{ gridTemplateColumns: `repeat(${Math.min(rows.length, 3)}, minmax(0, 1fr))` }}
        >
          {rows.map(({ task, session, worktree }) => {
            const profile = task.agent_profile_id ? profileMap.get(task.agent_profile_id) : undefined;
            const agent = profile?.display_name ?? 'Agent';
            const canReview = Boolean(worktree && worktree.status !== 'cleaned');
            const stats: Array<[string, string]> = [
              ['Files changed', worktree ? String(worktree.changed_files_count) : '—'],
              ['Time', session ? formatDurationMs(session.metrics.duration_ms) : '—'],
              ['Tool calls', session ? String(session.metrics.tool_calls) : '—'],
              [
                'Cost',
                session && session.metrics.cost_usd > 0
                  ? `$${session.metrics.cost_usd.toFixed(2)}`
                  : '—',
              ],
            ];
            return (
              <article
                key={task.id}
                className="rounded-[16px] bg-[#0F0F14] border border-white/[0.1] p-4 flex flex-col"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AgentProviderIcon
                      provider={profile?.provider ?? session?.provider ?? 'generic_cli'}
                      className="w-4 h-4 shrink-0"
                    />
                    <h3 className="text-[15px] font-semibold text-white truncate">{agent}</h3>
                  </div>
                  <TaskStateBadge state={task.state} />
                </div>
                {worktree && (
                  <p className="mt-0.5 font-mono text-[11.5px] text-[#8E8E9C] truncate">
                    {worktree.branch_name}
                  </p>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5">
                  {stats.map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-[11.5px] text-[#8E8E9C]">{k}</dt>
                      <dd className="text-[15px] font-medium text-[#F4F4F6] tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                {task.last_error && (
                  <p className="mt-3 text-[12px] leading-snug text-[#FCA5A5] line-clamp-3">
                    {task.last_error}
                  </p>
                )}
                <div className="mt-auto pt-4 flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    disabled={!canReview}
                    onClick={() => worktree && void openWorktreeDiff(worktree.id, true)}
                  >
                    <FileDiff className="w-3.5 h-3.5" />
                    Review diff
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    className="flex-1"
                    disabled={!canReview || task.state !== 'succeeded'}
                    onClick={() => {
                      if (!worktree) return;
                      void openWorktreeDiff(worktree.id, true);
                      toast({
                        title: `Merging ${agent}’s result`,
                        description:
                          'Use “Merge” in Code Review. The other agents’ worktrees stay until you remove them in Worktrees.',
                      });
                    }}
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    Use this one
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
