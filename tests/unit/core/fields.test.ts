import { describe, expect, it } from 'vitest';
import { applyField } from '../../../src/core/commands';
import {
  addField,
  cleanFilters,
  columnOf,
  effortOf,
  effortTotal,
  parseEffort,
  parseFilterSpec,
  parseNumber,
  passes,
  removeField,
  removeOption,
  renameOption,
  setFieldType,
  valueCount,
  valuesOf,
} from '../../../src/core/fields';
import type { Project } from '../../../src/core/model';
import { counterIds, day, indexed, project } from './helpers';

// g (group)
//   a  effort 3
//   b  effort 1.5
//   s (summary)
//     c effort 2
//     m milestone
// d  no effort
function plan(): Project {
  const p = project(
    [
      { id: 'g', kind: 'group', start: null, end: null },
      { id: 'a', parent: 'g', start: 0, end: 2, effort: 3, owner: 'Ana' },
      { id: 'b', parent: 'g', start: 3, end: 4, effort: 1.5, owner: 'Bob' },
      { id: 's', parent: 'g', start: 0, end: 4 },
      { id: 'c', parent: 's', start: 0, end: 4, effort: 2, owner: 'Ana' },
      { id: 'm', parent: 's', kind: 'milestone', start: 4, end: 4, effort: 9 },
      { id: 'd', start: 5, end: 6 },
    ],
    [],
    { effort: 'points' },
  );
  p.fields = [
    { id: 'f1', name: 'Domaine', type: 'list', options: ['Front', 'Back'] },
    { id: 'f2', name: 'Risque', type: 'number', options: [] },
  ];
  const t = (id: string) => p.tasks.find((x) => x.id === id)!;
  t('a').custom = { f1: 'Front', f2: 2 };
  t('b').custom = { f1: 'Back' };
  t('c').custom = { f1: 'Front', f2: 5 };
  return p;
}
const task = (p: Project, id: string) => p.tasks.find((x) => x.id === id)!;

describe('numbers and effort', () => {
  it('reads a decimal comma or point', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber(' 2.25 ')).toBe(2.25);
    expect(parseNumber('abc')).toBeUndefined();
    expect(parseNumber('')).toBeUndefined();
  });
  it('an effort is a number >= 0; empty clears it', () => {
    expect(parseEffort('3')).toBe(3);
    expect(parseEffort('')).toBeNull();
    expect(parseEffort('-1')).toEqual({ code: 'invalidEffort' });
    expect(parseEffort('x')).toEqual({ code: 'invalidEffort' });
  });
  it('a summary sums its leaves; a milestone has none', () => {
    const p = plan(),
      ix = indexed(p);
    expect(effortOf(ix, task(p, 'a'))).toBe(3);
    expect(effortOf(ix, task(p, 's'))).toBe(2); // the milestone's stray value is not counted
    expect(effortOf(ix, task(p, 'g'))).toBe(6.5);
    expect(effortOf(ix, task(p, 'm'))).toBeNull();
    expect(effortOf(ix, task(p, 'd'))).toBeNull();
  });
  it('a total counts each leaf once (a summary and its tasks together)', () => {
    const p = plan(),
      ix = indexed(p);
    expect(effortTotal(ix, [task(p, 'g'), task(p, 'a'), task(p, 'c')])).toBe(6.5);
    expect(effortTotal(ix, p.tasks)).toBe(6.5);
  });
  it('is set on a task, never on a summary or a milestone', () => {
    const p = plan(),
      ix = indexed(p);
    expect(applyField(p, ix, task(p, 'd'), 'effort', '2,5', day(0))).toBeNull();
    expect(task(p, 'd').effort).toBe(2.5);
    expect(applyField(p, ix, task(p, 'd'), 'effort', '-2', day(0))).toEqual({ code: 'invalidEffort' });
    expect(task(p, 'd').effort).toBe(2.5);
    applyField(p, ix, task(p, 's'), 'effort', '8', day(0));
    expect(task(p, 's').effort).toBeNull();
    applyField(p, ix, task(p, 'm'), 'effort', '8', day(0));
    expect(task(p, 'm').effort).toBe(9); // unchanged (and never counted)
  });
});

describe('custom fields', () => {
  it('a value is typed by its field; groups have values too', () => {
    const p = plan(),
      ix = indexed(p);
    expect(applyField(p, ix, task(p, 'g'), 'field:f2', '1,5', day(0))).toBeNull();
    expect(task(p, 'g').custom.f2).toBe(1.5);
    expect(applyField(p, ix, task(p, 'g'), 'field:f2', 'high', day(0))).toEqual({ code: 'invalidNumber' });
    applyField(p, ix, task(p, 'a'), 'field:f1', '', day(0));
    expect('f1' in task(p, 'a').custom).toBe(false);
  });
  it('adds, counts and removes a field with its values', () => {
    const p = plan();
    const f = addField(p, counterIds(), 'Équipe');
    expect(f).toMatchObject({ id: 'f1', type: 'text', options: [] }); // the counter's first id
    expect(valueCount(p, 'f1')).toBe(3);
    removeField(p, 'f2');
    expect(p.fields.map((x) => x.name)).toEqual(['Domaine', 'Équipe']);
    expect(p.tasks.some((t) => 'f2' in t.custom)).toBe(false);
  });
  it('a new type converts the values; a new list takes them as options', () => {
    const p = plan();
    const risk = p.fields[1]!;
    setFieldType(p, risk, 'text');
    expect(task(p, 'a').custom.f2).toBe('2');
    task(p, 'b').custom.f2 = 'élevé';
    setFieldType(p, risk, 'number');
    expect(task(p, 'a').custom.f2).toBe(2);
    expect('f2' in task(p, 'b').custom).toBe(false); // not a number: cleared
    setFieldType(p, risk, 'list');
    expect(risk.options).toEqual(['2', '5']);
    expect(task(p, 'c').custom.f2).toBe('5');
  });
  it('renaming an option renames the values; removing it clears them', () => {
    const p = plan(),
      dom = p.fields[0]!;
    renameOption(p, dom, 0, 'Frontend');
    expect(dom.options).toEqual(['Frontend', 'Back']);
    expect(task(p, 'a').custom.f1).toBe('Frontend');
    renameOption(p, dom, 0, 'Back'); // taken: no change
    expect(dom.options).toEqual(['Frontend', 'Back']);
    removeOption(p, dom, 1);
    expect(dom.options).toEqual(['Frontend']);
    expect('f1' in task(p, 'b').custom).toBe(false);
  });
});

describe('filters', () => {
  it('lists the values with counts, in the list order, empty last', () => {
    const p = plan();
    expect(valuesOf(p, 'field:f1')).toEqual([
      { value: 'Front', count: 2 },
      { value: 'Back', count: 1 },
      { value: '', count: 4 },
    ]);
    expect(valuesOf(p, 'owner').map((x) => x.value)).toEqual(['Ana', 'Bob', '']);
    expect(valuesOf(p, 'field:f2')).toEqual([
      { value: 2, count: 1 },
      { value: 5, count: 1 },
      { value: '', count: 5 },
    ]);
  });
  it('AND across columns, OR within one; "" is empty', () => {
    const p = plan();
    const kept = (f: Record<string, (string | number)[]>) =>
      p.tasks.filter((t) => passes(p, t, f)).map((t) => t.id);
    expect(kept({ owner: ['Ana'] })).toEqual(['a', 'c']);
    expect(kept({ owner: ['Ana', 'Bob'] })).toEqual(['a', 'b', 'c']);
    expect(kept({ owner: ['Ana'], 'field:f1': ['Back'] })).toEqual([]);
    expect(kept({ 'field:f1': [''] })).toEqual(['g', 's', 'm', 'd']);
    expect(kept({ 'field:f2': [5] })).toEqual(['c']);
    expect(kept({ 'field:f2': ['5'] })).toEqual(['c']);
    expect(kept({ owner: [] })).toHaveLength(p.tasks.length);
  });
  it('saved filters keep only the columns and values the plan has', () => {
    const p = plan();
    expect(
      cleanFilters(p, { owner: ['Ana', 'Zoé'], 'field:f9': ['x'], 'field:f1': ['Gone'], end: ['1'] }),
    ).toEqual({
      owner: ['Ana'],
    });
  });
  it('reads data-filter: owner, a name (any case) or field:<id>; bad entries named', () => {
    const p = plan();
    expect(columnOf(p, 'OWNER')).toBe('owner');
    expect(columnOf(p, 'domaine')).toBe('field:f1');
    expect(columnOf(p, 'field:f2')).toBe('field:f2');
    expect(columnOf(p, 'Sprint')).toBeNull();
    expect(parseFilterSpec(p, 'owner=Ana|Bob; DOMAINE=Front;risque=5;sprint=3;nonsense;field:f1=')).toEqual({
      filters: { owner: ['Ana', 'Bob'], 'field:f1': ['Front', ''], 'field:f2': [5] },
      bad: ['sprint=3', 'nonsense'],
    });
  });
});
