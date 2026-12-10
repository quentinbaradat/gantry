/**
 * Grid columns and filters as the plan saves them (Project.view.columns, view.filters) and
 * as the view state holds them (S.colOrder, S.hiddenCols, S.colW, S.colFilters). The editor
 * applies the plan's to each document it opens and writes the view state back; the viewer
 * reads them as its default layout.
 */
import { cleanFilters } from '../core/fields';
import type { ColumnView, Project } from '../core/model';
import { clamp } from '../core/text';
import { hasCol, isBuiltinCol, isFieldCol, planCols } from '../render/columns';
import { type ColKey, HIDDEN_BY_DEFAULT, type ViewState, colWidth, defaultColW } from '../render/view';
import type { Ctx } from './context';
import { colMin } from './navigation';

/**
 * The default order: the built-in columns (the effort only when the plan follows it), then
 * the plan's custom fields. The view state holds the plan's columns only.
 */
export const defaultOrder = planCols;

export interface PlanColumns {
  /** Every column the plan can show: the listed ones first, the others in default place. */
  order: ColKey[];
  /** Hidden columns (never the task name). */
  hidden: Set<ColKey>;
  /** Widths saved in the plan. */
  widths: Partial<Record<ColKey, number>>;
}

/**
 * The columns of a plan's saved view (keys this build or plan does not have are skipped).
 * A column not listed goes at the end, but the effort column (new in 1.1.0: a plan saved
 * before lists the others) goes right after the duration.
 */
export function readColumns(P: Project, cols: readonly ColumnView[]): PlanColumns {
  const order: ColKey[] = [],
    hidden = new Set<ColKey>(),
    widths: Partial<Record<ColKey, number>> = {};
  for (const x of cols) {
    const k = x.key as ColKey;
    if (!hasCol(P, k) || order.includes(k)) continue;
    order.push(k);
    if (x.hidden && k !== 'name') hidden.add(k);
    if (x.width != null) widths[k] = x.width;
  }
  for (const k of defaultOrder(P)) {
    if (order.includes(k)) continue;
    const dur = order.indexOf('dur');
    if (k === 'effort' && dur >= 0) order.splice(dur + 1, 0, k);
    else order.push(k);
    if (HIDDEN_BY_DEFAULT.has(k)) hidden.add(k);
  }
  return { order, hidden, widths };
}

/** Sets the view state's columns and filters from the plan (the editor, for each document it opens). */
export function applyPlanColumns(c: Ctx): void {
  const { order, hidden, widths } = readColumns(c.P, c.P.view.columns);
  c.S.colOrder = order;
  c.S.hiddenCols = hidden;
  for (const k of order) {
    const w = widths[k];
    if (w != null) c.S.colW[k] = clamp(Math.round(w), colMin(k), 2400);
    else c.S.colW[k] ??= defaultColW(k);
  }
  c.S.colFilters = cleanFilters(c.P, c.P.view.filters, c.idx);
}

/**
 * Before each render, the view state follows the plan's columns: a new custom field's
 * column is added at the end, the effort column (turned on) after the duration; a removed
 * field's column and filter go, as the effort column when it is turned off.
 */
export function syncColumns(c: Pick<Ctx, 'P' | 'S'>): void {
  const { S, P } = c;
  if (S.colOrder.some((k) => !hasCol(P, k))) S.colOrder = S.colOrder.filter((k) => hasCol(P, k));
  for (const k of defaultOrder(P))
    if (!S.colOrder.includes(k)) {
      const dur = S.colOrder.indexOf('dur');
      if (k === 'effort' && dur >= 0) S.colOrder.splice(dur + 1, 0, k);
      else S.colOrder.push(k);
      S.colW[k] ??= defaultColW(k);
      // the PI and sprint columns are offered in the chooser, not shown at once
      if (HIDDEN_BY_DEFAULT.has(k)) S.hiddenCols.add(k);
    }
  for (const k of Object.keys(S.colFilters))
    if (k !== 'owner' && !hasCol(P, k)) Reflect.deleteProperty(S.colFilters, k);
}

/**
 * The plan's saved columns for the view state: nothing when every column is in its default
 * place, shown (the PI and sprint columns hidden), at its default width, with no member this
 * build does not know; else every column in display order, with what differs (a column left
 * out of the list would go back to its default place when read). Entries this build does not
 * know (later built-in columns) are kept, after the others.
 */
export function viewColumns(
  P: Project,
  S: Pick<ViewState, 'colOrder' | 'hiddenCols' | 'colW'>,
  prev: readonly ColumnView[],
): ColumnView[] {
  // the members this version does not know stay with their column
  const extra = new Map(prev.filter((x) => x.extra).map((x) => [x.key, x.extra]));
  const out = S.colOrder
    .filter((k) => hasCol(P, k))
    .map((k): ColumnView => {
      const hidden = S.hiddenCols.has(k) && k !== 'name',
        width = colWidth(S, k) !== defaultColW(k) ? colWidth(S, k) : undefined,
        ex = extra.get(k);
      return {
        key: k,
        ...(hidden ? { hidden: true } : {}),
        ...(width != null ? { width } : {}),
        ...(ex ? { extra: ex } : {}),
      };
    });
  const def = defaultOrder(P);
  const same =
    out.length === def.length &&
    out.every(
      (x, i) =>
        x.key === def[i] && !!x.hidden === HIDDEN_BY_DEFAULT.has(x.key) && x.width == null && !x.extra,
    );
  return [...(same ? [] : out), ...prev.filter((x) => !isBuiltinCol(x.key) && !isFieldCol(x.key))];
}

/** Writes the view state's columns and filters into the plan (before it is saved). */
export function storeColumns(c: Ctx): void {
  c.P.view.columns = viewColumns(c.P, c.S, c.P.view.columns);
  c.P.view.filters = Object.fromEntries(Object.entries(c.S.colFilters).filter(([, v]) => v.length));
}

/** Left edge of a column's cell, in grid pixels (the shown columns before it in display order). */
export function colLeft(
  r: { P: Project; S: Pick<ViewState, 'colOrder' | 'hiddenCols' | 'colW'> },
  key: ColKey,
): number {
  let x = 0;
  for (const k of r.S.colOrder) {
    if (k === key) break;
    if (!r.S.hiddenCols.has(k) && hasCol(r.P, k)) x += colWidth(r.S, k);
  }
  return x;
}
