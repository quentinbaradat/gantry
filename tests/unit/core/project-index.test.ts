import { describe, expect, it } from 'vitest';
import {
  ancestorsOf,
  childrenOf,
  descendantsOf,
  getTask,
  indexProject,
  isSummary,
  movableLeaves,
  projectExtent,
  rootOf,
  taskColor,
  topMost,
} from '../../../src/core/project-index';
import { PALETTE } from '../../../src/core/colors';
import { MON, day, indexed, project } from './helpers';

// g1 (group)            1
//   a                   1.1
//   s (summary task)    1.2
//     s1                1.2.1
//     s2                1.2.2
// b                     2
// g2 (empty group)      3
const tree = () =>
  project(
    [
      { id: 'g1', kind: 'group' },
      { id: 'a', parent: 'g1', start: 0, end: 4 },
      { id: 's', parent: 'g1', start: 0, end: 9 },
      { id: 's1', parent: 's', start: 5, end: 6 },
      { id: 's2', parent: 's', start: 7, end: 9 },
      { id: 'b', start: 10, end: 11 },
      { id: 'g2', kind: 'group' },
    ],
    ['a>s1', 's1>s2', 'a>b'],
  );

describe('indexProject', () => {
  it('builds the hierarchy in plan order, with outline numbers and depths', () => {
    const p = tree(),
      ix = indexed(p);
    expect(childrenOf(ix, null).map((t) => t.id)).toEqual(['g1', 'b', 'g2']);
    expect(childrenOf(ix, 'g1').map((t) => t.id)).toEqual(['a', 's']);
    expect(childrenOf(ix, 'a')).toEqual([]);
    expect(Object.fromEntries(ix.wbs)).toEqual({
      g1: '1',
      a: '1.1',
      s: '1.2',
      s1: '1.2.1',
      s2: '1.2.2',
      b: '2',
      g2: '3',
    });
    expect(ix.depth.get('s2')).toBe(2);
  });

  it('treats a task whose parent does not exist as top level', () => {
    const p = project([{ id: 'x', parent: 'missing' }, { id: 'y' }]);
    expect(childrenOf(indexed(p), null).map((t) => t.id)).toEqual(['x', 'y']);
  });

  it('lists dependencies both ways and orders tasks topologically', () => {
    const p = tree(),
      ix = indexed(p);
    expect(ix.succ.get('a')!.map((d) => d.to)).toEqual(['s1', 'b']);
    expect(ix.pred.get('s2')!.map((d) => d.from)).toEqual(['s1']);
    const at = (id: string) => ix.topo.indexOf(id);
    expect(ix.topo).toHaveLength(p.tasks.length);
    for (const d of p.deps) expect(at(d.from)).toBeLessThan(at(d.to));
  });

  it('is rebuilt in place (the same object holds the new state)', () => {
    const p = tree(),
      ix = indexed(p),
      byId = ix.byId;
    p.tasks = p.tasks.filter((t) => t.id !== 'b');
    p.deps = [];
    indexProject(ix, p);
    expect(ix.byId).toBe(byId);
    expect(getTask(ix, 'b')).toBeUndefined();
    expect(ix.succ.size).toBe(0);
  });
});

describe('queries', () => {
  const p = tree(),
    ix = indexed(p),
    t = (id: string) => getTask(ix, id)!;

  it('getTask accepts null and unknown ids', () => {
    expect(getTask(ix, null)).toBeUndefined();
    expect(getTask(ix, 'nope')).toBeUndefined();
  });

  it('isSummary: groups, and tasks with children', () => {
    expect(['g1', 'a', 's', 's1', 'b', 'g2'].map((id) => isSummary(ix, t(id)))).toEqual([
      true,
      false,
      true,
      false,
      false,
      true,
    ]);
  });

  it('ancestors go upwards, descendants depth first in plan order', () => {
    expect(ancestorsOf(ix, t('s2')).map((x) => x.id)).toEqual(['s', 'g1']);
    expect(descendantsOf(ix, t('g1')).map((x) => x.id)).toEqual(['a', 's', 's1', 's2']);
    expect(rootOf(ix, t('s2')).id).toBe('g1');
    expect(rootOf(ix, t('b')).id).toBe('b');
  });

  it('colour: own, else inherited, else the palette colour of the top-level item', () => {
    const q = tree();
    q.tasks.find((x) => x.id === 's')!.color = '#123456';
    const iq = indexed(q),
      c = (id: string) => taskColor(iq, getTask(iq, id)!);
    expect(c('s2')).toBe('#123456');
    expect(c('a')).toBe(PALETTE[0]); // g1 is the first top-level item
    expect(c('b')).toBe(PALETTE[1]);
    q.tasks.find((x) => x.id === 'g1')!.color = 'not-a-colour';
    expect(c('a')).toBe(PALETTE[0]);
  });

  it('movableLeaves: summaries move through their dated leaves, without duplicates', () => {
    expect(movableLeaves(ix, ['g1', 's1', 'b', 'nope']).map((x) => x.id)).toEqual(['a', 's1', 's2', 'b']);
    const q = project([{ id: 'u' }]);
    expect(movableLeaves(indexed(q), ['u'])).toEqual([]); // no dates
  });

  it('topMost keeps the items without a selected ancestor, in plan order', () => {
    expect(topMost(p, ix, ['s2', 'b', 'g1', 's']).map((x) => x.id)).toEqual(['g1', 'b']);
  });
});

describe('projectExtent', () => {
  it('spans tasks and markers', () => {
    const p = tree();
    p.markers.push({ id: 'm', label: 'x', date: day(-3), end: day(20), color: '#000000', style: 'solid' });
    expect(projectExtent(p)).toEqual({
      min: day(-3),
      max: day(20),
      hasTasks: true,
      taskMin: day(0),
      taskMax: day(11),
    });
  });

  it('falls back to the project start + 30 days', () => {
    const p = project([{ id: 'u' }]);
    expect(projectExtent(p)).toEqual({
      min: MON,
      max: MON + 30,
      hasTasks: false,
      taskMin: Infinity,
      taskMax: -Infinity,
    });
  });
});
