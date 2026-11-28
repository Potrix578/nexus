import { describe, expect, it } from 'vitest';

import { bestOfTitle, isBestOfMission, planBestOf } from '@/features/best-of/bestOf';

describe('Best of N', () => {
  it('plans one isolated task per agent, all allowed to run at once', () => {
    const plan = planBestOf('  Add a rate limiter ', 'Use Redis.', [
      { profileId: 'claude', name: 'Claude Code' },
      { profileId: 'codex', name: 'Codex' },
      { profileId: 'agy', name: 'Antigravity' },
    ]);
    expect(plan.missionName).toBe('Best of 3: Add a rate limiter');
    expect(plan.maxConcurrency).toBe(3);
    expect(plan.tasks.map((t) => t.agent_profile_id)).toEqual(['claude', 'codex', 'agy']);
    expect(new Set(plan.tasks.map((t) => t.prompt))).toEqual(new Set(['Use Redis.']));
    expect(plan.tasks.every((t) => t.execution_mode === 'write_isolated')).toBe(true);
    expect(new Set(plan.tasks.map((t) => t.pos_y)).size).toBe(3);
  });

  it('recognises its missions by name only', () => {
    expect(isBestOfMission('Best of 2: Fix login')).toBe(true);
    expect(isBestOfMission('Auth service hardening')).toBe(false);
    expect(isBestOfMission(undefined)).toBe(false);
    expect(bestOfTitle('Best of 2: Fix login')).toBe('Fix login');
  });
});
