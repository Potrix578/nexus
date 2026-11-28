import { useEffect, useRef } from 'react';
import { create } from 'zustand';

import { useNexusStore } from '@/stores/useNexusStore';
import { toast } from '@/stores/toastStore';
import type { AgentSession } from '@/types/nexus';

/**
 * Per-mission spending limits. The cost comes from what each agent CLI reports for its session;
 * when a running mission reaches its limit, NEXUS stops it. Limits are kept on this machine.
 */
const STORAGE_KEY = 'nexus.missionBudgets.v1';

function load(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0,
      ),
    );
  } catch {
    return {};
  }
}

interface BudgetState {
  budgets: Record<string, number>;
  /** `null` removes the limit. */
  setBudget: (missionId: string, usd: number | null) => void;
}

export const useMissionBudgets = create<BudgetState>((set, get) => ({
  budgets: load(),
  setBudget: (missionId, usd) => {
    const next = { ...get().budgets };
    if (usd && usd > 0) next[missionId] = Math.round(usd * 100) / 100;
    else delete next[missionId];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the limit still applies for this run.
    }
    set({ budgets: next });
  },
}));

export function missionSpend(sessions: AgentSession[], missionId: string): number {
  return sessions
    .filter((s) => s.mission_id === missionId)
    .reduce((sum, s) => sum + (s.metrics.cost_usd || 0), 0);
}

export const isOverBudget = (spent: number, limit: number | undefined) =>
  typeof limit === 'number' && limit > 0 && spent >= limit;

/** Mounted once at the app root: stops running missions that reach their limit. */
export function useMissionBudgetGuard() {
  const sessions = useNexusStore((s) => s.sessions);
  const missions = useNexusStore((s) => s.missions);
  const stopMission = useNexusStore((s) => s.stopMission);
  const budgets = useMissionBudgets((s) => s.budgets);
  const stopped = useRef(new Set<string>());

  useEffect(() => {
    for (const mission of missions) {
      const limit = budgets[mission.id];
      if (mission.status !== 'running') {
        stopped.current.delete(mission.id);
        continue;
      }
      const spent = missionSpend(sessions, mission.id);
      if (!isOverBudget(spent, limit) || stopped.current.has(mission.id)) continue;
      stopped.current.add(mission.id);
      void stopMission(mission.id);
      toast({
        id: `budget-${mission.id}`,
        tone: 'error',
        title: `Stopped “${mission.name}”: budget reached`,
        description: `Agents reported $${spent.toFixed(2)} of the $${limit!.toFixed(2)} limit. Raise the budget in Orchestration to continue.`,
        duration: null,
      });
    }
  }, [budgets, missions, sessions, stopMission]);
}
