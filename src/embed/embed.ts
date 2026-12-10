/**
 * The embed: read-only viewers placed by a page with one script tag.
 *
 *   <div class="gantt-view" data-src="plans/x.gantt.json"></div>
 *   <div class="gantt-view"><script type="application/json">{ …the plan… }</script></div>
 *   <div class="gantt-view"><template>{ …the plan… }</template></div>
 * (the <template> form is for hosts that re-run the page's scripts, such as Material for
 * MkDocs' instant navigation, which drops the type and runs the JSON as JavaScript)
 *
 * mountAll() turns every .gantt-view into a viewer, each in its own shadow root; mount()
 * does one element; unmountAll() removes them (all, or under a root, and those whose
 * element left the page). Loading and errors are shown in place of the chart, never
 * thrown at the page. Options: src/embed/options.ts. Guide: docs/EMBEDDING.md.
 */
import { CURRENT_VERSION } from '../core/format';
import { VERSION } from '../core/version';
import { clamp } from '../core/text';
import { type Lang, type ViewStrings, errorText, isLang, strings } from '../i18n';
import { EMBED_TEXT, type EmbedText } from '../i18n/embed';
import { ROW } from '../render/view';
import { type ThemeMode, isThemeMode } from '../viewer/theme';
import { type ViewPrefs, type ViewerInstance, createViewer, viewerLang } from '../viewer/viewer';
import EMBED_CSS from './embed.css?inline';
import { type EmbedOptions, type Resolved, readOptions } from './options';

export type { EmbedOptions } from './options';

export type MountState = 'loading' | 'ready' | 'error';

export interface MountHandle {
  /** The page element the viewer is mounted on. */
  readonly element: HTMLElement;
  readonly state: MountState;
  /** Settles when the plan is shown or the error is (never rejects). */
  readonly ready: Promise<MountState>;
  /** The viewer, once the plan is shown. */
  readonly viewer: ViewerInstance | null;
  /** Loads the plan again (same options). */
  reload(): Promise<MountState>;
  setTheme(mode: ThemeMode): void;
  setLanguage(lang: Lang): void;
  /** Removes the viewer and everything it installed. Idempotent. */
  destroy(): void;
}

interface Config {
  base: string | null;
}
const config: Config = { base: null };

/**
 * Settings for the whole page. `base`: the URL that data-src paths are relative to
 * (default: a `data-base` attribute on an ancestor, else <meta name="gantt-viewer-base">,
 * else the page's own URL). The MkDocs glue sets it to the site root.
 */
export function configure(c: { base?: string | null }): void {
  if ('base' in c) config.base = c.base ? new URL(c.base, document.baseURI).href : null;
}

/** The base an element's data-src is resolved against. */
function baseFor(el: Element): string {
  const attr = el.closest('[data-base]')?.getAttribute('data-base');
  if (attr) return new URL(attr, document.baseURI).href;
  if (config.base) return config.base;
  const meta = document.querySelector('meta[name="gantt-viewer-base"]')?.getAttribute('content');
  if (meta) return new URL(meta, document.baseURI).href;
  return document.baseURI;
}

/** Only http(s) URLs are fetched: a plan is data, and data:, blob: or javascript: URLs are refused. */
export function resolveSource(src: string, base: string): URL | null {
  let u: URL;
  try {
    u = new URL(src, base);
  } catch {
    return null;
  }
  if (u.protocol === 'http:' || u.protocol === 'https:') return u;
  // a page opened from disk may name files next to it (the browser may still refuse to read them)
  if (u.protocol === 'file:' && new URL(base).protocol === 'file:') return u;
  return null;
}

const mounted = new Map<HTMLElement, Mounted>();

/* --- Page-level listeners: one set for all the viewers, while at least one is mounted --- */
let pageLife: AbortController | null = null;
function pageListeners(): void {
  if (pageLife) return;
  pageLife = new AbortController();
  const o = { signal: pageLife.signal };
  addEventListener('beforeprint', () => mounted.forEach((m) => m.print(true)), o);
  addEventListener('afterprint', () => mounted.forEach((m) => m.print(false)), o);
  document.addEventListener('fullscreenchange', () => mounted.forEach((m) => m.syncFullscreen()), o);
  // Escape leaves the fixed-position full screen (the Fullscreen API has its own)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      for (const m of mounted.values())
        if (m.fixedFull) {
          m.toggleFullscreen();
          e.stopPropagation();
        }
    },
    { ...o, capture: true },
  );
}
function dropPageListeners(): void {
  if (mounted.size || !pageLife) return;
  pageLife.abort();
  pageLife = null;
}

/** Constructed style sheet of the embed (one for all the shadow roots). */
let sheet: CSSStyleSheet | null | undefined;
function embedSheet(): CSSStyleSheet | null {
  if (sheet === undefined)
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(EMBED_CSS);
    } catch {
      sheet = null;
    }
  return sheet;
}

function readView(key: string): Partial<ViewPrefs> | null {
  try {
    const s = sessionStorage.getItem(key);
    const v: unknown = s ? JSON.parse(s) : null;
    return v && typeof v === 'object' ? (v as Partial<ViewPrefs>) : null;
  } catch {
    return null; // storage unavailable (privacy settings, sandboxed frame): no memory
  }
}
function writeView(key: string, v: ViewPrefs): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable or full */
  }
}

/** For promises whose failure changes nothing (leaving full screen). */
const ignore = (): void => undefined;

const darkQuery = () =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

class Mounted implements MountHandle {
  readonly element: HTMLElement;
  state: MountState = 'loading';
  ready: Promise<MountState>;
  viewer: ViewerInstance | null = null;
  fixedFull = false;
  private shadow: ShadowRoot;
  private box: HTMLDivElement;
  /** Announces errors, and the plan after a reload (a live region, present from the start). */
  private live: HTMLDivElement;
  private shown = false;
  private printBox: HTMLDivElement;
  private opts: Resolved;
  private given: EmbedOptions;
  private abort: AbortController | null = null;
  private url: string | null = null;
  private destroyed = false;
  private lang: Lang;
  private theme: ThemeMode;
  private sizeObs: ResizeObserver | null = null;
  private lastWidth = -1;

  constructor(el: HTMLElement, given: EmbedOptions) {
    this.element = el;
    this.given = given;
    this.opts = readOptions(el, given);
    this.shadow = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    const s = embedSheet();
    if (s) this.shadow.adoptedStyleSheets = [s];
    this.box = document.createElement('div');
    this.box.className = 'gv-box';
    this.printBox = document.createElement('div');
    this.printBox.className = 'gv-print';
    this.live = document.createElement('div');
    this.live.className = 'gv-live';
    this.live.setAttribute('aria-live', 'polite');
    this.shadow.replaceChildren(
      ...(s ? [] : [Object.assign(document.createElement('style'), { textContent: EMBED_CSS })]),
      this.box,
      this.printBox,
      this.live,
    );
    this.lang = viewerLang(el, this.opts.lang);
    this.theme = this.opts.theme;
    this.ready = this.load();
  }

  private get t(): ViewStrings {
    return strings(this.lang);
  }
  private get text(): EmbedText {
    return EMBED_TEXT[this.lang];
  }

  private markTheme(): void {
    const dark = this.theme === 'dark' || (this.theme === 'auto' && !!darkQuery()?.matches);
    this.element.toggleAttribute('data-gv-dark', dark);
  }

  private setHeight(px: number | null): void {
    const st = this.element.style;
    if (this.opts.height !== 'auto') {
      st.height = this.opts.height;
      st.maxHeight = '';
      return;
    }
    st.maxHeight = this.opts.maxHeight;
    if (px != null) st.height = Math.ceil(px) + 2 + 'px'; // + the border
  }

  private message(kind: 'loading' | 'error', title: string, detail = ''): void {
    const m = document.createElement('div');
    m.className = 'gv-msg' + (kind === 'error' ? ' gv-err' : '');
    m.setAttribute('role', 'status');
    m.lang = this.lang;
    if (kind === 'loading') m.append(Object.assign(document.createElement('span'), { className: 'gv-spin' }));
    m.append(Object.assign(document.createElement('strong'), { textContent: title }));
    if (detail) m.append(Object.assign(document.createElement('span'), { textContent: detail }));
    this.box.replaceChildren(m);
  }

  private fail(detail: string): MountState {
    this.state = 'error';
    this.message('error', this.text.errTitle, detail);
    this.live.textContent = `${this.text.errTitle} ${detail}`;
    if (this.opts.height === 'auto') this.setHeight(140);
    console.warn(`gantt-viewer: ${this.url ?? 'inline plan'}: ${detail}`);
    return this.state;
  }

  private async load(): Promise<MountState> {
    try {
      this.state = 'loading';
      this.markTheme();
      // reserve the space while loading: the fixed height, or a guess for the auto height
      this.setHeight(this.opts.height === 'auto' ? 360 : null);
      this.message('loading', this.text.loading);
      let doc: unknown;
      const inline = this.element.querySelector(
        ':scope > script[type="application/json"], :scope > template',
      );
      if (this.opts.project !== undefined) doc = this.opts.project;
      else if (this.opts.src) {
        const u = resolveSource(this.opts.src, baseFor(this.element));
        if (!u) return this.fail(this.text.errRefused(this.opts.src));
        this.url = u.href;
        this.abort = new AbortController();
        let res: Response;
        try {
          res = await fetch(u, { signal: this.abort.signal, credentials: 'same-origin' });
        } catch (e) {
          if (this.destroyed) return this.state;
          return this.fail(this.text.errNetwork(this.url) + (e instanceof Error ? ` (${e.message})` : ''));
        }
        if (res.status === 404 || res.status === 410) return this.fail(this.text.errNotFound(this.url));
        if (!res.ok) return this.fail(this.text.errHttp(this.url, res.status));
        doc = await res.text();
      } else if (inline)
        doc = (inline instanceof HTMLTemplateElement ? inline.content : inline).textContent ?? '';
      else return this.fail(this.text.errNoSource);
      if (this.destroyed) return this.state;
      this.show(doc);
      return this.state;
    } catch (e) {
      if (this.destroyed) return this.state;
      const p = e as { code?: string; params?: { version?: number; supported?: number; features?: string } };
      if (p?.code === 'newerVersion')
        return this.fail(
          this.text.errNewer(
            Number(p.params?.version),
            Number(p.params?.supported ?? CURRENT_VERSION),
            VERSION,
          ),
        );
      if (p?.code === 'unknownFeatures')
        return this.fail(this.text.errFeatures(String(p.params?.features ?? ''), VERSION));
      return this.fail(errorText(this.t, e));
    }
  }

  private show(doc: unknown): void {
    const host = document.createElement('div');
    host.style.height = '100%';
    const o = this.opts;
    // The view a reader left is remembered per embed: the page (its path), the plan's URL, the
    // element's id if it has one, and the options that shape the first view. Two embeds of one
    // plan keep their own; a changed option starts afresh; a reader coming back to the page
    // (a reload, Material's instant navigation) finds theirs. docs/EMBEDDING.md, View memory.
    const key =
      o.remember && this.url
        ? 'gantt-viewer:view:' +
          JSON.stringify([
            location.pathname,
            this.url,
            this.element.id || null,
            o.zoom,
            o.collapsed,
            o.grid,
            o.gridWidth ?? null,
            o.columns ?? null,
            // only when set: the embeds without it keep the key (and the view) they had
            ...(o.filter ? [o.filter] : []),
          ])
        : null;
    // in place first: the viewer measures its container while it builds (a FormatError
    // thrown here replaces it with the error message)
    this.box.replaceChildren(host);
    const viewer = createViewer(host, {
      project: doc,
      lang: this.lang,
      theme: this.theme,
      toolbar: o.toolbar,
      png: o.png,
      grid: o.grid,
      ...(o.gridWidth ? { gridWidth: o.gridWidth } : {}),
      ...(o.columns ? { columns: o.columns } : {}),
      ...(o.filter ? { filter: o.filter } : {}),
      onWarning: (entry) =>
        console.warn(
          `gantt-viewer: ${this.url ?? 'inline plan'}: ignoring the filter "${entry}" (expected column=value|value, the column being owner, a custom column's name or field:<id>)`,
        ),
      zoom: o.zoom,
      collapsed: o.collapsed,
      ...(o.download && this.url ? { downloadUrl: this.url } : {}),
      onFullscreen: () => this.toggleFullscreen(),
      view: key ? readView(key) : null,
      onViewChange: () => {
        if (key && this.viewer) writeView(key, this.viewer.viewPrefs());
        this.fit();
      },
    });
    this.viewer = viewer;
    this.state = 'ready';
    // a page load does not announce each plan; a reload (or a file opened) does
    this.live.textContent = this.shown ? (viewer.element.getAttribute('aria-label') ?? '') : '';
    this.shown = true;
    this.fit();
    // a new width may change the rows' height (narrow layout); the height is ours to set, so
    // it is not watched, and the change waits for the next frame (no ResizeObserver loop)
    // The toolbar's height is watched too: it wraps in a narrow container, and a web font
    // arriving late can change where.
    this.lastWidth = this.element.clientWidth;
    const bar = this.shadow.querySelector<HTMLElement>('#topbar');
    let barH = bar?.offsetHeight ?? 0;
    this.sizeObs = new ResizeObserver(() => {
      const w = this.element.clientWidth,
        h = bar?.offsetHeight ?? 0;
      if (w === this.lastWidth && h === barH) return;
      this.lastWidth = w;
      barH = h;
      requestAnimationFrame(() => this.fit());
    });
    this.sizeObs.observe(this.element);
    if (bar) this.sizeObs.observe(bar);
    void document.fonts?.ready.then(() => this.fit());
  }

  /**
   * The auto height: the rows' height, within maxHeight (CSS clamps it). The chart is laid
   * out again at once for the new height (its own ResizeObserver would do it a frame later:
   * until then its empty rows were sized for the old height, and a scroll bar showed), and
   * the height measured again, since the layout can change what it needs (a horizontal
   * scroll bar appearing). Stable after two passes.
   */
  private fit(): void {
    const v = this.viewer;
    if (!v || this.opts.height !== 'auto' || this.fixedFull || document.fullscreenElement === this.element)
      return;
    for (let pass = 0; pass < 3; pass++) {
      const want = Math.ceil(v.contentHeight()) + 2; // + the border
      if (this.element.style.height === want + 'px') break;
      this.setHeight(want - 2);
      v.relayout();
    }
  }

  syncFullscreen(): void {
    this.viewer?.setFullscreenState(this.fixedFull || document.fullscreenElement === this.element);
  }

  toggleFullscreen(): void {
    const el = this.element;
    if (this.fixedFull) {
      this.fixedFull = false;
      el.classList.remove('gv-full');
    } else if (document.fullscreenElement === el) void document.exitFullscreen().catch(ignore);
    else if (el.requestFullscreen && document.fullscreenEnabled)
      el.requestFullscreen().catch(() => {
        this.fixedFull = true;
        el.classList.add('gv-full');
        this.syncFullscreen();
      });
    else {
      this.fixedFull = true;
      el.classList.add('gv-full');
    }
    this.syncFullscreen();
    if (!this.fixedFull) this.fit();
  }

  /** Before printing: the whole chart, light, in slices that fit a page width; after: removed. */
  print(on: boolean): void {
    if (!on || !this.viewer) {
      this.printBox.replaceChildren();
      this.element.removeAttribute('data-gv-printing');
      return;
    }
    try {
      // A4 portrait text width is about 680 CSS px; a slice is at most about 800 px high there
      const probe = this.viewer.printPages(1e9);
      const scale = Math.min(1, 680 / Math.max(1, probe.W));
      const head = 52 + 19 * 2; // header with up to two pill lanes
      const rows = clamp(Math.floor((800 / scale - head) / ROW), 8, 200);
      const { pages } = this.viewer.printPages(rows);
      // the images' own styles, scoped under the print box (they share the shadow root with the live chart)
      this.printBox.innerHTML = pages.map(scopeSvgStyle).join('');
      this.element.setAttribute('data-gv-printing', '');
    } catch {
      this.printBox.replaceChildren(); // the page prints the live view instead
    }
  }

  reload(): Promise<MountState> {
    if (this.destroyed) return Promise.resolve(this.state);
    this.teardownViewer();
    this.opts = readOptions(this.element, this.given);
    this.ready = this.load();
    return this.ready;
  }

  setTheme(mode: ThemeMode): void {
    if (!isThemeMode(mode)) return;
    this.theme = mode;
    this.markTheme();
    this.viewer?.setTheme(mode);
  }

  setLanguage(lang: Lang): void {
    if (!isLang(lang)) return;
    this.lang = lang;
    if (this.viewer) this.viewer.setLanguage(lang);
    else if (this.state !== 'ready') void this.reload();
  }

  private teardownViewer(): void {
    this.abort?.abort();
    this.abort = null;
    this.sizeObs?.disconnect();
    this.sizeObs = null;
    this.viewer?.destroy();
    this.viewer = null;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.teardownViewer();
    if (this.fixedFull) this.element.classList.remove('gv-full');
    if (document.fullscreenElement === this.element) void document.exitFullscreen().catch(ignore);
    this.shadow.replaceChildren();
    this.shadow.adoptedStyleSheets = [];
    this.element.style.removeProperty('height');
    this.element.style.removeProperty('max-height');
    this.element.removeAttribute('data-gv-dark');
    this.element.removeAttribute('data-gv-printing');
    mounted.delete(this.element);
    dropPageListeners();
  }
}

/** Scopes the <style> of an exported SVG under .gv-print (see print()). */
function scopeSvgStyle(svg: string): string {
  return svg.replace(/<style>([\s\S]*?)<\/style>/, (_m, css: string) => {
    const scoped = css.replace(
      /(^|\})([^{}]+)\{/g,
      (_x, end: string, sels: string) =>
        end +
        sels
          .split(',')
          .map((s) => `.gv-print ${s.trim()}`)
          .join(',') +
        '{',
    );
    return `<style>${scoped}</style>`;
  });
}

/**
 * A viewer on `el`, with `options` over its data-* attributes. Mounting an element that
 * already has one returns the existing handle.
 */
export function mount(el: HTMLElement, options: EmbedOptions = {}): MountHandle {
  const had = mounted.get(el);
  if (had) return had;
  const m = new Mounted(el, options);
  mounted.set(el, m);
  pageListeners();
  return m;
}

/** Mounts every `.gantt-view` under root (default: the document). Returns the handles, new and existing. */
export function mountAll(root: ParentNode = document): MountHandle[] {
  const els = [...root.querySelectorAll<HTMLElement>('.gantt-view')];
  if (root instanceof HTMLElement && root.matches('.gantt-view')) els.unshift(root);
  return els.map((el) => mount(el));
}

/**
 * Unmounts the viewers under root (default: all), and any whose element is no longer in
 * the page (a single-page navigation replaced it).
 */
export function unmountAll(root?: ParentNode): number {
  let n = 0;
  for (const [el, m] of [...mounted]) {
    if (!root || !el.isConnected || root.contains(el)) {
      m.destroy();
      n++;
    }
  }
  return n;
}

/** Unmounts the viewers whose element is no longer in the page (after a single-page navigation). */
export function unmountDetached(): number {
  let n = 0;
  for (const [el, m] of [...mounted])
    if (!el.isConnected) {
      m.destroy();
      n++;
    }
  return n;
}

/** The handle of a mounted element, if any. */
export const handleOf = (el: Element): MountHandle | null => mounted.get(el as HTMLElement) ?? null;

/** The mounted handles (for tests and the integrations). */
export const mountedHandles = (): MountHandle[] => [...mounted.values()];
