/** Making projects and tasks. */
import { monday, type DayNumber } from './dates';
import { PALETTE } from './colors';
import type { NewId } from './ids';
import type { Project, Task } from './model';

/** Current file format version (see format.ts); also stored in the projects held in memory. */
export const FORMAT_VERSION = 4;

/** Names given to new items, in the UI language (src/i18n `defaultNames`). */
export interface DefaultNames {
  task: string;
  phase: string;
  milestone: string;
  /** Appended to the name of a duplicated item: " (copie)". */
  copySuffix: string;
}

export function blankProject(today: DayNumber, name: string): Project {
  return {
    version: FORMAT_VERSION,
    name,
    start: today,
    description: '',
    settings: { workingDays: false, autoPush: true, showToday: true, progress: true, effort: 'none' },
    tasks: [],
    deps: [],
    markers: [],
    fields: [],
    iterations: [],
    view: { columns: [], filters: {} },
  };
}

/** A task with defaults (no name: pass one in `o`); `o` overrides any field. Calls newId even when `o` has an id. */
export function makeTask(newId: NewId, o: Partial<Task> = {}): Task {
  return Object.assign(
    {
      id: newId('t'),
      name: '',
      kind: 'task',
      parent: null,
      owner: '',
      start: null,
      end: null,
      progress: 0,
      effort: null,
      color: null,
      notes: '',
      custom: {},
      collapsed: false,
      pinned: false,
    } satisfies Task,
    o,
  );
}

/** The texts of the demo project, in the UI language (src/i18n `sample`). */
export interface SampleText {
  name: string;
  description: string;
  /** Task names by task id (g1, t11…). */
  tasks: Record<string, string>;
  /** Marker labels by marker id (mk1…). */
  markers: Record<string, string>;
}

/** The demo project ("Load the example"); dates are relative to today so that today is on screen. */
export function sampleProject(today: DayNumber, newId: NewId, text: SampleText): Project {
  const b = monday(today) - 14;
  const p = blankProject(today, text.name);
  p.start = b;
  p.description = text.description;
  const add = (
    id: string,
    kind: Task['kind'],
    parent: string | null,
    owner: string,
    s: number | null,
    e: number | null,
    progress?: number,
    color?: string,
  ) => {
    p.tasks.push(
      makeTask(newId, {
        id,
        name: text.tasks[id] ?? id,
        kind,
        parent,
        owner,
        start: s == null ? null : b + s,
        end: e == null ? null : b + e,
        progress: progress || 0,
        color: color || null,
      }),
    );
  };
  const C = (i: number) => PALETTE[i]!;
  add('g1', 'group', null, 'Claire Morel', null, null, 0, C(0));
  add('t11', 'task', 'g1', 'Claire Morel', 0, 6, 100);
  add('t12', 'task', 'g1', 'Hugo Lefèvre', 7, 15, 80);
  add('t121', 'task', 't12', 'Hugo Lefèvre', 7, 10, 100);
  add('t122', 'task', 't12', 'Inès Roche', 11, 15, 60);
  add('t13', 'task', 'g1', 'Claire Morel', 16, 18, 40);
  add('m1', 'milestone', 'g1', 'Claire Morel', 18, 18);
  add('g2', 'group', null, 'Nadia Benali', null, null, 0, C(2));
  add('t21', 'task', 'g2', 'Nadia Benali', 21, 32, 15);
  add('t22', 'task', 'g2', 'Paul Girard', 21, 29, 20);
  add('t23', 'task', 'g2', 'Nadia Benali', 30, 39, 0);
  add('g3', 'group', null, 'Paul Girard', null, null, 0, C(5));
  add('t31', 'task', 'g3', 'Paul Girard', 42, 66, 0);
  add('t311', 'task', 't31', 'Lucas Petit', 42, 51, 0);
  add('t312', 'task', 't31', 'Paul Girard', 52, 66, 0);
  add('t32', 'task', 'g3', 'Sarah Vidal', 45, 73, 0);
  add('t33', 'task', 'g3', 'Lucas Petit', 67, 73, 0);
  add('g4', 'group', null, 'Claire Morel', null, null, 0, C(7));
  add('t41', 'task', 'g4', 'Inès Roche', 74, 83, 0);
  add('t42', 'task', 'g4', 'Claire Morel', 84, 93, 0);
  add('t43', 'task', 'g4', 'Hugo Lefèvre', 88, 94, 0);
  add('m2', 'milestone', 'g4', 'Paul Girard', 95, 95);
  const dep = (from: string, to: string) => p.deps.push({ id: 'd' + from + to, from, to });
  dep('t11', 't121');
  dep('t122', 't13');
  dep('t13', 'm1');
  dep('m1', 't21');
  dep('m1', 't22');
  dep('t22', 't23');
  dep('t23', 't311');
  dep('t311', 't312');
  dep('t312', 't33');
  dep('t33', 't41');
  dep('t41', 't42');
  dep('t42', 'm2');
  p.markers.push({
    id: 'mk1',
    label: text.markers.mk1 ?? '',
    date: b,
    end: null,
    color: C(8),
    style: 'solid',
  });
  p.markers.push({
    id: 'mk2',
    label: text.markers.mk2 ?? '',
    date: b + 42,
    end: null,
    color: C(6),
    style: 'dashed',
  });
  p.markers.push({
    id: 'mk3',
    label: text.markers.mk3 ?? '',
    date: b + 56,
    end: b + 62,
    color: C(9),
    style: 'dotted',
  });
  return p;
}
