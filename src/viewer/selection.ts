/** Selection of tasks (and, in the editor, of one dependency or marker). */
import type { Ctx } from './context';
import { refreshSelection } from './draw';

export function clearSelection(c: Ctx): void {
  const { S } = c;
  S.sel.clear();
  S.selDep = null;
  S.selMarker = null;
  S.anchor = null;
  refreshSelection(c);
}

export function selectOnly(c: Ctx, id: string): void {
  const { S } = c;
  S.sel = new Set([id]);
  S.selDep = null;
  S.selMarker = null;
  S.anchor = id;
  refreshSelection(c);
}

export function toggleSel(c: Ctx, id: string): void {
  const { S } = c;
  if (S.sel.has(id)) S.sel.delete(id);
  else S.sel.add(id);
  S.selDep = null;
  S.selMarker = null;
  S.anchor = id;
  refreshSelection(c);
}

/** Selects the rows from the anchor to id. */
export function selectRange(c: Ctx, id: string): void {
  const { S } = c;
  const a = S.anchor == null ? undefined : S.rowIndex.get(S.anchor),
    b = S.rowIndex.get(id);
  if (a == null || b == null) return selectOnly(c, id);
  S.sel = new Set(S.rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.t.id));
  S.selDep = null;
  S.selMarker = null;
  refreshSelection(c);
}

/** Click semantics: Ctrl / Shift toggle, plain click selects only this one. */
export const clickSelect = (c: Ctx, id: string, d: { ctrl: boolean; shift: boolean }): void => {
  if (d.ctrl || d.shift) toggleSel(c, id);
  else selectOnly(c, id);
};

/** A press on a bar: select it unless it is already selected or a modifier is held. */
export function pressSelect(c: Ctx, id: string, e: PointerEvent): void {
  const { S } = c;
  if (!(e.ctrlKey || e.metaKey || e.shiftKey) && !S.sel.has(id)) selectOnly(c, id);
  else {
    S.selDep = null;
    S.selMarker = null;
  }
}
