import { defineConfig } from '@playwright/test';

// Browser suite for dist/gantt.html (built in global setup), or for GANTT_URL if set.
// The page is opened from file:// as users do. Each legacy section is one test (the 19
// sections that share one page are steps of one test); see tests/e2e/helpers.ts.
//
// Workers: PW_WORKERS (a number, or a share of the cores such as '50%'), else 1. The spec
// files are independent (each test opens its own browser context; files go to
// testInfo.outputPath or a temporary directory; the static server is read-only), so they run
// in parallel, one file per worker; the tests of a file keep their order. One worker by
// default: memory is short on some machines, and the @perf timing budgets measure the other
// workers' load in parallel runs (full render 43-68 ms instead of 14-38 ms in Firefox and
// WebKit), so performance.spec.ts skips itself when there is more than one worker (that run
// is then reported as partial by the parity reporter). CI keeps one worker per browser job:
// the strict parity verdict needs every section, @perf included, in the same run.
// For the inner loop: npm run test:quick (check + Chrome without @perf; PW_WORKERS=2 halves it).
const workersEnv = process.env.PW_WORKERS;
const WORKERS = workersEnv ? (workersEnv.endsWith('%') ? workersEnv : Number(workersEnv)) : 1;

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: WORKERS,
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
