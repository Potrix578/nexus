export interface DiffReviewAnnotation {
  id: string;
  filePath: string;
  lineNumber: number;
  codeLine: string;
  comment: string;
}

export function formatDiffReviewPrompt(annotations: DiffReviewAnnotation[]): string {
  if (annotations.length === 0) return '';
  const lines: string[] = [
    'Please address the following code review comments on the current changes:',
    '',
  ];
  annotations.forEach((ann, idx) => {
    lines.push(`${idx + 1}. \`${ann.filePath}:${ann.lineNumber}\``);
    const trimmedCode = ann.codeLine.trim();
    if (trimmedCode) {
      lines.push(`   Code: \`${trimmedCode.slice(0, 140)}\``);
    }
    lines.push(`   Comment: ${ann.comment.trim()}`);
  });
  return lines.join('\n');
}
