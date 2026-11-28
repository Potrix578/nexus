/**
 * In-app updates via the Tauri updater plugin. Releases publish a signed `latest.json` on GitHub
 * (see .github/workflows/release.yml); the app only installs packages signed with the key whose
 * public half is in tauri.conf.json, so a tampered download is rejected.
 */
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

import { isTauriRuntime } from '@/services/ipc';
import { dismissToast, toast } from '@/stores/toastStore';

let checking = false;

async function install(update: Update): Promise<void> {
  const id = 'nexus-update';
  let total = 0;
  let received = 0;
  toast({ id, title: `Downloading NEXUS ${update.version}…`, duration: null });
  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') total = event.data.contentLength ?? 0;
      if (event.event === 'Progress') {
        received += event.data.chunkLength;
        if (total > 0) {
          toast({
            id,
            title: `Downloading NEXUS ${update.version}…`,
            description: `${Math.round((received / total) * 100)}%`,
            duration: null,
          });
        }
      }
    });
    dismissToast(id);
    await relaunch();
  } catch (err) {
    toast({
      id,
      tone: 'error',
      title: 'Update failed',
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Looks for a newer release. `silent` (used at startup) only speaks up when an update exists;
 * the manual command also reports "up to date" and errors.
 */
export async function checkForUpdates({ silent }: { silent: boolean }): Promise<void> {
  if (!isTauriRuntime() || checking) return;
  checking = true;
  try {
    const update = await check();
    if (!update) {
      if (!silent) toast({ tone: 'success', title: 'NEXUS is up to date' });
      return;
    }
    toast({
      id: 'nexus-update',
      title: `NEXUS ${update.version} is available`,
      description: update.body ? update.body.split('\n').find((l) => l.trim()) : undefined,
      duration: null,
      actions: [
        { label: 'Restart to update', primary: true, onClick: () => void install(update) },
        { label: 'Later', onClick: () => {} },
      ],
    });
  } catch (err) {
    if (!silent) {
      toast({
        tone: 'error',
        title: 'Couldn’t check for updates',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  } finally {
    checking = false;
  }
}
