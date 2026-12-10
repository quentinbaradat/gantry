/**
 * Document edits. Each function changes the project in place, as one step of an
 * undoable change: the caller wraps it (legacy `mutate`: snapshot, edit, re-index,
 * recompute summaries, record history) and does the UI follow-up (selection,
 * scrolling, messages).
 */
import { HEX, PALETTE } from './colors';
import { n2ymd, parseDateInput, type DayNumber } from './dates';
import type { NewId } from './ids';
import { fieldOfKey, ownsEffort, parseCustom, parseEffort, setCustom } from './fields';
import type { Extra, Marker, Project, Task } from './model';
import type { Problem } from './messages';
import { makeTask, type DefaultNames } from './project';
import {
  childrenOf,
  descendantsOf,
  getTask,
  indexProject,
  isSummary,
  movableLeaves,
  projectExtent,
  topMost,
  type ProjectIndex,
} from './project-index';
import {
  assignDates,
  computePush,
  durationOf,
  endFromDuration,
  pushFrom,
  wouldCycle,
  type DateOverrides,
} from './schedule';
import { clamp } from './text';

/** Where a new item goes: under `parent`, after the sibling `after` (null: at the end). */
export interface InsertionPoint {
  parent: string | null;
  after: string | null;
}

/** Where a new item goes, given the selection: after the last selected item, or inside it if it is a summary. */
export function insertionPoint(p: Project, ix: ProjectIndex, sel: Iterable<string>): InsertionPoint {
  const s = topMost(p, ix, sel),
    ref = s[s.length - 1];
  if (ref) {
    if (isSummary(ix, ref)) return { parent: ref.id, after: null };
    return { parent: getTask(ix, ref.parent)?.id ?? null, after: ref.id };
  }
  const roots = childrenOf(ix, null),
    last = roots[roots.length - 1];
  if (last && isSummary(ix, last)) return { parent: last.id, after: null };
  return { parent: null, after: null };
}

/** Inserts a task at an insertion point and unfolds its parent. */
export function placeTask(p: Project, ix: ProjectIndex, t: Task, pt: InsertionPoint): void {
  t.parent = pt.parent;
  if (pt.after != null) {
    const i = p.tasks.findIndex((x) => x.id === pt.after);
    p.tasks.splice(i + 1, 0, t);
  } else p.tasks.push(t);
  const parent = getTask(ix, pt.parent);
  if (pt.parent != null && parent) parent.collapsed = false;
}

/** First day of a new item: after the previous sibling, after the parent, after the last task, or the project start. */
export function defaultStart(p: Project, ix: ProjectIndex, pt: InsertionPoint): DayNumber {
  const a = pt.after != null ? getTask(ix, pt.after) : null;
  if (a && a.end != null) return a.end + (a.kind === 'milestone' ? 0 : 1);
  const parent = pt.parent != null ? getTask(ix, pt.parent) : null;
  if (parent && parent.end != null) return parent.end + 1;
  if (p.tasks.length) {
    const ext = projectExtent(p);
    if (ext.hasTasks) return ext.taskMax + 1;
  }
  return p.start;
}

/** A new top-level phase, coloured with the next palette colour. */
export function newGroup(ix: ProjectIndex, newId: NewId, names: DefaultNames): Task {
  const roots = childrenOf(ix, null).filter((t) => isSummary(ix, t));
  return makeTask(newId, {
    kind: 'group',
    name: names.phase,
    color: PALETTE[roots.length % PALETTE.length]!,
  });
}

/** A new 5-day task, or a milestone, starting on `start`. */
export function newItem(
  kind: 'task' | 'milestone',
  start: DayNumber,
  newId: NewId,
  names: DefaultNames,
): Task {
  return makeTask(
    newId,
    kind === 'milestone'
      ? { kind, name: names.milestone, start, end: start }
      : { name: names.task, start, end: start + 4 },
  );
}

/** The selected items and everything under them. */
export function subtreeIds(p: Project, ix: ProjectIndex, ids: Iterable<string>): Set<string> {
  const del = new Set<string>();
  for (const t of topMost(p, ix, ids)) {
    del.add(t.id);
    descendantsOf(ix, t).forEach((d) => del.add(d.id));
  }
  return del;
}

/** Removes tasks and the dependencies attached to them. */
export function removeTasks(p: Project, ids: Set<string>): void {
  p.tasks = p.tasks.filter((t) => !ids.has(t.id));
  p.deps = p.deps.filter((d) => !ids.has(d.from) && !ids.has(d.to));
}

export function removeDependency(p: Project, id: string): void {
  p.deps = p.deps.filter((d) => d.id !== id);
}

export function removeMarker(p: Project, id: string): void {
  p.markers = p.markers.filter((m) => m.id !== id);
}

/**
 * Copies each item with its subtree right after the original subtree; the first copy is
 * named with `copySuffix`, copies are not pinned, and dependencies inside the copied set are
 * copied too. Returns the ids of the copied top items.
 */
export function duplicateTasks(
  p: Project,
  ix: ProjectIndex,
  tops: Task[],
  newId: NewId,
  copySuffix: string,
): string[] {
  const created: string[] = [];
  const map = new Map<string, string>();
  for (const top of tops) {
    const all = [top, ...descendantsOf(ix, top)];
    const clones = all.map((o) => {
      // its own copies of the custom values and of the members this version does not know
      const c = makeTask(newId, {
        ...o,
        id: newId('t'),
        pinned: false,
        custom: { ...o.custom },
        ...(o.extra && { extra: JSON.parse(JSON.stringify(o.extra)) as Extra }),
      });
      map.set(o.id, c.id);
      return c;
    });
    clones.forEach((c, i) => {
      if (i === 0) c.name += copySuffix;
      else c.parent = map.get(all[i]!.parent!) ?? null;
    });
    const lastOf = all.reduce((m, o) => Math.max(m, p.tasks.indexOf(o)), 0);
    p.tasks.splice(lastOf + 1, 0, ...clones);
    created.push(clones[0]!.id);
  }
  for (const d of [...p.deps])
    if (map.has(d.from) && map.has(d.to))
      p.deps.push({
        id: newId('d'),
        from: map.get(d.from)!,
        to: map.get(d.to)!,
        ...(d.extra && { extra: JSON.parse(JSON.stringify(d.extra)) as Extra }),
      });
  return created;
}

/** Maximum nesting depth reached by indenting: an item is not indented if that would put it, or any item under it, below depth 7. */
export const MAX_DEPTH = 7;

/**
 * Makes each item a child of the previous sibling that is not a milestone. Returns how many
 * items stayed where they were because of MAX_DEPTH (the caller says so).
 */
export function indentTasks(p: Project, ix: ProjectIndex, tops: Task[]): number {
  let tooDeep = 0;
  for (const t of tops) {
    const sib = childrenOf(ix, t.parent ?? null),
      i = sib.indexOf(t);
    let prev: Task | null = null;
    for (let j = i - 1; j >= 0; j--)
      if (sib[j]!.kind !== 'milestone') {
        prev = sib[j]!;
        break;
      }
    // the whole subtree goes one level down: its deepest item must stay within the limit
    const deepest = Math.max(...[t, ...descendantsOf(ix, t)].map((x) => ix.depth.get(x.id) ?? 0));
    if (!prev) continue;
    if (deepest >= MAX_DEPTH) {
      tooDeep++;
      continue;
    }
    t.parent = prev.id;
    prev.collapsed = false;
    indexProject(ix, p);
  }
  return tooDeep;
}

/** Moves each item one level up, right after its former parent. Give the items last first. */
export function outdentTasks(p: Project, ix: ProjectIndex, topsLastFirst: Task[]): void {
  for (const t of topsLastFirst) {
    const parent = getTask(ix, t.parent);
    if (!parent) continue;
    t.parent = parent.parent ?? null;
    p.tasks.splice(p.tasks.indexOf(t), 1);
    p.tasks.splice(p.tasks.indexOf(parent) + 1, 0, t);
    indexProject(ix, p);
  }
}

/** Drop target of a vertical move: before / after / inside a row, or at the end of the plan. */
export type MoveTarget =
  { mode: 'end' } | { mode: 'before' | 'after' | 'inside'; id: string; hasOpenKids: boolean };

/** Moves items (with their subtrees) to a drop target. */
export function moveTasks(p: Project, ix: ProjectIndex, ids: Iterable<string>, tg: MoveTarget): void {
  const moved = topMost(p, ix, ids),
    set = new Set(moved.map((t) => t.id));
  p.tasks = p.tasks.filter((t) => !set.has(t.id));
  let parent: string | null = null,
    at = p.tasks.length;
  if (tg.mode !== 'end') {
    const ref = getTask(ix, tg.id)!;
    if (tg.mode === 'before') {
      parent = ref.parent ?? null;
      at = p.tasks.indexOf(ref);
    } else if (tg.mode === 'inside') {
      parent = ref.id;
      ref.collapsed = false;
    } else if (tg.hasOpenKids) {
      parent = ref.id;
      at = Math.min(
        ...childrenOf(ix, ref.id)
          .filter((k) => !set.has(k.id))
          .map((k) => p.tasks.indexOf(k)),
        p.tasks.length,
      );
    } else {
      parent = ref.parent ?? null;
      at = p.tasks.indexOf(ref) + 1;
    }
  }
  moved.forEach((t) => {
    t.parent = parent;
  });
  p.tasks.splice(at, 0, ...moved);
}

export type NudgeKind = 'move' | 'start' | 'end';

/** The tasks a keyboard nudge acts on: movable leaves for a move, dated plain tasks for a resize. */
export function nudgeTargets(ix: ProjectIndex, ids: Iterable<string>, kind: NudgeKind): Task[] {
  if (kind === 'move') return movableLeaves(ix, ids);
  return [...ids]
    .map((id) => getTask(ix, id))
    .filter((t): t is Task => !!t && !isSummary(ix, t) && t.kind !== 'milestone' && t.start != null);
}

/** Moves or resizes tasks by `dir` days (a resize keeps at least one day), pushing successors. */
export function nudgeTasks(p: Project, ix: ProjectIndex, list: Task[], kind: NudgeKind, dir: number): void {
  const over: DateOverrides = new Map();
  for (const t of list) {
    const s = t.start!,
      e = t.end!;
    if (kind === 'move') over.set(t.id, { start: s + dir, end: e + dir });
    else if (kind === 'end') over.set(t.id, { start: s, end: Math.max(s, e + dir) });
    else over.set(t.id, { start: Math.min(e, s + dir), end: e });
  }
  assignDates(ix, computePush(p, ix, over));
}

export function shiftMarker(m: Marker, dir: number): void {
  m.date += dir;
  if (m.end != null) m.end += dir;
}

/** Folds or unfolds every item that has children (a view change, not an edit). */
export function setAllCollapsed(p: Project, ix: ProjectIndex, v: boolean): void {
  for (const t of p.tasks) if (childrenOf(ix, t.id).length) t.collapsed = v;
}

/**
 * Pins the items, or unpins them if all are pinned (a view change, not an edit).
 * Refused when it would pin more than `max` rows.
 */
export function togglePins(
  p: Project,
  ix: ProjectIndex,
  ids: Iterable<string>,
  max: number,
): 'none' | 'tooMany' | 'done' {
  const list = [...ids].map((id) => getTask(ix, id)).filter((t): t is Task => !!t);
  if (!list.length) return 'none';
  const on = !list.every((t) => t.pinned);
  if (on && p.tasks.filter((t) => t.pinned).length + list.filter((t) => !t.pinned).length > max)
    return 'tooMany';
  list.forEach((t) => {
    t.pinned = on;
  });
  return 'done';
}

/** Why a dependency from a to b cannot be created, or null. */
export function dependencyError(p: Project, ix: ProjectIndex, a: Task, b: Task): Problem | null {
  if (isSummary(ix, a) || isSummary(ix, b)) return { code: 'linkOnSummary' };
  if (b.start == null || a.start == null) return { code: 'linkWithoutDates' };
  if (p.deps.some((d) => d.from === a.id && d.to === b.id)) return { code: 'linkExists' };
  if (wouldCycle(ix, a.id, b.id)) return { code: 'linkCycle' };
  return null;
}

/** Adds a dependency (check it with dependencyError first) and pushes the successor if needed. */
export function addDependency(p: Project, ix: ProjectIndex, from: string, to: string, newId: NewId): void {
  p.deps.push({ id: newId('d'), from, to });
  indexProject(ix, p);
  pushFrom(p, ix, [from]);
}

const isProblem = (v: unknown): v is Problem => typeof v === 'object' && v != null;

export type TaskField =
  | 'name'
  | 'owner'
  | 'notes'
  | 'color'
  | 'progress'
  | 'kind'
  | 'start'
  | 'end'
  | 'dur'
  | 'effort'
  | `field:${string}`;

/**
 * One field edit from the grid or the task panel, keeping start / end / duration
 * consistent and pushing successors. `raw` is the text typed. Summaries ignore date,
 * duration, kind and progress edits. Returns a problem, or null.
 */
export function applyField(
  p: Project,
  ix: ProjectIndex,
  t: Task,
  f: TaskField | string,
  raw: string,
  today: DayNumber,
): Problem | null {
  const sum = isSummary(ix, t);
  if (f.startsWith('field:')) {
    const fd = fieldOfKey(p, f);
    if (!fd) return null;
    const v = parseCustom(fd, raw);
    if (isProblem(v)) return v;
    setCustom(t, fd.id, v);
    return null;
  }
  switch (f) {
    case 'name': {
      const v = String(raw).trim();
      if (v) t.name = v;
      return null;
    }
    case 'owner':
      t.owner = String(raw).trim();
      return null;
    case 'notes':
      t.notes = String(raw);
      return null;
    case 'color':
      t.color = HEX.test(raw || '') ? raw : null;
      return null;
    case 'progress': {
      if (sum) return null;
      const v = parseInt(raw, 10);
      if (isNaN(v)) return { code: 'invalidProgress' };
      t.progress = clamp(v, 0, 100);
      return null;
    }
    case 'effort': {
      if (!ownsEffort(ix, t)) return null;
      const v = parseEffort(raw);
      if (isProblem(v)) return v;
      t.effort = v;
      return null;
    }
    case 'kind':
      if (sum || t.kind === raw) return null;
      if (raw === 'milestone') {
        t.kind = 'milestone';
        if (t.start != null) t.end = t.start;
      } else {
        t.kind = 'task';
        if (t.start != null) t.end = endFromDuration(p.settings, t.start, 5);
      }
      pushFrom(p, ix, [t.id]);
      return null;
    case 'start':
    case 'end': {
      if (sum) return null;
      const d = parseDateInput(raw, n2ymd(t.start ?? today)[0]);
      if (d === undefined) return { code: 'invalidDate' };
      if (d === null) {
        t.start = t.end = null;
        return null;
      }
      if (t.kind === 'milestone') t.start = t.end = d;
      else if (f === 'start') {
        if (t.start == null) {
          t.start = d;
          t.end = endFromDuration(p.settings, d, 5);
        } else {
          const n = durationOf(p.settings, t)!;
          t.start = d;
          t.end = endFromDuration(p.settings, d, n);
        }
      } else {
        if (t.start == null) t.start = d;
        if (d < t.start) t.start = d;
        t.end = d;
      }
      pushFrom(p, ix, [t.id]);
      return null;
    }
    case 'dur': {
      if (sum) return null;
      const n = parseInt(raw, 10);
      if (isNaN(n) || n < 0) return { code: 'invalidDuration' };
      if (n === 0) {
        t.kind = 'milestone';
        if (t.start == null) t.start = p.start;
        t.end = t.start;
      } else {
        if (t.kind === 'milestone') t.kind = 'task';
        if (t.start == null) t.start = p.start;
        t.end = endFromDuration(p.settings, t.start, n);
      }
      pushFrom(p, ix, [t.id]);
      return null;
    }
  }
  return null;
}
