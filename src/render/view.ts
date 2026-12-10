/**
 * What the markup builders read: the plan, its index, the view state and the visible
 * window. The viewer's instance context extends this (src/viewer/context.ts).
 */
import type { DayNumber } from '../core/dates';
import type { Project, Task } from '../core/model';
import type { ProjectIndex } from '../core/project-index';
import { isSummary, projectExtent } from '../core/project-index';
import type { ViewStrings } from '../i18n';

/** Theme colours that markup needs as values (CSS variables of the same names, resolved). */
export interface ThemeColors {
  bg: string;
  bg2: string;
  tx: string;
  tx2: string;
  tx3: string;
  line2: string;
  grid: string;
  grid2: string;
  we: string;
  rowg: string;
  acc: string;
  today: string;
}
export const THEME_KEYS = [
  'bg',
  'bg2',
  'tx',
  'tx2',
  'tx3',
  'line2',
  'grid',
  'grid2',
  'we',
  'rowg',
  'acc',
  'today',
] as const;
/** The light theme's colours (src/viewer/styles.css), before the instance resolves its own. */
export const LIGHT_COLORS: ThemeColors = {
  bg: '#ffffff',
  bg2: '#f7f8fa',
  tx: '#1f2733',
  tx2: '#566172',
  tx3: '#636e7d',
  line2: '#d3d8e1',
  grid: '#eff1f5',
  grid2: '#dde1e9',
  we: '#f5f6f9',
  rowg: '#fafbfc',
  acc: '#4661e6',
  today: '#d6455d',
};

export const ROW = 34;
/** Rows drawn above and below the visible ones. */
export const OVER_ROWS = 14;
/** Heights of the two header tiers. */
export const TIER1 = 26;
export const TIER2 = 24;
/** Pixels per day of each zoom button. */
export const ZOOMS = { day: 36, week: 16, month: 4.4, quarter: 1.7 } as const;
export type ZoomMode = keyof typeof ZOOMS;
/** Height of a header row of iterations (PIs, sprints). */
export const ITER_ROW = 20;
/**
 * The built-in grid columns, in their default order (effort only when the plan follows
 * it; the PI and the sprint, computed, when it has iterations of that level).
 */
export const COL_KEYS = ['wbs', 'name', 'owner', 'start', 'end', 'dur', 'effort', 'pi', 'sprint'] as const;
/** Columns hidden until the user shows them. */
export const HIDDEN_BY_DEFAULT: ReadonlySet<string> = new Set(['pi', 'sprint']);
export type BuiltinCol = (typeof COL_KEYS)[number];
/** A grid column: a built-in one, or a custom field's ('field:<id>', src/render/columns.ts). */
export type ColKey = BuiltinCol | `field:${string}`;
/** Default column widths (px); `name` is a minimum (it takes the free space). */
export const DEFAULT_COL_W: Readonly<Record<BuiltinCol, number>> = {
  wbs: 62,
  name: 150,
  owner: 104,
  start: 86,
  end: 86,
  dur: 58,
  effort: 92,
  pi: 86,
  sprint: 80,
};
/** Default width of a custom field's column. */
export const FIELD_COL_W = 120;
export const defaultColW = (k: ColKey): number =>
  k.startsWith('field:') ? FIELD_COL_W : DEFAULT_COL_W[k as BuiltinCol];
/** A column's width in the view state (its default until one is set). */
export const colWidth = (S: Pick<ViewState, 'colW'>, k: ColKey): number => S.colW[k] ?? defaultColW(k);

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
  /** The theme's colours as resolved on the instance (tokens included), for markup that needs values: exports, today line, bar shades. */
  colors: ThemeColors;
  rows: Row[];
  /** Task id -> index among the displayed rows. */
  rowIndex: Map<string, number>;
  filter: string;
  /** Column filters (view state, saved in Project.view.filters): values kept by column key. */
  colFilters: Record<string, (string | number)[]>;
  /** Ids kept by the search and the filters (matches and their ancestors), null when neither is set. */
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
  /** Column widths (each column of colOrder has one); `name` is a minimum (it takes the free space). */
  colW: Record<string, number>;
  /** Grid columns in display order: every built-in one, and the plan's custom fields (shown or not). */
  colOrder: ColKey[];
  /** Grid columns not shown (the plan's choice, the viewer's columns option and narrow layout; never `name`). */
  hiddenCols: Set<ColKey>;
  /** Among hiddenCols, those the viewer hides only for lack of room (exports still show them). */
  narrowCols: Set<ColKey>;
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
  colors: { ...LIGHT_COLORS },
  rows: [],
  rowIndex: new Map(),
  filter: '',
  colFilters: {},
  filterSet: null,
  sel: new Set(),
  selDep: null,
  selMarker: null,
  anchor: null,
  pinRows: [],
  pinIndex: new Map(),
  pinHidden: 0,
  colW: { ...DEFAULT_COL_W },
  colOrder: [...COL_KEYS],
  hiddenCols: new Set(),
  narrowCols: new Set(),
  panel: { mode: null, id: null },
  lanes: new Map(),
  laneCount: 0,
  mkOver: new Map(),
  lastPT: '',
});

/**
 * Timeline range (day numbers, end excluded). Always set: a new document gets
 * projectView() before anything is laid out (the marker pills and the header height depend
 * on it), and renders only ever grow it.
 */
export interface ViewRange {
  start: DayNumber;
  end: DayNumber;
}

/** The initial range for a document: 45 days before it, 90 after (renders grow it to the viewport). */
export function projectView(P: Project): ViewRange {
  const e = projectExtent(P);
  return { start: e.min - 45, end: e.max + 90 };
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
  /** UI text in the instance's language. */
  t: ViewStrings;
}

/**
 * Markup that only an editable chart has. The editor supplies it, so that the read-only
 * assembly carries none of it. Each function wraps or completes what render drew.
 */
export interface EditMarkup {
  /** A task bar w pixels wide, progress at p pixels (null: progress is not followed): hit zones and handles around `body`. */
  task(w: number, p: number | null, body: string): string;
  milestone(body: string): string;
  summary(w: number, body: string): string;
  /** Hit zones of a marker line at x, or of a band from x to x2. */
  markerHits(id: string, x: number, x2: number | null, H: number): string;
  /** Wide invisible stroke to pick a dependency arrow. */
  depHit(line: string): string;
  /** Start of a grid row: the reorder grip. */
  grip(t: ViewStrings): string;
  /** Colour dot of a summary row (opens the colour picker). */
  colorDot(col: string, t: ViewStrings): string;
  /** The "add a task" row after the last row, at index n. */
  addRow(n: number, t: ViewStrings): string;
}

export const zoomMode = (ppd: number): ZoomMode =>
  ppd >= 24 ? 'day' : ppd >= 7.5 ? 'week' : ppd >= 2.5 ? 'month' : 'quarter';
/** X of the start of a day, in chart pixels. */
export const Xr = (r: RenderCtx, d: number): number => Math.round((d - r.V.start) * r.S.ppd);
export const barW = (r: RenderCtx, s: DayNumber, e: DayNumber): number =>
  Math.max(Xr(r, e + 1) - Xr(r, s), 3);
export const barY = (r: RenderCtx, t: Task): number =>
  isSummary(r.idx, t) ? 10 : t.kind === 'milestone' ? 17 : 7;
/** Height of the iteration rows: one per level the plan has. */
export const iterH = (r: { P: Project }): number => {
  let n = 0;
  if (r.P.iterations.some((x) => x.level === 'pi')) n++;
  if (r.P.iterations.some((x) => x.level === 'sprint')) n++;
  return n * ITER_ROW;
};
/** Header height: two tiers of dates, the iteration rows, the marker pill lanes. */
export const headH = (r: RenderCtx): number =>
  TIER1 + TIER2 + iterH(r) + 1 + (r.S.laneCount ? r.S.laneCount * 19 + 5 : 0);
export const chartW = (r: RenderCtx): number => Math.ceil((r.V.end - r.V.start) * r.S.ppd);
/** Progress is followed in this plan (settings.progress): shown, edited, exported. */
export const showsProgress = (r: { P: Project }): boolean => r.P.settings.progress;
