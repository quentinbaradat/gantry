// Small builders for unit tests: projects written as compact literals.
import { ymd2n, type DayNumber } from '../../../src/core/dates';
import { blankProject, makeTask } from '../../../src/core/project';
import { createIndex, indexProject, type ProjectIndex } from '../../../src/core/project-index';
import type { Dependency, Project, Task } from '../../../src/core/model';

/** Monday 9 November 2026; day(5) is the Saturday after it. */
export const MON = ymd2n(2026, 11, 9);
export const day = (offset: number): DayNumber => MON + offset;

/** Deterministic ids: t1, t2… per prefix. */
export const counterIds = () => {
  const n = new Map<string, number>();
  return (p: string) => {
    n.set(p, (n.get(p) ?? 0) + 1);
    return p + n.get(p);
  };
};

type T = Partial<Task> & { id: string };

/** A project with the given tasks (start/end as offsets from MON) and dependencies "a>b". */
export function project(
  tasks: T[],
  deps: string[] = [],
  settings: Partial<Project['settings']> = {},
): Project {
  const p = blankProject(MON, 'Test');
  const ids = counterIds();
  p.settings = { ...p.settings, ...settings };
  for (const t of tasks)
    p.tasks.push(
      makeTask(ids, {
        name: 'Nouvelle tâche', // makeTask has no default name since the i18n move; this was it
        ...t,
        start: t.start == null ? null : day(t.start),
        end: t.end == null ? null : day(t.end),
      }),
    );
  p.deps = deps.map((s, i): Dependency => {
    const [from, to] = s.split('>') as [string, string];
    return { id: 'd' + (i + 1), from, to };
  });
  return p;
}

export function indexed(p: Project): ProjectIndex {
  const ix = createIndex();
  indexProject(ix, p);
  return ix;
}

/** start/end of a task as offsets from MON. */
export const span = (p: Project, id: string) => {
  const t = p.tasks.find((x) => x.id === id)!;
  return [t.start == null ? null : t.start - MON, t.end == null ? null : t.end - MON];
};
