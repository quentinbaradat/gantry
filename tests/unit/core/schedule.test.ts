import { describe, expect, it } from 'vitest';
import {
  assignDates,
  computePush,
  durationOf,
  earliestStart,
  endFromDuration,
  isDependencyViolated,
  pushFrom,
  reaches,
  recomputeSummaries,
  wouldCycle,
  type DateOverrides,
} from '../../../src/core/schedule';
import { getTask } from '../../../src/core/project-index';
import type { ProjectSettings } from '../../../src/core/model';
import { MON, day, indexed, project, span } from './helpers';

const CAL: ProjectSettings = {
  workingDays: false,
  autoPush: true,
  showToday: true,
  progress: true,
  effort: 'none',
};
const WD: ProjectSettings = { ...CAL, workingDays: true };
const over = (o: Record<string, [number, number]>): DateOverrides =>
  new Map(Object.entries(o).map(([id, [s, e]]) => [id, { start: day(s), end: day(e) }]));
const spans = (m: DateOverrides) =>
  Object.fromEntries([...m].map(([id, v]) => [id, [v.start! - MON, v.end! - MON]]));

describe('durations', () => {
  const p = project([
    { id: 'a', start: 0, end: 6 }, // Mon-Sun
    { id: 'm', kind: 'milestone', start: 2, end: 2 },
    { id: 'u' },
  ]);
  const t = (id: string) => p.tasks.find((x) => x.id === id)!;

  it('counts calendar days, or working days in working-days mode', () => {
    expect(durationOf(CAL, t('a'))).toBe(7);
    expect(durationOf(WD, t('a'))).toBe(5);
    expect(durationOf(CAL, t('a'), day(4), day(7))).toBe(4); // explicit range (drag preview)
    expect(durationOf(WD, t('a'), day(4), day(7))).toBe(2);
  });

  it('is 0 for a milestone and null without dates', () => {
    expect(durationOf(CAL, t('m'))).toBe(0);
    expect(durationOf(WD, t('u'))).toBeNull();
  });

  it('endFromDuration is the inverse', () => {
    expect(endFromDuration(CAL, day(0), 7)).toBe(day(6));
    expect(endFromDuration(WD, day(0), 6)).toBe(day(7)); // Mon + 6 working days -> next Monday
    expect(endFromDuration(WD, day(4), 1)).toBe(day(4));
  });
});

describe('earliestStart (finish-to-start)', () => {
  it('is the next day after a task', () => {
    expect(earliestStart(CAL, { kind: 'task', end: day(4) }, { kind: 'task' })).toBe(day(5));
  });
  it('is the same day when either side is a milestone', () => {
    expect(earliestStart(CAL, { kind: 'milestone', end: day(4) }, { kind: 'task' })).toBe(day(4));
    expect(earliestStart(CAL, { kind: 'task', end: day(4) }, { kind: 'milestone' })).toBe(day(4));
  });
  it('skips the weekend in working-days mode, except for a milestone successor', () => {
    expect(earliestStart(WD, { kind: 'task', end: day(4) }, { kind: 'task' })).toBe(day(7)); // Fri -> Mon
    expect(earliestStart(WD, { kind: 'milestone', end: day(5) }, { kind: 'task' })).toBe(day(7)); // Sat -> Mon
    expect(earliestStart(WD, { kind: 'task', end: day(4) }, { kind: 'milestone' })).toBe(day(4));
    expect(earliestStart(WD, { kind: 'task', end: day(5) }, { kind: 'milestone' })).toBe(day(5)); // on a Saturday
  });
});

describe('cycles', () => {
  const p = project([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], ['a>b', 'b>c']);
  const ix = indexed(p);
  it('reaches follows dependencies forward only', () => {
    expect(reaches(ix, 'a', 'c')).toBe(true);
    expect(reaches(ix, 'c', 'a')).toBe(false);
    expect(reaches(ix, 'a', 'd')).toBe(false);
  });
  it('wouldCycle refuses a link that closes a loop, and a self-link', () => {
    expect(wouldCycle(ix, 'c', 'a')).toBe(true);
    expect(wouldCycle(ix, 'b', 'a')).toBe(true);
    expect(wouldCycle(ix, 'a', 'a')).toBe(true);
    expect(wouldCycle(ix, 'a', 'c')).toBe(false); // a second path, not a loop
    expect(wouldCycle(ix, 'd', 'a')).toBe(false);
  });
});

describe('isDependencyViolated', () => {
  it('is true when the successor starts too early', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'b', start: 4, end: 6 },
        { id: 'c', start: 5, end: 6 },
        { id: 'u' },
      ],
      ['a>b', 'a>c', 'a>u'],
    );
    const ix = indexed(p);
    expect(p.deps.map((d) => isDependencyViolated(CAL, ix, d))).toEqual([true, false, false]);
    expect(isDependencyViolated(WD, ix, p.deps[1]!)).toBe(true); // c starts on Saturday: Monday expected
  });
});

describe('recomputeSummaries', () => {
  it('gives summaries the span of their children and a duration-weighted progress', () => {
    const p = project([
      { id: 'g', kind: 'group', start: 50, end: 60, progress: 99 },
      { id: 'a', parent: 'g', start: 0, end: 9, progress: 100 }, // 10 days
      { id: 'b', parent: 'g', start: 5, end: 34, progress: 0 }, // 30 days
      { id: 'm', parent: 'g', kind: 'milestone', start: 40, end: 40, progress: 0 }, // no weight
      { id: 'u', parent: 'g' }, // no dates: ignored
    ]);
    recomputeSummaries(indexed(p));
    const g = p.tasks[0]!;
    expect([g.start! - MON, g.end! - MON, g.progress]).toEqual([0, 40, 25]);
  });

  it('works through nested summaries, including tasks that have children', () => {
    const p = project([
      { id: 'g', kind: 'group' },
      { id: 's', parent: 'g', start: 90, end: 99 }, // a task with children: its own dates are replaced
      { id: 's1', parent: 's', start: 2, end: 3, progress: 50 },
    ]);
    recomputeSummaries(indexed(p));
    expect([span(p, 's'), span(p, 'g')]).toEqual([
      [2, 3],
      [2, 3],
    ]);
    expect(p.tasks.map((t) => t.progress)).toEqual([50, 50, 50]);
  });

  it('clears the dates of an empty group and of a summary without dated children', () => {
    const p = project([
      { id: 'g', kind: 'group', start: 0, end: 3, progress: 40 },
      { id: 's', start: 0, end: 3, progress: 40 },
      { id: 'k', parent: 's' },
    ]);
    recomputeSummaries(indexed(p));
    expect(p.tasks.slice(0, 2).map((t) => [t.start, t.end, t.progress])).toEqual([
      [null, null, 0],
      [null, null, 0],
    ]);
  });

  it('leaves a task without children alone', () => {
    const p = project([{ id: 'a', start: 0, end: 3, progress: 40 }]);
    recomputeSummaries(indexed(p));
    expect([...span(p, 'a'), p.tasks[0]!.progress]).toEqual([0, 3, 40]);
  });
});

describe('computePush (preview, nothing modified)', () => {
  it('pushes a chain forward by whole shifts, keeping durations', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'b', start: 5, end: 7 },
        { id: 'c', start: 8, end: 8 },
      ],
      ['a>b', 'b>c'],
    );
    const out = computePush(p, indexed(p), over({ a: [2, 6] }));
    expect(spans(out)).toEqual({ a: [2, 6], b: [7, 9], c: [10, 10] });
    expect(span(p, 'b')).toEqual([5, 7]); // the project is unchanged
  });

  it('uses the latest predecessor in a diamond', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 1 },
        { id: 'b', start: 2, end: 3 },
        { id: 'c', start: 2, end: 8 },
        { id: 'd', start: 9, end: 9 },
      ],
      ['a>b', 'a>c', 'b>d', 'c>d'],
    );
    const out = computePush(p, indexed(p), over({ a: [3, 4] }));
    expect(spans(out)).toEqual({ a: [3, 4], b: [5, 6], c: [5, 11], d: [12, 12] });
  });

  it('only moves successors that would start too early, never backwards', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'b', start: 20, end: 21 },
      ],
      ['a>b'],
    );
    expect(spans(computePush(p, indexed(p), over({ a: [3, 7] })))).toEqual({ a: [3, 7] });
    expect(spans(computePush(p, indexed(p), over({ a: [-5, -1] })))).toEqual({ a: [-5, -1] });
  });

  it('lets a milestone and its successor share a day', () => {
    const p = project(
      [
        { id: 'm', kind: 'milestone', start: 4, end: 4 },
        { id: 'b', start: 4, end: 6 },
        { id: 'n', kind: 'milestone', start: 7, end: 7 },
      ],
      ['m>b', 'b>n'],
    );
    expect(spans(computePush(p, indexed(p), over({ m: [6, 6] })))).toEqual({
      m: [6, 6],
      b: [6, 8],
      n: [8, 8],
    });
  });

  it('jumps over the weekend in working-days mode', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 2 },
        { id: 'b', start: 3, end: 4 },
      ],
      ['a>b'],
      { workingDays: true },
    );
    // a now ends on Friday: b moves to Monday, keeping its 2 calendar days (Mon-Tue)
    expect(spans(computePush(p, indexed(p), over({ a: [2, 4] })))).toEqual({ a: [2, 4], b: [7, 8] });
  });

  // Fixed in milestone 3: the push used to shift by calendar days (3 working days became 5 here).
  it('in working-days mode a pushed task keeps its working-day duration', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 2 },
        { id: 'b', start: 3, end: 7 }, // Thu..Mon = 3 working days
      ],
      ['a>b'],
      { workingDays: true },
    );
    const out = computePush(p, indexed(p), over({ a: [2, 4] })); // a now ends on Friday
    expect(spans(out).b).toEqual([7, 9]); // Mon..Wed
    const b = p.tasks[1]!;
    expect(durationOf(WD, b)).toBe(3);
    expect(durationOf(WD, b, day(7), day(9))).toBe(3);
    // the same rule when pushing in place
    p.tasks[0]!.end = day(4);
    pushFrom(p, indexed(p), ['a']);
    expect(span(p, 'b')).toEqual([7, 9]);
  });

  it('in working-days mode the rule holds along a chain crossing weekends', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 1 },
        { id: 'b', start: 2, end: 4 }, // Wed..Fri, 3 working days
        { id: 'c', start: 7, end: 11 }, // Mon..Fri, 5
        { id: 'm', kind: 'milestone', start: 11, end: 11 },
      ],
      ['a>b', 'b>c', 'c>m'],
      { workingDays: true },
    );
    const out = computePush(p, indexed(p), over({ a: [0, 3] })); // a now ends on Thursday
    expect(spans(out)).toEqual({ a: [0, 3], b: [4, 8], c: [9, 15], m: [15, 15] });
    expect(
      ['b', 'c'].map((id) =>
        durationOf(
          WD,
          p.tasks.find((t) => t.id === id)!,
          day(spans(out)[id]![0]!),
          day(spans(out)[id]![1]!),
        ),
      ),
    ).toEqual([3, 5]);
  });

  it('in working-days mode a task with no working day keeps its calendar span when pushed', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'w', start: 5, end: 6 }, // Sat..Sun: 0 working days
      ],
      ['a>w'],
      { workingDays: true },
    );
    expect(spans(computePush(p, indexed(p), over({ a: [0, 7] }))).w).toEqual([8, 9]);
  });

  it('returns the overrides themselves without auto-push or without dependencies', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 1 },
        { id: 'b', start: 2, end: 3 },
      ],
      ['a>b'],
      { autoPush: false },
    );
    const o = over({ a: [5, 6] });
    expect(computePush(p, indexed(p), o)).toBe(o);
    const q = project([{ id: 'a', start: 0, end: 1 }]);
    const o2 = over({ a: [5, 6] });
    expect(computePush(q, indexed(q), o2)).toBe(o2);
  });

  it('does nothing when the overrides change no date', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'b', start: 0, end: 1 },
      ],
      ['a>b'],
    );
    expect(spans(computePush(p, indexed(p), over({ a: [0, 4] })))).toEqual({ a: [0, 4] });
  });

  it('skips undated successors', () => {
    const p = project(
      [{ id: 'a', start: 0, end: 4 }, { id: 'u' }, { id: 'c', start: 0, end: 0 }],
      ['a>u', 'u>c'],
    );
    expect(spans(computePush(p, indexed(p), over({ a: [1, 5] })))).toEqual({ a: [1, 5] });
  });
});

describe('pushFrom (in place) and assignDates', () => {
  it('moves the successors of changed tasks, re-indexing first', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 4 },
        { id: 'b', start: 5, end: 7 },
      ],
      [],
    );
    const ix = indexed(p);
    p.deps.push({ id: 'd', from: 'a', to: 'b' }); // added after indexing
    p.tasks[0]!.end = day(9);
    pushFrom(p, ix, ['a']);
    expect(span(p, 'b')).toEqual([10, 12]);
  });

  it('does nothing without auto-push', () => {
    const p = project(
      [
        { id: 'a', start: 0, end: 9 },
        { id: 'b', start: 5, end: 7 },
      ],
      ['a>b'],
      { autoPush: false },
    );
    pushFrom(p, indexed(p), ['a']);
    expect(span(p, 'b')).toEqual([5, 7]);
  });

  it('assignDates skips summaries and unknown ids', () => {
    const p = project([
      { id: 'g', kind: 'group' },
      { id: 'a', parent: 'g', start: 0, end: 1 },
    ]);
    const ix = indexed(p);
    assignDates(ix, over({ g: [5, 6], a: [3, 4], zz: [1, 1] }));
    expect([span(p, 'g'), span(p, 'a')]).toEqual([
      [null, null],
      [3, 4],
    ]);
    expect(getTask(ix, 'zz')).toBeUndefined();
  });
});
