// Builds dist/gantt.html (vite build) before the run, unless GANTT_URL points the suite at another page.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export default function globalSetup() {
  if (process.env.GANTT_URL) {
    console.log(`e2e: testing GANTT_URL=${process.env.GANTT_URL} (no build)`);
    return;
  }
  const root = join(import.meta.dirname, '..', '..');
  execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
}
