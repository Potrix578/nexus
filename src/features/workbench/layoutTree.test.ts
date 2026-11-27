import { describe, expect, it } from 'vitest';

import {
  collectPaneIds,
  createEmptyWorkbenchState,
  removePaneNode,
  splitPaneNode,
  updateSplitRatio,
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
});
