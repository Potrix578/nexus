/**
 * Turns a GitHub issue into a task. Uses the public REST API (no token), so it works for public
 * repositories; private ones answer 404 and the user is told to paste the text instead.
 * Issue text is untrusted input for an agent: it lands in the editable prompt field so it's
 * read before anything runs.
 */
export interface IssueRef {
  owner: string;
  repo: string;
  number: number;
}

export interface ImportedIssue {
  title: string;
  prompt: string;
  url: string;
}

const MAX_BODY = 8000;

/** Accepts https://github.com/owner/repo/issues/123 (or /pull/123) and owner/repo#123. */
export function parseIssueRef(input: string): IssueRef | null {
  const text = input.trim();
  const url = text.match(
    /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/(\d+)(?:[/?#].*)?$/i,
  );
  const short = text.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
  const m = url ?? short;
  if (!m) return null;
  return { owner: m[1]!, repo: m[2]!, number: Number(m[3]) };
}

export function issueToTask(issue: {
  title: string;
  body: string | null;
  html_url: string;
}): ImportedIssue {
  const body = (issue.body ?? '').trim();
  const clipped =
    body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n\n[…issue text truncated]` : body;
  return {
    title: issue.title.trim(),
    prompt: [issue.title.trim(), clipped, `Source: ${issue.html_url}`].filter(Boolean).join('\n\n'),
    url: issue.html_url,
  };
}

export async function fetchIssue(ref: IssueRef): Promise<ImportedIssue> {
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/issues/${ref.number}`,
    { headers: { Accept: 'application/vnd.github+json' } },
  );
  if (res.status === 404) {
    throw new Error(
      'Issue not found. Private repositories aren’t supported yet: paste the text instead.',
    );
  }
  if (res.status === 403) {
    throw new Error('GitHub rate limit reached. Try again in a few minutes.');
  }
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  return issueToTask(
    (await res.json()) as { title: string; body: string | null; html_url: string },
  );
}
