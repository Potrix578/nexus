import { Suspense, lazy, useEffect } from 'react';

import { AppShell } from '@/components/layout/AppShell';
import { RightContextRail } from '@/features/workbench/RightContextRail';
import { WorkbenchView } from '@/features/workbench/WorkbenchView';
import { Skeleton } from '@/design-system/primitives';
import { useNexusStore } from '@/stores/useNexusStore';
import { checkForUpdates } from '@/lib/updates';
import { useMissionBudgetGuard } from '@/features/budget/missionBudget';

// Monaco (~4 MB) is only needed by these two views, so it loads on first visit.
// Only the workspace (the start screen) ships in the startup bundle; every other view, including
// React Flow for the DAG, loads the first time it's opened.
const AgentsView = lazy(() =>
  import('@/features/agents/AgentsView').then((m) => ({ default: m.AgentsView })),
);
const CommandCenterView = lazy(() =>
  import('@/features/command-center/CommandCenterView').then((m) => ({
    default: m.CommandCenterView,
  })),
);
const GitWorktreesView = lazy(() =>
  import('@/features/git/GitWorktreesView').then((m) => ({ default: m.GitWorktreesView })),
);
const OrchestrationStudio = lazy(() =>
  import('@/features/orchestration/OrchestrationStudio').then((m) => ({
    default: m.OrchestrationStudio,
  })),
);
const TaskInspector = lazy(() =>
  import('@/features/orchestration/TaskInspector').then((m) => ({ default: m.TaskInspector })),
);
const UsageView = lazy(() =>
  import('@/features/platform/PlatformViews').then((m) => ({ default: m.UsageView })),
);
const SessionsView = lazy(() =>
  import('@/features/sessions/SessionsView').then((m) => ({ default: m.SessionsView })),
);
const SettingsView = lazy(() =>
  import('@/features/settings/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const TerminalsView = lazy(() =>
  import('@/features/terminals/TerminalsView').then((m) => ({ default: m.TerminalsView })),
);
const WorkspacesView = lazy(() =>
  import('@/features/workspaces/WorkspacesView').then((m) => ({ default: m.WorkspacesView })),
);
const CodeReviewView = lazy(() =>
  import('@/features/code-review/CodeReviewView').then((m) => ({ default: m.CodeReviewView })),
);
const EditorView = lazy(() =>
  import('@/features/editor/EditorView').then((m) => ({ default: m.EditorView })),
);

function ViewLoading() {
  return (
    <div
      className="h-full flex flex-col bg-[#0E0E12] p-6 gap-4"
      role="status"
      aria-label="Loading view"
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-8 w-44" />
      </div>
      <div className="flex-1 grid grid-cols-[220px_1fr] gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
          <Skeleton className="h-7 w-11/12" />
          <Skeleton className="h-7 w-3/4" />
        </div>
        <div className="space-y-2.5 p-4 rounded-[12px] bg-[#0A0A0D] border border-white/[0.08]">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const activeNav = useNexusStore((s) => s.activeNav);
  const bootstrap = useNexusStore((s) => s.bootstrap);
  const selectedTaskId = useNexusStore((s) => s.selectedTaskId);
  const activeWorkspaceId = useNexusStore((s) => s.activeWorkspaceId);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void bootstrap().then((fn) => {
      if (disposed) fn();
      else cleanup = fn;
    });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [bootstrap]);

  // Stops running missions that hit the spending limit set in Orchestration.
  useMissionBudgetGuard();

  // Quietly look for a newer release a few seconds after launch (no-op in the browser preview).
  useEffect(() => {
    const timer = window.setTimeout(() => void checkForUpdates({ silent: true }), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  const renderCenter = () => {
    switch (activeNav) {
      case 'workbench':
        return <WorkbenchView />;
      case 'command_center':
        return <CommandCenterView />;
      case 'workspaces':
        return <WorkspacesView />;
      case 'orchestration':
        return <OrchestrationStudio />;
      case 'agents':
        return <AgentsView />;
      case 'sessions':
        return <SessionsView />;
      case 'terminals':
        return <TerminalsView />;
      case 'git_worktrees':
        return <GitWorktreesView />;
      case 'code_review':
        return <CodeReviewView />;
      case 'editor':
        return <EditorView />;
      case 'usage':
        return <UsageView />;
      case 'settings':
        return <SettingsView />;
    }
  };

  const renderInspector = () => {
    if (activeNav === 'workbench' && activeWorkspaceId) {
      return <RightContextRail />;
    }
    if (activeNav === 'orchestration' && selectedTaskId) {
      return <TaskInspector />;
    }
    return undefined;
  };

  const inspector = renderInspector();
  return (
    <AppShell
      center={<Suspense fallback={<ViewLoading />}>{renderCenter()}</Suspense>}
      inspector={inspector && <Suspense fallback={null}>{inspector}</Suspense>}
    />
  );
}
