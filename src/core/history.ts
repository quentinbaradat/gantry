/**
 * Undo history: stacks of serialized project snapshots, and the canonical form used
 * to tell whether the document has unsaved changes.
 */
import type { Project } from './model';

export interface History {
  undo: string[];
  redo: string[];
}

export const UNDO_LIMIT = 200;

/** A snapshot for the undo stacks: the whole project. */
export const snapshot = (p: Project): string => JSON.stringify(p);

/**
 * The document state that counts as a change: the project without its view state (the
 * task flags `collapsed` and `pinned`, the project's `view`: columns, filters), which is
 * saved but is not an edit.
 */
export const canonical = (p: Project): string =>
  JSON.stringify({ ...p, view: undefined }, (k, v: unknown) =>
    k === 'collapsed' || k === 'pinned' ? undefined : v,
  );

/** Records the state before a change; clears the redo stack. */
export function record(h: History, before: string, limit = UNDO_LIMIT): void {
  h.undo.push(before);
  if (h.undo.length > limit) h.undo.shift();
  h.redo.length = 0;
}

/** Moves one step back: returns the snapshot to restore (the current state goes to redo), or null. */
export function stepBack(h: History, current: Project): string | null {
  if (!h.undo.length) return null;
  h.redo.push(snapshot(current));
  return h.undo.pop()!;
}

/** Moves one step forward: returns the snapshot to restore (the current state goes to undo), or null. */
export function stepForward(h: History, current: Project): string | null {
  if (!h.redo.length) return null;
  h.undo.push(snapshot(current));
  return h.redo.pop()!;
}

/**
 * The project of a snapshot. View state is not undone: tasks that exist in both keep
 * their current `collapsed` and `pinned`, and the project keeps its current `view`.
 */
export function restore(current: Project, json: string): Project {
  const col = new Map(current.tasks.map((t) => [t.id, [t.collapsed, t.pinned] as const]));
  const p = JSON.parse(json) as Project;
  p.view = current.view;
  for (const t of p.tasks) {
    const c = col.get(t.id);
    if (c) [t.collapsed, t.pinned] = c;
  }
  return p;
}
