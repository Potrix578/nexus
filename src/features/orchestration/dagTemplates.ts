import type { TaskExecutionMode, TaskPriority } from '@/types/nexus';

export interface DagTemplateTask {
  key: string;
  title: string;
  description: string;
  prompt: string;
  execution_mode: TaskExecutionMode;
  priority: TaskPriority;
  pos_x: number;
  pos_y: number;
}

export interface DagTemplateDef {
  id: string;
  name: string;
  summary: string;
  max_concurrency: number;
  tasks: DagTemplateTask[];
  edges: Array<[string, string]>;
}

export const DAG_TEMPLATES: DagTemplateDef[] = [
  {
    id: 'feature-parallel-tests-review',
    name: 'Feature + Tests → Review',
    summary: 'Implements the feature and writes tests in parallel, followed by a final read-only code review.',
    max_concurrency: 2,
    tasks: [
      {
        key: 'impl',
        title: 'Implement feature',
        description: 'Build the core implementation in an isolated worktree.',
        prompt:
          'Implement the requested feature cleanly following the existing repository architecture, strict types, and error handling conventions.',
        execution_mode: 'write_isolated',
        priority: 'high',
        pos_x: 80,
        pos_y: 80,
      },
      {
        key: 'tests',
        title: 'Write test suite',
        description: 'Add unit & integration test coverage in parallel.',
        prompt:
          'Design and add focused unit and integration tests covering happy paths, edge cases, and regressions for this feature.',
        execution_mode: 'write_isolated',
        priority: 'normal',
        pos_x: 80,
        pos_y: 280,
      },
      {
        key: 'review',
        title: 'Final verification & review',
        description: 'Run full checks and summarize readiness.',
        prompt:
          'Inspect the codebase, verify typecheck, linting, and test commands, and produce a concise review summary highlighting any remaining risks.',
        execution_mode: 'read_only',
        priority: 'normal',
        pos_x: 440,
        pos_y: 180,
      },
    ],
    edges: [
      ['impl', 'review'],
      ['tests', 'review'],
    ],
  },
  {
    id: 'investigate-fix-verify',
    name: 'Investigate → Fix → Verify',
    summary: 'Sequential bug-fixing pipeline: read-only root-cause analysis, isolated fix, and regression verification.',
    max_concurrency: 2,
    tasks: [
      {
        key: 'diagnose',
        title: 'Root-cause investigation',
        description: 'Trace the bug without modifying files.',
        prompt:
          'Investigate the reported issue in read-only mode. Identify the exact root cause, affected files, and a minimal safe fix strategy.',
        execution_mode: 'read_only',
        priority: 'high',
        pos_x: 60,
        pos_y: 160,
      },
      {
        key: 'fix',
        title: 'Apply isolated fix',
        description: 'Implement the fix and regression test in a dedicated worktree.',
        prompt:
          'Apply the minimal targeted fix for the diagnosed issue and add a regression test that fails without the fix.',
        execution_mode: 'write_isolated',
        priority: 'critical',
        pos_x: 380,
        pos_y: 160,
      },
      {
        key: 'verify',
        title: 'Regression verification',
        description: 'Validate build, tests, and edge cases.',
        prompt:
          'Run the repository test suite and static checks to verify the fix introduces zero regressions.',
        execution_mode: 'read_only',
        priority: 'normal',
        pos_x: 700,
        pos_y: 160,
      },
    ],
    edges: [
      ['diagnose', 'fix'],
      ['fix', 'verify'],
    ],
  },
  {
    id: 'security-perf-audit',
    name: 'Security + Performance Audit',
    summary: 'Two parallel read-only specialist audits feeding into a consolidated remediation plan.',
    max_concurrency: 2,
    tasks: [
      {
        key: 'sec',
        title: 'Security audit',
        description: 'Check auth, path confinement, injection, secrets, and permissions.',
        prompt:
          'Perform a thorough read-only security audit of the repository: input validation, path traversal, command execution, secret handling, and dependency risks.',
        execution_mode: 'read_only',
        priority: 'high',
        pos_x: 80,
        pos_y: 80,
      },
      {
        key: 'perf',
        title: 'Performance audit',
        description: 'Identify hot paths, bundle bloat, and unnecessary work.',
        prompt:
          'Perform a read-only performance audit covering startup latency, rendering bottlenecks, memory usage, and I/O hot paths.',
        execution_mode: 'read_only',
        priority: 'normal',
        pos_x: 80,
        pos_y: 280,
      },
      {
        key: 'plan',
        title: 'Prioritized remediation plan',
        description: 'Synthesize findings into actionable next tasks.',
        prompt:
          'Synthesize the highest-impact security and performance improvements into a prioritized engineering action plan.',
        execution_mode: 'read_only',
        priority: 'normal',
        pos_x: 440,
        pos_y: 180,
      },
    ],
    edges: [
      ['sec', 'plan'],
      ['perf', 'plan'],
    ],
  },
];
