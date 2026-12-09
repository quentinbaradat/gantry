// Builds dist/ (gantt.html, gantt-viewer.js, gantt-viewer.html, gantt-validate.mjs) and the test pages
// (tests/pages -> dist-test/) before the run, unless GANTT_URL points the suite at another page.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export default function globalSetup() {
  if (process.env.GANTT_URL) {
    console.log(`e2e: testing GANTT_URL=${process.env.GANTT_URL} (no build)`);
    return;
  }
  const root = join(import.meta.dirname, '..', '..');
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  execFileSync(process.execPath, [vite, 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  for (const config of ['vite.viewer.config.ts', 'vite.viewer-page.config.ts', 'vite.cli.config.ts'])
    execFileSync(process.execPath, [vite, 'build', '--config', config, '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  for (const page of ['two', 'shadow', 'readonly', 'framed', 'host'])
    execFileSync(process.execPath, [vite, 'build', '--config', 'vite.pages.config.ts', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit', env: { ...process.env, GANTT_TEST_PAGE: page } });
}
