import { describe, expect, it } from 'vitest';

import { DAG_TEMPLATES } from '@/features/orchestration/dagTemplates';
import { wouldCreateCycle } from '@/features/orchestration/dagUtils';
import type { TaskDependency } from '@/types/nexus';

describe('DAG_TEMPLATES', () => {
  it('defines valid acyclic workflow templates with unique task keys', () => {
    expect(DAG_TEMPLATES.length).toBeGreaterThanOrEqual(3);
    for (const tpl of DAG_TEMPLATES) {
      const keys = new Set(tpl.tasks.map((t) => t.key));
      expect(keys.size).toBe(tpl.tasks.length);

      const fakeTasks = tpl.tasks.map((t) => ({ id: t.key }));
      const built: TaskDependency[] = [];
      for (const [up, down] of tpl.edges) {
        expect(keys.has(up)).toBe(true);
        expect(keys.has(down)).toBe(true);
        expect(wouldCreateCycle(fakeTasks, built, up, down)).toBe(false);
        built.push({
          id: `${up}->${down}`,
          mission_id: tpl.id,
          upstream_task_id: up,
          downstream_task_id: down,
        });
      }
    }
  });
});
