import { describe, expect, it } from 'vitest';

import {
  collectPaneIds,
  createEmptyWorkbenchState,
  moveTabBetweenPanes,
  removePaneNode,
  sanitizeWorkbenchForStorage,
  splitPaneNode,
  updateSplitRatio,
  type ContextWorkbenchState,
  type WorkbenchTab,
} from '@/features/workbench/layoutTree';

describe('workbench layoutTree', () => {
  it('splits panes, clamps ratios, and collapses sibling on close', () => {
    const initial = createEmptyWorkbenchState();
    const firstId = initial.focusedPaneId;

    const splitOnce = splitPaneNode(initial.root, firstId, 'pane_2', 'vertical');
    expect(splitOnce.kind).toBe('split');
    expect(collectPaneIds(splitOnce)).toEqual([firstId, 'pane_2']);

    if (splitOnce.kind !== 'split') throw new Error('expected split');
    const resized = updateSplitRatio(splitOnce, splitOnce.id, 0.95);
    expect(resized.kind === 'split' && resized.ratio).toBe(0.82);

    const collapsed = removePaneNode(resized, 'pane_2');
    expect(collapsed).toEqual({ kind: 'pane', paneId: firstId });
  });

  it('moves tabs between split panes and collapses emptied source pane', () => {
    const tabA: WorkbenchTab = {
      id: 'tab_a',
      kind: 'file',
      workspaceId: 'ws1',
      worktreeId: null,
      path: 'README.md',
      title: 'README.md',
    };
    const tabB: WorkbenchTab = {
      id: 'tab_b',
      kind: 'preview',
      url: 'http://localhost:5173',
      title: 'Preview',
    };
    const ctx: ContextWorkbenchState = {
      root: {
        kind: 'split',
        id: 'split_1',
        direction: 'vertical',
        ratio: 0.5,
        first: { kind: 'pane', paneId: 'p1' },
        second: { kind: 'pane', paneId: 'p2' },
      },
      panes: {
        p1: { id: 'p1', tabs: [tabA], activeTabId: 'tab_a' },
        p2: { id: 'p2', tabs: [tabB], activeTabId: 'tab_b' },
      },
      focusedPaneId: 'p1',
    };

    const moved = moveTabBetweenPanes(ctx, 'p1', 'tab_a', 'p2');
    expect(moved.focusedPaneId).toBe('p2');
    expect(moved.root).toEqual({ kind: 'pane', paneId: 'p2' });
    expect(Object.keys(moved.panes)).toEqual(['p2']);
    expect(moved.panes.p2?.tabs.map((t) => t.id)).toEqual(['tab_b', 'tab_a']);
    expect(moved.panes.p2?.activeTabId).toBe('tab_a');
  });

  it('strips ephemeral terminal tabs and clears dirty flags during storage sanitization', () => {
    const ctx: ContextWorkbenchState = {
      root: {
        kind: 'split',
        id: 's1',
        direction: 'vertical',
        ratio: 0.5,
        first: { kind: 'pane', paneId: 'p1' },
        second: { kind: 'pane', paneId: 'p2' },
      },
      panes: {
        p1: {
          id: 'p1',
          tabs: [
            {
              id: 't1',
              kind: 'terminal',
              terminalId: 'term1',
              title: 'Shell',
            },
          ],
          activeTabId: 't1',
        },
        p2: {
          id: 'p2',
          tabs: [
            {
              id: 'f1',
              kind: 'file',
              workspaceId: 'ws1',
              worktreeId: null,
              path: 'src/App.tsx',
              title: 'App.tsx',
              dirty: true,
            },
          ],
          activeTabId: 'f1',
        },
      },
      focusedPaneId: 'p1',
    };

    const clean = sanitizeWorkbenchForStorage({ 'root:ws1': ctx });
    const kept = clean['root:ws1'];
    expect(kept).toBeDefined();
    expect(kept?.root).toEqual({ kind: 'pane', paneId: 'p2' });
    expect(kept?.focusedPaneId).toBe('p2');
    const keptTab = kept?.panes.p2?.tabs[0];
    expect(keptTab?.kind === 'file' && keptTab.dirty).toBe(false);
  });
});
