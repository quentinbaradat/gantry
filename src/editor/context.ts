/** The editor's instance context: io's, plus the inline editor and the modal dialog state. */
import type { IoCtx } from '../io/context';

/** The grid cell being edited in place. */
export interface InlineEdit {
  id: string;
  f: string;
  inp: HTMLInputElement;
  /** Value when the editor opened. */
  orig: string;
}

export interface EditorOptions {
  /** localStorage key of the autosave; null: no autosave. */
  autosaveKey?: string | null;
  /** Keep document.title in step with the project name and unsaved state. */
  title?: boolean;
  /** A document to open instead of the autosave or the sample (file text or parsed object). */
  project?: unknown;
}

export type EditorCtx = IoCtx & {
  S: IoCtx['S'] & { editing: InlineEdit | null };
  title: boolean;
  /** Resolves the open modal dialog. */
  modalResolve: ((v: string | number | null) => void) | null;
};
