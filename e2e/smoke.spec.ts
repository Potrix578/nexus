import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

const mock = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'mock-tauri.js'),
  'utf8',
);

/** Labels exactly as the command palette lists the views. */
const VIEWS = [
  'Orchestration (DAG)',
  'Overview',
  'Agents',
  'Sessions',
  'Settings',
  'Terminals',
  'Code Review',
  'Usage',
];

async function openApp(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(mock);
  await page.goto('/');
  await expect(page.getByText('acme-api').first()).toBeVisible();
  return errors;
}

async function goTo(page: Page, label: string) {
  await page.keyboard.press('Control+k');
  await page.keyboard.type(label);
  await page.keyboard.press('Enter');
}

test('every view renders without crashing', async ({ page }) => {
  const errors = await openApp(page);
  for (const label of VIEWS) {
    await goTo(page, label);
    // Lazy views show a skeleton first; give them a moment, then make sure no error boundary won.
    await page.waitForTimeout(600);
    await expect(page.getByText('recovered from a UI error'), `view: ${label}`).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('approval requests can be approved from the toast', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __resolved: unknown[] }).__resolved = [];
  });
  const errors = await openApp(page);
  // Record the IPC call the Approve button makes.
  await page.evaluate(() => {
    const w = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: unknown) => Promise<unknown> };
      __resolved: unknown[];
    };
    const original = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'resolve_approval') w.__resolved.push(args);
      return original(cmd, args);
    };
  });
  await page.evaluate(() => {
    const w = window as unknown as { __listeners?: number[] } & Record<string, unknown>;
    const now = new Date().toISOString();
    for (const h of w.__listeners ?? []) {
      (w[`_${h}`] as ((e: unknown) => void) | undefined)?.({
        event: 'nexus://event',
        id: 0,
        payload: {
          type: 'approval_requested',
          approval: {
            id: 'ap-e2e',
            workspace_id: 'ws-1',
            mission_id: 'm-1',
            task_id: 't-3',
            session_id: null,
            kind: 'agent_launch',
            title: 'Run the e2e task?',
            description: 'Smoke test approval',
            payload: {},
            status: 'pending',
            decision_scope: null,
            decided_at: null,
            created_at: now,
          },
          timestamp: now,
        },
      });
    }
  });
  const toastRegion = page.getByRole('region', { name: 'Notifications' });
  await expect(toastRegion.getByText('Run the e2e task?')).toBeVisible();
  await toastRegion.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __resolved: unknown[] }).__resolved))
    .toEqual([{ approvalId: 'ap-e2e', scope: 'once' }]);
  expect(errors).toEqual([]);
});

test('Best of N runs one task per chosen agent', async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(() => {
    const w = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: unknown) => Promise<unknown> };
      __calls: Array<{ cmd: string; args: unknown }>;
    };
    w.__calls = [];
    const original = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (['create_mission', 'create_task', 'start_mission'].includes(cmd)) {
        w.__calls.push({ cmd, args });
        if (cmd === 'create_mission') {
          const input = (args as { input: { name: string } }).input;
          return { id: 'm-bo', name: input.name, workspace_id: 'ws-1', status: 'draft' };
        }
        return null;
      }
      return original(cmd, args);
    };
  });

  await page.keyboard.press('Control+k');
  await page.keyboard.type('Best of N');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Best of N' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('Add a Redis rate limiter').fill('Fix the login bug');
  await dialog.getByPlaceholder('Describe what to build').fill('Users get logged out on refresh.');
  const run = dialog.getByRole('button', { name: /Run on/ });
  await dialog.getByRole('checkbox', { name: /Claude Code/ }).click();
  await expect(run).toBeDisabled(); // one agent isn't a comparison
  await dialog.getByRole('checkbox', { name: /OpenAI Codex/ }).click();
  await expect(run).toBeEnabled();
  await run.click();

  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __calls: Array<{ cmd: string }> }).__calls.map((c) => c.cmd),
      ),
    )
    .toEqual(['create_mission', 'create_task', 'create_task', 'start_mission']);
  const calls = await page.evaluate(
    () => (window as unknown as { __calls: Array<{ cmd: string; args: unknown }> }).__calls,
  );
  expect(JSON.stringify(calls[0]!.args)).toContain('Best of 2: Fix the login bug');
  expect(errors).toEqual([]);
});
