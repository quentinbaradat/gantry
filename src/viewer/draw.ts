/**
 * Drawing the instance: layout measures, the virtualised window (only the visible rows
 * and days, plus a margin, are in the DOM), the full render, selection classes, status.
 */
import { indexProject, projectExtent } from '../core/project-index';
import { recomputeSummaries } from '../core/schedule';
import { barMarkup } from '../render/bars';
import { depMarkup } from '../render/deps';
import { buildPins, buildRows, filtering, gridMarkup, matches, rowHTML } from '../render/grid';
import { colTitle, hasCol, isLazyCol, numCol, numText, shownCols } from '../render/columns';
import { effortOn, effortTotal } from '../core/fields';
import { esc } from '../core/text';
import { getTask, isSummary } from '../core/project-index';
import { layoutPills, markersMarkup, pillsMarkup } from '../render/markers';
import { bgMarkup, headerMarkup } from '../render/timeline';
import { COL_KEYS, OVER_ROWS, ROW, Xr, chartW, colWidth, headH, projectView, zoomMode } from '../render/view';
import { colLeft, syncColumns } from './columns';
import type { Ctx } from './context';
import { syncTaskPanel, fillPanel } from './panel';
import { planName } from './ui';
import { showNotice } from './notice';
import { textOf } from '../i18n';

export const vpW = (c: Ctx): number => Math.max(120, c.els.sc.clientWidth - c.S.gw);
export const pinH = (c: Ctx): number => c.S.pinRows.length * ROW;
export const maxPins = (c: Ctx): number =>
  Math.max(1, Math.floor(((c.els.sc.clientHeight - headH(c)) / ROW) * 0.5));
export const vpH = (c: Ctx): number => Math.max(120, c.els.sc.clientHeight - headH(c) - pinH(c));
/**
 * The chart's height: the viewport, or the rows plus room below them to draw new tasks in
 * the editor (one empty row in the viewer, whose embed sizes itself to its rows).
 */
export const chartH = (c: Ctx): number =>
  c.edit
    ? Math.max(c.S.rows.length + 5, Math.ceil(vpH(c) / ROW)) * ROW
    : Math.max(c.S.rows.length + 1, Math.ceil((c.els.sc.clientHeight - headH(c) - pinH(c)) / ROW)) * ROW;

/** Rebuilds the indexes and the summaries' dates from the document. */
export function reindex(c: Ctx): void {
  indexProject(c.idx, c.P);
  recomputeSummaries(c.idx);
}

function drawGrid(c: Ctx): void {
  const { gridRows } = c.els;
  gridRows.innerHTML = gridMarkup(c);
  c.gridEls.clear();
  for (const el of gridRows.children as HTMLCollectionOf<HTMLElement>)
    if (el.dataset.id != null) c.gridEls.set(el.dataset.id, el);
  c.hooks.gridDrawn?.();
}

function drawPins(c: Ctx): void {
  const { S, Win, els } = c;
  const rows = S.pinRows,
    n = rows.length,
    W = chartW(c),
    H = n * ROW;
  els.pinRows.innerHTML = rows.map((r, i) => rowHTML(c, r, i, true)).join('');
  c.pinGridEls.clear();
  for (const el of els.pinRows.children as HTMLCollectionOf<HTMLElement>)
    c.pinGridEls.set(el.dataset.id!, el);
  els.pinChart.setAttribute('width', String(W));
  els.pinChart.setAttribute('height', String(H));
  els.pinBg.innerHTML = n ? bgMarkup(c, Win.d0, Win.d1, 0, n, W, H, true, rows) : '';
  els.pinMarkers.innerHTML = n ? markersMarkup(c, H, true) : '';
  els.pinBars.innerHTML = rows.map((r, i) => barMarkup(c, r.t, i)).join('');
  c.pinBarEls.clear();
  for (const el of els.pinBars.children as HTMLCollectionOf<SVGGElement>) c.pinBarEls.set(el.dataset.id!, el);
}

export function drawHeader(c: Ctx): void {
  const { els, Win } = c;
  const W = chartW(c),
    hh = headH(c) - 1;
  els.hdr.setAttribute('width', String(W));
  els.hdr.setAttribute('height', String(hh));
  els.hBg.innerHTML = headerMarkup(c, Win.d0, Win.d1, W);
  els.hPills.innerHTML = pillsMarkup(c, hh);
  c.hooks.headerDrawn?.();
  stickTopLabels(c);
}

function drawChart(c: Ctx): void {
  const { els, Win, S } = c;
  const W = chartW(c),
    H = chartH(c);
  els.chart.setAttribute('width', String(W));
  els.chart.setAttribute('height', String(H));
  els.rowHover.setAttribute('width', String(W));
  els.lyBg.innerHTML = bgMarkup(c, Win.d0, Win.d1, Win.r0, Win.r1, W, H);
  els.lyMarkers.innerHTML = markersMarkup(c, H);
  let dp = '';
  for (const d of c.P.deps) dp += depMarkup(c, d);
  els.lyDeps.innerHTML = dp;
  let b = '';
  for (let i = Win.r0; i < Math.min(Win.r1, S.rows.length); i++) b += barMarkup(c, S.rows[i]!.t, i);
  els.lyBars.innerHTML = b;
  c.barEls.clear();
  for (const el of els.lyBars.children as HTMLCollectionOf<SVGGElement>) c.barEls.set(el.dataset.id!, el);
  c.depEls.clear();
  for (const el of els.lyDeps.children as HTMLCollectionOf<SVGGElement>) c.depEls.set(el.dataset.id!, el);
  drawSelBands(c);
  const D = c.D;
  if (D && D.active) {
    D.prevKeys = null;
    D.update();
  }
}

function drawSelBands(c: Ctx): void {
  const { S, Win, els } = c;
  let s = '';
  const W = chartW(c);
  for (const id of S.sel) {
    const i = S.rowIndex.get(id);
    if (i != null && i >= Win.r0 && i < Win.r1)
      s += `<rect x="0" y="${i * ROW}" width="${W}" height="${ROW}" fill="var(--sel)" style="pointer-events:none"/>`;
  }
  els.lySel.innerHTML = s;
  let p = '';
  for (const id of S.sel) {
    const i = S.pinIndex.get(id);
    if (i != null)
      p += `<rect x="0" y="${i * ROW}" width="${W}" height="${ROW}" fill="var(--sel)" style="pointer-events:none"/>`;
  }
  els.pinSel.innerHTML = p;
}

/** Rows and days under the viewport. */
function visRange(c: Ctx) {
  const { sc } = c.els,
    { S, V } = c;
  const st = sc.scrollTop,
    sl = sc.scrollLeft;
  return {
    r0: Math.floor(st / ROW),
    r1: Math.ceil((st + vpH(c)) / ROW),
    d0: V.start + Math.floor(sl / S.ppd),
    d1: V.start + Math.ceil((sl + vpW(c)) / S.ppd),
  };
}

/** Redraws the window around the viewport. */
export function drawWindow(c: Ctx): void {
  const { Win, V, S } = c;
  const v = visRange(c),
    overD = Math.ceil((vpW(c) / S.ppd) * 0.75) + 7;
  Win.r0 = Math.max(0, v.r0 - OVER_ROWS);
  Win.r1 = v.r1 + OVER_ROWS;
  Win.d0 = Math.max(V.start, v.d0 - overD);
  Win.d1 = Math.min(V.end, v.d1 + overD);
  drawGrid(c);
  drawHeader(c);
  drawPins(c);
  drawChart(c);
}

/** Keeps the month / week labels of the top tier visible at the left edge. */
export function stickTopLabels(c: Ctx): void {
  const vis = c.els.sc.scrollLeft;
  for (const el of c.els.hBg.querySelectorAll<SVGTextElement>('.h-top')) {
    const a = Xr(c, +el.dataset.s!),
      b = Xr(c, +el.dataset.e!),
      w = +el.dataset.w!;
    let x = Math.max(a + 8, vis + 8);
    x = Math.max(a + 8, Math.min(x, b - w - 8));
    el.setAttribute('x', String(x));
  }
  // the iteration names, left in their band
  for (const el of c.els.hdr.querySelectorAll<SVGTextElement>('.it-t')) {
    const a = Xr(c, +el.dataset.s!),
      b = Xr(c, +el.dataset.e!),
      w = +el.dataset.w!;
    el.setAttribute('x', String(Math.max(a + 4, Math.min(Math.max(a + 4, vis + 4), b - w - 4))));
  }
}

/** Scroll handler: redraws only when the viewport leaves the drawn window. */
export function onScroll(c: Ctx): void {
  const { S, Win, V } = c;
  c.hooks.closePopups?.();
  const v = visRange(c),
    n = Math.max(S.rows.length + 1, Math.ceil(chartH(c) / ROW));
  const need =
    v.r0 < Win.r0 ||
    Math.min(v.r1, n) > Win.r1 ||
    Math.max(v.d0, V.start) < Win.d0 ||
    Math.min(v.d1, V.end) > Win.d1;
  if (need) {
    c.hooks.beforeRedraw?.();
    drawWindow(c);
    refreshSelectionClasses(c);
  } else stickTopLabels(c);
  if (c.D) c.D.dirty = true;
}

/** A new document's timeline range (before its first render: see ViewRange). */
/** A plan was loaded: the timeline range around it, and the newer-revision notice. */
export function resetView(c: Ctx): void {
  Object.assign(c.V, projectView(c.P));
  showNotice(c);
}

/** Grows the timeline range around the project; never shrinks it under the user. Returns the days added on the left. */
function ensureView(c: Ctx): number {
  const { V, S } = c;
  const { start: lo, end: hi } = projectView(c.P);
  let shift = 0;
  if (lo < V.start) {
    shift = V.start - lo;
    V.start = lo;
  }
  V.end = Math.max(V.end, hi);
  const minEnd = V.start + Math.ceil(vpW(c) / S.ppd) + 14;
  if (V.end < minEnd) V.end = minEnd;
  return shift;
}

/** The columns shown at the last layout, to see which ones appear. */
const lastShown = new WeakMap<Ctx, Set<string>>();
export const gwMax = (c: Ctx): number => Math.max(260, c.els.sc.clientWidth - 160);

export function applyCols(c: Ctx): void {
  const { S, P } = c,
    st = c.host.style,
    shown = shownCols(c);
  // In the editor, a column that appears (a new custom column, the effort, one shown again)
  // widens the grid by its width, as far as the window allows: it is seen, not clipped. (The
  // viewer lays its columns out itself.)
  const before = lastShown.get(c);
  lastShown.set(c, new Set(shown));
  if (c.edit && before && S.gw > 0) {
    const add = shown.filter((k) => !before.has(k)).reduce((a, k) => a + colWidth(S, k), 0);
    if (add) S.gw = Math.max(S.gw, Math.min(S.gw + add, gwMax(c)));
  }
  st.setProperty(
    '--cols',
    shown
      .map((k) => (k === 'name' ? `minmax(${colWidth(S, 'name')}px,1fr)` : `${colWidth(S, k)}px`))
      .join(' '),
  );
  // where the task names start (the "add a task" row lines up with them)
  st.setProperty('--c-wbs', colLeft(c, 'name') + 'px');
  for (const k of COL_KEYS) if (k !== 'name') c.host.classList.toggle('nocol-' + k, !shown.includes(k));
  // the header cells: the built-in ones are in the markup (src/viewer/shell.ts); the effort
  // column's and the custom fields' are made here, named after the unit and the field
  const head = c.els.colHead;
  const keyOf = (el: Element) => el.querySelector<HTMLElement>('.col-rs')?.dataset.col ?? '';
  const cells = new Map([...head.children].map((el) => [keyOf(el), el as HTMLElement]));
  for (const [k, el] of cells) if (isLazyCol(k) && !hasCol(P, k)) el.remove();
  for (const k of S.colOrder) {
    if (k !== 'effort' && !isLazyCol(k)) continue;
    let el = cells.get(k);
    if (!el) {
      el = document.createElement('div');
      el.className = k === 'effort' ? 'hc-effort' : 'hc-fld';
      el.setAttribute('role', 'columnheader');
      el.innerHTML = `<span class="hc-t"></span><span class="col-rs" data-col="${esc(k)}"></span>`;
      head.appendChild(el);
      cells.set(k, el);
    }
    el.classList.toggle('h-num', numCol(P, k));
    el.querySelector('.hc-t')!.textContent = colTitle(c, k);
    el.querySelector<HTMLElement>('.col-rs')!.title = c.t.colResize;
    if (isLazyCol(k)) el.style.display = shown.includes(k) ? '' : 'none';
  }
  // in display order (the rows are drawn in it: render/grid.ts)
  const want = S.colOrder.map((k) => cells.get(k)).filter((x) => x != null);
  if (want.some((el, i) => head.children[i] !== el)) for (const el of want) head.appendChild(el);
}

export function applySizes(c: Ctx): void {
  const { els, host, S } = c;
  applyCols(c);
  host.style.setProperty('--head-h', headH(c) + 'px');
  host.style.setProperty('--pin-h', pinH(c) + 'px');
  els.sheet.classList.toggle('haspins', S.pinRows.length > 0);
  els.sheet.setAttribute('aria-rowcount', String(S.rows.length + 1)); // the drawn rows carry their index
  els.pinWrap.style.width = chartW(c) + 'px';
  host.style.setProperty('--gw', S.gw + 'px');
  els.hdrWrap.style.width = chartW(c) + 'px';
  els.chartWrap.style.width = chartW(c) + 'px';
  els.chartWrap.style.height = chartH(c) + 'px';
  els.gridRows.style.height = chartH(c) + 'px';
  els.chart.setAttribute('width', String(chartW(c)));
  els.chart.setAttribute('height', String(chartH(c)));
}

/** Rebuilds rows and layout from the document and redraws everything. */
export function renderAll(c: Ctx): void {
  const { els, S } = c;
  reindex(c);
  syncColumns(c);
  buildRows(c);
  layoutPills(c);
  buildPins(c, maxPins(c));
  const shift = ensureView(c);
  applySizes(c);
  if (shift) els.sc.scrollLeft += shift * S.ppd;
  drawWindow(c);
  refreshSelection(c);
  c.hooks.docState?.();
  updateStatus(c);
  fillPanel(c);
  updateToolbar(c);
  c.hooks.afterRender?.();
  const em = els.empty,
    none = !c.P.tasks.length;
  em.style.display = none ? 'block' : 'none';
  if (none) {
    em.style.left = S.gw + 40 + 'px';
    em.style.right = '40px';
    em.style.top = headH(c) + 90 + 'px';
  }
}

/** Selection classes on the drawn rows, bars, arrows and markers. */
export function refreshSelectionClasses(c: Ctx): void {
  const { S } = c;
  for (const [id, el] of c.barEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of c.gridEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of c.pinBarEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of c.pinGridEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of c.depEls) el.classList.toggle('sel', id === S.selDep);
  refreshMarkerSel(c);
  drawSelBands(c);
}

export function refreshMarkerSel(c: Ctx): void {
  const { S, els } = c;
  for (const el of els.lyMarkers.children as HTMLCollectionOf<SVGGElement>)
    el.classList.toggle('sel', el.dataset.mk === S.selMarker);
  for (const el of els.hPills.querySelectorAll<SVGGElement>('.pill'))
    el.classList.toggle('sel', el.dataset.mid === S.selMarker);
}

/** After a selection change: classes, toolbar, status, details panel. */
export function refreshSelection(c: Ctx): void {
  refreshSelectionClasses(c);
  updateToolbar(c);
  updateStatus(c);
  if (c.S.panel.mode === 'task' || c.S.panel.mode === 'multi') syncTaskPanel(c);
}

export function updateToolbar(c: Ctx): void {
  c.els.projNameText.textContent = planName(c);
  const mode = zoomMode(c.S.ppd);
  for (const b of c.host.querySelectorAll<HTMLElement>('#zoomSeg button'))
    b.classList.toggle('on', b.dataset.z === mode);
  c.hooks.toolbar?.();
}

export function updateStatus(c: Ctx): void {
  const { S, els, P, t } = c;
  const n = P.tasks.length,
    sel = S.sel.size,
    f = filtering(c);
  // the effort totals: the plan's, what the filters keep, the selection's (leaf tasks)
  let effort = '';
  if (effortOn(P)) {
    const unit = t.effortUnit(P.settings.effort),
      num = (x: number) => numText(t, x);
    const roots = P.tasks.filter((x) => x.parent == null || !getTask(c.idx, x.parent));
    effort = t.stEffort(num(effortTotal(c.idx, roots)), unit);
    if (f)
      effort += t.stEffortShown(
        num(
          effortTotal(
            c.idx,
            P.tasks.filter((x) => !isSummary(c.idx, x) && S.filterSet?.has(x.id)),
          ),
        ),
        unit,
      );
    if (sel)
      effort += t.stEffortSel(
        num(effortTotal(c.idx, [...S.sel].map((id) => getTask(c.idx, id)!).filter(Boolean))),
        unit,
      );
  }
  els.stCount.innerHTML =
    (f ? t.stOf(P.tasks.filter((x) => matches(c, x)).length, n) : t.stItems(n)) +
    (sel ? t.stSelected(sel) : '') +
    effort +
    (S.pinHidden ? t.stPinHidden(S.pinHidden) : '');
  const e = projectExtent(P),
    weeks = e.hasTasks ? Math.ceil((e.taskMax - e.taskMin + 1) / 7) : 0;
  els.cornerInfo.textContent = e.hasTasks ? t.range(t.date(e.taskMin), t.date(e.taskMax), weeks) : '';
  els.stHint.textContent = textOf(t, c.hint);
}

/** Re-renders after a size change. */
export function onResize(c: Ctx): void {
  if (!c.P) return;
  c.hooks.beforeRedraw?.();
  renderAll(c);
}
