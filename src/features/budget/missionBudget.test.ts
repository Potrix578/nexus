import { describe, expect, it } from 'vitest';

import { isOverBudget, missionSpend } from '@/features/budget/missionBudget';
import type { AgentSession } from '@/types/nexus';

const session = (mission_id: string | null, cost_usd: number) =>
  ({ mission_id, metrics: { cost_usd } }) as unknown as AgentSession;

describe('mission budgets', () => {
  it('sums only the sessions of that mission', () => {
    const sessions = [session('m1', 1.25), session('m1', 0.5), session('m2', 9), session(null, 3)];
    expect(missionSpend(sessions, 'm1')).toBeCloseTo(1.75);
  });

  it('stops at the limit, never without one', () => {
    expect(isOverBudget(5, 5)).toBe(true);
    expect(isOverBudget(4.99, 5)).toBe(false);
    expect(isOverBudget(100, undefined)).toBe(false);
  });
});
