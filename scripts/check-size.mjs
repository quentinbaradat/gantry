// Size budgets of the shipped files (npm run size, part of npm run check, after the build).
// A budget is the size measured when it was set plus a margin, so that growth is a
// decision rather than a drift. Over budget: if the growth is intended, set the budget to
// the new size plus about 3% (rounded up to the kB) in BUDGETS below, and say why in the
// change; otherwise find what grew (build the previous sources and compare).
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
/**
 * Bytes. Set at milestone 4 from gantt.html 290,754 (not minified) and gantt-viewer.js
 * 81,894 (minified). Raised at milestone 5 (measured: gantt.html 299,029, gantt-viewer.js
 * 101,060, gantt-viewer.html 103,603, gantt-validate.mjs 35,717):
 * - gantt-viewer.js +19 kB: it became the embed product. The embed layer (src/embed:
 *   mounting, loading and error states, sizing, full screen, print, view memory, options,
 *   its CSS) is about 12 kB; the viewer's options and view preferences about 3 kB; the
 *   new strings in both languages about 1.5 kB; container queries and focus styles the rest.
 * - gantt.html +8 kB (not minified): the shared string tables (the embed's messages are in
 *   the viewer table, which the editor ships too), the container-query CSS, the dialog focus
 *   trap and the indent message, the light print path.
 * - gantt-viewer.html and gantt-validate.mjs: new files (the standalone page is the embed
 *   bundle plus its page; the CLI is core + i18n, not minified so it can be read).
 * Raised at milestone 6 (measured: gantt.html 309,754, gantt-viewer.js 108,423,
 * gantt-viewer.html 111,266, gantt-validate.mjs 34,993, licence banners included: about
 * 150 to 220 bytes each):
 * - gantt-viewer.js +7 kB: accessibility (table roles and row descriptions, the keyboard
 *   additions, focus return, field labels, the contrast guard, the live region, focus and
 *   reduced-motion CSS) about 4 kB; the column layout (names, narrow widths, data-columns)
 *   and the wrapping toolbar about 2.5 kB; the version string.
 * - gantt.html +10 kB (not minified): the same shared code, plus the menus' keyboard, the
 *   help's new rows and version line in both languages.
 * - gantt-validate.mjs is smaller: the embed's texts left the shared table.
 * Raised for 1.1.0, step 1 (measured: gantt.html 337,136, gantt-viewer.js 113,393,
 * gantt-viewer.html 116,219, gantt-validate.mjs 41,984):
 * - gantt-validate.mjs +7 kB (not minified): format 3 in core (reading and checking custom
 *   fields, iterations, effort, custom values, columns and filters; the migration; the writer's
 *   new lines) and its messages in both languages.
 * - gantt-viewer.js +5 kB: the same format code (the viewer reads plans with it), the plan's
 *   column order and hidden columns (viewer/columns.ts, the header reordering), progress off.
 * - gantt.html +27 kB (not minified): the same shared code, plus the column chooser, the
 *   empty start and the example, progress off in the panels, the help and the exports (CSV,
 *   and the workbook's columns, figures and legends), their strings in both languages, the CSS.
 * Raised for 1.1.0, step 2 (measured: gantt.html 378,472, gantt-viewer.js 127,216,
 * gantt-viewer.html 130,039, gantt-validate.mjs 44,192):
 * - gantt-viewer.js +14 kB: effort sums and custom values (core/fields.ts, render/columns.ts),
 *   the columns made generic (effort and custom columns: header cells, widths, narrow layout,
 *   cells, export image), the filter control and chips (viewer/filter.ts) and data-filter,
 *   the status totals, the details and tooltip fields, their strings in both languages, CSS.
 * - gantt.html +41 kB (not minified): the same shared code, plus the custom columns' manager,
 *   inline editing of effort and custom values (a select for a list), the panels' fields, the
 *   chooser's custom columns, the exports' effort and custom columns, the editor strings.
 * - gantt-validate.mjs +2 kB: the viewer string table it ships grew (effort, filters).
 *
 * Raised for 1.1.0, step 3 (measured: gantt.html 409,760, gantt-viewer.js 133,814,
 * gantt-viewer.html 136,636, gantt-validate.mjs 45,108):
 * - gantt-viewer.js +7 kB: iterations (core/iterations.ts, the header rows and boundary lines
 *   in render/iterations.ts, the bands' zoom and keyboard toolbar in viewer/iterations.ts),
 *   the PI and Sprint columns and filters, their strings in both languages, CSS.
 * - gantt.html +33 kB (not minified): the same shared code, plus the iterations panel and its
 *   generator, the Excel iteration rows and summary table, CSV columns, the editor strings.
 * - gantt-validate.mjs +1 kB: the viewer string table it ships grew (iterations).
 *
 * Raised for 1.2.0, step 1, file format 4 (measured: gantt.html 423,248, gantt-viewer.js
 * 139,145, gantt-viewer.html 141,889, gantt-validate.mjs 57,446):
 * - gantt-validate.mjs +12 kB (not minified, comments kept: about 3 kB of it): format 4 in
 *   core (the members each object knows, in format 4 and, fixed, in format 3; collecting
 *   and writing back the unknown ones in
 *   canonical order, the 3 to 4 migration that drops them, minor, requires, generator and
 *   $schema), the CLI's warnings, --strict and the minor note, the new messages.
 * - gantt-viewer.js +5 kB: the same format code (the viewer reads plans with it), the notice
 *   of a newer minor revision (viewer/notice.ts, its CSS), the refusal of unknown features,
 *   the strings in both languages.
 * - gantt.html +13 kB (not minified) over the 1.1.0 release: the same shared code, the
 *   editor's generator, the empty name shown through planName; it had about 13 kB of margin
 *   left, now used up, so raised by the usual 3%.
 *
 * Raised for 1.2.0, step 2, Microsoft Project XML (measured: gantt.html 456,482; the other
 * files unchanged, the viewer has none of it):
 * - gantt.html +33 kB (not minified): the MSPDI export (io/mspdi.ts: the document builder,
 *   field ids, calendar) and import (io/mspdi-file.ts: DOMParser reading, dates, links
 *   checked against the scheduling rule, owners, effort, custom fields, an RTF-to-text
 *   reader, the report), the open path's XML branch, the menu entry and icon, the report's
 *   CSS, and the export, refusal and report strings in both languages.
 */
const BUDGETS = {
  'dist/gantt.html': 470_000,
  'dist/gantt-viewer.js': 143_000,
  'dist/gantt-viewer.html': 146_000,
  'dist/gantt-validate.mjs': 59_000,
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
