import type { Task, TaskDependency } from '@/types/nexus';

/**
 * Checks whether adding `upstream -> downstream` creates a cycle in the mission DAG.
 */
export function wouldCreateCycle(
  tasks: Pick<Task, 'id'>[],
  dependencies: Pick<TaskDependency, 'upstream_task_id' | 'downstream_task_id'>[],
  upstreamId: string,
  downstreamId: string,
): boolean {
  if (upstreamId === downstreamId) return true;
  const adj = new Map<string, string[]>();
  for (const t of tasks) adj.set(t.id, []);
  for (const d of dependencies) {
    adj.get(d.upstream_task_id)?.push(d.downstream_task_id);
  }
  adj.get(upstreamId)?.push(downstreamId);

  // DFS from downstreamId looking for upstreamId
  const visited = new Set<string>();
  const stack = [downstreamId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === upstreamId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) ?? []) {
      stack.push(next);
    }
  }
  return false;
}

export interface NodeSize {
  width: number;
  height: number;
}

/** Used for nodes React Flow has not measured yet; matches the current TaskNode card. */
export const DEFAULT_NODE_SIZE: NodeSize = { width: 272, height: 130 };
const COLUMN_GAP = 72;
const ROW_GAP = 28;
const ORIGIN = 60;

/**
 * Computes clean left-to-right layered DAG coordinates for React Flow nodes.
 *
 * Spacing comes from each node's real (measured) size, so taller or wider cards never overlap;
 * fixed spacing broke as soon as the card design grew. Each column is centred vertically on
 * the tallest one so edges stay short.
 */
export function computeDagLayout(
  tasks: Task[],
  dependencies: TaskDependency[],
  sizes: Record<string, NodeSize | undefined> = {},
): Array<{ task_id: string; pos_x: number; pos_y: number }> {
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  const level = new Map<string, number>();

  for (const t of tasks) {
    inDegree.set(t.id, 0);
    children.set(t.id, []);
    level.set(t.id, 0);
  }

  for (const d of dependencies) {
    children.get(d.upstream_task_id)?.push(d.downstream_task_id);
    inDegree.set(d.downstream_task_id, (inDegree.get(d.downstream_task_id) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const t of tasks) {
    if ((inDegree.get(t.id) ?? 0) === 0) queue.push(t.id);
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLvl = level.get(cur) ?? 0;
    for (const next of children.get(cur) ?? []) {
      level.set(next, Math.max(level.get(next) ?? 0, curLvl + 1));
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  const columns = new Map<number, Task[]>();
  for (const t of tasks) {
    const col = level.get(t.id) ?? 0;
    const arr = columns.get(col) ?? [];
    arr.push(t);
    columns.set(col, arr);
  }

  const sizeOf = (id: string): NodeSize => sizes[id] ?? DEFAULT_NODE_SIZE;
  const colIndices = [...columns.keys()].sort((a, b) => a - b);
  const colHeight = (colTasks: Task[]) =>
    colTasks.reduce((sum, t) => sum + sizeOf(t.id).height, 0) +
    ROW_GAP * Math.max(0, colTasks.length - 1);
  const tallest = Math.max(0, ...colIndices.map((c) => colHeight(columns.get(c)!)));

  const updates: Array<{ task_id: string; pos_x: number; pos_y: number }> = [];
  let x = ORIGIN;
  for (const col of colIndices) {
    const colTasks = columns.get(col)!;
    let y = ORIGIN + (tallest - colHeight(colTasks)) / 2;
    for (const task of colTasks) {
      updates.push({ task_id: task.id, pos_x: Math.round(x), pos_y: Math.round(y) });
      y += sizeOf(task.id).height + ROW_GAP;
    }
    x += Math.max(...colTasks.map((t) => sizeOf(t.id).width)) + COLUMN_GAP;
  }

  return updates;
}

/** True when any two node rectangles intersect (positions are top-left corners). */
export function hasOverlappingNodes(
  positions: Array<{ id: string; x: number; y: number }>,
  sizes: Record<string, NodeSize | undefined>,
): boolean {
  const rects = positions.map((p) => {
    const s = sizes[p.id] ?? DEFAULT_NODE_SIZE;
    return { x1: p.x, y1: p.y, x2: p.x + s.width, y2: p.y + s.height };
  });
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!;
      const b = rects[j]!;
      if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) return true;
    }
  }
  return false;
}
