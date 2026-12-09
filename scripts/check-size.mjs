// Size budgets of the shipped files (npm run size, part of npm run check, after the build).
// A budget is the size measured when it was set plus a margin, so that growth is a
// decision rather than a drift. Over budget: if the growth is intended, set the budget to
// the new size plus about 3% (rounded up to the kB) in BUDGETS below, and say why in the
// change; otherwise find what grew (build the previous sources and compare).
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
/** Bytes. Set at milestone 4 from gantt.html 290,754 (not minified) and gantt-viewer.js 81,894 (minified). */
const BUDGETS = {
  'dist/gantt.html': 300_000,
  'dist/gantt-viewer.js': 85_000,
};

let failed = false;
for (const [file, budget] of Object.entries(BUDGETS)) {
  let size;
  try {
    size = statSync(join(ROOT, file)).size;
  } catch {
    console.error(`size: ${file} is missing: run npm run build first`);
    failed = true;
    continue;
  }
  const gz = gzipSync(readFileSync(join(ROOT, file)), { level: 9 }).length;
  const pct = ((size / budget) * 100).toFixed(1);
  const line = `${file}: ${size.toLocaleString('en')} bytes (gzip ${gz.toLocaleString('en')}), ${pct}% of the ${budget.toLocaleString('en')} budget`;
  if (size > budget) {
    failed = true;
    console.error(`size: OVER BUDGET ${line}`);
  } else console.log(`size: ${line}`);
}
if (failed) {
  console.error(
    'size: if the growth is intended, raise the budget in scripts/check-size.mjs to the new size plus about 3% and say why; otherwise find what grew.',
  );
  process.exit(1);
}
