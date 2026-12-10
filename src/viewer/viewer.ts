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
import { readColumns } from './columns';
import { cleanFilters, type Filters, parseFilterSpec } from '../core/fields';
import { hasCol, isFieldCol } from '../render/columns';
import { buildExportSVG } from '../render/export-svg';
import {
  type ColKey,
  ROW,
  type ViewRange,
  type ViewState,
  ZOOMS,
  type ZoomMode,
  headH,
} from '../render/view';
import type { Ctx } from './context';
import { onScroll, pinH, reindex, renderAll, resetView } from './draw';
import { exportPNG } from './export-png';
import { type Instance, createBase, setLanguage } from './instance';
import { colContentW, colMin, fitProject, scrollToProject } from './navigation';
import { VIEWER_CHROME } from './shell';
import { type ThemeMode, isThemeMode, setThemeMode } from './theme';
import { ICONS, applyIcons } from './ui';

/** View preferences a page may keep for the reader (src/embed: sessionStorage, per plan URL). */
export interface ViewPrefs {
  /** Pixels per day. */
  ppd: number;
  /** Grid width and column widths. */
  gw: number;
  colW: Record<string, number>;
  /** Column filters (values kept by column key). */
  filters: Filters;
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
  /**
   * The grid columns to show (the task name always is). Default: all that fit; in a narrow
   * container the duration, number, end, owner and start columns go first, in that order.
   */
  columns?: readonly ColKey[];
  /**
   * The initial column filters: `column=value|value;column=value` (column: owner, a custom
   * field's name or field:<id>), or the values by column key. Default: the plan's saved ones.
   */
  filter?: string | Filters;
  /** Called with the text of each entry of `filter` that is ignored (it names no column). */
  onWarning?: (message: string) => void;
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
  /** Lays the chart out again for the container's current size, now (the embed calls it after setting the height). */
  relayout(): void;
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

/** The built-in columns a narrow viewer gives up, in this order, after the custom fields (last first). */
export const COLUMN_DROP_ORDER: readonly ColKey[] = [
  'sprint',
  'pi',
  'effort',
  'dur',
  'wbs',
  'end',
  'owner',
  'start',
];

/**
 * The viewer's default grid: the plan's columns (its saved view: order, hidden columns,
 * widths), the task names in full (up to about a third of the width), then the other
 * columns at their saved or content width while the grid stays within 60% of the container
 * (and leaves the chart at least 220 px); what does not fit is hidden, in
 * COLUMN_DROP_ORDER. `columns` fixes the set instead (in the plan's order); `gridWidth` the
 * width.
 */
function layoutColumns(c: Ctx, columns: readonly ColKey[] | undefined, gridWidth: number | undefined): void {
  const { S } = c;
  const W = c.host.clientWidth || innerWidth;
  const maxGrid = gridWidth ?? Math.max(160, Math.round(Math.min(W * 0.6, W - 220)));
  const plan = readColumns(c.P, c.P.view.columns);
  const nat: Record<string, number> = {};
  for (const k of plan.order) {
    const w = plan.widths[k];
    nat[k] = w != null ? clamp(Math.round(w), colMin(k), 2400) : Math.max(colMin(k), colContentW(c, k, true));
    if (w == null && (k === 'owner' || isFieldCol(k))) nat[k] = Math.min(nat[k], 180);
  }
  const width = (k: ColKey) => nat[k] ?? 0;
  const nameW = Math.min(width('name'), Math.max(160, Math.round(W * 0.38)));
  const chosen = plan.order.filter(
    (k) => k === 'name' || (hasCol(c.P, k) && (columns ? columns.includes(k) : !plan.hidden.has(k))),
  );
  let shown = chosen;
  const others = () => shown.reduce((a, k) => a + (k === 'name' ? 0 : width(k)), 0);
  if (!columns)
    for (const k of [...chosen.filter(isFieldCol).reverse(), ...COLUMN_DROP_ORDER]) {
      if (others() + nameW + 1 <= maxGrid) break;
      shown = shown.filter((x) => x !== k);
    }
  S.colOrder = plan.order;
  S.hiddenCols = new Set(plan.order.filter((k) => !shown.includes(k)));
  S.narrowCols = new Set(chosen.filter((k) => !shown.includes(k)));
  for (const k of plan.order) if (k !== 'name') S.colW[k] = width(k);
  S.gw = gridWidth ?? Math.min(others() + nameW + 1, maxGrid);
  S.colW.name = Math.max(colMin('name'), S.gw - 1 - others());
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
    keysNeedFocus: true,
  });
  c.P = P;
  resetView(c);
  const { S, V, els, host } = c;
  // the plan's saved filters, or the option's
  S.colFilters = cleanFilters(P, P.view.filters);
  if (typeof options.filter === 'string') {
    const { filters, bad } = parseFilterSpec(P, options.filter);
    for (const b of bad) options.onWarning?.(b);
    S.colFilters = filters;
  } else if (options.filter && typeof options.filter === 'object')
    S.colFilters = cleanFilters(P, options.filter);
  if (options.title) document.title = c.t.windowTitle(P.name || c.t.untitled);

  // Accessibility: a named region; the chart area takes the keyboard focus
  host.setAttribute('role', 'region');
  const name = () => c.t.regionLabel(c.P.name || c.t.untitled);
  host.setAttribute('aria-label', name());
  els.sc.tabIndex = 0;
  els.sc.setAttribute('aria-label', c.t.chartLabel);
  // the details panel scrolls: it takes the focus to be scrolled by keyboard
  els.panel.querySelector<HTMLElement>('#panelBody')!.tabIndex = 0;
  // a press in the chart focuses it (the pointer code may prevent the default focus)
  els.sc.addEventListener('pointerdown', () => {
    if (!els.sc.contains(c.root.activeElement)) els.sc.focus({ preventScroll: true });
  });

  // Options
  host.classList.add('viewer');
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
  const gridWidth = fin(options.gridWidth) ? clamp(Math.round(options.gridWidth), 180, 2400) : undefined;
  const columns = Array.isArray(options.columns) ? options.columns : undefined;
  if (options.grid === false) {
    host.classList.add('nogrid');
    S.gw = 0;
  } else {
    reindex(c); // the column widths are measured on the plan
    layoutColumns(c, columns, gridWidth);
  }
  /** The widths the automatic layout chose, until the reader changes them. */
  const widths = () => JSON.stringify([S.gw, S.colW]);
  let auto = options.grid === false ? '' : widths();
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
      for (const k of S.colOrder) {
        const w = v.colW[k];
        if (fin(w)) S.colW[k] = clamp(w, colMin(k), 2400);
      }
    if (v.filters && typeof v.filters === 'object') S.colFilters = cleanFilters(c.P, v.filters);
    if (fin(v.gw) || v.colW) auto = ''; // the reader's own widths: kept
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
  // A new container width lays the columns out again, unless the reader resized them
  if (auto) {
    let lastW = host.clientWidth;
    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      if (!auto || w === lastW || !w) return;
      lastW = w;
      if (widths() !== auto) {
        auto = '';
        return;
      }
      layoutColumns(c, columns, gridWidth);
      auto = widths();
      renderAll(c);
    });
    ro.observe(host);
    c.life.signal.addEventListener('abort', () => ro.disconnect(), { once: true });
  }
  if (options.onViewChange) {
    const cb = options.onViewChange;
    // Only the reader's use of this viewer is a view change to report. The code scrolls and
    // redraws too: building the view (its scroll event arrives after this point), fitting the
    // height, a new width, the host's setTheme(), the system theme. So nothing is reported
    // until the reader has pressed, wheeled, touched or typed in the viewer.
    let acted = false;
    const act = () => {
      acted = true;
    };
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown'])
      host.addEventListener(type, act, { capture: true, passive: true, signal: c.life.signal });
    c.hooks.viewChanged = () => {
      if (acted) cb();
    };
    // scrolling is a view change too, once it settles
    let timer = 0;
    els.sc.addEventListener('scroll', () => {
      if (!acted) return;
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
        filters: S.colFilters,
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
    relayout: {
      value: () => {
        if (!c.destroyed) renderAll(c);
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
