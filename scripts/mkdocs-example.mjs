// Builds the MkDocs example site (integrations/mkdocs/example) with the current viewer.
//   node scripts/mkdocs-example.mjs            the example as written -> example/site/
//   node scripts/mkdocs-example.mjs --matrix   the test variants (tests/mkdocs/variants.json)
//                                              -> integrations/mkdocs/build/<name>/
// First copies dist/gantt-viewer.js (npm run build) and the glue script into
// example/docs/assets/gantt/ (not committed). Needs Python with mkdocs and mkdocs-material
// (integrations/mkdocs/example/requirements.txt): MKDOCS_PYTHON, else the virtualenv
// integrations/mkdocs/.venv, else python3 / python on the PATH.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const MK = join(ROOT, 'integrations', 'mkdocs');
const EX = join(MK, 'example');

/** The test variants (tests/mkdocs): a port each, and what differs from the example. */
const VARIANTS = JSON.parse(readFileSync(join(ROOT, 'tests', 'mkdocs', 'variants.json'), 'utf8'));

function python() {
  if (process.env.MKDOCS_PYTHON) return process.env.MKDOCS_PYTHON;
  for (const p of [join(MK, '.venv', 'Scripts', 'python.exe'), join(MK, '.venv', 'bin', 'python')])
    if (existsSync(p)) return p;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function copyAssets() {
  const viewer = join(ROOT, 'dist', 'gantt-viewer.js');
  if (!existsSync(viewer)) throw new Error('dist/gantt-viewer.js is missing: run npm run build first');
  const dir = join(EX, 'docs', 'assets', 'gantt');
  mkdirSync(dir, { recursive: true });
  copyFileSync(viewer, join(dir, 'gantt-viewer.js'));
  copyFileSync(join(MK, 'gantt-mkdocs.js'), join(dir, 'gantt-mkdocs.js'));
}

function mkdocs(config) {
  execFileSync(python(), ['-m', 'mkdocs', 'build', '--strict', '--quiet', '-f', config], {
    cwd: EX,
    stdio: 'inherit',
    // mkdocs 1.6 and Material 9.7+ print a notice about their successors on every build
    env: { ...process.env, NO_MKDOCS_2_WARNING: '1' },
  });
}

copyAssets();
if (process.argv.includes('--matrix')) {
  for (const [name, v] of Object.entries(VARIANTS)) {
    const out = join(MK, 'build', name);
    rmSync(out, { recursive: true, force: true });
    // a config next to mkdocs.yml (same relative paths) that inherits it
    const cfg = join(EX, `.build-${name}.yml`);
    writeFileSync(
      cfg,
      [
        `INHERIT: ${v.config}`,
        `site_url: http://127.0.0.1:${v.port}${v.path}`,
        `use_directory_urls: ${v.dirUrls}`,
        `site_dir: ../build/${name}`,
        '',
      ].join('\n'),
    );
    try {
      mkdocs(cfg);
    } finally {
      rmSync(cfg, { force: true });
    }
    console.log(`mkdocs: ${name} -> integrations/mkdocs/build/${name} (http://127.0.0.1:${v.port}${v.path})`);
  }
} else {
  mkdocs('mkdocs.yml');
  console.log('mkdocs: example -> integrations/mkdocs/example/site');
}
