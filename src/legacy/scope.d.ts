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

export function boot(): void;
/** The open project (reassigned on New / Open, so read it through the live binding). */
export let P: Project;
export const S: UiState;
export const V: ViewRange;
export function serialize(): string;
/** Strict loader; throws an Error with a French message. */
export function deserialize(text: string | object): Project;
export function isDirty(): boolean;
export function flushAutosave(): void;
export function renderAll(): void;
export function mkTask(o?: Partial<Task>): Task;
export function colorOf(t: Task): string;
/** Days (or working days), 0 for a milestone, null for a task without dates. */
export function durationOf(t: Task, s?: DayNumber | null, e?: DayNumber | null): number | null;
export function projectExtent(): ProjectExtent;
export function vpW(): number;
export function vpH(): number;
export function headH(): number;
export function maxPins(): number;
/** Resolves with the canvas, or null if the image could not be drawn. */
export function exportPNG(): Promise<HTMLCanvasElement | null>;
export function exportXLSX(): Promise<void>;
export function buildXLSX(): XlsxWorkbook;
export function buildExportSVG(ppd: number): { svg: string; W: number; H: number };
