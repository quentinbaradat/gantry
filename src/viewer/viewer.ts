/**
 * The read-only viewer: a plan you can scroll, zoom, filter, fold, select and inspect,
 * and export as PNG, but not change. Built from core, render and this folder only (no
 * editor, no file / CSV / XLSX / autosave code); the bundle check in
 * tests/e2e/readonly.spec.ts holds that.
 */
import { todayN } from '../core/dates';
import { readProject } from '../core/format';
import { createIdGenerator } from '../core/ids';
import type { Project } from '../core/model';
import { clamp } from '../core/text';
import type { ViewRange, ViewState } from '../render/view';
import { renderAll } from './draw';
import { exportPNG } from './export-png';
import { type Instance, createBase } from './instance';
import { scrollToProject } from './navigation';
import { VIEWER_CHROME } from './shell';
import { ICONS } from './ui';

export interface ViewerOptions {
  /** A `.gantt.json` document: its text, or the parsed object (format 1 or 2). */
  project: unknown;
  /** Set document.title to the project name. */
  title?: boolean;
}

export interface ViewerInstance extends Instance {
  /** For tests and debugging: the live project and view state. Not a stable API. */
  readonly debug: {
    readonly project: Project;
    readonly state: ViewState;
    readonly view: ViewRange;
    exportPNG(): Promise<HTMLCanvasElement | null>;
  };
}

/** A read-only chart of `options.project` in `container`. Throws a FormatError when the document is invalid. */
export function createViewer(container: Element | ShadowRoot, options: ViewerOptions): ViewerInstance {
  const P = readProject(options.project, { today: todayN(), newId: createIdGenerator() });
  const { c, inst, observeResize } = createBase(container, { chrome: VIEWER_CHROME, icons: ICONS });
  c.P = P;
  if (options.title) document.title = (P.name || 'Sans titre') + ' — Gantt';
  c.S.gw = clamp(Math.round((c.host.clientWidth || innerWidth) * 0.42), 200, 640);
  c.host.querySelector('#bPng')?.addEventListener('click', () => void exportPNG(c));
  renderAll(c);
  scrollToProject(c);
  observeResize();
  return Object.assign(inst, {
    debug: {
      get project() {
        return c.P;
      },
      get state() {
        return c.S;
      },
      get view() {
        return c.V;
      },
      exportPNG: () => exportPNG(c),
    },
  });
}
