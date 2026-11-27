import { describe, expect, it } from 'vitest';

import {
  computeDagLayout,
  hasOverlappingNodes,
  wouldCreateCycle,
} from '@/features/orchestration/dagUtils';
import type { Task, TaskDependency } from '@/types/nexus';

function stubTask(id: string): Task {
  const now = new Date().toISOString();
  return {
    id,
    mission_id: 'm1',
    title: id,
    description: '',
    prompt: 'do work',
    state: 'pending',
    priority: 'normal',
    execution_mode: 'write_isolated',
    agent_profile_id: null,
    model_override: null,
    max_retries: 1,
    retry_count: 0,
    retry_backoff_secs: 5,
    timeout_secs: null,
    approval_mode: 'inherit',
    pos_x: 0,
    pos_y: 0,
    current_session_id: null,
    current_worktree_id: null,
    last_error: null,
    paused: false,
    created_at: now,
    updated_at: now,
  };
}

describe('dagUtils', () => {
  it('detects self-loops and transitive cycles', () => {
    const tasks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const deps = [
      { upstream_task_id: 'a', downstream_task_id: 'b' },
      { upstream_task_id: 'b', downstream_task_id: 'c' },
    ];
    expect(wouldCreateCycle(tasks, deps, 'a', 'a')).toBe(true);
    expect(wouldCreateCycle(tasks, deps, 'c', 'a')).toBe(true);
    expect(wouldCreateCycle(tasks, deps, 'a', 'c')).toBe(false);
  });

  it('lays out diamond DAG in increasing left-to-right columns', () => {
    const tasks = [stubTask('a'), stubTask('b'), stubTask('c'), stubTask('d')];
    const deps: TaskDependency[] = [
      { id: '1', mission_id: 'm1', upstream_task_id: 'a', downstream_task_id: 'b' },
      { id: '2', mission_id: 'm1', upstream_task_id: 'a', downstream_task_id: 'c' },
      { id: '3', mission_id: 'm1', upstream_task_id: 'b', downstream_task_id: 'd' },
      { id: '4', mission_id: 'm1', upstream_task_id: 'c', downstream_task_id: 'd' },
    ];
    const positions = computeDagLayout(tasks, deps);
    const byId = new Map(positions.map((p) => [p.task_id, p]));
    expect(byId.get('a')!.pos_x).toBeLessThan(byId.get('b')!.pos_x);
    expect(byId.get('b')!.pos_x).toBe(byId.get('c')!.pos_x);
    expect(byId.get('b')!.pos_x).toBeLessThan(byId.get('d')!.pos_x);
    expect(byId.get('b')!.pos_y).not.toBe(byId.get('c')!.pos_y);
  });

  it('never overlaps nodes, whatever their measured size', () => {
    const tasks = ['root', 'a', 'b', 'c', 'leaf'].map((id) => stubTask(id));
    const deps: TaskDependency[] = ['a', 'b', 'c'].flatMap((id, i) => [
      { id: `u${i}`, mission_id: 'm1', upstream_task_id: 'root', downstream_task_id: id },
      { id: `d${i}`, mission_id: 'm1', upstream_task_id: id, downstream_task_id: 'leaf' },
    ]);
    const sizes = {
      root: { width: 292, height: 170 },
      a: { width: 292, height: 260 },
      b: { width: 320, height: 210 },
      c: { width: 292, height: 180 },
      leaf: { width: 292, height: 170 },
    };
    const layout = computeDagLayout(tasks, deps, sizes).map((p) => ({
      id: p.task_id,
      x: p.pos_x,
      y: p.pos_y,
    }));
    expect(hasOverlappingNodes(layout, sizes)).toBe(false);
    // The old fixed 178px row spacing would have stacked these cards on top of each other.
    expect(
      hasOverlappingNodes(
        [
          { id: 'a', x: 0, y: 0 },
          { id: 'b', x: 0, y: 178 },
        ],
        sizes,
      ),
    ).toBe(true);
  });
});
