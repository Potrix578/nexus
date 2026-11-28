import type { AgentProvider } from '@/types/nexus';

export type WorkbenchTab =
  | {
      id: string;
      kind: 'terminal';
      terminalId: string;
      title: string;
      isAgent?: boolean;
      agentProvider?: AgentProvider;
    }
  | {
      id: string;
      kind: 'file';
      workspaceId: string;
      worktreeId: string | null;
      path: string;
      title: string;
      initialLine?: number;
      dirty?: boolean;
    }
  | {
      id: string;
      kind: 'diff';
      workspaceId: string;
      worktreeId: string | null;
      title: string;
      initialFilePath?: string;
      commitHash?: string;
    }
  | {
      id: string;
      kind: 'preview';
      url: string;
      title: string;
    };

export interface WorkbenchPane {
  id: string;
  tabs: WorkbenchTab[];
  activeTabId: string | null;
}

export type SplitDirection = 'horizontal' | 'vertical';
export type SplitPreset = 'agent_preview' | 'editor_terminal' | 'grid_2x2';

export type SplitNode =
  | { kind: 'pane'; paneId: string }
  | {
      kind: 'split';
      id: string;
      direction: SplitDirection;
      ratio: number;
      first: SplitNode;
      second: SplitNode;
    };

export interface ContextWorkbenchState {
  root: SplitNode;
  panes: Record<string, WorkbenchPane>;
  focusedPaneId: string;
}

let idCounter = 1;
export function nextLayoutId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function workbenchContextKey(workspaceId: string, worktreeId: string | null): string {
  return worktreeId ? `wt:${worktreeId}` : `root:${workspaceId}`;
}

export function createEmptyWorkbenchState(): ContextWorkbenchState {
  const paneId = nextLayoutId('pane');
  return {
    root: { kind: 'pane', paneId },
    panes: {
      [paneId]: { id: paneId, tabs: [], activeTabId: null },
    },
    focusedPaneId: paneId,
  };
}

export function splitPaneNode(
  node: SplitNode,
  targetPaneId: string,
  newPaneId: string,
  direction: SplitDirection,
): SplitNode {
  if (node.kind === 'pane') {
    if (node.paneId !== targetPaneId) return node;
    return {
      kind: 'split',
      id: nextLayoutId('split'),
      direction,
      ratio: 0.5,
      first: node,
      second: { kind: 'pane', paneId: newPaneId },
    };
  }
  return {
    ...node,
    first: splitPaneNode(node.first, targetPaneId, newPaneId, direction),
    second: splitPaneNode(node.second, targetPaneId, newPaneId, direction),
  };
}

export function removePaneNode(node: SplitNode, targetPaneId: string): SplitNode | null {
  if (node.kind === 'pane') {
    return node.paneId === targetPaneId ? null : node;
  }
  const nextFirst = removePaneNode(node.first, targetPaneId);
  const nextSecond = removePaneNode(node.second, targetPaneId);
  if (!nextFirst && !nextSecond) return null;
  if (!nextFirst) return nextSecond;
  if (!nextSecond) return nextFirst;
  return { ...node, first: nextFirst, second: nextSecond };
}

export function updateSplitRatio(node: SplitNode, splitId: string, ratio: number): SplitNode {
  const clamped = Math.min(0.82, Math.max(0.18, ratio));
  if (node.kind === 'pane') return node;
  if (node.id === splitId) {
    return { ...node, ratio: clamped };
  }
  return {
    ...node,
    first: updateSplitRatio(node.first, splitId, clamped),
    second: updateSplitRatio(node.second, splitId, clamped),
  };
}

export function collectPaneIds(node: SplitNode): string[] {
  if (node.kind === 'pane') return [node.paneId];
  return [...collectPaneIds(node.first), ...collectPaneIds(node.second)];
}

/** Moves a tab from `fromPaneId` to `toPaneId`, collapsing an emptied source pane when split. */
export function moveTabBetweenPanes(
  ctx: ContextWorkbenchState,
  fromPaneId: string,
  tabId: string,
  toPaneId: string,
): ContextWorkbenchState {
  if (fromPaneId === toPaneId) return ctx;
  const fromPane = ctx.panes[fromPaneId];
  const toPane = ctx.panes[toPaneId];
  if (!fromPane || !toPane) return ctx;

  const movingTab = fromPane.tabs.find((t) => t.id === tabId);
  if (!movingTab) return ctx;

  const remainingFromTabs = fromPane.tabs.filter((t) => t.id !== tabId);
  const nextToTabs = [...toPane.tabs.filter((t) => t.id !== tabId), movingTab];
  const paneCount = Object.keys(ctx.panes).length;

  const nextPanes: Record<string, WorkbenchPane> = {
    ...ctx.panes,
    [toPaneId]: {
      ...toPane,
      tabs: nextToTabs,
      activeTabId: movingTab.id,
    },
  };

  let nextRoot = ctx.root;
  if (remainingFromTabs.length === 0 && paneCount > 1) {
    const collapsed = removePaneNode(ctx.root, fromPaneId);
    if (collapsed) {
      nextRoot = collapsed;
      delete nextPanes[fromPaneId];
    } else {
      nextPanes[fromPaneId] = { ...fromPane, tabs: [], activeTabId: null };
    }
  } else {
    const nextFromActive =
      fromPane.activeTabId === tabId
        ? (remainingFromTabs[remainingFromTabs.length - 1]?.id ?? null)
        : fromPane.activeTabId;
    nextPanes[fromPaneId] = {
      ...fromPane,
      tabs: remainingFromTabs,
      activeTabId: nextFromActive,
    };
  }

  return {
    root: nextRoot,
    panes: nextPanes,
    focusedPaneId: toPaneId,
  };
}

/** Strips ephemeral terminal tabs and unsaved flags so file/diff/preview tabs survive restarts cleanly. */
export function sanitizeWorkbenchForStorage(
  map: Record<string, ContextWorkbenchState>,
): Record<string, ContextWorkbenchState> {
  const out: Record<string, ContextWorkbenchState> = {};
  for (const [ctxKey, ctx] of Object.entries(map)) {
    let curRoot: SplitNode | null = ctx.root;
    const keptPanes: Record<string, WorkbenchPane> = {};
    for (const [paneId, pane] of Object.entries(ctx.panes)) {
      const keptTabs = pane.tabs
        .filter((t) => t.kind !== 'terminal')
        .map((t) => (t.kind === 'file' ? { ...t, dirty: false } : t));
      if (keptTabs.length > 0) {
        const activeTabId = keptTabs.some((t) => t.id === pane.activeTabId)
          ? pane.activeTabId
          : (keptTabs[0]?.id ?? null);
        keptPanes[paneId] = { id: paneId, tabs: keptTabs, activeTabId };
      } else if (curRoot) {
        curRoot = removePaneNode(curRoot, paneId);
      }
    }
    const ids = Object.keys(keptPanes);
    if (ids.length > 0 && curRoot) {
      out[ctxKey] = {
        root: curRoot,
        panes: keptPanes,
        focusedPaneId: keptPanes[ctx.focusedPaneId] ? ctx.focusedPaneId : ids[0]!,
      };
    }
  }
  return out;
}
