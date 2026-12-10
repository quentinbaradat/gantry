/**
 * Iterations: planning increments (PIs) and sprints, named periods of the plan. Which one
 * holds a date or a task, their effort, overlap checks, and the generator of a cadence.
 * Pure functions over the project (and its index for summaries).
 */
import type { DayNumber } from './dates';
import type { Iteration, IterationLevel, Project, Task } from './model';
import { type ProjectIndex, isSummary } from './project-index';
import type { NewId } from './ids';

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The iterations of one level, by start date. */
export const iterationsOf = (p: Project, level: IterationLevel): Iteration[] =>
  p.iterations.filter((x) => x.level === level).sort((a, b) => a.start - b.start || a.end - b.end);

/** The levels the plan has, PI first. */
export const iterationLevels = (p: Project): IterationLevel[] =>
  (['pi', 'sprint'] as const).filter((l) => p.iterations.some((x) => x.level === l));

/** The iteration of a level that holds a day (the first by start when some overlap). */
export const iterationAt = (p: Project, level: IterationLevel, d: DayNumber): Iteration | undefined =>
  iterationsOf(p, level).find((x) => x.start <= d && d <= x.end);

/**
 * The iteration a task belongs to: the one holding its end date. None for a summary (a
 * group or a task with subtasks; without the index, a group) or a task without dates.
 */
export function iterationOfTask(
  p: Project,
  t: Task,
  level: IterationLevel,
  ix?: ProjectIndex,
): Iteration | undefined {
  if (t.end == null || (ix ? isSummary(ix, t) : t.kind === 'group')) return undefined;
  return iterationAt(p, level, t.end);
}

/** The PI a sprint belongs to: the one holding its first day. */
export const piOfSprint = (p: Project, s: Iteration): Iteration | undefined => iterationAt(p, 'pi', s.start);

/** The leaf tasks that end in an iteration (summaries left out). */
export const tasksIn = (p: Project, ix: ProjectIndex, it: Iteration): Task[] =>
  p.tasks.filter((t) => t.end != null && t.end >= it.start && t.end <= it.end && !isSummary(ix, t));

/** The effort of the tasks that end in an iteration (null when none is estimated). */
export function iterationEffort(p: Project, ix: ProjectIndex, it: Iteration): number | null {
  let sum: number | null = null;
  for (const t of tasksIn(p, ix, it))
    if (t.kind !== 'milestone' && t.effort != null) sum = (sum ?? 0) + t.effort;
  return sum == null ? null : round(sum);
}

/** Another iteration of the same level shares a day with start..end. */
export const overlaps = (
  p: Project,
  level: IterationLevel,
  start: DayNumber,
  end: DayNumber,
  except?: string,
): boolean =>
  p.iterations.some((x) => x.level === level && x.id !== except && x.start <= end && start <= x.end);

/** What the generator makes. */
export interface CadenceOptions {
  /** First day of the first sprint. */
  start: DayNumber;
  /** Sprint length, in weeks (1 to 8). */
  weeks: number;
  /** Sprints per PI. */
  perPI: number;
  /** Number of PIs. */
  pis: number;
  /** Sprints only (no PI level): `sprints` of them. */
  sprintsOnly: boolean;
  sprints: number;
  /** The last sprint of each PI is an innovation and planning sprint, named "IP". */
  ip: boolean;
  /** Names: `{n}` is the PI's number; in a sprint's, `{pi}` the PI's and `{n}` the sprint's (within the PI, or overall without PIs). */
  piName: string;
  sprintName: string;
  /** The first number (the PIs', or the sprints' without PIs). */
  from: number;
}

export const DEFAULT_CADENCE = {
  weeks: 2,
  perPI: 5,
  pis: 4,
  sprints: 10,
  sprintsOnly: false,
  ip: false,
  piName: 'PI {n}',
  sprintName: '{pi}.{n}',
  from: 1,
} as const;

const fill = (pattern: string, vals: Record<string, number>) =>
  pattern.replace(/\{(\w+)\}/g, (m, k: string) => (k in vals ? String(vals[k]) : m));

/** The iterations of a cadence, in order (each PI before its sprints). Ids from newId. */
export function cadence(o: CadenceOptions, newId: NewId): Iteration[] {
  const len = Math.max(1, Math.round(o.weeks)) * 7,
    out: Iteration[] = [];
  const sprint = (start: DayNumber, name: string): Iteration => ({
    id: newId('it'),
    name,
    start,
    end: start + len - 1,
    level: 'sprint',
  });
  if (o.sprintsOnly) {
    for (let i = 0; i < Math.max(1, o.sprints); i++)
      out.push(sprint(o.start + i * len, fill(o.sprintName, { n: o.from + i, pi: 1 })));
    return out;
  }
  const per = Math.max(1, o.perPI);
  for (let p = 0; p < Math.max(1, o.pis); p++) {
    const s0 = o.start + p * per * len;
    const pn = o.from + p;
    out.push({
      id: newId('it'),
      name: fill(o.piName, { n: pn }),
      start: s0,
      end: s0 + per * len - 1,
      level: 'pi',
    });
    for (let i = 0; i < per; i++)
      out.push(
        sprint(
          s0 + i * len,
          o.ip && i === per - 1 && per > 1 ? 'IP' : fill(o.sprintName, { n: i + 1, pi: pn }),
        ),
      );
  }
  return out;
}
