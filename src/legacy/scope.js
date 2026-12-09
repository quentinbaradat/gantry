// The legacy scope: one ES module made of the section files below, in this order.
//
// At build time (and in the dev server) each `//#include` line is replaced by the
// file's content (scripts/vite/legacy-scope.ts). The sections share this module's
// scope, as they shared the page's global scope when they were one classic script.
// Code moved out of legacy is deleted from the sections and imported here instead.
// What the rest of the app needs from legacy is exported at the end and typed in
// scope.d.ts. See docs/ARCHITECTURE.md.

import { MONTHS, MONTHS_S, DOW, pad2, ymd2n, n2ymd, iso, fr, todayN, dow, monday, nearestMonday, isoWeek, parseDateInput, workdays } from '../core/dates';
import { safeColor, mix, contrastText, PALETTE } from '../core/colors';
import { esc, norm, clamp } from '../core/text';
// The model, scheduling, history, commands and file format: imported as namespaces
// (IX.getTask(idx, id)…) so that the legacy wrappers of the same name do not collide.
// The bundler resolves `NS.name` statically: no namespace object exists at run time.
import { createIdGenerator } from '../core/ids';
import * as IX from '../core/project-index';
import * as SCHED from '../core/schedule';
import * as PROJ from '../core/project';
import * as HIST from '../core/history';
import * as CMD from '../core/commands';
import { messageFr } from '../core/messages';
import * as FMT from '../core/format';
import { $, $$ } from '../render/dom';
import { FONT, textW, fitText } from '../render/text-measure';

//#include 02-model.js
//#include 03-rendering.js
//#include 04-interactions.js
//#include 05-panels.js
//#include 06-persistence.js
//#include 07-boot.js

export { boot, P, S, V, serialize, deserialize, isDirty, flushAutosave, renderAll, mkTask, colorOf, durationOf, projectExtent, vpW, vpH, headH, maxPins, exportPNG, exportXLSX, buildXLSX, buildExportSVG };
