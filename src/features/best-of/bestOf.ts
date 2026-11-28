import { create } from 'zustand';

/**
 * "Best of N": the same prompt runs on several agents at once, each in its own worktree, and you
 * keep the result you like best. Built from ordinary missions and tasks; the mission name marks it.
 */
const NAME_PATTERN = /^Best of \d+: /;

export const bestOfMissionName = (n: number, title: string) => `Best of ${n}: ${title.trim()}`;

export const isBestOfMission = (name: string | null | undefined) =>
  Boolean(name && NAME_PATTERN.test(name));

export const bestOfTitle = (name: string) => name.replace(NAME_PATTERN, '');

export interface BestOfAgentChoice {
  profileId: string;
  name: string;
}

export interface BestOfPlan {
  missionName: string;
  maxConcurrency: number;
  tasks: Array<{
    title: string;
    description: string;
    prompt: string;
    agent_profile_id: string;
    execution_mode: 'write_isolated';
    pos_x: number;
    pos_y: number;
  }>;
}

/** Pure, so it can be unit-tested: one isolated task per chosen agent, all running at once. */
export function planBestOf(title: string, prompt: string, agents: BestOfAgentChoice[]): BestOfPlan {
  const n = agents.length;
  return {
    missionName: bestOfMissionName(n, title),
    maxConcurrency: n,
    tasks: agents.map((agent, i) => ({
      title: `${title.trim()} (${agent.name})`,
      description: `Best of ${n}: same prompt, ${agent.name}.`,
      prompt: prompt.trim(),
      agent_profile_id: agent.profileId,
      execution_mode: 'write_isolated',
      pos_x: 60,
      pos_y: 60 + i * 170,
    })),
  };
}

export const useBestOfDialog = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (set) => ({ open: false, setOpen: (open) => set({ open }) }),
);
