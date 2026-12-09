// The legacy scope: one ES module made of the section files below, in this order.
//
// At build time (and in the dev server) each `//#include` line is replaced by the
// file's content (scripts/vite/legacy-scope.ts). The sections share this module's
// scope, as they shared the page's global scope when they were one classic script.
// Code moved out of legacy is deleted from the sections and imported here instead.
// What the rest of the app needs from legacy is exported at the end and typed in
// scope.d.ts. See docs/ARCHITECTURE.md.

import { MONTHS, MONTHS_S, DOW, pad2, ymd2n, n2ymd, iso, fr, todayN, dow, monday, nearestMonday, isoWeek, parseIso, parseDateInput, workdays, addWorkdays } from '../core/dates';
import { HEX, safeColor, mix, contrastText, PALETTE } from '../core/colors';
import { esc, norm, clamp } from '../core/text';
import { $, $$ } from '../render/dom';
import { FONT, textW, fitText } from '../render/text-measure';

//#include 02-model.js
//#include 03-rendering.js
//#include 04-interactions.js
//#include 05-panels.js
//#include 06-persistence.js
//#include 07-boot.js

export { boot, P, S, V, serialize, deserialize, isDirty, flushAutosave, renderAll, mkTask, colorOf, durationOf, projectExtent, vpW, vpH, headH, maxPins, exportPNG, exportXLSX, buildXLSX, buildExportSVG };
