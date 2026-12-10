/**
 * Grid columns: their display order, which are hidden, and their widths, as the plan saves
 * them (Project.view.columns) and as the view state holds them (S.colOrder, S.hiddenCols,
 * S.colW). The editor applies the plan's columns to each document it opens and writes the
 * view state back; the viewer reads them as its default layout.
 */
import type { ColumnView } from '../core/model';
import { clamp } from '../core/text';
import { COL_KEYS, type ColKey, DEFAULT_COL_W, type ViewState } from '../render/view';
import type { Ctx } from './context';
import { COL_MIN } from './navigation';

const isCol = (k: string): k is ColKey => (COL_KEYS as readonly string[]).includes(k);

export interface PlanColumns {
  /** Every built-in column: the listed ones first, the others after them in default order. */
  order: ColKey[];
  /** Hidden columns (never the task name). */
  hidden: Set<ColKey>;
  /** Widths saved in the plan. */
  widths: Partial<Record<ColKey, number>>;
}

/** The built-in columns of a plan's saved view (keys this build does not show are skipped). */
export function readColumns(cols: readonly ColumnView[]): PlanColumns {
  const order: ColKey[] = [],
    hidden = new Set<ColKey>(),
    widths: Partial<Record<ColKey, number>> = {};
  for (const x of cols) {
    if (!isCol(x.key) || order.includes(x.key)) continue;
    order.push(x.key);
    if (x.hidden && x.key !== 'name') hidden.add(x.key);
    if (x.width != null) widths[x.key] = x.width;
  }
  for (const k of COL_KEYS) if (!order.includes(k)) order.push(k);
  return { order, hidden, widths };
}

/** Sets the view state's columns from the plan (the editor, for each document it opens). */
export function applyPlanColumns(c: Ctx): void {
  const { order, hidden, widths } = readColumns(c.P.view.columns);
  c.S.colOrder = order;
  c.S.hiddenCols = hidden;
  for (const k of COL_KEYS) {
    const w = widths[k];
    if (w != null) c.S.colW[k] = clamp(Math.round(w), COL_MIN[k], 2400);
  }
}

/**
 * The plan's saved columns for the view state: nothing when every column is in its default
 * place, shown, at its default width; else every column in display order, with what differs
 * (a column left out of the list would go back to its default place when read). Entries
 * this build does not know (custom fields, later built-in columns) are kept, after the others.
 */
export function viewColumns(
  S: Pick<ViewState, 'colOrder' | 'hiddenCols' | 'colW'>,
  prev: readonly ColumnView[],
): ColumnView[] {
  const out = S.colOrder.map((k): ColumnView => {
    const hidden = S.hiddenCols.has(k) && k !== 'name',
      width = S.colW[k] !== DEFAULT_COL_W[k] ? S.colW[k] : undefined;
    return { key: k, ...(hidden ? { hidden: true } : {}), ...(width != null ? { width } : {}) };
  });
  const same = out.every((x, i) => x.key === COL_KEYS[i] && !x.hidden && x.width == null);
  return [...(same ? [] : out), ...prev.filter((x) => !isCol(x.key))];
}

/** Writes the view state's columns into the plan (before it is saved). */
export function storeColumns(c: Ctx): void {
  c.P.view.columns = viewColumns(c.S, c.P.view.columns);
}

/** Left edge of a column's cell, in grid pixels (the shown columns before it in display order). */
export function colLeft(S: Pick<ViewState, 'colOrder' | 'hiddenCols' | 'colW'>, key: ColKey): number {
  let x = 0;
  for (const k of S.colOrder) {
    if (k === key) break;
    if (!S.hiddenCols.has(k)) x += S.colW[k];
  }
  return x;
}
