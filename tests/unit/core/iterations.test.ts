import { describe, expect, it } from 'vitest';
import {
  columnOf,
  filterKeys,
  filterValue,
  parseFilterSpec,
  passes,
  valuesOf,
} from '../../../src/core/fields';
import {
  DEFAULT_CADENCE,
  cadence,
  iterationAt,
  iterationEffort,
  iterationLevels,
  iterationOfTask,
  overlaps,
  piOfSprint,
  tasksIn,
} from '../../../src/core/iterations';
import type { Project } from '../../../src/core/model';
import { projectExtent } from '../../../src/core/project-index';
import { MON, counterIds, day, indexed, project } from './helpers';

// PI 1: days 0-27 (sprints S1 0-13, S2 14-27); PI 2: 28-55 (S3 28-41; a gap after it)
function plan(): Project {
  const p = project(
    [
      { id: 'g', kind: 'group', start: null, end: null },
      { id: 'a', parent: 'g', start: 0, end: 10, effort: 3 },
      { id: 'b', parent: 'g', start: 5, end: 15, effort: 2 },
      { id: 'm', kind: 'milestone', start: 13, end: 13, effort: 9 },
      { id: 'c', start: 30, end: 33, effort: 1.5 },
      { id: 'x', start: 60, end: 61, effort: 4 },
      { id: 'n', start: null, end: null },
    ],
    [],
    { effort: 'points' },
  );
  const it = (id: string, name: string, level: 'pi' | 'sprint', s: number, e: number) =>
    p.iterations.push({ id, name, level, start: day(s), end: day(e) });
  it('s2', 'S2', 'sprint', 14, 27);
  it('p1', 'PI 1', 'pi', 0, 27);
  it('s1', 'S1', 'sprint', 0, 13);
  it('p2', 'PI 2', 'pi', 28, 55);
  it('s3', 'S3', 'sprint', 28, 41);
  return p;
}
const task = (p: Project, id: string) => p.tasks.find((x) => x.id === id)!;

describe('iterations', () => {
  it('a task belongs to the iteration holding its end date; summaries and undated tasks to none', () => {
    const p = plan(),
      ix = indexed(p);
    expect(iterationOfTask(p, task(p, 'a'), 'sprint', ix)?.id).toBe('s1');
    expect(iterationOfTask(p, task(p, 'b'), 'sprint', ix)?.id).toBe('s2');
    expect(iterationOfTask(p, task(p, 'b'), 'pi', ix)?.id).toBe('p1');
    expect(iterationOfTask(p, task(p, 'm'), 'sprint', ix)?.id).toBe('s1');
    expect(iterationOfTask(p, task(p, 'x'), 'sprint', ix)).toBeUndefined();
    expect(iterationOfTask(p, task(p, 'x'), 'pi', ix)).toBeUndefined();
    expect(iterationOfTask(p, task(p, 'g'), 'sprint', ix)).toBeUndefined();
    expect(iterationOfTask(p, task(p, 'n'), 'sprint', ix)).toBeUndefined();
    // a sprint ends inside the gap after S3: none
    expect(iterationAt(p, 'sprint', day(45))).toBeUndefined();
    expect(iterationAt(p, 'pi', day(45))?.id).toBe('p2');
  });

  it('levels, sprint to PI, tasks and effort of an iteration (leaves only, milestones without effort)', () => {
    const p = plan(),
      ix = indexed(p);
    expect(iterationLevels(p)).toEqual(['pi', 'sprint']);
    expect(
      piOfSprint(
        p,
        p.iterations.find((x) => x.id === 's3')!,
      )?.id,
    ).toBe('p2');
    const s1 = p.iterations.find((x) => x.id === 's1')!,
      p1 = p.iterations.find((x) => x.id === 'p1')!;
    expect(tasksIn(p, ix, s1).map((t) => t.id)).toEqual(['a', 'm']);
    expect(iterationEffort(p, ix, s1)).toBe(3);
    expect(iterationEffort(p, ix, p1)).toBe(5);
    expect(
      iterationEffort(
        p,
        ix,
        p.iterations.find((x) => x.id === 's3')!,
      ),
    ).toBe(1.5);
    p.iterations.push({ id: 'e', name: 'E', level: 'sprint', start: day(80), end: day(90) });
    expect(iterationEffort(p, ix, p.iterations.at(-1)!)).toBeNull();
  });

  it('overlap: within a level only, an iteration not against itself', () => {
    const p = plan();
    expect(overlaps(p, 'sprint', day(13), day(20))).toBe(true);
    expect(overlaps(p, 'sprint', day(42), day(50))).toBe(false);
    expect(overlaps(p, 'pi', day(42), day(50))).toBe(true);
    expect(overlaps(p, 'sprint', day(0), day(13), 's1')).toBe(false);
  });

  it('the plan extent covers its iterations', () => {
    const p = plan();
    p.iterations.push({ id: 'far', name: 'F', level: 'sprint', start: day(200), end: day(213) });
    expect(projectExtent(p).max).toBe(day(213));
  });
});

describe('the cadence generator', () => {
  it('PIs of sprints, named "PI n" and "n.m", the last one IP when asked', () => {
    const list = cadence({ ...DEFAULT_CADENCE, start: MON, ip: true }, counterIds());
    const pis = list.filter((x) => x.level === 'pi'),
      sprints = list.filter((x) => x.level === 'sprint');
    expect(pis.map((x) => x.name)).toEqual(['PI 1', 'PI 2', 'PI 3', 'PI 4']);
    expect(sprints.length).toBe(20);
    expect(sprints.slice(0, 5).map((x) => x.name)).toEqual(['1.1', '1.2', '1.3', '1.4', 'IP']);
    expect(sprints[5]!.name).toBe('2.1');
    expect(sprints.map((x) => x.end - x.start + 1).every((n) => n === 14)).toBe(true);
    expect(pis[0]!.end - pis[0]!.start + 1).toBe(70);
    expect(pis[1]!.start).toBe(pis[0]!.end + 1);
    expect(sprints.at(-1)!.end).toBe(pis.at(-1)!.end);
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });

  it('sprints only, a length, names from a number', () => {
    const list = cadence(
      {
        ...DEFAULT_CADENCE,
        start: MON,
        sprintsOnly: true,
        sprints: 3,
        weeks: 3,
        sprintName: 'Sprint {n}',
        from: 7,
      },
      counterIds(),
    );
    expect(list.map((x) => [x.level, x.name, x.start - MON, x.end - MON])).toEqual([
      ['sprint', 'Sprint 7', 0, 20],
      ['sprint', 'Sprint 8', 21, 41],
      ['sprint', 'Sprint 9', 42, 62],
    ]);
  });
});

describe('filters on the PI and the sprint', () => {
  it('are offered when the plan has the level; values in date order, "" for none', () => {
    const p = plan(),
      ix = indexed(p);
    expect(filterKeys(p).slice(0, 3)).toEqual(['owner', 'pi', 'sprint']);
    expect(valuesOf(p, 'sprint', ix).map((x) => [x.value, x.count])).toEqual([
      ['S1', 2],
      ['S2', 1],
      ['S3', 1],
      ['', 3],
    ]);
    expect(filterValue(p, task(p, 'g'), 'sprint', ix)).toBe('');
    expect(passes(p, task(p, 'c'), { pi: ['PI 2'] }, ix)).toBe(true);
    expect(passes(p, task(p, 'a'), { pi: ['PI 2'] }, ix)).toBe(false);
    expect(passes(p, task(p, 'x'), { sprint: [''] }, ix)).toBe(true);
    p.iterations = p.iterations.filter((x) => x.level !== 'pi');
    expect(filterKeys(p)).not.toContain('pi');
  });

  it('data-filter names them sprint= and pi=', () => {
    const p = plan();
    expect(columnOf(p, 'Sprint')).toBe('sprint');
    expect(parseFilterSpec(p, 'sprint=S1|S2;pi=PI 1')).toEqual({
      filters: { sprint: ['S1', 'S2'], pi: ['PI 1'] },
      bad: [],
    });
    p.iterations = [];
    expect(parseFilterSpec(p, 'sprint=S1').bad).toEqual(['sprint=S1']);
  });
});
