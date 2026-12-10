/**
 * Building one instance: the element, its lifecycle (listeners, timers and frames that
 * destroy() removes), keyboard activation between instances, the context, and the
 * navigation base. The read-only viewer (viewer.ts) and the editor (src/editor) both
 * start here, with their own chrome.
 */
import { todayN } from '../core/dates';
import { blankProject } from '../core/project';
import { createIndex } from '../core/project-index';
import { type Lang, type ViewStrings, strings } from '../i18n';
import { SVG_CSS, SVG_CSS_VIEW, scopeCSS } from '../render/svg-css';
import { type EditMarkup, ZOOMS, createViewState, projectView, type ZoomMode } from '../render/view';
import type { Ctx, Els, Lifecycle } from './context';
import { req } from './context';
import { onResize, renderAll } from './draw';
import { installKeyboard } from './keyboard';
import { fitProject, goToday, setAllCollapsed, setZoom } from './navigation';
import { type ThemeMode, installTheme, toggleTheme } from './theme';
import { closePanel, installDetailsPanel, openPanel } from './panel';
import { installPointer } from './pointer';
import { installFilter } from './filter';
import { drawIterations, installIterations } from './iterations';
import { installNotice } from './notice';
import { type Chrome, applyStrings, shellHTML } from './shell';
import STYLES from './styles.css?inline';
import { applyIcons } from './ui';

export interface Instance {
  /** The instance element (`.gantt`). */
  readonly element: HTMLElement;
  /** Removes the element, its listeners, timers and frames. Idempotent. */
  destroy(): void;
  readonly destroyed: boolean;
  /** This instance has the keyboard. */
  readonly active: boolean;
}

function lifecycle(signal: AbortSignal, timers: Set<number>, frames: Set<number>): Lifecycle {
  return {
    signal,
    listen(t: EventTarget, type: string, fn: (e: never) => void, o?: boolean | AddEventListenerOptions) {
      t.addEventListener(type, fn as EventListener, {
        ...(typeof o === 'object' ? o : { capture: !!o }),
        signal,
      });
    },
    // window.* is read at call time (tests wrap requestAnimationFrame)
    setTimeout(fn, ms) {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
      window.clearTimeout(id);
    },
    raf(fn) {
      const id = window.requestAnimationFrame((t) => {
        frames.delete(id);
        fn(t);
      });
      frames.add(id);
      return id;
    },
    caf(id) {
      frames.delete(id);
      window.cancelAnimationFrame(id);
    },
  };
}

function lookup(c: { host: HTMLElement }): Els {
  const q = <E extends Element = HTMLElement>(id: string) => req<E>(c, '#' + id);
  return {
    sc: q('scroller'),
    sheet: q('sheet'),
    chart: q('chart'),
    hdr: q('hdr'),
    hdrWrap: q('hdrWrap'),
    chartWrap: q('chartWrap'),
    pinWrap: q('pinWrap'),
    gridRows: q('gridRows'),
    corner: q('corner'),
    colHead: q('colHead'),
    split: q('split'),
    empty: q('empty'),
    lyBg: q('lyBg'),
    lySel: q('lySel'),
    lyMarkers: q('lyMarkers'),
    lyDeps: q('lyDeps'),
    lyBars: q('lyBars'),
    lyOver: q('lyOver'),
    hBg: q('hBg'),
    hOv: q('hOv'),
    hPills: q('hPills'),
    rowHover: q('rowHover'),
    pinChart: q('pinChart'),
    pinRows: q('pinRows'),
    pinBg: q('pinBg'),
    pinSel: q('pinSel'),
    pinMarkers: q('pinMarkers'),
    pinBars: q('pinBars'),
    pinOv: q('pinOv'),
    tip: q('tip'),
    toasts: q('toasts'),
    panel: q('panel'),
    panelTitle: q('panelTitle'),
    panelBody: q('panelBody'),
    stCount: q('stCount'),
    stHint: q('stHint'),
    cornerInfo: q('cornerInfo'),
    projNameText: q('projNameText'),
    search: q('search'),
  };
}

/** What an assembly (viewer or editor) adds to the base. */
export interface Assembly {
  chrome: Chrome;
  /** Icon paths by name, for the chrome's [data-ic] elements. */
  icons: Record<string, string>;
  /** Extra page CSS and SVG CSS (the editor's). */
  css?: string;
  svgCss?: string;
  /** The edit handles' markup (the editor's). */
  edit?: EditMarkup | null;
  /** UI language. */
  lang: Lang;
  /** The language tables (default: the viewer's part; the editor gives its whole tables). */
  tables?: (lang: Lang) => ViewStrings;
  /** Theme mode (default 'auto'). */
  theme?: ThemeMode;
  /** Keys only while the focus is inside the instance (the viewer). */
  keysNeedFocus?: boolean;
}

/**
 * A new instance in `container` (an element or a shadow root). The returned context has a
 * placeholder project: the caller loads one, renders, then calls observeResize().
 */
export function createBase(
  container: Element | ShadowRoot,
  a: Assembly,
): { c: Ctx; inst: Instance; observeResize(): void } {
  const host = document.createElement('div');
  host.className = 'gantt';
  const css = STYLES + (a.css ?? ''),
    svgCss = scopeCSS(SVG_CSS + SVG_CSS_VIEW + (a.svgCss ?? ''));
  // In a shadow root, one constructed style sheet shared by all the instances that have the
  // same CSS (adoptedStyleSheets); elsewhere, <style> elements inside the instance.
  const rootNode = container.getRootNode();
  const shared = rootNode instanceof ShadowRoot ? sharedSheet(css + svgCss) : null;
  if (shared && rootNode instanceof ShadowRoot && !rootNode.adoptedStyleSheets.includes(shared))
    rootNode.adoptedStyleSheets = [...rootNode.adoptedStyleSheets, shared];
  host.innerHTML = (shared ? '' : `<style>${css}</style><style>${svgCss}</style>`) + shellHTML(a.chrome);
  container.appendChild(host);

  const life = new AbortController(),
    timers = new Set<number>(),
    frames = new Set<number>();
  host.lang = a.lang;
  const blank = blankProject(todayN(), '');
  const c: Ctx = {
    t: (a.tables ?? strings)(a.lang),
    lang: a.lang,
    tables: a.tables ?? strings,
    themeMode: a.theme ?? 'auto',
    keysNeedFocus: !!a.keysNeedFocus,
    P: blank,
    idx: createIndex(),
    S: createViewState(),
    V: projectView(blank),
    Win: { r0: 0, r1: 0, d0: 0, d1: 0 },
    edit: a.edit ?? null,
    host,
    root: host.getRootNode() as Document | ShadowRoot,
    els: lookup({ host }),
    barEls: new Map(),
    gridEls: new Map(),
    depEls: new Map(),
    pinBarEls: new Map(),
    pinGridEls: new Map(),
    D: null,
    hooks: {},
    panelModes: {},
    life: lifecycle(life.signal, timers, frames),
    active: false,
    destroyed: false,
    hint: a.chrome.hint,
    hoverRow: -1,
    tipTimer: 0,
    tipFor: null,
    icons: a.icons,
  };

  // Keyboard and window-level events go to one instance: the last one pressed or focused.
  const token = {};
  const activate = () => {
    if (!c.active && !c.destroyed)
      document.dispatchEvent(new CustomEvent('gantt:activate', { detail: token }));
  };
  c.life.listen(document, 'gantt:activate', (e) => {
    c.active = (e as CustomEvent).detail === token;
  });
  host.addEventListener('pointerdown', activate, true);
  host.addEventListener('focusin', activate);
  activate();

  let resizeObs: ResizeObserver | null = null;
  const inst: Instance = {
    element: host,
    destroy() {
      if (c.destroyed) return;
      c.hooks.beforeDestroy?.();
      c.destroyed = true;
      c.active = false;
      life.abort();
      for (const id of timers) window.clearTimeout(id);
      for (const id of frames) window.cancelAnimationFrame(id);
      timers.clear();
      frames.clear();
      resizeObs?.disconnect();
      host.remove();
    },
    get destroyed() {
      return c.destroyed;
    },
    get active() {
      return c.active;
    },
  };

  installTheme(c, c.themeMode);
  installPointer(c);
  installKeyboard(c);
  installDetailsPanel(c);
  installFilter(c);
  installIterations(c);
  installNotice(c);
  c.hooks.headerDrawn = () => drawIterations(c);
  bindNavigationBar(c);
  applyIcons(c, host);
  applyStrings(c.t, host);
  const observeResize = () => {
    resizeObs = new ResizeObserver(() => onResize(c));
    resizeObs.observe(c.els.sc);
  };
  return { c, inst, observeResize };
}

/**
 * Switches the UI language in place: the chrome's texts, the panel, the grid and header,
 * and whatever the assembly built (langChanged). The document, selection, scroll position
 * and undo history are untouched.
 */
export function setLanguage(c: Ctx, lang: Lang): void {
  if (lang === c.lang) return;
  c.lang = lang;
  c.t = c.tables(lang);
  c.host.lang = lang;
  applyStrings(c.t, c.host);
  c.S.panel.built = null; // rebuilt by renderAll
  c.hooks.langChanged?.();
  renderAll(c);
}

/** Constructed style sheets by CSS text (a pure cache: same text, same sheet). */
const sheets = new Map<string, CSSStyleSheet>();
function sharedSheet(css: string): CSSStyleSheet | null {
  let s = sheets.get(css);
  if (!s) {
    try {
      s = new CSSStyleSheet();
      s.replaceSync(css);
    } catch {
      return null; // no constructable style sheets: <style> elements instead
    }
    sheets.set(css, s);
  }
  return s;
}

/** The navigation buttons both chromes have (and the viewer's PNG button). */
function bindNavigationBar(c: Ctx): void {
  const on = (id: string, fn: (e: MouseEvent) => void) =>
    c.host.querySelector('#' + id)?.addEventListener('click', fn as EventListener);
  on('bTheme', () => toggleTheme(c));
  on('bCollapse', () => setAllCollapsed(c, true));
  on('bExpand', () => setAllCollapsed(c, false));
  on('bFit', () => fitProject(c));
  on('bToday', () => goToday(c));
  on('bDetails', () => {
    if (c.S.sel.size) openPanel(c, 'task', [...c.S.sel][0]);
  });
  on('panelClose', () => closePanel(c));
  on('zoomSeg', (e) => {
    const z = (e.target as HTMLElement).dataset.z as ZoomMode | undefined;
    if (z) setZoom(c, ZOOMS[z]);
  });
  const search = c.els.search;
  search.addEventListener('input', () => {
    c.S.filter = search.value;
    renderAll(c);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      search.value = '';
      c.S.filter = '';
      renderAll(c);
      search.blur();
      e.stopPropagation();
    }
  });
}
