import { defineConfig } from '@playwright/test';

// Browser suite for dist/gantt.html (built in global setup), or for GANTT_URL if set.
// The page is opened from file:// as users do. Each legacy section is one test (the 19
// sections that share one page are steps of one test); see tests/e2e/helpers.ts.
//
// One worker by default, as the legacy script ran: the checks drive real pointer drags with
// fixed waits and two of them are timing budgets (@perf). In parallel runs the budgets
// measured the other workers' load (full render 43-68 ms instead of 14-38 ms in Firefox and
// WebKit). For a quick functional run: `npx playwright test --grep-invert @perf --workers=4`.
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  reporter: [
    ['list'],
    ...(process.env.CI ? [['github'] as const] : []),
    ['html', { open: 'never' }],
    ['./tests/e2e/parity/check-count-reporter.ts'],
  ],
  // The embed checks (tests/e2e/embed.spec.ts) need http: fetch() of a plan file is refused
  // from file://. A zero-dependency static server over the repository (scripts/serve.mjs).
  webServer: {
    command: 'node scripts/serve.mjs 8931 /=.',
    url: 'http://127.0.0.1:8931/tests/embed/blank.html',
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
  },
  use: {
    // Pages are created by helpers.fresh() with the legacy settings (1500x860, fr-FR,
    // Europe/Paris), not by the `page` fixture. Tracing is off: it skews the timing checks
    // (turn it on for debugging with --trace on).
    trace: 'off',
  },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'msedge', use: { browserName: 'chromium', channel: 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
