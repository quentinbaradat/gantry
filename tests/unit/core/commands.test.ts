import { describe, expect, it } from 'vitest';
import {
  addDependency,
  applyField,
  defaultStart,
  dependencyError,
  duplicateTasks,
  indentTasks,
  insertionPoint,
  moveTasks,
  newGroup,
  newItem,
  nudgeTargets,
  nudgeTasks,
  outdentTasks,
  placeTask,
  removeTasks,
  setAllCollapsed,
  shiftMarker,
  subtreeIds,
  togglePins,
} from '../../../src/core/commands';
import { message } from '../../../src/i18n';
import { defaultNames, editStrings } from '../../../src/i18n/edit';

const fr = editStrings('fr');

// Core speaks in codes; the French table gives the texts these tests compare.
const messageFr = (e: Parameters<typeof message>[1]) => message(fr, e);
const names = defaultNames(fr);
import { durationOf } from '../../../src/core/schedule';
import { getTask, indexProject, topMost } from '../../../src/core/project-index';
import { PALETTE } from '../../../src/core/colors';
import type { Project } from '../../../src/core/model';
import { MON, counterIds, day, indexed, project, span } from './helpers';

const TODAY = day(30);
const ids = (p: Project) => p.tasks.map((t) => t.id);
const parents = (p: Project) => Object.fromEntries(p.tasks.map((t) => [t.id, t.parent]));

// g (group)
//   a  0..4
//   b  5..7
// c 10..11
// m  milestone 12
const plan = () =>
  project(
    [
      { id: 'g', kind: 'group' },
      { id: 'a', parent: 'g', start: 0, end: 4 },
      { id: 'b', parent: 'g', start: 5, end: 7 },
      { id: 'c', start: 10, end: 11 },
      { id: 'm', kind: 'milestone', start: 12, end: 12 },
    ],
    ['a>b'],
  );

/** Applies a field edit the way the app does: edit, then re-index (summaries follow in `mutate`). */
const edit = (p: Project, id: string, f: string, raw: string) => {
  const ix = indexed(p);
  const e = applyField(p, ix, getTask(ix, id)!, f, raw, TODAY);
  return e && messageFr(e);
};

describe('applyField: text fields', () => {
  it('trims names and keeps the old name when blank', () => {
    const p = plan();
    edit(p, 'a', 'name', '  Nouveau  ');
    expect(p.tasks[1]!.name).toBe('Nouveau');
    edit(p, 'a', 'name', '   ');
    expect(p.tasks[1]!.name).toBe('Nouveau');
  });
  it('accepts only #rrggbb colours, anything else clears the colour', () => {
    const p = plan();
    edit(p, 'a', 'color', '#AbCdEf');
    expect(p.tasks[1]!.color).toBe('#AbCdEf');
    edit(p, 'a', 'color', 'red');
    expect(p.tasks[1]!.color).toBeNull();
  });
});

describe('applyField: progress', () => {
  it('clamps to 0..100 and reports text that is not a number', () => {
    const p = plan();
    edit(p, 'a', 'progress', '150');
    expect(p.tasks[1]!.progress).toBe(100);
    edit(p, 'a', 'progress', '-3');
    expect(p.tasks[1]!.progress).toBe(0);
    expect(edit(p, 'a', 'progress', '42 %')).toBeNull();
    expect(p.tasks[1]!.progress).toBe(42);
    expect(edit(p, 'a', 'progress', 'abc')).toBe('Avancement invalide.');
  });
  it('is ignored on a summary', () => {
    const p = plan();
    expect(edit(p, 'g', 'progress', 'abc')).toBeNull();
  });
});

describe('applyField: start / end / duration stay consistent', () => {
  it('moving the start keeps the duration and pushes successors', () => {
    const p = plan();
    edit(p, 'a', 'start', '04/01/2027'); // far later
    const a = span(p, 'a'),
      b = span(p, 'b');
    expect(a[1]! - a[0]!).toBe(4);
    expect(b[0]).toBe(a[1]! + 1);
  });

  it('a date without a year takes the year of the current start', () => {
    const p = plan(); // a starts on 9/11/2026
    edit(p, 'a', 'start', '16/11');
    expect(span(p, 'a')).toEqual([7, 11]);
  });

  it('setting the end before the start moves the start too', () => {
    const p = plan();
    edit(p, 'a', 'end', '06/11/2026'); // MON - 3
    expect(span(p, 'a')).toEqual([-3, -3]);
  });

  it('an undated task gets 5 days from a new start, or a 1-day span from a new end', () => {
    const p = project([{ id: 'u' }, { id: 'v' }]);
    edit(p, 'u', 'start', '09/11/2026');
    expect(span(p, 'u')).toEqual([0, 4]);
    edit(p, 'v', 'end', '10/11/2026');
    expect(span(p, 'v')).toEqual([1, 1]);
  });

  it('an empty date clears both dates', () => {
    const p = plan();
    expect(edit(p, 'a', 'start', '')).toBeNull();
    expect(span(p, 'a')).toEqual([null, null]);
  });

  it('reports an invalid date with the expected format', () => {
    const p = plan();
    expect(edit(p, 'a', 'start', '31/02/2026')).toBe('Date invalide. Format attendu : JJ/MM/AAAA.');
    expect(span(p, 'a')).toEqual([0, 4]);
  });

  it('a milestone keeps start = end', () => {
    const p = plan();
    edit(p, 'm', 'end', '30/11/2026');
    expect(span(p, 'm')).toEqual([21, 21]);
  });

  it('duration in days, 0 turns the task into a milestone and back', () => {
    const p = plan();
    edit(p, 'c', 'dur', '3');
    expect(span(p, 'c')).toEqual([10, 12]);
    edit(p, 'c', 'dur', '0');
    expect([p.tasks[3]!.kind, ...span(p, 'c')]).toEqual(['milestone', 10, 10]);
    edit(p, 'c', 'dur', '2');
    expect([p.tasks[3]!.kind, ...span(p, 'c')]).toEqual(['task', 10, 11]);
  });

  it('duration counts working days in working-days mode', () => {
    const p = project([{ id: 'a', start: 3, end: 3 }], [], { workingDays: true }); // Thursday
    edit(p, 'a', 'dur', '3');
    expect(span(p, 'a')).toEqual([3, 7]); // Thu, Fri, Mon
  });

  it('a duration on an undated task starts it on the project start', () => {
    const p = project([{ id: 'u' }]);
    p.start = day(2);
    edit(p, 'u', 'dur', '2');
    expect(span(p, 'u')).toEqual([2, 3]);
  });

  it('reports a negative or non-numeric duration', () => {
    const p = plan();
    expect(edit(p, 'a', 'dur', '-1')).toBe('Durée invalide.');
    expect(edit(p, 'a', 'dur', 'x')).toBe('Durée invalide.');
  });

  it('kind: task to milestone collapses to the start; back to task gives 5 days', () => {
    const p = plan();
    edit(p, 'a', 'kind', 'milestone');
    expect(span(p, 'a')).toEqual([0, 0]);
    edit(p, 'a', 'kind', 'task');
    expect(span(p, 'a')).toEqual([0, 4]);
  });

  it('dates, durations and kind are ignored on summaries', () => {
    const p = plan();
    for (const [f, v] of [
      ['start', 'zz'],
      ['dur', 'zz'],
      ['kind', 'milestone'],
    ] as const)
      expect(edit(p, 'g', f, v)).toBeNull();
    expect(p.tasks[0]!.kind).toBe('group');
  });
});

describe('insertion', () => {
  it('goes after the last selected task, inside a selected summary, else into the last phase', () => {
    const p = plan(),
      ix = indexed(p);
    expect(insertionPoint(p, ix, ['a'])).toEqual({ parent: 'g', after: 'a' });
    expect(insertionPoint(p, ix, ['c', 'a'])).toEqual({ parent: null, after: 'c' });
    expect(insertionPoint(p, ix, ['g'])).toEqual({ parent: 'g', after: null });
    expect(insertionPoint(p, ix, [])).toEqual({ parent: null, after: null }); // the last root is a milestone
    const q = project([{ id: 'g', kind: 'group' }]);
    expect(insertionPoint(q, indexed(q), [])).toEqual({ parent: 'g', after: null });
  });

  it('places the task and unfolds its parent', () => {
    const p = plan(),
      ix = indexed(p);
    p.tasks[0]!.collapsed = true;
    const t = newItem('task', day(8), counterIds(), names);
    placeTask(p, ix, t, { parent: 'g', after: 'a' });
    expect(ids(p)).toEqual(['g', 'a', t.id, 'b', 'c', 'm']);
    expect([t.parent, p.tasks[0]!.collapsed]).toEqual(['g', false]);
  });

  it('defaultStart: after the previous item, after the parent, after the plan, or the project start', () => {
    const p = plan(),
      ix = indexed(p);
    expect(defaultStart(p, ix, { parent: 'g', after: 'a' })).toBe(day(5));
    expect(defaultStart(p, ix, { parent: null, after: 'm' })).toBe(day(12)); // same day after a milestone
    expect(defaultStart(p, ix, { parent: 'c', after: null })).toBe(day(12));
    expect(defaultStart(p, ix, { parent: null, after: null })).toBe(day(13));
    const q = project([]);
    expect(defaultStart(q, indexed(q), { parent: null, after: null })).toBe(MON);
  });

  it('new items: a 5-day task, a milestone, a phase with the next palette colour', () => {
    const nid = counterIds();
    expect(newItem('task', day(0), nid, names)).toMatchObject({
      id: 't1',
      start: day(0),
      end: day(4),
      kind: 'task',
    });
    expect(newItem('milestone', day(0), nid, names)).toMatchObject({
      name: 'Nouveau jalon',
      start: day(0),
      end: day(0),
    });
    expect(newGroup(indexed(plan()), nid, names)).toMatchObject({
      kind: 'group',
      name: 'Nouvelle phase',
      color: PALETTE[1],
    });
  });
});

describe('delete, duplicate', () => {
  it('deletes subtrees and the dependencies attached to them', () => {
    const p = plan(),
      ix = indexed(p);
    const del = subtreeIds(p, ix, ['g']);
    expect([...del]).toEqual(['g', 'a', 'b']);
    removeTasks(p, del);
    expect([ids(p), p.deps]).toEqual([['c', 'm'], []]);
  });

  it('duplicates a subtree after itself, with internal dependencies, unpinned', () => {
    const p = plan(),
      ix = indexed(p);
    p.tasks[1]!.pinned = true;
    const created = duplicateTasks(p, ix, topMost(p, ix, ['g']), counterIds(), fr.copySuffix);
    expect(created).toEqual(['t1']);
    // makeTask draws a default id before the given one replaces it: every other id is skipped (harmless)
    expect(ids(p)).toEqual(['g', 'a', 'b', 't1', 't3', 't5', 'c', 'm']);
    expect(p.tasks[3]!.name).toBe('Nouvelle tâche (copie)');
    expect(p.tasks.slice(3, 6).map((t) => [t.parent, t.pinned])).toEqual([
      [null, false],
      ['t1', false],
      ['t1', false],
    ]);
    expect(p.deps.map((d) => `${d.from}>${d.to}`)).toEqual(['a>b', 't3>t5']);
  });

  it('duplicating a single task copies no dependency', () => {
    const p = plan(),
      ix = indexed(p);
    duplicateTasks(p, ix, [getTask(ix, 'a')!], counterIds(), fr.copySuffix);
    expect(p.deps).toHaveLength(1);
  });
});

describe('indent, outdent, move', () => {
  it('indent makes a task a child of the previous sibling that is not a milestone', () => {
    const p = plan(),
      ix = indexed(p);
    indentTasks(p, ix, [getTask(ix, 'b')!]);
    expect(parents(p).b).toBe('a');
    const q = project([{ id: 'x' }, { id: 'm', kind: 'milestone' }, { id: 'y' }]);
    const iq = indexed(q);
    indentTasks(q, iq, [getTask(iq, 'y')!]);
    expect(parents(q).y).toBe('x');
  });

  it('indent does nothing for a first child, nor beyond depth 7', () => {
    const p = plan(),
      ix = indexed(p);
    indentTasks(p, ix, [getTask(ix, 'a')!]);
    expect(parents(p).a).toBe('g');
    const deep = project(
      Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i, parent: i ? 'n' + (i - 1) : null })).concat([
        { id: 'z', parent: 'n6' },
      ]),
    );
    // n7 is at depth 7, z at depth 7 after n7: it cannot go deeper
    const id2 = indexed(deep);
    expect(id2.depth.get('z')).toBe(7);
    expect(indentTasks(deep, id2, [getTask(id2, 'z')!])).toBe(1); // refused: the editor says so
    expect(parents(deep).z).toBe('n6');
  });

  // Fixed in milestone 3: the limit used to be checked on the indented item only (y went to depth 8).
  it('indent refuses when the deepest item of the subtree would go beyond depth 7', () => {
    const p = project(
      Array.from({ length: 7 }, (_, i) => ({ id: 'n' + i, parent: i ? 'n' + (i - 1) : null })).concat([
        { id: 'x', parent: 'n5' }, // depth 6, after n6
        { id: 'y', parent: 'x' }, // depth 7
      ]),
    );
    const ix = indexed(p);
    indentTasks(p, ix, [getTask(ix, 'x')!]);
    expect([parents(p).x, ix.depth.get('x'), ix.depth.get('y')]).toEqual(['n5', 6, 7]);
    // without its child, x may go to depth 7
    removeTasks(p, new Set(['y']));
    indexProject(ix, p);
    expect(indentTasks(p, ix, [getTask(ix, 'x')!])).toBe(0);
    expect([parents(p).x, ix.depth.get('x')]).toEqual(['n6', 7]);
  });

  describe('moving tasks in working-days mode (other paths than the push)', () => {
    const wd = () => project([{ id: 'a', start: 3, end: 7 }], [], { workingDays: true }); // Thu..Mon, 3 working days
    it('a start edit keeps the working-day duration (and may start on a weekend)', () => {
      const p = wd();
      edit(p, 'a', 'start', '10/11/2026'); // Tuesday
      expect(span(p, 'a')).toEqual([1, 3]);
      edit(p, 'a', 'start', '14/11/2026'); // Saturday: allowed, 3 working days -> Sat..Wed
      expect(span(p, 'a')).toEqual([5, 9]);
    });
    it('a keyboard nudge and a drag move shift by calendar days: the working-day duration can change', () => {
      const p = wd(),
        ix = indexed(p);
      nudgeTasks(p, ix, nudgeTargets(ix, ['a'], 'move'), 'move', 1); // Fri..Tue
      expect(span(p, 'a')).toEqual([4, 8]);
      expect(durationOf(p.settings, p.tasks[0]!)).toBe(3);
      nudgeTasks(p, ix, nudgeTargets(ix, ['a'], 'move'), 'move', 1); // Sat..Wed
      expect(durationOf(p.settings, p.tasks[0]!)).toBe(3);
      nudgeTasks(p, ix, nudgeTargets(ix, ['a'], 'move'), 'move', 2); // Mon..Fri: 5 working days
      expect([span(p, 'a'), durationOf(p.settings, p.tasks[0]!)]).toEqual([[7, 11], 5]);
    });
    it('duplicating keeps the dates', () => {
      const p = wd(),
        ix = indexed(p);
      duplicateTasks(p, ix, [getTask(ix, 'a')!], counterIds(), fr.copySuffix);
      expect(span(p, 't1')).toEqual([3, 7]);
    });
  });

  it('outdent puts the task right after its former parent', () => {
    const p = plan(),
      ix = indexed(p);
    outdentTasks(p, ix, [getTask(ix, 'a')!]);
    expect(ids(p)).toEqual(['g', 'a', 'b', 'c', 'm']);
    expect(parents(p).a).toBeNull();
    expect(Object.fromEntries(indexed(p).wbs)).toEqual({ g: '1', b: '1.1', a: '2', c: '3', m: '4' });
  });

  it('move before, after, inside, and to the end', () => {
    let p = plan(),
      ix = indexed(p);
    moveTasks(p, ix, ['c'], { mode: 'before', id: 'a', hasOpenKids: false });
    expect([ids(p), parents(p).c]).toEqual([['g', 'c', 'a', 'b', 'm'], 'g']);
    p = plan();
    ix = indexed(p);
    moveTasks(p, ix, ['m'], { mode: 'after', id: 'g', hasOpenKids: true }); // first child of an open summary
    expect([ids(p), parents(p).m]).toEqual([['g', 'm', 'a', 'b', 'c'], 'g']);
    p = plan();
    ix = indexed(p);
    moveTasks(p, ix, ['a'], { mode: 'after', id: 'c', hasOpenKids: false });
    expect([ids(p), parents(p).a]).toEqual([['g', 'b', 'c', 'a', 'm'], null]);
    p = plan();
    ix = indexed(p);
    p.tasks[0]!.collapsed = true;
    moveTasks(p, ix, ['c'], { mode: 'inside', id: 'g', hasOpenKids: false });
    expect([ids(p), parents(p).c, p.tasks[0]!.collapsed]).toEqual([['g', 'a', 'b', 'm', 'c'], 'g', false]);
    p = plan();
    ix = indexed(p);
    moveTasks(p, ix, ['g'], { mode: 'end' });
    expect(ids(p)).toEqual(['a', 'b', 'c', 'm', 'g']); // children stay where they are in the list
    expect(Object.fromEntries(indexed(p).wbs)).toEqual({ c: '1', m: '2', g: '3', a: '3.1', b: '3.2' });
  });
});

describe('nudge (keyboard)', () => {
  it('moves leaves of a selected summary, pushing successors', () => {
    const p = project(
      [
        { id: 'g', kind: 'group' },
        { id: 'a', parent: 'g', start: 0, end: 4 },
        { id: 'b', start: 5, end: 6 },
      ],
      ['a>b'],
    );
    const ix = indexed(p);
    nudgeTasks(p, ix, nudgeTargets(ix, ['g'], 'move'), 'move', 1);
    expect([span(p, 'a'), span(p, 'b')]).toEqual([
      [1, 5],
      [6, 7],
    ]);
  });

  it('resizes keep at least one day, and skip milestones and summaries', () => {
    const p = plan(),
      ix = indexed(p);
    expect(nudgeTargets(ix, ['g', 'm', 'c'], 'end').map((t) => t.id)).toEqual(['c']);
    nudgeTasks(p, ix, nudgeTargets(ix, ['c'], 'end'), 'end', -5);
    expect(span(p, 'c')).toEqual([10, 10]);
    nudgeTasks(p, ix, nudgeTargets(ix, ['a'], 'start'), 'start', 9);
    expect(span(p, 'a')).toEqual([4, 4]);
  });

  it('shifts a marker range as a whole', () => {
    const m = { id: 'k', label: '', date: day(0), end: day(2), color: '#000000', style: 'solid' as const };
    shiftMarker(m, -1);
    expect([m.date, m.end]).toEqual([day(-1), day(1)]);
  });
});

describe('view flags', () => {
  it('fold all touches only items with children', () => {
    const p = plan(),
      ix = indexed(p);
    setAllCollapsed(p, ix, true);
    expect(p.tasks.map((t) => t.collapsed)).toEqual([true, false, false, false, false]);
  });

  it('pins, unpins when all are pinned, and refuses beyond the limit', () => {
    const p = plan(),
      ix = indexed(p);
    expect(togglePins(p, ix, ['a', 'b'], 2)).toBe('done');
    expect(togglePins(p, ix, ['c'], 2)).toBe('tooMany');
    expect(togglePins(p, ix, ['a', 'c'], 3)).toBe('done'); // not all pinned: pins c
    expect(p.tasks.filter((t) => t.pinned).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(togglePins(p, ix, ['a', 'c'], 3)).toBe('done'); // all pinned: unpins
    expect(p.tasks.filter((t) => t.pinned).map((t) => t.id)).toEqual(['b']);
    expect(togglePins(p, ix, ['nope'], 3)).toBe('none');
  });
});

describe('dependencies', () => {
  const err = (p: Project, a: string, b: string) => {
    const ix = indexed(p),
      e = dependencyError(p, ix, getTask(ix, a)!, getTask(ix, b)!);
    return e && messageFr(e);
  };

  it('refuses summaries, undated tasks, duplicates and cycles', () => {
    const p = plan();
    p.tasks.push({ ...p.tasks[3]!, id: 'u', start: null, end: null });
    expect(err(p, 'g', 'c')).toBe('Les liens se créent entre tâches ou jalons, pas sur les groupes.');
    expect(err(p, 'c', 'u')).toBe("Cette tâche n'a pas encore de dates.");
    expect(err(p, 'a', 'b')).toBe('Ce lien existe déjà.');
    expect(err(p, 'b', 'a')).toBe('Ce lien créerait une boucle de dépendances.');
    expect(err(p, 'b', 'c')).toBeNull();
    expect(err(p, 'c', 'm')).toBeNull(); // task to milestone
  });

  it('adding a link pushes the successor', () => {
    const p = plan(),
      ix = indexed(p);
    addDependency(p, ix, 'm', 'c', counterIds()); // c starts before the milestone
    expect(span(p, 'c')).toEqual([12, 13]);
    expect(p.deps.at(-1)).toEqual({ id: 'd1', from: 'm', to: 'c' });
    indexProject(ix, p);
    expect(ix.pred.get('c')).toHaveLength(1);
  });
});
