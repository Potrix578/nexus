import { describe, expect, it } from 'vitest';

import { useNexusStore } from '@/stores/useNexusStore';
import { useToastStore } from '@/stores/toastStore';

describe('useNexusStore event synchronization', () => {
  it('applies real approval and agent detection events cleanly', () => {
    const now = new Date().toISOString();
    useNexusStore.getState().handleEvent({
      type: 'approval_requested',
      approval: {
        id: 'apr-1',
        workspace_id: 'ws-1',
        mission_id: 'm-1',
        task_id: 't-1',
        session_id: null,
        kind: 'task_execution',
        title: 'Run task A',
        description: 'Launch agent in worktree',
        payload: {},
        status: 'pending',
        decision_scope: null,
        decided_at: null,
        created_at: now,
      },
    });

    let state = useNexusStore.getState();
    expect(state.approvals.some((a) => a.id === 'apr-1' && a.status === 'pending')).toBe(true);
    // Surfaced as an actionable toast instead of forcing the bottom panel open.
    const approvalToast = useToastStore.getState().toasts.find((t) => t.id === 'approval-apr-1');
    expect(approvalToast?.actions.map((x) => x.label)).toEqual(['Approve', 'Deny']);
    expect(approvalToast?.duration).toBeNull();

    useNexusStore.getState().handleEvent({
      type: 'approval_resolved',
      approval: {
        id: 'apr-1',
        workspace_id: 'ws-1',
        mission_id: 'm-1',
        task_id: 't-1',
        session_id: null,
        kind: 'task_execution',
        title: 'Run task A',
        description: 'Launch agent in worktree',
        payload: {},
        status: 'approved',
        decision_scope: 'mission',
        decided_at: now,
        created_at: now,
      },
    });

    state = useNexusStore.getState();
    expect(state.approvals.find((a) => a.id === 'apr-1')?.status).toBe('approved');
    expect(useToastStore.getState().toasts.some((t) => t.id === 'approval-apr-1')).toBe(false);
  });
});
