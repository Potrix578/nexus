import { ArrowRight, FileDiff } from 'lucide-react';

import { StatusDot, type StatusDotKind } from '@/design-system/primitives';
import { formatRelativeTime } from '@/design-system/format';
import { useNexusStore } from '@/stores/useNexusStore';
import { useSessionLabels } from '@/features/sessions/useSessionLabels';
import type { SessionRuntimeState } from '@/types/nexus';

const DOT_BY_STATE: Record<SessionRuntimeState, StatusDotKind> = {
  starting: 'ready',
  running: 'live',
  waiting_approval: 'held',
  idle: 'idle',
  completed: 'done',
  failed: 'error',
  cancelled: 'idle',
  interrupted: 'held',
};

const row =
  'group w-full flex items-center gap-3 px-3 py-2.5 rounded-[8px] text-left cursor-pointer transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25';

/**
 * "What needs you" under the workspace launcher: pending approvals, worktrees with changes
 * waiting for review, and recent sessions to pick back up. Each group only renders when it has
 * something in it, so a fresh workspace still shows just the launcher.
 */
export function LauncherActivity({ workspaceId, paneId }: { workspaceId: string; paneId: string }) {
  const approvals = useNexusStore((s) => s.approvals);
  const worktrees = useNexusStore((s) => s.worktrees);
  const sessions = useNexusStore((s) => s.sessions);
  const resolveApproval = useNexusStore((s) => s.resolveApproval);
  const openDiffInWorkbench = useNexusStore((s) => s.openDiffInWorkbench);
  const selectSession = useNexusStore((s) => s.selectSession);
  const setActiveNav = useNexusStore((s) => s.setActiveNav);
  const labelFor = useSessionLabels();

  const pending = approvals
    .filter((a) => a.status === 'pending' && a.workspace_id === workspaceId)
    .slice(0, 3);
  const toReview = worktrees
    .filter(
      (w) => w.workspace_id === workspaceId && w.status !== 'cleaned' && w.changed_files_count > 0,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 3);
  const recent = sessions
    .filter((s) => s.workspace_id === workspaceId)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, 3);

  if (pending.length === 0 && toReview.length === 0 && recent.length === 0) return null;

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <Group title="Waiting for you">
          {pending.map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-3 py-2.5">
              <StatusDot kind="held" />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] text-[#FAFAFA] truncate">{a.title}</div>
                <div className="text-[11.5px] text-[#808080] truncate">
                  {formatRelativeTime(a.created_at)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void resolveApproval(a.id, 'denied')}
                className="h-7 px-2.5 rounded-[6px] text-[12px] text-[#A3A3A3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                Deny
              </button>
              <button
                type="button"
                onClick={() => void resolveApproval(a.id, 'once')}
                className="h-7 px-2.5 rounded-[6px] text-[12px] font-medium bg-white text-black hover:bg-[#E5E5E5] cursor-pointer"
              >
                Approve
              </button>
            </div>
          ))}
        </Group>
      )}

      {toReview.length > 0 && (
        <Group title="Ready for review">
          {toReview.map((w) => (
            <button
              key={w.id}
              type="button"
              className={row}
              onClick={() => void openDiffInWorkbench(workspaceId, w.id, undefined, paneId)}
            >
              <FileDiff className="w-3.5 h-3.5 text-[#8A8A8A] group-hover:text-white shrink-0" />
              <span className="font-mono text-[12px] text-[#D4D4D4] truncate flex-1">
                {w.branch_name.replace(/^nexus\//, '')}
              </span>
              <span className="text-[11.5px] text-[#8A8A8A] tabular-nums shrink-0">
                {w.changed_files_count} file{w.changed_files_count === 1 ? '' : 's'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#808080] group-hover:text-white shrink-0 transition-colors" />
            </button>
          ))}
        </Group>
      )}

      {recent.length > 0 && (
        <Group title="Recent sessions">
          {recent.map((s) => {
            const label = labelFor(s);
            return (
              <button
                key={s.id}
                type="button"
                className={row}
                onClick={() => {
                  selectSession(s.id);
                  setActiveNav('sessions');
                }}
              >
                <StatusDot kind={DOT_BY_STATE[s.runtime_state]} />
                <span className="text-[12.5px] text-[#D4D4D4] truncate flex-1">
                  {label.task ?? label.agent}
                </span>
                <span className="text-[11.5px] text-[#808080] shrink-0">
                  {label.agent} · {formatRelativeTime(s.started_at)}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#808080] group-hover:text-white shrink-0 transition-colors" />
              </button>
            );
          })}
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="px-0.5 mb-1.5 text-[12px] font-medium text-[#8E8E9C]">{title}</h3>
      <div className="nx-surface rounded-[12px] p-1 divide-y divide-white/[0.06]">{children}</div>
    </section>
  );
}
