import { Suspense, lazy, useEffect } from 'react';

import { AppShell } from '@/components/layout/AppShell';
import { AgentsView } from '@/features/agents/AgentsView';
import { CommandCenterView } from '@/features/command-center/CommandCenterView';
import { GitWorktreesView } from '@/features/git/GitWorktreesView';
import { OrchestrationStudio } from '@/features/orchestration/OrchestrationStudio';
import { TaskInspector } from '@/features/orchestration/TaskInspector';
import { UsageView } from '@/features/platform/PlatformViews';
import { SessionsView } from '@/features/sessions/SessionsView';
import { SettingsView } from '@/features/settings/SettingsView';
import { TerminalsView } from '@/features/terminals/TerminalsView';
import { RightContextRail } from '@/features/workbench/RightContextRail';
import { WorkbenchView } from '@/features/workbench/WorkbenchView';
import { WorkspacesView } from '@/features/workspaces/WorkspacesView';
import { Skeleton } from '@/design-system/primitives';
import { useNexusStore } from '@/stores/useNexusStore';

// Monaco (~4 MB) is only needed by these two views, so it loads on first visit.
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
        return (
          <Suspense fallback={<ViewLoading />}>
            <CodeReviewView />
          </Suspense>
        );
      case 'editor':
        return (
          <Suspense fallback={<ViewLoading />}>
            <EditorView />
          </Suspense>
        );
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

  return <AppShell center={renderCenter()} inspector={renderInspector()} />;
}
