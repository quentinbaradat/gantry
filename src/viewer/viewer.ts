/**
 * The read-only viewer: a plan you can scroll, zoom, filter, fold, select and inspect,
 * and export as PNG, but not change. Built from core, render and this folder only (no
 * editor, no file / CSV / XLSX / autosave code); the bundle check in
 * tests/e2e/readonly.spec.ts holds that. src/embed builds the page-facing embed on it.
 */
import { setAllCollapsed as setAllCollapsedCmd } from '../core/commands';
import { todayN } from '../core/dates';
import { readProject } from '../core/format';
import { createIdGenerator } from '../core/ids';
import type { Project } from '../core/model';
import { isSummary, projectExtent } from '../core/project-index';
import { clamp } from '../core/text';
import { type Lang, browserLang, isLang, langFromTag } from '../i18n';
import { buildExportSVG } from '../render/export-svg';
import {
  COL_KEYS,
  type ColKey,
  ROW,
  type ViewRange,
  type ViewState,
  ZOOMS,
  type ZoomMode,
  headH,
} from '../render/view';
import { onScroll, pinH, renderAll, resetView } from './draw';
import { exportPNG } from './export-png';
import { type Instance, createBase, setLanguage } from './instance';
import { COL_MIN, fitProject, scrollToProject } from './navigation';
import { VIEWER_CHROME } from './shell';
import { type ThemeMode, isThemeMode, setThemeMode } from './theme';
import { ICONS, applyIcons } from './ui';

/** View preferences a page may keep for the reader (src/embed: sessionStorage, per plan URL). */
export interface ViewPrefs {
  /** Pixels per day. */
  ppd: number;
  /** Grid width and column widths. */
  gw: number;
  colW: Record<ColKey, number>;
  /** Folded summary rows (ids). */
  collapsed: string[];
  /** Scroll position and the drawn time range. */
  sl: number;
  st: number;
  vs: number;
  ve: number;
}

export type ZoomOption = ZoomMode | 'fit';
export const ZOOM_OPTIONS: readonly ZoomOption[] = ['day', 'week', 'month', 'quarter', 'fit'];
export type CollapsedOption = 'file' | 'all' | 'none';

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
  /** The toolbar (default true). */
  toolbar?: boolean;
  /** The PNG export button (default true). */
  png?: boolean;
  /** The task grid left of the chart (default true), and its width in pixels. */
  grid?: boolean;
  gridWidth?: number;
  /** Initial zoom (default 'week'); 'fit' shows the whole plan. */
  zoom?: ZoomOption;
  /** Folded groups: 'file' (as saved in the file, default), 'all', 'none'. */
  collapsed?: CollapsedOption;
  /** A "download the plan" link to this URL (default none). */
  downloadUrl?: string;
  /** Shows the full-screen button, which calls this. */
  onFullscreen?: () => void;
  /** View preferences to restore over the options above (zoom, widths, folding, scroll). */
  view?: Partial<ViewPrefs> | null;
  /** Called after a view preference changed (zoom, widths, folding, pins, theme). */
  onViewChange?: () => void;
}

export interface ViewerInstance extends Instance {
  /** The UI language in use. */
  readonly lang: Lang;
  /** Switches the UI language in place. */
  setLanguage(lang: Lang): void;
  /** The theme mode in use. */
  readonly theme: ThemeMode;
  /**
   * Sets the theme mode and redraws; the same mode again re-reads the host page's
   * --gantt-* tokens (call it after changing them).
   */
  setTheme(mode: ThemeMode): void;
  /** The project's name ('' when it has none). */
  readonly name: string;
  /** The current view preferences. */
  viewPrefs(): ViewPrefs;
  /** The height (px) that shows every row without a vertical scroll bar. */
  contentHeight(): number;
  /** The whole plan in the light theme, as SVG images of at most `pageRows` rows each (print). */
  printPages(pageRows: number): { pages: string[]; W: number };
  /** The full-screen button's state (the embed sets it). */
  setFullscreenState(on: boolean): void;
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

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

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
    keysNeedFocus: true,
  });
  c.P = P;
  resetView(c);
  const { S, V, els, host } = c;
  if (options.title) document.title = c.t.windowTitle(P.name || c.t.untitled);

  // Accessibility: a named region; the chart area takes the keyboard focus
  host.setAttribute('role', 'region');
  const name = () => c.t.regionLabel(c.P.name || c.t.untitled);
  host.setAttribute('aria-label', name());
  els.sc.tabIndex = 0;
  els.sc.setAttribute('aria-label', c.t.chartLabel);
  // a press in the chart focuses it (the pointer code may prevent the default focus)
  els.sc.addEventListener('pointerdown', () => {
    if (!els.sc.contains(c.root.activeElement)) els.sc.focus({ preventScroll: true });
  });

  // Options
  if (options.toolbar === false) host.classList.add('notoolbar');
  const bPng = host.querySelector<HTMLElement>('#bPng');
  if (options.png === false) bPng?.setAttribute('hidden', '');
  bPng?.addEventListener('click', () => void exportPNG(c));
  const bJson = host.querySelector<HTMLAnchorElement>('#bJson');
  if (bJson && options.downloadUrl) {
    bJson.href = options.downloadUrl;
    bJson.setAttribute('download', '');
    bJson.hidden = false;
  }
  const bFull = host.querySelector<HTMLElement>('#bFull');
  if (bFull && options.onFullscreen) {
    bFull.hidden = false;
    bFull.addEventListener('click', () => options.onFullscreen?.());
  }
  if (options.grid === false) {
    host.classList.add('nogrid');
    S.gw = 0;
  } else
    S.gw = fin(options.gridWidth)
      ? clamp(Math.round(options.gridWidth), 180, 2400)
      : clamp(Math.round((host.clientWidth || innerWidth) * 0.42), 200, 640);
  if (options.zoom && options.zoom !== 'fit') S.ppd = ZOOMS[options.zoom];
  if (options.collapsed === 'all' || options.collapsed === 'none') {
    renderAll(c); // indexes the document
    setAllCollapsedCmd(c.P, c.idx, options.collapsed === 'all');
  }

  // Saved view preferences win over the options
  const v = options.view;
  if (v) {
    if (fin(v.ppd)) S.ppd = clamp(v.ppd, 0.5, 90);
    if (fin(v.gw) && options.grid !== false) S.gw = clamp(v.gw, 180, 2400);
    if (v.colW)
      for (const k of COL_KEYS) {
        const w = v.colW[k];
        if (fin(w)) S.colW[k] = clamp(w, COL_MIN[k], 2400);
      }
    if (Array.isArray(v.collapsed)) {
      renderAll(c);
      const keep = new Set(v.collapsed);
      for (const t of c.P.tasks) if (isSummary(c.idx, t)) t.collapsed = keep.has(t.id);
    }
    if (fin(v.vs) && fin(v.ve) && v.ve > v.vs) {
      V.start = v.vs;
      V.end = v.ve;
    }
  }
  renderAll(c);
  if (v && fin(v.sl) && fin(v.st)) {
    els.sc.scrollLeft = v.sl;
    els.sc.scrollTop = v.st;
    onScroll(c);
  } else if (options.zoom === 'fit' && !v?.ppd) fitProject(c);
  else scrollToProject(c);
  observeResize();
  if (options.onViewChange) {
    const cb = options.onViewChange;
    c.hooks.viewChanged = () => cb();
    // scrolling is a view change too, once it settles
    let timer = 0;
    els.sc.addEventListener('scroll', () => {
      c.life.clearTimeout(timer);
      timer = c.life.setTimeout(cb, 300);
    });
  }
  c.hooks.langChanged = () => {
    host.setAttribute('aria-label', name());
    els.sc.setAttribute('aria-label', c.t.chartLabel);
  };

  let full = false;
  const api = {
    lang: { get: () => c.lang, enumerable: true },
    theme: { get: () => c.themeMode, enumerable: true },
    name: { get: () => c.P.name, enumerable: true },
    setLanguage: { value: (l: Lang) => isLang(l) && setLanguage(c, l), enumerable: true },
    setTheme: { value: (m: ThemeMode) => setThemeMode(c, m), enumerable: true },
    viewPrefs: {
      value: (): ViewPrefs => ({
        ppd: S.ppd,
        gw: S.gw,
        colW: { ...S.colW },
        collapsed: c.P.tasks.filter((t) => t.collapsed).map((t) => t.id),
        sl: els.sc.scrollLeft,
        st: els.sc.scrollTop,
        vs: V.start,
        ve: V.end,
      }),
      enumerable: true,
    },
    contentHeight: {
      value: () => host.clientHeight - els.sc.clientHeight + headH(c) + pinH(c) + (S.rows.length + 1) * ROW,
      enumerable: true,
    },
    printPages: {
      value: (pageRows: number) => {
        const e = projectExtent(c.P),
          days = e.max - e.min + 12;
        const { pages, W } = buildExportSVG(c, clamp(1250 / days, 0.5, 40), { light: true, pageRows });
        return { pages: pages ?? [], W };
      },
      enumerable: true,
    },
    setFullscreenState: {
      value: (on: boolean) => {
        if (!bFull || on === full) return;
        full = on;
        bFull.dataset.i18nTitle = on ? 'bExitFullscreen' : 'bFullscreen';
        bFull.title = on ? c.t.bExitFullscreen : c.t.bFullscreen;
        bFull.setAttribute('aria-label', bFull.title);
        bFull.setAttribute('aria-pressed', String(on));
        bFull.dataset.ic = on ? 'minimize' : 'maximize';
        delete bFull.dataset.done;
        bFull.querySelector('svg')?.remove();
        applyIcons(c, bFull.parentElement!);
      },
      enumerable: true,
    },
    debug: {
      value: {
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
      enumerable: true,
    },
  } satisfies PropertyDescriptorMap;
  return Object.defineProperties(inst, api) as ViewerInstance;
}
