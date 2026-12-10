/**
 * What io needs on top of the viewer's context: the document's file and history state,
 * the id generator, the autosave keys, and a modal dialog (supplied by the editor).
 */
import { todayN } from '../core/dates';
import { readProject, writeProject } from '../core/format';
import { canonical } from '../core/history';
import { VERSION } from '../core/version';
import type { NewId } from '../core/ids';
import type { Project } from '../core/model';
import type { ViewState } from '../render/view';
import type { Lang, Strings } from '../i18n';
import { storeColumns } from '../viewer/columns';
import type { Ctx } from '../viewer/context';

/** Document state that is not in the document: undo stacks, saved state, file. */
export interface DocState {
  /** Undo and redo stacks (project snapshots). */
  undo: string[];
  redo: string[];
  /** Canonical form of the document as last saved; null when it has never been. */
  savedCanon: string | null;
  fileHandle: FileSystemFileHandle | null;
  fileName: string | null;
}

export interface ModalButton {
  label: string;
  value: string | number;
  cls?: string;
}

export type IoCtx = Ctx & {
  /** The whole language table (the editor's tables: src/i18n/edit.ts). */
  t: Strings;
  S: ViewState & DocState;
  newId: NewId;
  /** localStorage key of the autosave (null: no autosave), and the keys of earlier releases, read when it is absent. */
  autosaveKey: string | null;
  autosaveOlder: readonly string[];
  autosaveTimer: number;
  /** UI language chosen with the switch, saved with the UI preferences; null when never chosen. */
  langPref: Lang | null;
  /** Theme chosen with the theme button, saved with the UI preferences; null when never chosen. */
  themePref: 'light' | 'dark' | null;
  /** Nested dragenter count of a file dragged over the page. */
  dragDepth: number;
  /** A modal dialog: resolves with the value of the button clicked, null on Escape. bodyHTML is escaped by the caller. */
  modal(title: string, bodyHTML: string, buttons: ModalButton[]): Promise<string | number | null>;
};

export const createDocState = (): DocState => ({
  undo: [],
  redo: [],
  savedCanon: null,
  fileHandle: null,
  fileName: null,
});

export const canon = (c: IoCtx): string => canonical(c.P);
export const isDirty = (c: IoCtx): boolean => c.S.savedCanon !== canon(c);
/** What the editor writes as the file's `generator`. */
export const GENERATOR = { name: 'Gantry', version: VERSION };
/** The file text; the grid columns (order, hidden, widths) are written from the view state. */
export const serialize = (c: IoCtx): string => {
  storeColumns(c);
  return writeProject(c.P, { generator: GENERATOR });
};
/** Strict validation: throws a FormatError (code + params; src/i18n `errorText` gives the text). */
export const deserialize = (c: IoCtx, input: unknown): Project =>
  readProject(input, { today: todayN(), newId: c.newId });
