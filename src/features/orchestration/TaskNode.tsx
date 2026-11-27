import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { FileDiff, Pause, Play, RotateCcw, Square } from 'lucide-react';

import { cn } from '@/design-system/cn';
import { AgentProviderIcon } from '@/design-system/icons';
import { TaskStateBadge } from '@/design-system/primitives';
import type { AgentProvider, Task, WorktreeRecord } from '@/types/nexus';

export interface TaskNodeData extends Record<string, unknown> {
  task: Task;
  agentName: string;
  agentProvider: AgentProvider | null;
  agentInstalled: boolean | null;
  liveStreamSnippet: string | null;
  worktree: WorktreeRecord | null;
  onRetry: (taskId: string) => void;
  onCancel: (taskId: string) => void;
  onTogglePause: (task: Task) => void;
  onInspectDiff: (worktreeId: string) => void;
}

export type NexusTaskNode = Node<TaskNodeData, 'taskNode'>;

const TOP_STRIP_BY_STATE: Record<Task['state'], string> = {
  pending: 'bg-white/[0.08]',
  ready: 'bg-white/[0.26]',
  running: 'bg-[#38BDF8]/30 nx-running-bar',
  waiting_approval: 'bg-[repeating-linear-gradient(90deg,#FBBF24_0_6px,transparent_6px_10px)]',
  succeeded: 'bg-[#34D399]',
  failed: 'bg-[#F87171]',
  cancelled: 'bg-white/[0.12]',
  blocked: 'bg-white/[0.16]',
};

const CARD_STYLE_BY_STATE: Record<Task['state'], string> = {
  pending: 'border-white/[0.1] hover:border-white/[0.22]',
  ready: 'border-white/[0.16] hover:border-white/[0.28]',
  running: 'border-[#38BDF8]/70 shadow-[0_14px_36px_rgba(0,0,0,0.75)]',
  waiting_approval: 'border-dashed border-[#FBBF24]/60 shadow-[0_12px_32px_rgba(0,0,0,0.7)]',
  succeeded: 'border-[#34D399]/35 hover:border-[#34D399]/55',
  failed: 'border-[#F87171]/60 hover:border-[#F87171]/85',
  cancelled: 'border-white/[0.07] opacity-65',
  blocked: 'border-white/[0.09] opacity-80',
};

function TaskNodeComponent({ data, selected }: NodeProps<NexusTaskNode>) {
  const {
    task,
    agentName,
    agentProvider,
    agentInstalled,
    liveStreamSnippet,
    worktree,
    onRetry,
    onCancel,
    onTogglePause,
    onInspectDiff,
  } = data;

  const isActive = task.state === 'running' || task.state === 'waiting_approval';
  const canRetry = task.state === 'failed' || task.state === 'cancelled';
  const canPauseToggle = task.state === 'pending' || task.state === 'ready';
  const showDiff = worktree && worktree.status !== 'cleaned' && worktree.changed_files_count > 0;
  const hasActions = canPauseToggle || canRetry || isActive;

  // Only what is worth noticing at a glance; the prompt, branch and ids live in the inspector.
  const meta = [
    task.execution_mode === 'read_only' ? 'read-only' : null,
    task.priority === 'high' || task.priority === 'critical' ? `${task.priority} priority` : null,
    task.model_override,
    task.paused ? 'paused' : null,
    task.retry_count > 0 ? `retry ${task.retry_count}/${task.max_retries}` : null,
  ].filter(Boolean);

  return (
    <div
      className={cn(
        'group relative w-[272px] rounded-[12px] bg-[#131318] border transition-[border-color,box-shadow] duration-150 shadow-[0_14px_36px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden',
        CARD_STYLE_BY_STATE[task.state],
        selected &&
          'border-[#F4F4F6] ring-1 ring-white/55 shadow-[0_0_0_3px_rgba(244,244,246,0.12),0_18px_44px_rgba(0,0,0,0.85)]',
      )}
    >
      <div className={cn('h-[2px] w-full', TOP_STRIP_BY_STATE[task.state])} />

      <Handle type="target" position={Position.Left} />

      <div className="px-4 pt-3 pb-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="text-[14px] font-semibold tracking-[-0.018em] text-[#FAFAFA] leading-snug line-clamp-2">
            {task.title}
          </div>
          <div className="shrink-0 pt-[1px]">
            <TaskStateBadge state={task.state} />
          </div>
        </div>

        <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[#8A8A8A] min-w-0">
          <AgentProviderIcon
            provider={agentProvider ?? 'generic_cli'}
            className="w-3.5 h-3.5 shrink-0"
          />
          <span className="truncate">
            {agentName}
            {meta.length > 0 && ` · ${meta.join(' · ')}`}
          </span>
          {agentInstalled === false && (
            <span className="text-[11px] text-[#F87171] shrink-0">not installed</span>
          )}
        </div>

        {task.state === 'running' && liveStreamSnippet && (
          <div className="mt-2 px-2.5 py-1.5 rounded-[7px] bg-[#0A0A0E] border border-[#38BDF8]/25 font-mono text-[10.5px] leading-snug text-[#BAE6FD] line-clamp-2 break-words">
            {liveStreamSnippet}
          </div>
        )}

        {task.last_error && (
          <div className="mt-2 text-[12px] leading-snug text-[#FCA5A5] line-clamp-2">
            {task.last_error}
          </div>
        )}

        {(showDiff || hasActions) && (
          <div
            // Without a "files changed" row the hover actions float in the corner, so idle
            // cards don't carry an empty strip reserved for buttons nobody sees yet.
            className={cn(
              'flex items-center justify-between gap-2',
              showDiff ? 'mt-2.5' : 'absolute right-2 bottom-2',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {showDiff ? (
              <button
                type="button"
                onClick={() => onInspectDiff(worktree.id)}
                className="flex items-center gap-1.5 h-6 -ml-1 px-1 rounded-[5px] text-[12px] text-[#A3A3A3] hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
                title="Review changes"
              >
                <FileDiff className="w-3.5 h-3.5" />
                {worktree.changed_files_count} file{worktree.changed_files_count === 1 ? '' : 's'}{' '}
                changed
              </button>
            ) : null}
            <div
              className={cn(
                'flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity',
                !showDiff &&
                  'rounded-[7px] bg-[#0D0D0D] p-0.5 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]',
              )}
            >
              {canPauseToggle && (
                <button
                  type="button"
                  onClick={() => onTogglePause(task)}
                  className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#8C8C8C] hover:text-[#FFFFFF] hover:bg-white/[0.08] cursor-pointer"
                  title={task.paused ? 'Resume task' : 'Pause task'}
                  aria-label={task.paused ? 'Resume task' : 'Pause task'}
                >
                  {task.paused ? (
                    <Play className="w-3.5 h-3.5" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              {canRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(task.id)}
                  className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#FAFAFA] hover:bg-white/[0.1] cursor-pointer"
                  title="Retry task"
                  aria-label="Retry task"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              {isActive && (
                <button
                  type="button"
                  onClick={() => onCancel(task.id)}
                  className="w-6 h-6 flex items-center justify-center rounded-[5px] text-[#F87171] hover:bg-[#2A1114] cursor-pointer"
                  title="Cancel task"
                  aria-label="Cancel task"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Right} />
    </div>
  );
}

export const TaskNode = memo(TaskNodeComponent);
