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
import type { Project, Task } from '../core/model';
import type { ProjectExtent } from '../core/project-index';
import type { ViewRange } from '../render/view';
import type { EditorDebug, EditorInstance } from '../editor/editor';
import type { XlsxWorkbook } from '../io/xlsx';
import type { MspdiExport } from '../io/mspdi';
import type { MspdiImport } from '../io/mspdi-file';

export interface GanttDebugApi {
  /** The open project (live: replaced on New / Open). */
  readonly project: Project;
  /** UI state: zoom (ppd), selection, rows, undo stacks… */
  readonly state: EditorDebug['state'];
  /** Visible timeline range. */
  readonly view: ViewRange;
  serialize(): string;
  /** Parses and validates a file's text (throws with a French message), without opening it. */
  deserialize(text: string): Project;
  isDirty(): boolean;
  /** Writes the autosave now instead of after the debounce. */
  flushAutosave(): void;
  /**
   * Opens the example project now, without asking, as "Load the example" does on an empty
   * plan. The editor starts empty; the tests that need a plan start from this one.
   */
  loadSample(): void;
  /** The editor started on an empty plan (no project given, no autosave restored). */
  readonly startedEmpty: boolean;
  /** Rebuilds the indexes and re-renders everything (after changing `project` directly). */
  reindex(): void;
  exportPNG(): Promise<HTMLCanvasElement | null>;
  exportXLSX(): Promise<void>;
  buildXLSX(): XlsxWorkbook;
  /** The plan as a Microsoft Project XML document (what the export menu downloads). */
  buildMSPDI(): MspdiExport;
  /** Reads a Microsoft Project XML text, without opening it: the plan object and the import report. */
  readMSPDI(text: string, fileName?: string): MspdiImport;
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

/** The debug surface of one instance (each instance has its own; the app page exposes its single one). */
export function createDebugApi(inst: EditorInstance): GanttDebugApi {
  const d = inst.debug;
  return {
    get project() {
      return d.project;
    },
    get state() {
      return d.state;
    },
    get view() {
      return d.view;
    },
    serialize: () => d.serialize(),
    deserialize: (text) => d.deserialize(text),
    isDirty: () => d.isDirty(),
    flushAutosave: () => d.flushAutosave(),
    loadSample: () => d.loadSample(),
    startedEmpty: d.startedEmpty,
    reindex: () => d.renderAll(),
    exportPNG: () => d.exportPNG(),
    exportXLSX: () => d.exportXLSX(),
    buildXLSX: () => d.buildXLSX(),
    buildMSPDI: () => d.buildMSPDI(),
    readMSPDI: (text, fileName) => d.readMSPDI(text, fileName),
    buildExportSVG: (ppd) => d.buildExportSVG(ppd),
    mkTask: (o) => d.mkTask(o),
    colorOf: (t) => d.colorOf(t),
    durationOf: (t) => d.durationOf(t),
    projectExtent: () => d.projectExtent(),
    layout: { vpW: () => d.vpW(), vpH: () => d.vpH(), headH: () => d.headH(), maxPins: () => d.maxPins() },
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
