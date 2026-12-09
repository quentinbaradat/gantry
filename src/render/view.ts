/**
 * What the markup builders read: the plan, its index, the view state and the visible
 * window. The viewer's instance context extends this (src/viewer/context.ts).
 */
import type { DayNumber } from '../core/dates';
import type { Project, Task } from '../core/model';
import type { ProjectIndex } from '../core/project-index';
import { isSummary } from '../core/project-index';

export const ROW = 34;
/** Rows drawn above and below the visible ones. */
export const OVER_ROWS = 14;
/** Heights of the two header tiers. */
export const TIER1 = 26;
export const TIER2 = 24;
/** Pixels per day of each zoom button. */
export const ZOOMS = { day: 36, week: 16, month: 4.4, quarter: 1.7 } as const;
export type ZoomMode = keyof typeof ZOOMS;
export const COL_KEYS = ['wbs', 'name', 'owner', 'start', 'end', 'dur'] as const;
export type ColKey = (typeof COL_KEYS)[number];

export interface Row {
  t: Task;
  /** Depth in the displayed tree. */
  lvl: number;
  /** The task has children. */
  has: boolean;
}

export interface PanelState {
  mode: string | null;
  id: string | null;
  /** Key of the structure currently built in the panel (see buildOnce). */
  built?: string | null;
}

/** A marker's dates while it is dragged. */
export interface MarkerOverride {
  date: DayNumber;
  end: DayNumber | null;
}

/** View state: not part of the document. */
export interface ViewState {
  /** Pixels per day (zoom). */
  ppd: number;
  /** Grid width in pixels. */
  gw: number;
  dark: boolean;
  rows: Row[];
  /** Task id -> index among the displayed rows. */
  rowIndex: Map<string, number>;
  filter: string;
  /** Ids kept by the filter (matches and their ancestors), null when there is no filter. */
  filterSet: Set<string> | null;
  sel: Set<string>;
  selDep: string | null;
  selMarker: string | null;
  /** Start of a Shift+click range. */
  anchor: string | null;
  pinRows: Row[];
  pinIndex: Map<string, number>;
  /** Pinned rows that do not fit. */
  pinHidden: number;
  /** Column widths; `name` is a minimum (it takes the free space). */
  colW: Record<ColKey, number>;
  panel: PanelState;
  /** Header lane of each marker pill. */
  lanes: Map<string, number>;
  laneCount: number;
  mkOver: Map<string, MarkerOverride>;
  /** Pointer type of the last press. */
  lastPT: string;
}

export const createViewState = (): ViewState => ({
  ppd: 16,
  gw: 640,
  dark: false,
  rows: [],
  rowIndex: new Map(),
  filter: '',
  filterSet: null,
  sel: new Set(),
  selDep: null,
  selMarker: null,
  anchor: null,
  pinRows: [],
  pinIndex: new Map(),
  pinHidden: 0,
  colW: { wbs: 62, name: 150, owner: 104, start: 86, end: 86, dur: 58 },
  panel: { mode: null, id: null },
  lanes: new Map(),
  laneCount: 0,
  mkOver: new Map(),
  lastPT: '',
});

/** Timeline range (day numbers, end excluded); NaN before the first render. */
export interface ViewRange {
  start: DayNumber;
  end: DayNumber;
}

/** Rows (r0..r1, end excluded) and days (d0..d1) currently in the DOM. */
export interface DrawWindow {
  r0: number;
  r1: number;
  d0: DayNumber;
  d1: DayNumber;
}

export interface RenderCtx {
  P: Project;
  idx: ProjectIndex;
  S: ViewState;
  V: ViewRange;
  Win: DrawWindow;
  /** The edit handles' markup, from the editor (src/editor/markup.ts); null in the read-only viewer. */
  edit: EditMarkup | null;
}

/**
 * Markup that only an editable chart has. The editor supplies it, so that the read-only
 * assembly carries none of it. Each function wraps or completes what render drew.
 */
export interface EditMarkup {
  /** A task bar w pixels wide, progress at p pixels: hit zones and handles around `body`. */
  task(w: number, p: number, body: string): string;
  milestone(body: string): string;
  summary(w: number, body: string): string;
  /** Hit zones of a marker line at x, or of a band from x to x2. */
  markerHits(id: string, x: number, x2: number | null, H: number): string;
  /** Wide invisible stroke to pick a dependency arrow. */
  depHit(line: string): string;
  /** Start of a grid row: the reorder grip. */
  grip: string;
  /** Colour dot of a summary row (opens the colour picker). */
  colorDot(col: string): string;
  /** The "add a task" row after the last row, at index n. */
  addRow(n: number): string;
}

export const zoomMode = (ppd: number): ZoomMode =>
  ppd >= 24 ? 'day' : ppd >= 7.5 ? 'week' : ppd >= 2.5 ? 'month' : 'quarter';
/** X of the start of a day, in chart pixels. */
export const Xr = (r: RenderCtx, d: number): number => Math.round((d - r.V.start) * r.S.ppd);
export const barW = (r: RenderCtx, s: DayNumber, e: DayNumber): number =>
  Math.max(Xr(r, e + 1) - Xr(r, s), 3);
export const barY = (r: RenderCtx, t: Task): number =>
  isSummary(r.idx, t) ? 10 : t.kind === 'milestone' ? 17 : 7;
/** Header height: two tiers plus the marker pill lanes. */
export const headH = (r: RenderCtx): number =>
  TIER1 + TIER2 + 1 + (r.S.laneCount ? r.S.laneCount * 19 + 5 : 0);
export const chartW = (r: RenderCtx): number => Math.ceil((r.V.end - r.V.start) * r.S.ppd);
