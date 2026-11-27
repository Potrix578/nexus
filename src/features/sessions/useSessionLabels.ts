import { useCallback, useMemo } from 'react';

import { useNexusStore } from '@/stores/useNexusStore';
import type { AgentProvider, AgentSession } from '@/types/nexus';

export const PROVIDER_LABELS: Record<AgentProvider, string> = {
  claude_code: 'Claude Code',
  codex: 'OpenAI Codex',
  antigravity_cli: 'Antigravity CLI',
  gemini_cli: 'Gemini CLI',
  opencode: 'OpenCode',
  generic_cli: 'Custom CLI',
};

export interface SessionLabels {
  /** Human-readable agent name (profile display name, falling back to the provider). */
  agent: string;
  /** Title of the task this session ran, when the task is loaded in the active mission. */
  task: string | null;
  /** Name of the workspace the session belongs to. */
  workspace: string | null;
}

/** Resolves the raw ids on an `AgentSession` into labels people can recognise. */
export function useSessionLabels(): (session: AgentSession) => SessionLabels {
  const agentProfiles = useNexusStore((s) => s.agentProfiles);
  const tasks = useNexusStore((s) => s.missionDetail?.tasks);
  const workspaces = useNexusStore((s) => s.workspaces);

  const profileNames = useMemo(
    () => new Map(agentProfiles.map((p) => [p.id, p.display_name])),
    [agentProfiles],
  );
  const taskTitles = useMemo(() => new Map((tasks ?? []).map((t) => [t.id, t.title])), [tasks]);
  const workspaceNames = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w.name])),
    [workspaces],
  );

  return useCallback(
    (session: AgentSession) => ({
      agent: profileNames.get(session.agent_profile_id) ?? PROVIDER_LABELS[session.provider],
      task: session.task_id ? (taskTitles.get(session.task_id) ?? null) : null,
      workspace: workspaceNames.get(session.workspace_id) ?? null,
    }),
    [profileNames, taskTitles, workspaceNames],
  );
}
