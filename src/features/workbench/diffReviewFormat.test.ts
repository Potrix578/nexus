import { describe, expect, it } from 'vitest';

import { formatDiffReviewPrompt } from '@/features/workbench/diffReviewFormat';

describe('formatDiffReviewPrompt', () => {
  it('formats inline diff annotations into a clear numbered agent instruction', () => {
    const out = formatDiffReviewPrompt([
      {
        id: '1',
        filePath: 'src/App.tsx',
        lineNumber: 42,
        codeLine: '  const value = foo();',
        comment: 'Handle null return value gracefully',
      },
      {
        id: '2',
        filePath: 'crates/nexus-core/src/lib.rs',
        lineNumber: 12,
        codeLine: 'pub fn run() {}',
        comment: 'Add doc comment',
      },
    ]);

    expect(out).toContain('1. `src/App.tsx:42`');
    expect(out).toContain('Code: `const value = foo();`');
    expect(out).toContain('Comment: Handle null return value gracefully');
    expect(out).toContain('2. `crates/nexus-core/src/lib.rs:12`');
  });

  it('returns empty string for empty list', () => {
    expect(formatDiffReviewPrompt([])).toBe('');
  });
});
