import { useState } from 'react';
import { Github } from 'lucide-react';

import { Button, Input } from '@/design-system/primitives';
import { fetchIssue, parseIssueRef, type ImportedIssue } from '@/features/github/githubIssue';

/** "Paste an issue link → Import" row that fills a task's title and prompt. */
export function IssueImport({ onImport }: { onImport: (issue: ImportedIssue) => void }) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string | null; done: string | null }>({
    busy: false,
    error: null,
    done: null,
  });
  const ref = parseIssueRef(value);

  const run = async () => {
    if (!ref) return;
    setState({ busy: true, error: null, done: null });
    try {
      const issue = await fetchIssue(ref);
      onImport(issue);
      setState({
        busy: false,
        error: null,
        done: `Imported ${ref.owner}/${ref.repo}#${ref.number}`,
      });
      setValue('');
    } catch (err) {
      setState({
        busy: false,
        error: err instanceof Error ? err.message : String(err),
        done: null,
      });
    }
  };

  return (
    <div>
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void run();
            }
          }}
          placeholder="Import from a GitHub issue: link or owner/repo#123"
          aria-label="GitHub issue link"
          spellCheck={false}
        />
        <Button variant="secondary" disabled={!ref || state.busy} onClick={() => void run()}>
          <Github className="w-3.5 h-3.5" />
          {state.busy ? 'Importing…' : 'Import'}
        </Button>
      </div>
      {state.error && <p className="mt-1.5 text-[12px] text-[#F87171]">{state.error}</p>}
      {state.done && (
        <p className="mt-1.5 text-[12px] text-[#9A9AA8]">
          {state.done}. Check the prompt before running.
        </p>
      )}
    </div>
  );
}
