/**
 * Derived indexes over a project (hierarchy, dependencies, WBS numbers) and the
 * read-only queries built on them. The index is filled in place by `indexProject`,
 * so that holders of the object keep seeing the current state.
 */
import { HEX, PALETTE } from './colors';
import type { DayNumber } from './dates';
import type { Dependency, Project, Task } from './model';

export interface ProjectIndex {
  byId: Map<string, Task>;
  /** Children in plan order; key null = top level. A task whose parent is missing counts as top level. */
  kids: Map<string | null, Task[]>;
  /** Dependencies leaving / entering each task id. */
  succ: Map<string, Dependency[]>;
  pred: Map<string, Dependency[]>;
  /** Task ids in a topological order of the dependency graph (predecessors first). */
  topo: string[];
  /** Outline number: '1', '1.2', '1.2.1'… */
  wbs: Map<string, string>;
  /** 0 at the top level. */
  depth: Map<string, number>;
}

export const createIndex = (): ProjectIndex => ({
  byId: new Map(),
  kids: new Map(),
  succ: new Map(),
  pred: new Map(),
  topo: [],
  wbs: new Map(),
  depth: new Map(),
});

/** Rebuilds every index of `ix` from the project. */
export function indexProject(ix: ProjectIndex, p: Project): void {
  ix.byId.clear();
  ix.kids.clear();
  ix.succ.clear();
  ix.pred.clear();
  ix.wbs.clear();
  ix.depth.clear();
  for (const t of p.tasks) ix.byId.set(t.id, t);
  for (const t of p.tasks) {
    const k = t.parent != null && ix.byId.has(t.parent) ? t.parent : null;
    if (!ix.kids.has(k)) ix.kids.set(k, []);
    ix.kids.get(k)!.push(t);
  }
  const walk = (list: Task[], prefix: string, d: number) =>
    list.forEach((t, i) => {
      const w = prefix + (i + 1);
      ix.wbs.set(t.id, w);
      ix.depth.set(t.id, d);
      walk(childrenOf(ix, t.id), w + '.', d + 1);
    });
  walk(childrenOf(ix, null), '', 0);
  for (const d of p.deps) {
    (ix.succ.get(d.from) || ix.succ.set(d.from, []).get(d.from)!).push(d);
    (ix.pred.get(d.to) || ix.pred.set(d.to, []).get(d.to)!).push(d);
  }
  // Kahn's algorithm, used to push successors in a single pass
  const inDeg = new Map<string, number>(),
    order: string[] = [],
    q: string[] = [];
  for (const t of p.tasks) {
    const n = (ix.pred.get(t.id) || []).length;
    inDeg.set(t.id, n);
    if (!n) q.push(t.id);
  }
  while (q.length) {
    const id = q.pop()!;
    order.push(id);
    for (const d of ix.succ.get(id) || []) {
      const n = inDeg.get(d.to)! - 1;
      inDeg.set(d.to, n);
      if (!n) q.push(d.to);
    }
  }
  ix.topo = order;
}

export const getTask = (ix: ProjectIndex, id: string | null | undefined): Task | undefined =>
  id == null ? undefined : ix.byId.get(id);
export const childrenOf = (ix: ProjectIndex, id: string | null | undefined): Task[] =>
  ix.kids.get(id ?? null) || [];
/** A group, or a task that has children: its dates and progress come from them. */
export const isSummary = (ix: ProjectIndex, t: Task): boolean =>
  t.kind === 'group' || childrenOf(ix, t.id).length > 0;

export const rootOf = (ix: ProjectIndex, t: Task): Task => {
  let c = t;
  while (getTask(ix, c.parent)) c = getTask(ix, c.parent)!;
  return c;
};
/** Parent first, then up to the top. */
export const ancestorsOf = (ix: ProjectIndex, t: Task): Task[] => {
  const a: Task[] = [];
  let c = getTask(ix, t.parent);
  while (c) {
    a.push(c);
    c = getTask(ix, c.parent);
  }
  return a;
};
/** Depth first, in plan order. */
export const descendantsOf = (ix: ProjectIndex, t: Task): Task[] => {
  const a: Task[] = [];
  const w = (x: Task) =>
    childrenOf(ix, x.id).forEach((k) => {
      a.push(k);
      w(k);
    });
  w(t);
  return a;
};

/** Own colour, else the nearest ancestor's, else the palette colour of its top-level item. */
export const taskColor = (ix: ProjectIndex, t: Task): string => {
  let c: Task | undefined = t;
  while (c) {
    if (HEX.test(c.color || '')) return c.color!;
    c = getTask(ix, c.parent);
  }
  return PALETTE[Math.max(0, childrenOf(ix, null).indexOf(rootOf(ix, t))) % PALETTE.length]!;
};

/** The movable tasks of a selection: summaries move through their dated leaves. */
export function movableLeaves(ix: ProjectIndex, ids: Iterable<string>): Task[] {
  const out = new Map<string, Task>();
  for (const id of ids) {
    const t = getTask(ix, id);
    if (!t) continue;
    if (isSummary(ix, t)) {
      for (const d of descendantsOf(ix, t)) if (!isSummary(ix, d) && d.start != null) out.set(d.id, d);
    } else if (t.start != null) out.set(t.id, t);
  }
  return [...out.values()];
}

/** The items of a selection that have no selected ancestor, in plan order. */
export function topMost(p: Project, ix: ProjectIndex, ids: Iterable<string>): Task[] {
  const set = new Set(ids);
  return p.tasks.filter((t) => set.has(t.id) && !ancestorsOf(ix, t).some((a) => set.has(a.id)));
}

export interface ProjectExtent {
  /** First and last day of tasks and markers (project start + 30 days when there is none). */
  min: DayNumber;
  max: DayNumber;
  hasTasks: boolean;
  /** First and last day of the dated tasks (±Infinity when there is none). */
  taskMin: DayNumber;
  taskMax: DayNumber;
}

export function projectExtent(p: Project): ProjectExtent {
  let tlo = Infinity,
    thi = -Infinity;
  for (const t of p.tasks)
    if (t.start != null) {
      tlo = Math.min(tlo, t.start);
      thi = Math.max(thi, t.end!);
    }
  let lo = tlo,
    hi = thi;
  for (const m of p.markers) {
    lo = Math.min(lo, m.date);
    hi = Math.max(hi, m.end ?? m.date);
  }
  for (const x of p.iterations) {
    lo = Math.min(lo, x.start);
    hi = Math.max(hi, x.end);
  }
  const hasTasks = tlo !== Infinity;
  if (lo === Infinity) {
    lo = p.start;
    hi = p.start + 30;
  }
  return { min: lo, max: hi, hasTasks, taskMin: tlo, taskMax: thi };
}
