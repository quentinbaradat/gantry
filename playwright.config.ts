import { defineConfig } from '@playwright/test';

// Browser suite for dist/gantt.html (built in global setup), or for GANTT_URL if set.
// The page is opened from file:// as users do. Each legacy section is one test (the 19
// sections that share one page are steps of one test); see tests/e2e/helpers.ts.
//
// Workers: PW_WORKERS (a number, or a share of the cores such as '50%'), else 2 in CI
// (4-core runners: each worker drives a browser of several processes) and 1 locally (memory
// is short on some machines). The spec files are independent (each test opens its own
// browser context; files go to testInfo.outputPath or a temporary directory; the static
// server is read-only), so they run in parallel, one file per worker; the tests of a file
// keep their order.
//
// The @perf timing budgets measure the other workers' load in parallel runs (full render
// 43-68 ms instead of 14-38 ms in Firefox and WebKit). So each browser is two projects:
// `chrome` runs everything else, and its teardown project `chrome-perf` runs the @perf test
// after it, alone. `--project=chrome` runs both; the parity reporter counts `chrome-perf`
// as `chrome`, so a browser still gets one strict verdict. (Run one browser per invocation
// with several workers, as CI does: with all four at once, a browser's perf project can
// overlap another browser's tests.)
// A teardown project runs whatever file or --grep filter is given: add --no-deps to leave the
// @perf test out (npm run test:quick does).
// For the inner loop: npm run test:quick (check + Chrome without @perf; PW_WORKERS=2 halves it).
const workersEnv = process.env.PW_WORKERS;
const WORKERS = workersEnv
  ? workersEnv.endsWith('%')
    ? workersEnv
    : Number(workersEnv)
  : process.env.CI
    ? 2
    : 1;
const BROWSERS = [
  { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
  { name: 'msedge', use: { browserName: 'chromium', channel: 'msedge' } },
  { name: 'firefox', use: { browserName: 'firefox' } },
  { name: 'webkit', use: { browserName: 'webkit' } },
] as const;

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
  projects: BROWSERS.flatMap((b) => [
    { name: b.name, use: { ...b.use }, grepInvert: /@perf/, teardown: `${b.name}-perf` },
    { name: `${b.name}-perf`, use: { ...b.use }, grep: /@perf/ },
  ]),
});
