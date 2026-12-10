/**
 * Moving around the plan and view preferences: zoom, fit, today, folding, pinned rows,
 * theme, grid width and column widths. None of this is a document change: the editor
 * saves it with the autosave (hooks.viewChanged), the viewer keeps it in memory only.
 */
import { todayN } from '../core/dates';
import { getTask, isSummary, projectExtent } from '../core/project-index';
import { setAllCollapsed as setAllCollapsedCmd, togglePins } from '../core/commands';
import { durationOf } from '../core/schedule';
import { clamp } from '../core/text';
import { durText } from '../render/grid';
import { colTitle, hasCol, isFieldCol, valueText } from '../render/columns';
import { FONT, textW } from '../render/text-measure';
import { type ColKey, ROW, colWidth } from '../render/view';
import type { Ctx } from './context';
import { applyCols, gwMax, maxPins, onScroll, pinH, renderAll, vpH, vpW } from './draw';
import { toast } from './ui';

const viewChanged = (c: Ctx) => c.hooks.viewChanged?.();

/** Zoom to ppd pixels per day, keeping anchorDay at anchorVX (default: the middle of the viewport). */
export function setZoom(c: Ctx, ppd: number, anchorDay?: number, anchorVX?: number): void {
  const { S, V, els } = c;
  ppd = clamp(ppd, 0.5, 90);
  const vw = vpW(c);
  if (anchorDay == null || anchorVX == null) {
    anchorDay = V.start + (els.sc.scrollLeft + vw / 2) / S.ppd;
    anchorVX = vw / 2;
  }
  S.ppd = ppd;
  renderAll(c);
  els.sc.scrollLeft = (anchorDay - V.start) * S.ppd - anchorVX;
  onScroll(c);
  viewChanged(c);
}

export function fitProject(c: Ctx): void {
  const { S, V, els } = c;
  const e = projectExtent(c.P),
    days = e.max - e.min + 1,
    vw = vpW(c);
  S.ppd = clamp((vw - 150) / days, 0.5, 90);
  renderAll(c);
  els.sc.scrollLeft = Math.max(0, (e.min - V.start) * S.ppd - 24);
  onScroll(c);
  viewChanged(c);
}

export function goToday(c: Ctx): void {
  const { S, V, els } = c;
  const d = todayN();
  V.start = Math.min(V.start, d - 45);
  V.end = Math.max(V.end, d + 60);
  renderAll(c);
  els.sc.scrollLeft = Math.max(0, (d - V.start) * S.ppd - vpW(c) / 3);
  onScroll(c);
}

/** Scrolls to the start of the project, top row. */
export function scrollToProject(c: Ctx): void {
  const { S, V, els } = c;
  const e = projectExtent(c.P);
  els.sc.scrollLeft = Math.max(0, (e.min - V.start) * S.ppd - 40);
  els.sc.scrollTop = 0;
  onScroll(c);
}

/** Scrolls vertically so that the task's row is visible. */
export function revealRow(c: Ctx, id: string): void {
  const i = c.S.rowIndex.get(id);
  if (i == null) return;
  const sc = c.els.sc;
  const y = i * ROW,
    st = sc.scrollTop,
    h = vpH(c);
  if (y < st) sc.scrollTop = y;
  else if (y + ROW > st + h) sc.scrollTop = y + ROW - h;
  onScroll(c);
}

export function toggleCollapse(c: Ctx, id: string): void {
  const t = getTask(c.idx, id);
  if (!t) return;
  t.collapsed = !t.collapsed;
  viewChanged(c);
  renderAll(c);
}

export function setAllCollapsed(c: Ctx, v: boolean): void {
  setAllCollapsedCmd(c.P, c.idx, v);
  viewChanged(c);
  renderAll(c);
}

/** Pinning is a view preference: not an undo step and not an unsaved change. */
export function togglePin(c: Ctx, ids: Iterable<string>): void {
  const h0 = pinH(c);
  const r = togglePins(c.P, c.idx, ids, maxPins(c));
  if (r === 'tooMany') {
    toast(c, c.t.tooManyPins(maxPins(c)), true);
    return;
  }
  if (r === 'none') return;
  viewChanged(c);
  renderAll(c);
  const sc = c.els.sc;
  if (sc.scrollTop > 0) sc.scrollTop += pinH(c) - h0; // the rows under the cursor do not jump
}

/* --- Grid width and columns: the grid grows or shrinks with a column, so the others stay put --- */
const COL_MINS: Record<string, number> = {
  wbs: 40,
  name: 80,
  owner: 40,
  start: 60,
  end: 60,
  dur: 36,
  effort: 40,
};
/** A column's smallest width. */
export const colMin = (k: ColKey): number => COL_MINS[k] ?? 50;
export { gwMax };
const gridInnerW = (c: Ctx) => c.S.gw - 1; // the grid pane has a 1px right border
const isShown = (c: Ctx, k: ColKey) => hasCol(c.P, k) && !c.S.hiddenCols.has(k);
const shownColW = (c: Ctx, k: ColKey) =>
  !isShown(c, k)
    ? 0
    : k === 'name'
      ? Math.max(
          colWidth(c.S, 'name'),
          gridInnerW(c) -
            c.S.colOrder.reduce((a, x) => a + (x === 'name' || !isShown(c, x) ? 0 : colWidth(c.S, x)), 0),
        )
      : colWidth(c.S, k);

export interface ColContext {
  key: ColKey;
  w0: number;
  gw0: number;
  left: number;
  /** The right-hand columns were already cut off by a narrow grid. */
  clipped: boolean;
}

export function colContext(c: Ctx, key: ColKey): ColContext {
  const order = c.S.colOrder,
    i = order.indexOf(key),
    shown = order.map((k) => shownColW(c, k));
  return {
    key,
    w0: shown[i] ?? 0,
    gw0: c.S.gw,
    left: shown.slice(0, i).reduce((a, b) => a + b, 0),
    clipped: shown.reduce((a, b) => a + b, 0) > gridInnerW(c) + 0.5,
  };
}

export function setColW(c: Ctx, ctx: ColContext, w: number): void {
  const { S } = c;
  w = Math.round(clamp(w, colMin(ctx.key), 2400));
  let g: number;
  if (ctx.clipped) g = Math.max(ctx.gw0, Math.min(gwMax(c), ctx.left + w + 24));
  else {
    g = ctx.gw0 + w - ctx.w0;
    if (g > gwMax(c) && w > ctx.w0) {
      w = Math.max(ctx.w0, w - (g - gwMax(c)));
      g = ctx.gw0 + w - ctx.w0;
    }
    if (g < 180) {
      w += 180 - g;
      g = 180;
    }
  }
  S.colW[ctx.key] = w;
  S.gw = g;
  applyCols(c);
  c.host.style.setProperty('--gw', S.gw + 'px');
}

/**
 * Width that shows every value of a column in full, for all rows (not only the drawn ones);
 * with `allTasks`, for every task of the plan, folded or filtered out too.
 */
export function colContentW(c: Ctx, key: ColKey, allTasks = false): number {
  const { S, idx, P } = c;
  const F = `13px ${FONT}`,
    B = `600 13px ${FONT}`,
    N = `12.5px ${FONT}`;
  let m = Math.ceil(textW(colTitle(c, key), `600 11.5px ${FONT}`)) + 28;
  const rows = allTasks
    ? P.tasks.map((t) => ({ t, lvl: idx.depth.get(t.id) ?? 0 }))
    : [...S.rows, ...S.pinRows];
  for (const r of rows) {
    const t = r.t,
      sum = isSummary(idx, t);
    let w: number;
    if (key === 'name')
      w =
        2 +
        r.lvl * 16 +
        5 +
        18 +
        5 +
        (sum || t.kind === 'milestone' ? 16 : 0) +
        textW(t.name, sum ? B : F) +
        5 +
        20 +
        8;
    else if (key === 'owner') w = textW(t.owner || '', sum ? B : F) + 16;
    else if (key === 'start') w = textW(c.t.date(t.start), N) + 16;
    else if (key === 'end') w = textW(c.t.date(t.end), N) + 16;
    else if (key === 'dur')
      w =
        textW(
          t.kind === 'milestone' ? c.t.days(0) : durText(c.t, durationOf(P.settings, t, t.start, t.end)),
          N,
        ) + 16;
    else if (key === 'effort' || isFieldCol(key)) w = textW(valueText(c, t, key), sum ? B : F) + 16;
    else w = 2 + 15 + textW(String(idx.wbs.get(t.id)), `11.5px ${FONT}`) + 8;
    m = Math.max(m, Math.ceil(w) + 2);
  }
  return m;
}
