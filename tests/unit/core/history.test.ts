import { describe, expect, it } from 'vitest';
import {
  canonical,
  record,
  restore,
  snapshot,
  stepBack,
  stepForward,
  type History,
} from '../../../src/core/history';
import { project } from './helpers';

const h = (): History => ({ undo: [], redo: [] });

describe('canonical', () => {
  it('ignores folding and pinning, which are not edits', () => {
    const p = project([{ id: 'a' }]);
    const c = canonical(p);
    p.tasks[0]!.collapsed = true;
    p.tasks[0]!.pinned = true;
    expect(canonical(p)).toBe(c);
    p.tasks[0]!.name = 'x';
    expect(canonical(p)).not.toBe(c);
  });

  it('ignores the saved columns and filters (view state), not the settings', () => {
    const p = project([{ id: 'a' }]);
    const c = canonical(p);
    p.view.columns.push({ key: 'owner', hidden: true });
    p.view.filters.owner = ['x'];
    expect(canonical(p)).toBe(c);
    p.settings.progress = false;
    expect(canonical(p)).not.toBe(c);
  });
});

describe('undo / redo stacks', () => {
  it('steps back and forward through snapshots', () => {
    const p = project([{ id: 'a', name: 'v1' }]);
    const hist = h();
    record(hist, snapshot(p));
    p.tasks[0]!.name = 'v2';
    const back = stepBack(hist, p)!;
    const q = restore(p, back);
    expect(q.tasks[0]!.name).toBe('v1');
    expect([hist.undo.length, hist.redo.length]).toEqual([0, 1]);
    const fwd = stepForward(hist, q)!;
    expect(restore(q, fwd).tasks[0]!.name).toBe('v2');
    expect([hist.undo.length, hist.redo.length]).toEqual([1, 0]);
  });

  it('returns null at either end', () => {
    const p = project([]);
    expect(stepBack(h(), p)).toBeNull();
    expect(stepForward(h(), p)).toBeNull();
  });

  it('a new change clears the redo stack', () => {
    const hist: History = { undo: [], redo: ['x'] };
    record(hist, 'y');
    expect(hist).toEqual({ undo: ['y'], redo: [] });
  });

  it('keeps at most `limit` steps, dropping the oldest', () => {
    const hist = h();
    for (let i = 0; i < 5; i++) record(hist, String(i), 3);
    expect(hist.undo).toEqual(['2', '3', '4']);
  });

  it('restore keeps the current folding and pinning of tasks that still exist', () => {
    const p = project([{ id: 'a' }, { id: 'b' }]);
    const old = snapshot(p);
    p.tasks[0]!.collapsed = true;
    p.tasks[0]!.pinned = true;
    p.tasks.pop();
    p.tasks.push({ ...p.tasks[0]!, id: 'c' });
    const q = restore(p, old);
    expect(q.tasks.map((t) => [t.id, t.collapsed, t.pinned])).toEqual([
      ['a', true, true],
      ['b', false, false],
    ]);
  });

  it('restore keeps the current columns and filters', () => {
    const p = project([{ id: 'a' }]);
    const old = snapshot(p);
    p.view.columns.push({ key: 'dur', hidden: true });
    p.tasks[0]!.name = 'changed';
    const q = restore(p, old);
    expect(q.tasks[0]!.name).toBe('Nouvelle tâche'); // the edit is undone
    expect(q.view.columns).toEqual([{ key: 'dur', hidden: true }]); // the view is not
  });
});
