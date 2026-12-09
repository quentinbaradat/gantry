/**
 * Document changes from the UI: every change goes through mutate() (undo step, autosave,
 * render). The changes themselves are in core/commands.
 */
import * as CMD from '../core/commands';
import { todayN } from '../core/dates';
import { UNDO_LIMIT, record, restore, snapshot, stepBack, stepForward } from '../core/history';
import type { Task } from '../core/model';
import { makeTask } from '../core/project';
import { getTask, topMost } from '../core/project-index';
import { message } from '../i18n';
import { defaultNames } from '../i18n/edit';
import { scheduleAutosave } from '../io/autosave';
import { canon, isDirty } from '../io/context';
import { refreshSelection, reindex, renderAll } from '../viewer/draw';
import { revealRow } from '../viewer/navigation';
import { openPanel } from '../viewer/panel';
import { selectOnly } from '../viewer/selection';
import { toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import { editCell } from './inline-edit';
import { closeLinkPop } from './popups';

/** The single entry point for every document change. Returns whether the document changed. */
export function mutate(c: EditorCtx, fn: () => void): boolean {
  const before = snapshot(c.P),
    beforeC = canon(c);
  fn();
  reindex(c);
  const changed = canon(c) !== beforeC;
  if (changed) {
    record(c.S, before, UNDO_LIMIT);
    scheduleAutosave(c);
  }
  renderAll(c);
  return changed;
}

function restoreSnapshot(c: EditorCtx, json: string): void {
  const { S } = c;
  c.P = restore(c.P, json);
  reindex(c);
  for (const id of [...S.sel]) if (!getTask(c.idx, id)) S.sel.delete(id);
  if (!c.P.deps.some((d) => d.id === S.selDep)) S.selDep = null;
  if (!c.P.markers.some((m) => m.id === S.selMarker)) S.selMarker = null;
  scheduleAutosave(c);
  renderAll(c);
}

export function undo(c: EditorCtx): void {
  const j = stepBack(c.S, c.P);
  if (j != null) restoreSnapshot(c, j);
}
export function redo(c: EditorCtx): void {
  const j = stepForward(c.S, c.P);
  if (j != null) restoreSnapshot(c, j);
}

/** Unsaved marker, window title, undo / redo buttons. */
export function setDirtyUI(c: EditorCtx): void {
  const d = isDirty(c),
    q = (id: string) => c.host.querySelector<HTMLButtonElement>('#' + id)!;
  q('dirtyDot').classList.toggle('on', d);
  if (c.title) document.title = (d ? '● ' : '') + c.t.windowTitle(c.P.name || c.t.untitled);
  q('bUndo').disabled = !c.S.undo.length;
  q('bRedo').disabled = !c.S.redo.length;
}

/** A task with defaults, named in the UI language unless `o` names it. */
export const mkTask = (c: EditorCtx, o?: Partial<Task>): Task =>
  makeTask(c.newId, { name: c.t.newTask, ...o });

/** One field edit, keeping start / end / duration consistent; a refused value shows a toast. */
export function setField(c: EditorCtx, id: string, f: string, raw: string): void {
  const t = getTask(c.idx, id);
  if (!t) return;
  let err: string | null = null;
  mutate(c, () => {
    const e = CMD.applyField(c.P, c.idx, t, f, raw, todayN());
    err = e && message(c.t, e);
  });
  if (err) toast(c, err, true);
}

/** A new task, group or milestone after the selection; its name is edited at once. */
export function addItem(c: EditorCtx, kind: 'task' | 'group' | 'milestone'): Task {
  const { P, idx } = c;
  const pt = CMD.insertionPoint(P, idx, c.S.sel);
  let t: Task;
  if (kind === 'group') {
    t = CMD.newGroup(idx, c.newId, defaultNames(c.t));
    const g = t;
    mutate(c, () => {
      c.P.tasks.push(g);
    });
  } else {
    t = CMD.newItem(kind, CMD.defaultStart(P, idx, pt), c.newId, defaultNames(c.t));
    const n = t;
    mutate(c, () => CMD.placeTask(c.P, c.idx, n, pt));
  }
  selectOnly(c, t.id);
  revealRow(c, t.id);
  editCell(c, t.id, 'name');
  return t;
}

export function deleteSelection(c: EditorCtx): void {
  const { S } = c;
  if (S.selDep) {
    const id = S.selDep;
    S.selDep = null;
    closeLinkPop(c);
    mutate(c, () => CMD.removeDependency(c.P, id));
    return;
  }
  if (S.selMarker) {
    const id = S.selMarker;
    S.selMarker = null;
    if (S.panel.mode === 'marker') openPanel(c, 'markers');
    mutate(c, () => CMD.removeMarker(c.P, id));
    return;
  }
  if (!S.sel.size) return;
  const del = CMD.subtreeIds(c.P, c.idx, S.sel);
  S.sel.clear();
  mutate(c, () => CMD.removeTasks(c.P, del));
}

export function duplicateSelection(c: EditorCtx): void {
  const tops = topMost(c.P, c.idx, c.S.sel);
  if (!tops.length) return;
  let created: string[] = [];
  mutate(c, () => {
    created = CMD.duplicateTasks(c.P, c.idx, tops, c.newId, c.t.copySuffix);
  });
  c.S.sel = new Set(created);
  refreshSelection(c);
}

export function indentSelection(c: EditorCtx): void {
  const tops = topMost(c.P, c.idx, c.S.sel);
  if (!tops.length) return;
  let tooDeep = 0;
  mutate(c, () => {
    tooDeep = CMD.indentTasks(c.P, c.idx, tops);
  });
  if (tooDeep) toast(c, c.t.indentTooDeep(CMD.MAX_DEPTH), true);
}

export function outdentSelection(c: EditorCtx): void {
  const tops = topMost(c.P, c.idx, c.S.sel).reverse();
  if (!tops.length) return;
  mutate(c, () => CMD.outdentTasks(c.P, c.idx, tops));
}

export function moveTasks(c: EditorCtx, ids: string[], tg: CMD.MoveTarget): void {
  mutate(c, () => CMD.moveTasks(c.P, c.idx, ids, tg));
}

/** Arrow keys: shift the selection (or the selected marker) by one day. */
export function nudge(c: EditorCtx, kind: CMD.NudgeKind, dir: number): void {
  const { S } = c;
  if (S.selMarker && kind === 'move') {
    const m = c.P.markers.find((x) => x.id === S.selMarker);
    if (m) mutate(c, () => CMD.shiftMarker(m, dir));
    return;
  }
  if (!S.sel.size) return;
  const list = CMD.nudgeTargets(c.idx, S.sel, kind);
  if (!list.length) return;
  mutate(c, () => CMD.nudgeTasks(c.P, c.idx, list, kind, dir));
}

/** A dependency error as a message in the UI language, or null. */
export function depError(c: EditorCtx, a: Task, b: Task): string | null {
  const e = CMD.dependencyError(c.P, c.idx, a, b);
  return e && message(c.t, e);
}

export function addDep(c: EditorCtx, from: string, to: string): void {
  mutate(c, () => CMD.addDependency(c.P, c.idx, from, to, c.newId));
}
