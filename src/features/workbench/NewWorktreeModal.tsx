import { useEffect, useState } from 'react';
import { GitBranch, Terminal } from 'lucide-react';

import {
  Button,
  FieldLabel,
  Input,
  ModalDialog,
  NexusSelect,
} from '@/design-system/primitives';
import { AgentProviderIcon } from '@/design-system/icons';
import { nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { GitBranchInfo } from '@/types/nexus';

export function NewWorktreeModal({
  open,
  workspaceId,
  onOpenChange,
}: {
  open: boolean;
  workspaceId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { workspaces, workspaceGitStatus, detectedAgents, createWorktree } = useNexusStore();

  const workspace = workspaces.find((w) => w.id === workspaceId) ?? workspaces[0] ?? null;
  const gitStatus = workspace ? workspaceGitStatus[workspace.id] : undefined;
  const installedAgents = detectedAgents.filter((a) => a.installed);

  const [name, setName] = useState('');
  const [baseBranch, setBaseBranch] = useState('');
  const [branches, setBranches] = useState<GitBranchInfo[]>([]);
  const [launchMode, setLaunchMode] = useState<string>(
    installedAgents[0]?.profile_id ?? '__shell__',
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !workspace) return;
    let active = true;
    void nexusApi
      .gitListBranches(workspace.id, null)
      .then((list) => {
        if (active) setBranches(list);
      })
      .catch(() => {
        if (active) setBranches([]);
      });
    return () => {
      active = false;
    };
  }, [open, workspace]);

  const effectiveLaunch =
    launchMode === '__shell__' || launchMode === '__none__'
      ? launchMode
      : installedAgents.some((a) => a.profile_id === launchMode)
        ? launchMode
        : (installedAgents[0]?.profile_id ?? '__shell__');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspace || !name.trim() || submitting) return;
    setSubmitting(true);
    const created = await createWorktree({
      workspaceId: workspace.id,
      name: name.trim(),
      baseBranch: baseBranch.trim() || null,
      launchAgentProfileId:
        effectiveLaunch !== '__shell__' && effectiveLaunch !== '__none__'
          ? effectiveLaunch
          : null,
      openShell: effectiveLaunch === '__shell__',
    });
    setSubmitting(false);
    if (created) {
      setName('');
      setBaseBranch('');
      onOpenChange(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={workspace ? `New worktree in ${workspace.name}` : 'New worktree'}
      description="Creates an isolated Git worktree and branch so agents can edit code in parallel without touching your primary checkout."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <FieldLabel hint="Branch will be nexus/<name>">Worktree name</FieldLabel>
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. feat-auth, fix-diff-viewer, refactor-api"
            className="font-mono"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel hint="Optional">Base branch</FieldLabel>
            {branches.length > 0 ? (
              <NexusSelect
                ariaLabel="Base branch"
                value={baseBranch}
                onValueChange={setBaseBranch}
                options={[
                  {
                    value: '',
                    label: gitStatus?.current_branch ?? workspace?.default_branch ?? 'HEAD',
                    hint: 'current',
                  },
                  ...branches.map((b) => ({
                    value: b.name,
                    label: b.name,
                    hint: b.is_current ? 'HEAD' : (b.upstream ?? undefined),
                  })),
                ]}
              />
            ) : (
              <Input
                value={baseBranch}
                onChange={(e) => setBaseBranch(e.target.value)}
                placeholder={gitStatus?.current_branch ?? workspace?.default_branch ?? 'HEAD'}
                className="font-mono"
              />
            )}
          </div>

          <div>
            <FieldLabel>Launch immediately</FieldLabel>
            <NexusSelect
              value={effectiveLaunch}
              onValueChange={setLaunchMode}
              options={[
                ...installedAgents.map((a) => ({
                  value: a.profile_id,
                  label: a.agent_name,
                  hint: a.version ?? 'installed',
                })),
                { value: '__shell__', label: 'Interactive terminal', hint: 'shell' },
                { value: '__none__', label: 'Empty worktree', hint: 'manual' },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
          <div className="flex items-center gap-1.5 text-[11.5px] text-[#8A8A8A]">
            {effectiveLaunch === '__shell__' ? (
              <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
            ) : effectiveLaunch === '__none__' ? (
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <AgentProviderIcon
                provider={
                  installedAgents.find((a) => a.profile_id === effectiveLaunch)?.provider ??
                  'generic_cli'
                }
                className="w-3.5 h-3.5 shrink-0"
              />
            )}
            <span>
              {effectiveLaunch === '__shell__'
                ? 'Opens a shell inside the new worktree'
                : effectiveLaunch === '__none__'
                  ? 'Creates worktree without starting a process'
                  : 'Starts the agent CLI directly inside an interactive pane'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!workspace || !name.trim() || submitting}
            >
              <GitBranch className="w-3.5 h-3.5" />
              {submitting ? 'Creating…' : 'Create worktree'}
            </Button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
