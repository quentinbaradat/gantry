/**
 * The instance context: everything one chart instance owns, passed explicitly to the
 * viewer, editor and io functions (`c`). One context per createViewer / createEditor call;
 * nothing is shared between instances except pure caches.
 */
import type { Project } from '../core/model';
import type { ProjectIndex } from '../core/project-index';
import type { DrawWindow, RenderCtx, ViewRange, ViewState } from '../render/view';
import type { Lang, TextKey, ViewStrings } from '../i18n';
import type { ThemeMode } from './theme';

/** DOM elements of the shell that the code touches often. */
export interface Els {
  sc: HTMLElement;
  sheet: HTMLElement;
  chart: SVGSVGElement;
  hdr: SVGSVGElement;
  hdrWrap: HTMLElement;
  chartWrap: HTMLElement;
  pinWrap: HTMLElement;
  gridRows: HTMLElement;
  corner: HTMLElement;
  /** The header row of the grid (its cells follow the display order of the columns). */
  colHead: HTMLElement;
  split: HTMLElement;
  empty: HTMLElement;
  lyBg: SVGGElement;
  lySel: SVGGElement;
  lyMarkers: SVGGElement;
  lyDeps: SVGGElement;
  lyBars: SVGGElement;
  lyOver: SVGGElement;
  hBg: SVGGElement;
  hOv: SVGGElement;
  hPills: SVGGElement;
  rowHover: SVGRectElement;
  pinChart: SVGSVGElement;
  pinRows: HTMLElement;
  pinBg: SVGGElement;
  pinSel: SVGGElement;
  pinMarkers: SVGGElement;
  pinBars: SVGGElement;
  pinOv: SVGGElement;
  tip: HTMLElement;
  toasts: HTMLElement;
  panel: HTMLElement;
  panelTitle: HTMLElement;
  panelBody: HTMLElement;
  stCount: HTMLElement;
  stHint: HTMLElement;
  cornerInfo: HTMLElement;
  projNameText: HTMLElement;
  search: HTMLInputElement;
}

/**
 * One pointer gesture. The base fields are filled by dragStart; a gesture keeps its own
 * data in its closure. Methods run with `this` = the drag.
 */
export interface DragSpec {
  /** Kind of gesture; also the `drag-<type>` cursor class. */
  type: string;
  id?: string;
  /** Auto-scroll axes while dragging near an edge ('' = none). */
  axes?: string;
  /** Distance in pixels before the press becomes a drag. */
  thr?: number;
  onStart?(this: Drag): void;
  /** Recomputes the preview; runs at most once per frame. */
  update(this: Drag): void;
  commit?(this: Drag): void;
  /** The press ended before the threshold. */
  click?(this: Drag): void;
  onCancel?(this: Drag): void;
  /** The timeline grew on the left during the drag (chart x origin moved). */
  onRebase?(this: Drag): void;
}

export interface Drag extends DragSpec {
  pid: number;
  /** Current and initial pointer position (client pixels). */
  cx: number;
  cy: number;
  x0: number;
  y0: number;
  /** Initial position in chart pixels. */
  sx: number;
  sy: number;
  alt: boolean;
  shift: boolean;
  ctrl: boolean;
  active: boolean;
  thr: number;
  /** The preview needs an update. */
  dirty: boolean;
  axes: string;
  capEl: Element;
  raf: number;
  /** Long-press timer (touch). */
  lp: number;
  /** Row of the pinned band the drag started in. */
  pinIdx: number | null;
  /** Preview: ids painted at the last frame, and the dates to commit. */
  prevKeys: Set<string> | null;
  leaf: Map<string, { start: number | null; end: number | null }> | null;
}

/**
 * Hook slots: how the editor (and io) extend the navigation base without the viewer
 * importing them. Each slot is empty in the read-only viewer.
 */
export interface Hooks {
  /** The document's saved / undo state may have changed: after every render, and after a save. */
  docState?(): void;
  /** Toolbar state (enabled buttons), after a render or a selection change. */
  toolbar?(): void;
  /** Before the drawn window is replaced or a press starts (commit an inline edit). */
  beforeRedraw?(): void;
  /** The grid rows were redrawn (an inline editor is gone). */
  gridDrawn?(): void;
  /** A view preference changed (zoom, widths, folding, pins, theme): autosave. */
  viewChanged?(): void;
  /** Close menus and popovers (scroll, a press, Escape). */
  closePopups?(): void;
  /** Clean up editor drag feedback when a gesture ends. */
  dragEnd?(): void;
  /** A press on the chart / pinned chart / grid row; true when handled. */
  chartPointerDown?(e: PointerEvent): boolean;
  pinPointerDown?(e: PointerEvent): boolean;
  gridPointerDown?(e: PointerEvent, rowEl: HTMLElement): boolean;
  /** Double-click on the chart; true when handled. */
  chartDblClick?(e: MouseEvent): boolean;
  /** A [data-act] control of a grid row other than toggle and pin; true when handled. */
  gridAction?(act: HTMLElement, e: MouseEvent): boolean;
  /** First look at a key press, before the focused-field rule (Ctrl+S, modal dialogs). */
  keyFirst?(e: KeyboardEvent): boolean;
  /** Editing keys; true when handled. */
  key?(e: KeyboardEvent, mod: boolean, k: string): boolean;
  /** Before destroy (write the autosave). */
  beforeDestroy?(): void;
  /** The timeline header was drawn (the iteration bands). */
  headerDrawn?(): void;
  /** After every full render (the filter chips). */
  afterRender?(): void;
  /** The UI language changed (texts the assembly built itself must be redone). */
  langChanged?(): void;
  /** The user chose light or dark with the theme button. */
  themeChosen?(): void;
}

/** Fills the side panel for one mode. */
export type PanelFill = (c: Ctx, id: string | null) => void;

export interface Lifecycle {
  /** Aborted when the instance is destroyed. */
  readonly signal: AbortSignal;
  /** addEventListener, removed on destroy. */
  listen<K extends keyof WindowEventMap>(
    t: Window,
    type: K,
    fn: (e: WindowEventMap[K]) => void,
    o?: boolean | AddEventListenerOptions,
  ): void;
  listen<K extends keyof DocumentEventMap>(
    t: Document,
    type: K,
    fn: (e: DocumentEventMap[K]) => void,
    o?: boolean | AddEventListenerOptions,
  ): void;
  listen(t: EventTarget, type: string, fn: (e: Event) => void, o?: boolean | AddEventListenerOptions): void;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  raf(fn: (t: number) => void): number;
  caf(id: number): void;
}

export interface Ctx extends RenderCtx {
  P: Project;
  idx: ProjectIndex;
  S: ViewState;
  V: ViewRange;
  Win: DrawWindow;
  /** The instance element (`.gantt`), inside the container. */
  host: HTMLElement;
  /** Document or shadow root holding the host. */
  root: Document | ShadowRoot;
  els: Els;
  /** Drawn elements by task / dependency id. */
  barEls: Map<string, SVGGElement>;
  gridEls: Map<string, HTMLElement>;
  depEls: Map<string, SVGGElement>;
  pinBarEls: Map<string, SVGGElement>;
  pinGridEls: Map<string, HTMLElement>;
  /** The running gesture. */
  D: Drag | null;
  hooks: Hooks;
  panelModes: Record<string, PanelFill>;
  life: Lifecycle;
  /** This instance has the keyboard (the last one pressed or focused). */
  active: boolean;
  /**
   * Keys only while the focus is inside the instance (the viewer: a page around it keeps
   * its own shortcuts). The editor takes keys whenever it is the active instance.
   */
  keysNeedFocus: boolean;
  destroyed: boolean;
  /** Status bar hint. */
  hint: TextKey;
  /** UI language (c.t is its table). */
  lang: Lang;
  /** Theme mode: 'auto' follows the system setting (src/viewer/theme.ts). */
  themeMode: ThemeMode;
  /** The table of a language: the viewer's part (src/i18n), or the editor's whole table. */
  tables(lang: Lang): ViewStrings;
  /** Hover state: row under the pointer, tooltip timer and task. */
  hoverRow: number;
  tipTimer: number;
  tipFor: string | null;
  /** Icon paths by `data-ic` name (the viewer's, or the editor's larger set). */
  icons: Record<string, string>;
}

/** An element of the shell that must exist. */
export function req<E extends Element = HTMLElement>(c: { host: HTMLElement }, sel: string): E {
  const el = c.host.querySelector<E>(sel);
  if (!el) throw new Error(`gantt: ${sel} missing from the shell`);
  return el;
}
