import { beforeEach, describe, expect, it } from 'vitest';

import { dismissToast, toast, useToastStore } from '@/stores/toastStore';

describe('toastStore', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('replaces a toast that reuses an id instead of stacking a duplicate', () => {
    toast({ id: 'task-1', title: 'first' });
    toast({ id: 'task-1', title: 'second' });
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.title).toBe('second');
  });

  it('caps the stack but never evicts persistent toasts (pending approvals)', () => {
    toast({ id: 'approval', title: 'Approve?', duration: null });
    for (let i = 0; i < 6; i++) toast({ title: `info ${i}` });
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(4);
    expect(toasts.some((t) => t.id === 'approval')).toBe(true);
    expect(toasts.at(-1)!.title).toBe('info 5');
  });

  it('dismisses by id', () => {
    const id = toast({ title: 'bye' });
    dismissToast(id);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
