import { describe, expect, it } from 'vitest';

import { issueToTask, parseIssueRef } from '@/features/github/githubIssue';

describe('GitHub issue import', () => {
  it('parses issue links and short refs', () => {
    expect(parseIssueRef('https://github.com/Potrix578/nexus/issues/12')).toEqual({
      owner: 'Potrix578',
      repo: 'nexus',
      number: 12,
    });
    expect(parseIssueRef('https://github.com/a/b/pull/7#discussion')).toEqual({
      owner: 'a',
      repo: 'b',
      number: 7,
    });
    expect(parseIssueRef('octo/repo.js#3')).toEqual({ owner: 'octo', repo: 'repo.js', number: 3 });
  });

  it('rejects anything that is not a GitHub issue', () => {
    expect(parseIssueRef('https://gitlab.com/a/b/issues/1')).toBeNull();
    expect(parseIssueRef('https://github.com/a/b')).toBeNull();
    expect(parseIssueRef('just text')).toBeNull();
  });

  it('builds a prompt with the source link and caps very long bodies', () => {
    const task = issueToTask({
      title: ' Crash on save ',
      body: 'x'.repeat(9000),
      html_url: 'https://github.com/a/b/issues/1',
    });
    expect(task.title).toBe('Crash on save');
    expect(task.prompt.startsWith('Crash on save\n\n')).toBe(true);
    expect(task.prompt).toContain('[…issue text truncated]');
    expect(task.prompt.endsWith('Source: https://github.com/a/b/issues/1')).toBe(true);
  });
});
