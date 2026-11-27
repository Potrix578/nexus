import {
  ArrowRight,
  Bot,
  Columns2,
  FolderGit2,
  GitBranch,
  Plus,
  Terminal as TerminalIcon,
} from 'lucide-react';

import { Badge, Button, PageHeader, StatusDot } from '@/design-system/primitives';
import { useNexusStore } from '@/stores/useNexusStore';
import { TerminalTabs } from '@/features/terminals/TerminalTabs';

export function TerminalsView() {
  const {
    terminals,
    openTerminal,
    openShellInWorkbench,
    launchAgentInWorkbench,
    addWorkspaceWithPicker,
    workspaces,
    worktrees,
    activeWorkspaceId,
    activeWorktreeId,
    workspaceGitStatus,
    detectedAgents,
    setActiveNav,
  } = useNexusStore();

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;
  const activeWt = activeWorktreeId
    ? (worktrees.find((w) => w.id === activeWorktreeId) ?? null)
    : null;
  const activeGit = activeWs ? workspaceGitStatus[activeWs.id] : undefined;
  const installedAgents = detectedAgents.filter((a) => a.installed);
  const activeRepoWorktrees = activeWs
    ? worktrees.filter((w) => w.workspace_id === activeWs.id && w.status !== 'cleaned')
    : [];

  const handleLaunch = (cwd?: string, title?: string, worktreeId?: string | null) => {
    if (!activeWs) return;
    void openTerminal({
      cwd: cwd ?? activeWt?.path ?? activeWs.root_path,
      title: title ?? (activeWt ? activeWt.branch_name.replace(/^nexus\//, '') : activeWs.name),
      workspaceId: activeWs.id,
      worktreeId: worktreeId !== undefined ? worktreeId : (activeWt?.id ?? null),
    });
  };

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Terminals"
        subtitle="Native interactive PTY shells inside your repositories and isolated Git worktrees."
        meta={terminals.length > 0 ? `${terminals.length} open` : undefined}
      >
        {activeWs && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setActiveNav('workbench');
              void openShellInWorkbench({
                workspaceId: activeWs.id,
                worktreeId: activeWt?.id ?? null,
              });
            }}
          >
            <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            Open in Split Workspace
          </Button>
        )}
        <Button size="sm" variant="primary" disabled={!activeWs} onClick={() => handleLaunch()}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          New terminal
        </Button>
      </PageHeader>

      {terminals.length === 0 ? (
        <div className="flex-1 overflow-y-auto overscroll-contain nx-ambient-canvas flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-[740px] space-y-6">
            {/* Architectural Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-[12px] bg-[#16161C] border border-white/[0.12] text-[#F4F4F6] flex items-center justify-center shrink-0">
                  <TerminalIcon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[#F4F4F6] leading-tight truncate">
                    {activeWs ? `Interactive Shells — ${activeWs.name}` : 'Interactive PTY Terminals'}
                  </h2>
                  <p className="text-[12.5px] text-[#9A9AA8] mt-1">
                    {activeWs
                      ? 'Spawn native shells or coding agents with full ANSI color, history, and worktree isolation.'
                      : 'Connect a local Git repository first to open interactive shells and split panes.'}
                  </p>
                </div>
              </div>
              {activeWs && (
                <Badge tone="cyan" className="font-mono shrink-0">
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  {activeWt
                    ? activeWt.branch_name.replace(/^nexus\//, '')
                    : (activeGit?.current_branch ?? activeWs.default_branch ?? 'main')}
                </Badge>
              )}
            </div>

            {!activeWs ? (
              <div>
                <button
                  type="button"
                  onClick={() => void addWorkspaceWithPicker()}
                  className="nx-btn-hero w-full h-11 rounded-[9px] inline-flex items-center justify-center gap-2 text-[13px] font-semibold cursor-pointer"
                >
                  <FolderGit2 className="w-4 h-4" aria-hidden="true" />
                  Add local Git repository
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                {/* Primary Launch Actions (Zero nested cards) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleLaunch()}
                    className="nx-btn-hero h-15 px-4.5 rounded-[12px] flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 text-left">
                      <TerminalIcon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold leading-tight">
                          New Interactive Shell
                        </div>
                        <div className="text-[11px] text-black/65 truncate mt-0.5 font-mono">
                          {activeWt ? activeWt.branch_name.replace(/^nexus\//, '') : activeWs.name}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav('workbench');
                      void openShellInWorkbench({
                        workspaceId: activeWs.id,
                        worktreeId: activeWt?.id ?? null,
                      });
                    }}
                    className="nx-surface-interactive h-15 px-4.5 rounded-[12px] flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                  >
                    <div className="flex items-center gap-3 min-w-0 text-left">
                      <Columns2 className="w-5 h-5 text-[#E4E4EC] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[#F4F4F6] leading-tight">
                          Open Split Workspace
                        </div>
                        <div className="text-[11px] text-[#8E8E9C] truncate mt-0.5">
                          Side-by-side terminals, diffs & preview
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8E8E9C] shrink-0" aria-hidden="true" />
                  </button>
                </div>

                {/* Quick Launch Detected Agents */}
                {installedAgents.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[12px] font-medium text-[#8E8E9C]">
                      Quick launch agent CLI
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {installedAgents.map((agent) => (
                        <button
                          key={agent.profile_id}
                          type="button"
                          onClick={() => {
                            setActiveNav('workbench');
                            void launchAgentInWorkbench({
                              workspaceId: activeWs.id,
                              worktreeId: activeWt?.id ?? null,
                              profileId: agent.profile_id,
                            });
                          }}
                          className="nx-surface-interactive h-11 px-3.5 rounded-[10px] flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <StatusDot kind="done" />
                            <Bot className="w-4 h-4 text-[#E4E4EC] shrink-0" aria-hidden="true" />
                            <span className="text-[13px] font-medium text-[#F4F4F6] truncate">
                              {agent.agent_name}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#A4A4B2] shrink-0">
                            {agent.version?.split(' ')[0] ?? 'ready'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick Context Chips (Primary + Active Worktrees) */}
                {activeRepoWorktrees.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                    <h3 className="text-[12px] font-medium text-[#8E8E9C]">
                      Spawn directly inside a worktree
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLaunch(activeWs.root_path, activeWs.name, null)}
                        className="h-7.5 px-3 rounded-full bg-[#15151B] border border-white/[0.11] hover:border-white/[0.26] hover:bg-[#1D1D25] text-[11.5px] font-mono text-[#E4E4EC] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                      >
                        <GitBranch className="w-3 h-3" aria-hidden="true" />
                        {activeGit?.current_branch ?? activeWs.default_branch ?? 'main'}
                      </button>
                      {activeRepoWorktrees.slice(0, 6).map((wt) => (
                        <button
                          key={wt.id}
                          type="button"
                          onClick={() =>
                            handleLaunch(wt.path, wt.branch_name.replace(/^nexus\//, ''), wt.id)
                          }
                          className="h-7.5 px-3 rounded-full bg-[#15151B] border border-white/[0.11] hover:border-white/[0.26] hover:bg-[#1D1D25] text-[11.5px] font-mono text-[#E4E4EC] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                        >
                          <GitBranch className="w-3 h-3" aria-hidden="true" />
                          {wt.branch_name.replace(/^nexus\//, '')}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Quiet Keyboard Shortcut Strip */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-white/[0.075] text-[11px] text-[#8E8E9C]">
              <span className="flex items-center gap-1.5">
                <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                  Ctrl+D
                </kbd>
                Split right
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                  Ctrl+Shift+D
                </kbd>
                Split down
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                  Ctrl+`
                </kbd>
                Bottom dock
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="font-mono text-[11px] px-1.5 py-[1px] rounded bg-[#14141A] border border-white/[0.12] text-[#D4D4DC]">
                  Ctrl+K
                </kbd>
                Commands
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          <TerminalTabs />
        </div>
      )}
    </div>
  );
}
