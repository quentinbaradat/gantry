// The legacy code, as one factory: createInstance() builds one Gantt editor inside a
// container element and returns its handle. Everything an instance owns (document and
// view state, selection, drag state, timers, listeners on window/document, styles,
// autosave) is created by the call and released by handle.destroy().
//
// At build time (and in the dev server) each `//#include` line is replaced by the
// file's content (scripts/vite/legacy-scope.ts). The sections share the factory's
// scope, as they shared the page's global scope when they were one classic script.
// Code moved out of legacy is deleted from the sections and imported here instead.
// See docs/ARCHITECTURE.md.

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
import { FONT, textW, fitText } from '../render/text-measure';
import STYLES from './styles.css?inline';
import SHELL from './shell.html?raw';

const DEFAULT_AUTOSAVE_KEY = 'gantt.autosave.v2';

export function createInstance(container, options = {}) {
  const opts = { autosaveKey: DEFAULT_AUTOSAVE_KEY, title: false, project: null, ...options };
  // The instance element: styles, the app and its overlays (menus, modals, toasts…) live in it.
  const host = document.createElement('div');
  host.className = 'gantt';
  host.dataset.theme = 'light';
  host.innerHTML = `<style>${STYLES}</style>${SHELL}`;
  container.appendChild(host);
  // Document, or the shadow root the instance is mounted in.
  const rootNode = host.getRootNode();
  const activeEl = () => rootNode.activeElement;
  const $ = (s) => host.querySelector(s);
  const $$ = (s) => [...host.querySelectorAll(s)];

  // Listeners on window and document, timers and frames: released by destroy().
  const life = new AbortController();
  const listen = (target, type, fn, o) =>
    target.addEventListener(type, fn, { ...(typeof o === 'object' ? o : { capture: !!o }), signal: life.signal });
  const timers = new Set(), frames = new Set();
  const setTimeout = (fn, ms) => { const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const clearTimeout = (id) => { timers.delete(id); window.clearTimeout(id); };
  const requestAnimationFrame = (fn) => { const id = window.requestAnimationFrame((t) => { frames.delete(id); fn(t); }); frames.add(id); return id; };
  const cancelAnimationFrame = (id) => { frames.delete(id); window.cancelAnimationFrame(id); };
  let resizeObs = null, destroyed = false;

  // Keyboard and page-wide events go to the instance last interacted with (pointer or
  // focus): the newest instance until then. Instances tell each other with an event.
  const token = {};
  let active = false;
  const activateInstance = () => { if (!active && !destroyed) document.dispatchEvent(new CustomEvent('gantt:activate', { detail: token })); };
  listen(document, 'gantt:activate', (e) => { active = e.detail === token; });
  host.addEventListener('pointerdown', activateInstance, true);
  host.addEventListener('focusin', activateInstance);
  activateInstance();

//#include 02-model.js
//#include 03-rendering.js
//#include 04-interactions.js
//#include 05-panels.js
//#include 06-persistence.js
//#include 07-boot.js

  boot();

  function destroy() {
    if (destroyed) return;
    flushAutosave();
    destroyed = true;
    active = false;
    life.abort();
    for (const id of timers) window.clearTimeout(id);
    for (const id of frames) window.cancelAnimationFrame(id);
    timers.clear(); frames.clear();
    resizeObs?.disconnect();
    host.remove();
  }

  return {
    element: host,
    destroy,
    get destroyed() { return destroyed; },
    get active() { return active; },
    // the test and debug surface (src/app/debug-api.ts)
    debug: {
      get project() { return P; },
      get state() { return S; },
      get view() { return V; },
      serialize, deserialize, isDirty, flushAutosave, renderAll, mkTask, colorOf, durationOf, projectExtent,
      vpW, vpH, headH, maxPins, exportPNG, exportXLSX, buildXLSX, buildExportSVG,
    },
  };
}
