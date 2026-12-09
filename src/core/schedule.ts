/**
 * Scheduling rules: durations, finish-to-start dependencies, pushing successors,
 * and the dates and progress of summaries.
 */
import { addWorkdays, dow, workdays, type DayNumber } from './dates';
import type { Dependency, Project, ProjectSettings, Task, TaskKind } from './model';
import { childrenOf, getTask, indexProject, isSummary, type ProjectIndex } from './project-index';

/** New dates for some tasks, by id. */
export type DateOverrides = Map<string, { start: DayNumber | null; end: DayNumber | null }>;

/** Days, or working days in working-days mode; 0 for a milestone, null without dates. */
export const durationOf = (
  settings: ProjectSettings,
  t: Task,
  s: DayNumber | null = t.start,
  e: DayNumber | null = t.end,
): number | null =>
  t.kind === 'milestone' ? 0 : s == null ? null : settings.workingDays ? workdays(s, e!) : e! - s + 1;

/** Last day of a span of n days (working days in working-days mode) starting at s. */
export const endFromDuration = (settings: ProjectSettings, s: DayNumber, n: number): DayNumber =>
  settings.workingDays ? addWorkdays(s, n) : s + n - 1;

/**
 * First day t may start on after its predecessor p. A milestone on either side
 * allows the same day. In working-days mode a task does not start on a weekend.
 */
export const earliestStart = (
  settings: ProjectSettings,
  p: { kind: TaskKind; end: DayNumber | null },
  t: { kind: TaskKind },
): DayNumber => {
  const e = p.kind === 'milestone' || t.kind === 'milestone' ? p.end! : p.end! + 1;
  if (!settings.workingDays || t.kind === 'milestone') return e;
  let d = e;
  while (dow(d) >= 5) d++;
  return d;
};

/** True if `to` can be reached from `from` along dependencies. */
export function reaches(ix: ProjectIndex, from: string, to: string): boolean {
  const seen = new Set<string>(),
    st = [from];
  while (st.length) {
    const c = st.pop()!;
    if (c === to) return true;
    if (seen.has(c)) continue;
    seen.add(c);
    for (const d of ix.succ.get(c) || []) st.push(d.to);
  }
  return false;
}
/** True if a dependency from → to would close a cycle. */
export const wouldCycle = (ix: ProjectIndex, from: string, to: string): boolean =>
  from === to || reaches(ix, to, from);

/** True if the successor starts before its predecessor allows (shown in red). */
export const isDependencyViolated = (settings: ProjectSettings, ix: ProjectIndex, d: Dependency): boolean => {
  const a = getTask(ix, d.from),
    b = getTask(ix, d.to);
  return !!a && !!b && a.end != null && b.start != null && b.start < earliestStart(settings, a, b);
};

/** Summary dates and progress come from the children (progress weighted by duration in days). */
export function recomputeSummaries(ix: ProjectIndex): void {
  const walk = (t: Task) => {
    const ks = childrenOf(ix, t.id);
    if (!ks.length) {
      if (t.kind === 'group') {
        t.start = t.end = null;
        t.progress = 0;
      }
      return;
    }
    ks.forEach(walk);
    let s = Infinity,
      e = -Infinity,
      wt = 0,
      pr = 0;
    for (const k of ks)
      if (k.start != null) {
        s = Math.min(s, k.start);
        e = Math.max(e, k.end!);
        if (k.kind !== 'milestone') {
          const dk = k.end! - k.start + 1;
          wt += dk;
          pr += dk * k.progress;
        }
      }
    if (s === Infinity) {
      t.start = t.end = null;
      t.progress = 0;
    } else {
      t.start = s;
      t.end = e;
      t.progress = wt ? Math.round(pr / wt) : 0;
    }
  };
  childrenOf(ix, null).forEach(walk);
}

/**
 * Previews a change of dates: returns `over` plus the successors that must move
 * forward (by whole shifts, keeping their durations). Nothing is modified. Without
 * auto-push, or without dependencies, returns `over` itself.
 */
export function computePush(p: Project, ix: ProjectIndex, over: DateOverrides): DateOverrides {
  if (!p.settings.autoPush || !p.deps.length) return over;
  const out: DateOverrides = new Map(over),
    changed = new Set<string>();
  for (const [id, v] of over) {
    const t = getTask(ix, id);
    if (t && (t.start !== v.start || t.end !== v.end)) changed.add(id);
  }
  if (!changed.size) return out;
  for (const id of ix.topo) {
    const preds = ix.pred.get(id);
    if (!preds || !preds.some((d) => changed.has(d.from))) continue;
    const t = getTask(ix, id)!;
    const cur = out.get(id) || t;
    if (cur.start == null) continue;
    let min = -Infinity;
    for (const d of preds) {
      const raw = getTask(ix, d.from)!,
        q = out.get(d.from) || raw;
      if (q.end != null) min = Math.max(min, earliestStart(p.settings, { kind: raw.kind, end: q.end }, t));
    }
    if (cur.start < min) {
      out.set(id, pushedTo(p.settings, t, cur.start, cur.end!, min));
      changed.add(id);
    }
  }
  return out;
}

/**
 * The dates of a task (currently s..e) pushed to start on `min`. It keeps its duration:
 * in days, or in working days in working-days mode (a task spanning no working day keeps
 * its calendar span).
 */
export function pushedTo(
  settings: ProjectSettings,
  t: { kind: TaskKind },
  s: DayNumber,
  e: DayNumber,
  min: DayNumber,
): { start: DayNumber; end: DayNumber } {
  if (settings.workingDays && t.kind !== 'milestone') {
    const n = workdays(s, e);
    if (n >= 1) return { start: min, end: addWorkdays(min, n) };
  }
  return { start: min, end: e + (min - s) };
}

/** Applies dates to the tasks (summaries are skipped: they follow their children). */
export function assignDates(ix: ProjectIndex, map: DateOverrides): void {
  for (const [id, v] of map) {
    const t = getTask(ix, id);
    if (t && !isSummary(ix, t)) {
      t.start = v.start;
      t.end = v.end;
    }
  }
}

/** After tasks changed in place: moves their successors forward where needed. Re-indexes first. */
export function pushFrom(p: Project, ix: ProjectIndex, ids: Iterable<string>): void {
  if (!p.settings.autoPush || !p.deps.length) return;
  indexProject(ix, p);
  const changed = new Set(ids);
  for (const id of ix.topo) {
    const preds = ix.pred.get(id);
    if (!preds || !preds.some((d) => changed.has(d.from))) continue;
    const t = getTask(ix, id)!;
    if (t.start == null) continue;
    let min = -Infinity;
    for (const d of preds) {
      const q = getTask(ix, d.from)!;
      if (q.end != null) min = Math.max(min, earliestStart(p.settings, q, t));
    }
    if (t.start < min) {
      const v = pushedTo(p.settings, t, t.start, t.end!, min);
      t.start = v.start;
      t.end = v.end;
      changed.add(id);
    }
  }
}
