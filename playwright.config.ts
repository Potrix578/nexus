import { defineConfig } from '@playwright/test';

/**
 * UI smoke tests: the real frontend against a fake Tauri bridge (e2e/fixtures/mock-tauri.js).
 * Locally they reuse the installed Google Chrome; CI installs Playwright's Chromium.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:1430',
    viewport: { width: 1480, height: 920 },
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  webServer: {
    command: 'npx vite --port 1430 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:1430',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
