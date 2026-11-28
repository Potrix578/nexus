import { getVersion } from '@tauri-apps/api/app';

import { isTauriRuntime, nexusApi } from '@/services/ipc';
import { toast } from '@/stores/toastStore';

const ISSUES_URL = 'https://github.com/Potrix578/nexus/issues/new';

/** Builds a pre-filled GitHub issue so reports always say which version and OS they're about. */
export async function buildFeedbackUrl(): Promise<string> {
  let version = 'unknown';
  try {
    if (isTauriRuntime()) version = await getVersion();
  } catch {
    // Older capability sets may not allow app:version; the report still works without it.
  }
  const body = [
    '**What happened?**',
    '',
    '',
    '**What did you expect?**',
    '',
    '',
    '---',
    `NEXUS ${version}`,
    `${navigator.userAgent}`,
  ].join('\n');
  const params = new URLSearchParams({ body });
  return `${ISSUES_URL}?${params.toString()}`;
}

export async function sendFeedback(): Promise<void> {
  const url = await buildFeedbackUrl();
  try {
    if (isTauriRuntime()) await nexusApi.openExternalUrl(url);
    else window.open(url, '_blank', 'noopener');
  } catch (err) {
    toast({
      tone: 'error',
      title: 'Couldn’t open the browser',
      description: err instanceof Error ? err.message : String(err),
    });
  }
}
