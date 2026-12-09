import { defineConfig } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

// The MkDocs integration on built example sites (npm run test:mkdocs). Build them first:
// npm run build && npm run mkdocs:build (needs Python with mkdocs and mkdocs-material, see
// integrations/mkdocs/example/requirements.txt). Without them every test is skipped with a
// message. One static server per variant (tests/mkdocs/variants.json): each site's
// site_url names its port and path.
const VARIANTS: Record<string, { port: number; path: string }> = JSON.parse(
  readFileSync(new URL('./tests/mkdocs/variants.json', import.meta.url), 'utf8'),
);
const missing = Object.keys(VARIANTS).filter(
  (name) => !existsSync(new URL(`./integrations/mkdocs/build/${name}/index.html`, import.meta.url)),
);
if (missing.length)
  console.log(
    `test:mkdocs: no built site for ${missing.join(', ')}: those tests are skipped. Build them with ` +
      'npm run build && npm run mkdocs:build (Python with integrations/mkdocs/example/requirements.txt).',
  );

export default defineConfig({
  testDir: 'tests/mkdocs',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 90_000,
  reporter: [['list'], ...(process.env.CI ? [['github'] as const] : [])],
  webServer: Object.entries(VARIANTS).map(([name, v]) => ({
    command: `node scripts/serve.mjs ${v.port} ${v.path}=integrations/mkdocs/build/${name}`,
    port: v.port,
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore' as const,
  })),
  use: { trace: 'off' },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'msedge', use: { browserName: 'chromium', channel: 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
