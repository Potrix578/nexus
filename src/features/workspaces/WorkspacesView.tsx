import { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';

import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FieldLabel,
  Input,
  NexusSelect,
  PageHeader,
  Textarea,
} from '@/design-system/primitives';
import { cn } from '@/design-system/cn';
import { formatIpcError, nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';
import type { ApprovalPolicy, WorkspacePermissionPolicy } from '@/types/nexus';

export function WorkspacesView() {
  const {
    workspaces,
    activeWorkspaceId,
    workspaceGitStatus,
    selectWorkspace,
    addWorkspaceWithPicker,
    addWorkspaceByPath,
    removeWorkspace,
    updateWorkspacePolicy,
    refreshWorkspaceGit,
    openTerminal,
    openContextExternally,
    gitInfo,
    setError,
  } = useNexusStore();

  const [manualPath, setManualPath] = useState('');
  const [copyFilesText, setCopyFilesText] = useState('');
  const [setupCmdsText, setSetupCmdsText] = useState('');
  const [savingSetup, setSavingSetup] = useState(false);
  const [savedSetup, setSavedSetup] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingWs, setRemovingWs] = useState(false);

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;
  const gitStatus = activeWs ? workspaceGitStatus[activeWs.id] : undefined;

  useEffect(() => {
    if (!activeWs) return;
    let mounted = true;
    void nexusApi
      .getWorktreeSetupConfig(activeWs.id)
      .then((cfg) => {
        if (!mounted) return;
        setCopyFilesText(cfg.copy_files.join('\n'));
        setSetupCmdsText(cfg.setup_commands.join('\n'));
      })
      .catch(() => {
        if (!mounted) return;
        setCopyFilesText('');
        setSetupCmdsText('');
      });
    return () => {
      mounted = false;
    };
  }, [activeWs]);

  const updatePolicyField = (patch: Partial<WorkspacePermissionPolicy>) => {
    if (!activeWs) return;
    void updateWorkspacePolicy(activeWs.id, {
      ...activeWs.permission_policy,
      ...patch,
    });
  };

  const handleSaveSetup = async () => {
    if (!activeWs) return;
    setSavingSetup(true);
    try {
      await nexusApi.saveWorktreeSetupConfig(activeWs.id, {
        copy_files: copyFilesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        setup_commands: setupCmdsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setSavedSetup(true);
      setTimeout(() => setSavedSetup(false), 1800);
    } catch (err) {
      setError(formatIpcError(err));
    } finally {
      setSavingSetup(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0B0E]">
      <PageHeader
        title="Repositories"
        meta={gitInfo?.installed ? gitInfo.version : undefined}
      >
        <Input
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && manualPath.trim()) {
              void addWorkspaceByPath(manualPath.trim());
              setManualPath('');
            }
          }}
          placeholder="Paste local repository path…"
          className="w-60 h-8 font-mono text-[11.5px]"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={!manualPath.trim()}
          onClick={() => {
            void addWorkspaceByPath(manualPath.trim());
            setManualPath('');
          }}
        >
          Add path
        </Button>
        <Button size="sm" variant="primary" onClick={() => void addWorkspaceWithPicker()}>
          <Plus className="w-3.5 h-3.5" />
          Browse folder
        </Button>
      </PageHeader>

      {workspaces.length === 0 ? (
        <div className="flex-1 flex items-center justify-center nx-ambient-canvas">
          <EmptyState
            icon={<FolderGit2 className="w-5 h-5 text-[#F4F4F6]" aria-hidden="true" />}
            title="No repositories yet"
            description="Add a real local Git repository to isolate agent tasks in dedicated worktrees, review diffs, and run missions."
            action={
              <Button variant="primary" size="md" onClick={() => void addWorkspaceWithPicker()}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Select local repository
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-76 border-r border-white/[0.08] bg-[#101015] overflow-y-auto overscroll-contain p-3 space-y-1.5 shrink-0">
            {workspaces.map((ws) => {
              const st = workspaceGitStatus[ws.id];
              const isSelected = ws.id === activeWs?.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => void selectWorkspace(ws.id)}
                  className={cn(
                    'w-full text-left p-3 rounded-[9px] border cursor-pointer transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    isSelected
                      ? 'bg-[#191920] border-white/[0.16]'
                      : 'bg-transparent border-transparent hover:bg-white/[0.045] hover:border-white/[0.08]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#F4F4F6] truncate">
                      {ws.name}
                    </span>
                    {st?.current_branch && (
                      <Badge tone="neutral" className="font-mono">
                        <GitBranch className="w-2.5 h-2.5" aria-hidden="true" />
                        {st.current_branch}
                      </Badge>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-[#7F7F8E] truncate mt-1">
                    {ws.root_path}
                  </div>
                </button>
              );
            })}
          </div>

          {activeWs && (
            <div className="flex-1 overflow-y-auto overscroll-contain p-7 space-y-6 nx-ambient-canvas">
              <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
                <div className="min-w-0">
                  <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[#F4F4F6] truncate">
                    {activeWs.name}
                  </h2>
                  <p className="font-mono text-[11.5px] text-[#8E8E9C] mt-0.5 truncate">
                    {activeWs.root_path}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void openContextExternally(activeWs.id, 'explorer')}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Explorer
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void refreshWorkspaceGit(activeWs.id)}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Refresh Git
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void openTerminal({
                        cwd: activeWs.root_path,
                        title: activeWs.name,
                        workspaceId: activeWs.id,
                      })
                    }
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Terminal
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmRemoveOpen(true)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.085] border border-white/[0.1] rounded-[12px] overflow-hidden">
                <div className="p-4 bg-[#131318]">
                  <div className="text-[11px] font-medium text-[#8E8E9C]">Repository</div>
                  <div className="text-[13.5px] font-semibold mt-1 text-[#F4F4F6]">
                    {gitStatus?.is_git_repo ? 'Valid Git repo' : 'Not initialized'}
                  </div>
                </div>
                <div className="p-4 bg-[#131318]">
                  <div className="text-[11px] font-medium text-[#8E8E9C]">Active branch</div>
                  <div className="text-[13.5px] font-mono text-[#F4F4F6] mt-1">
                    {gitStatus?.current_branch ?? '—'}
                  </div>
                </div>
                <div className="p-4 bg-[#131318]">
                  <div className="text-[11px] font-medium text-[#8E8E9C]">HEAD commit</div>
                  <div className="text-[13.5px] font-mono text-[#A4A4B2] mt-1">
                    {gitStatus?.head_commit ? gitStatus.head_commit.slice(0, 10) : '—'}
                  </div>
                </div>
                <div className="p-4 bg-[#131318]">
                  <div className="text-[11px] font-medium text-[#8E8E9C]">Working tree</div>
                  <div className="text-[13.5px] font-mono mt-1 tabular-nums">
                    {gitStatus?.is_dirty ? (
                      <span className="text-[#D7D7D7]">
                        {gitStatus.changed_files_count} mod · {gitStatus.untracked_files_count} new
                      </span>
                    ) : (
                      <span className="text-[#D1D1D1]">Clean</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Worktree Automatic Setup (.nexus.json) */}
              <div className="p-5 rounded-[12px] nx-surface space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-[#FAFAFA]" />
                    <div>
                      <h3 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
                        Automatic Worktree Setup (<code className="font-mono">.nexus.json</code>)
                      </h3>
                      <p className="text-[11.5px] text-[#8A8A8A]">
                        Automatically copies local gitignored files and runs bootstrap commands
                        whenever a new isolated worktree is created.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={savingSetup}
                    onClick={() => void handleSaveSetup()}
                  >
                    {savedSetup ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
                    {savedSetup ? 'Saved .nexus.json' : 'Save setup'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel hint="One relative path per line">
                      Files to copy into new worktrees
                    </FieldLabel>
                    <Textarea
                      rows={3}
                      value={copyFilesText}
                      onChange={(e) => setCopyFilesText(e.target.value)}
                      placeholder={'.env\n.env.local\n.npmrc'}
                      className="font-mono text-[12px]"
                    />
                  </div>
                  <div>
                    <FieldLabel hint="Runs visibly in a Setup terminal tab">
                      Post-create setup commands
                    </FieldLabel>
                    <Textarea
                      rows={3}
                      value={setupCmdsText}
                      onChange={(e) => setSetupCmdsText(e.target.value)}
                      placeholder={'npm install\n# or pnpm install --frozen-lockfile'}
                      className="font-mono text-[12px]"
                    />
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-[12px] nx-surface space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#FAFAFA]" />
                  <h3 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
                    Workspace permission policy
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel>Agent launch policy</FieldLabel>
                    <NexusSelect
                      value={activeWs.permission_policy.agent_launch}
                      onValueChange={(v) =>
                        updatePolicyField({ agent_launch: v as ApprovalPolicy })
                      }
                      options={[
                        { value: 'ask_before_run', label: 'Ask before launch', hint: 'default' },
                        { value: 'allow_isolated_worktree', label: 'Auto-allow in isolated worktree' },
                        { value: 'deny', label: 'Deny all launches' },
                      ]}
                    />
                  </div>
                  <div>
                    <FieldLabel>Protected Git integration</FieldLabel>
                    <NexusSelect
                      value={activeWs.permission_policy.protected_git_ops}
                      onValueChange={(v) =>
                        updatePolicyField({ protected_git_ops: v as ApprovalPolicy })
                      }
                      options={[
                        { value: 'ask_before_run', label: 'Always require approval' },
                        { value: 'deny', label: 'Block automated integration' },
                        { value: 'allow_isolated_worktree', label: 'Allow non-protected branches' },
                      ]}
                    />
                  </div>
                  <div>
                    <FieldLabel>Claude Code permission mode</FieldLabel>
                    <NexusSelect
                      value={activeWs.permission_policy.claude_permission_mode}
                      onValueChange={(v) => updatePolicyField({ claude_permission_mode: v })}
                      options={[
                        { value: 'acceptEdits', label: 'acceptEdits', hint: 'scoped edits' },
                        { value: 'plan', label: 'plan', hint: 'read-only' },
                        { value: 'auto', label: 'auto', hint: 'adaptive' },
                        { value: 'dontAsk', label: 'dontAsk', hint: 'deny prompts' },
                        { value: 'manual', label: 'manual' },
                      ]}
                    />
                  </div>
                  <div>
                    <FieldLabel hint="Comma-separated">Protected branches</FieldLabel>
                    <Input
                      value={activeWs.permission_policy.protected_branches.join(', ')}
                      onChange={(e) =>
                        updatePolicyField({
                          protected_branches: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmRemoveOpen && activeWs !== null}
        onOpenChange={setConfirmRemoveOpen}
        title="Remove repository"
        description="Unregister this repository from NEXUS? Your local files and Git history on disk will not be deleted."
        detail={activeWs ? `${activeWs.name} — ${activeWs.root_path}` : undefined}
        confirmLabel="Remove repository"
        danger
        busy={removingWs}
        onConfirm={async () => {
          if (!activeWs) return;
          setRemovingWs(true);
          try {
            await removeWorkspace(activeWs.id);
            setConfirmRemoveOpen(false);
          } finally {
            setRemovingWs(false);
          }
        }}
      />
    </div>
  );
}
