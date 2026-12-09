// Types of what src/legacy/scope.js exports to the typed code. The legacy sections
// themselves are plain JavaScript and are not type-checked; keep these declarations
// in step with them by hand (each name is a top-level binding of a section file).
import type { DayNumber } from '../core/dates';
import type { Project, Task } from '../core/model';

/** UI state that is not part of the document (02-model.js `S`). Loosely typed for now. */
export interface UiState {
  /** Pixels per day (zoom). */
  ppd: number;
  /** Grid width in pixels. */
  gw: number;
  dark: boolean;
  rows: { t: Task; lvl: number; has: boolean }[];
  /** Task id -> row index among the visible rows. */
  rowIndex: Map<string, number>;
  filter: string;
  sel: Set<string>;
  selDep: string | null;
  selMarker: string | null;
  anchor: string | null;
  pinRows: { t: Task; lvl: number; has: boolean }[];
  pinIndex: Map<string, number>;
  pinHidden: number;
  colW: Record<'wbs' | 'name' | 'owner' | 'start' | 'end' | 'dur', number>;
  /** Undo and redo stacks (snapshots). */
  undo: unknown[];
  redo: unknown[];
  savedCanon: string | null;
  fileHandle: unknown;
  fileName: string | null;
  panel: { mode: string | null; id: string | null };
  editing: unknown;
  lanes: Map<string, number>;
  laneCount: number;
  mkOver: Map<string, unknown>;
  lastPT?: string;
}

/** Visible timeline range (02-model.js `V`): day numbers, end excluded. */
export interface ViewRange {
  start: DayNumber | null;
  end: DayNumber | null;
}

export interface ProjectExtent {
  min: DayNumber;
  max: DayNumber;
  hasTasks: boolean;
  taskMin: DayNumber;
  taskMax: DayNumber;
}

/** The XLSX workbook builder object (06-persistence.js `XlsxBook`). */
export interface XlsxWorkbook {
  blob(): Promise<Blob>;
}

/** What createInstance's handle exposes for tests and debugging (see src/app/debug-api.ts). */
export interface LegacyDebug {
  readonly project: Project;
  readonly state: UiState;
  readonly view: ViewRange;
  serialize(): string;
  /** Strict validation: throws an Error with a user-readable French message. */
  deserialize(text: string | object): Project;
  isDirty(): boolean;
  flushAutosave(): void;
  renderAll(): void;
  mkTask(o?: Partial<Task>): Task;
  colorOf(t: Task): string;
  durationOf(t: Task, s?: DayNumber | null, e?: DayNumber | null): number | null;
  projectExtent(): ProjectExtent;
  vpW(): number;
  vpH(): number;
  headH(): number;
  maxPins(): number;
  exportPNG(): Promise<HTMLCanvasElement | null>;
  exportXLSX(): Promise<void>;
  buildXLSX(): XlsxWorkbook;
  buildExportSVG(ppd: number): { svg: string; W: number; H: number };
}

export interface InstanceOptions {
  /** localStorage key of the autosave; null: no autosave. Default 'gantt.autosave.v2'. */
  autosaveKey?: string | null;
  /** Show the project name and unsaved state in document.title. Default false. */
  title?: boolean;
  /** A project file (text) to open instead of the autosave or the sample. */
  project?: string | null;
}

export interface LegacyInstance {
  /** The instance element (class "gantt"), appended to the container. */
  readonly element: HTMLElement;
  readonly destroyed: boolean;
  /** Receives keyboard shortcuts and page-wide events (last interacted with). */
  readonly active: boolean;
  destroy(): void;
  readonly debug: LegacyDebug;
}

export function createInstance(container: Element | ShadowRoot, options?: InstanceOptions): LegacyInstance;
