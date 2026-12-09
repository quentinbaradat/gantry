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
import { type Lang, browserLang, isLang, langFromTag } from '../i18n';
import type { ViewRange, ViewState } from '../render/view';
import { renderAll } from './draw';
import { exportPNG } from './export-png';
import { type Instance, createBase } from './instance';
import { scrollToProject } from './navigation';
import { VIEWER_CHROME } from './shell';
import { type ThemeMode, isThemeMode, setThemeMode } from './theme';
import { ICONS } from './ui';

export interface ViewerOptions {
  /** A `.gantt.json` document: its text, or the parsed object (format 1 or 2). */
  project: unknown;
  /** Set document.title to the project name. */
  title?: boolean;
  /**
   * UI language ('fr' or 'en'). Default: the nearest `lang` attribute around the container
   * in the host page, else the browser language (fr* gives French, anything else English).
   */
  lang?: Lang;
  /**
   * 'light', 'dark', or 'auto' (default: follows the system setting). A host page with its
   * own light / dark switch sets it, and calls setTheme() when it changes.
   */
  theme?: ThemeMode;
}

export interface ViewerInstance extends Instance {
  /** The UI language in use. */
  readonly lang: Lang;
  /** The theme mode in use. */
  readonly theme: ThemeMode;
  /**
   * Sets the theme mode and redraws; the same mode again re-reads the host page's
   * --gantt-* tokens (call it after changing them).
   */
  setTheme(mode: ThemeMode): void;
  /** For tests and debugging: the live project and view state. Not a stable API. */
  readonly debug: {
    readonly project: Project;
    readonly state: ViewState;
    readonly view: ViewRange;
    exportPNG(): Promise<HTMLCanvasElement | null>;
  };
}

/** The viewer's language: the option, else the host page's nearest `lang` attribute, else the browser's. */
export function viewerLang(container: Element | ShadowRoot, option?: unknown): Lang {
  if (isLang(option)) return option;
  const el = container instanceof ShadowRoot ? container.host : container;
  const tag = el.closest('[lang]')?.getAttribute('lang');
  return tag ? langFromTag(tag) : browserLang();
}

/**
 * A read-only chart of `options.project` in `container`. Throws a FormatError (a code and
 * parameters: src/i18n `message` gives the text) when the document is invalid.
 */
export function createViewer(container: Element | ShadowRoot, options: ViewerOptions): ViewerInstance {
  const P = readProject(options.project, { today: todayN(), newId: createIdGenerator() });
  const lang = viewerLang(container, options.lang);
  const { c, inst, observeResize } = createBase(container, {
    chrome: VIEWER_CHROME,
    icons: ICONS,
    lang,
    theme: isThemeMode(options.theme) ? options.theme : 'auto',
  });
  c.P = P;
  if (options.title) document.title = c.t.windowTitle(P.name || c.t.untitled);
  c.S.gw = clamp(Math.round((c.host.clientWidth || innerWidth) * 0.42), 200, 640);
  c.host.querySelector('#bPng')?.addEventListener('click', () => void exportPNG(c));
  renderAll(c);
  scrollToProject(c);
  observeResize();
  Object.defineProperty(inst, 'theme', { get: () => c.themeMode, enumerable: true });
  return Object.assign(inst as Instance & { readonly theme: ThemeMode }, {
    lang,
    setTheme: (m: ThemeMode) => setThemeMode(c, m),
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
