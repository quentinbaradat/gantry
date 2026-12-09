/**
 * window.ganttApp: the test and debug surface of the editor page.
 *
 * NOT a public API. It exists so that the browser tests (tests/e2e) and a developer
 * in the console can read the live state and call a few helpers without reaching
 * into the module scope. It may change at any time; keep it small, and add a member
 * only when a test needs it.
 */
import {
  ymd2n,
  n2ymd,
  iso,
  fr,
  todayN,
  dow,
  monday,
  isoWeek,
  parseIso,
  parseDateInput,
  workdays,
  addWorkdays,
} from '../core/dates';
import { PALETTE } from '../core/colors';
import {
  P,
  S,
  V,
  serialize,
  deserialize,
  isDirty,
  flushAutosave,
  renderAll,
  exportPNG,
  exportXLSX,
  buildXLSX,
  buildExportSVG,
  mkTask,
  colorOf,
  durationOf,
  projectExtent,
  vpW,
  vpH,
  headH,
  maxPins,
} from '../legacy/scope.js';
import type { Project, Task } from '../core/model';
import type { ProjectExtent, UiState, ViewRange, XlsxWorkbook } from '../legacy/scope.js';

export interface GanttDebugApi {
  /** The open project (live: replaced on New / Open). */
  readonly project: Project;
  /** UI state: zoom (ppd), selection, rows, undo stacks… */
  readonly state: UiState;
  /** Visible timeline range. */
  readonly view: ViewRange;
  serialize(): string;
  /** Parses and validates a file's text (throws with a French message), without opening it. */
  deserialize(text: string): Project;
  isDirty(): boolean;
  /** Writes the autosave now instead of after the debounce. */
  flushAutosave(): void;
  /** Rebuilds the indexes and re-renders everything (after changing `project` directly). */
  reindex(): void;
  exportPNG(): Promise<HTMLCanvasElement | null>;
  exportXLSX(): Promise<void>;
  buildXLSX(): XlsxWorkbook;
  buildExportSVG(ppd: number): { svg: string; W: number; H: number };
  /** A new task with defaults, for building test projects. */
  mkTask(o?: Partial<Task>): Task;
  colorOf(t: Task): string;
  durationOf(t: Task): number | null;
  projectExtent(): ProjectExtent;
  /** Layout measures in CSS pixels. */
  layout: { vpW(): number; vpH(): number; headH(): number; maxPins(): number };
  /** The pure date functions (src/core/dates.ts), run in the page's time zone. */
  dates: Pick<
    typeof import('../core/dates'),
    | 'ymd2n'
    | 'n2ymd'
    | 'iso'
    | 'fr'
    | 'todayN'
    | 'dow'
    | 'monday'
    | 'isoWeek'
    | 'parseIso'
    | 'parseDateInput'
    | 'workdays'
    | 'addWorkdays'
  >;
  palette: readonly string[];
}

declare global {
  interface Window {
    ganttApp: GanttDebugApi;
  }
}

export function installDebugApi(): void {
  window.ganttApp = {
    get project() {
      return P;
    },
    get state() {
      return S;
    },
    get view() {
      return V;
    },
    serialize,
    deserialize,
    isDirty,
    flushAutosave,
    reindex: () => renderAll(),
    exportPNG,
    exportXLSX,
    buildXLSX,
    buildExportSVG,
    mkTask,
    colorOf,
    durationOf: (t) => durationOf(t),
    projectExtent,
    layout: { vpW, vpH, headH, maxPins },
    dates: {
      ymd2n,
      n2ymd,
      iso,
      fr,
      todayN,
      dow,
      monday,
      isoWeek,
      parseIso,
      parseDateInput,
      workdays,
      addWorkdays,
    },
    palette: PALETTE,
  };
}
