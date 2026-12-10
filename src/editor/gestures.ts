/**
 * The editing gestures, all through the viewer's drag controller: move, resize, progress,
 * link, marker, draw, lasso and reorder. Each keeps its data in its closure; the document
 * changes once, on drop, through mutate().
 */
import { colLeft } from '../viewer/columns';
import type { MoveTarget } from '../core/commands';
import { monday, nearestMonday } from '../core/dates';
import type { Task } from '../core/model';
import { childrenOf, descendantsOf, getTask, isSummary, movableLeaves, topMost } from '../core/project-index';
import { assignDates } from '../core/schedule';
import { clamp } from '../core/text';
import { markersMarkup, pillsMarkup } from '../render/markers';
import { ROW, Xr, barW, chartW, headH } from '../render/view';
import type { Drag } from '../viewer/context';
import { type SyntheticPress, chartPt, dayAt, dragStart, endDrag, rowAt, startPan } from '../viewer/drag';
import {
  chartH,
  pinH,
  refreshMarkerSel,
  refreshSelection,
  refreshSelectionClasses,
  renderAll,
} from '../viewer/draw';
import { revealRow } from '../viewer/navigation';
import { clearSelection, clickSelect, pressSelect, selectOnly, toggleSel } from '../viewer/selection';
import { flushFocus, toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import {
  type DragItem,
  markActive,
  markDrop,
  moveChip,
  nearestSnap,
  paintBar,
  paintPreview,
  pinRowAt,
  rangeLabel,
  renderGhosts,
  setGuide,
  setHdrHi,
  showFloat,
  snapPoints,
} from './feedback';
import { editCell } from './inline-edit';
import { addDep, depError, mkTask, moveTasks, mutate } from './model';
import { openLinkPop } from './popups';
import { placeTask } from '../core/commands';

type Press = PointerEvent | SyntheticPress;

/** Commit a date preview (the drop of a move or resize). */
function commitLeaf(c: EditorCtx, D: Drag): void {
  const leaf = D.leaf;
  if (leaf) mutate(c, () => assignDates(c.idx, leaf));
  else renderAll(c);
}

/** A press on a bar's hit zone `z` (move, l, r, prog, dep). */
export function startBarDrag(c: EditorCtx, id: string, z: string, e: PointerEvent, fromPin = false): void {
  const t = getTask(c.idx, id);
  if (!t) return;
  if (z === 'dep') return startDepDrag(c, t, e);
  pressSelect(c, id, e);
  if (z === 'prog' && c.P.settings.progress) startProgressDrag(c, t, e);
  else if (z === 'l' || z === 'r') startResize(c, t, z, e);
  else if ((e.ctrlKey || e.metaKey) && !fromPin)
    startReorder(c, id, e, c.els.chart, {
      thr: 5,
      click() {
        toggleSel(c, id);
      },
    });
  else startMove(c, t, e);
  if (fromPin && c.D) c.D.pinIdx = c.S.pinIndex.get(id) ?? null;
}

function startMove(c: EditorCtx, t: Task, e: Press): void {
  const { S } = c;
  let items: DragItem[] = [],
    snaps: number[] = [],
    ps = 0,
    pe = 0;
  dragStart(
    c,
    {
      type: 'move',
      id: t.id,
      onStart() {
        if (!S.sel.has(t.id)) {
          if (this.shift) S.sel.add(t.id);
          else S.sel = new Set([t.id]);
          refreshSelection(c);
        }
        items = movableLeaves(c.idx, S.sel).map((x) => ({ t: x, s: x.start!, e: x.end! }));
        snaps = snapPoints(c, new Set(items.map((i) => i.t.id)));
        ps = t.start!;
        pe = t.end!;
        markActive(c, t.id);
        renderGhosts(c, items);
      },
      onRebase() {
        renderGhosts(c, items);
      },
      update() {
        const raw = (chartPt(c, this.cx, this.cy).x - this.sx) / S.ppd;
        let delta = Math.round(raw),
          guide: number | null = null,
          hint = '';
        if (this.alt) {
          const m = nearestMonday(ps + raw);
          delta = m - ps;
          guide = m;
          hint = c.t.snapWeek;
        } else if (this.shift) {
          const edges = t.kind === 'milestone' ? [ps] : [ps, pe + 1];
          const b = nearestSnap(c, edges, raw, snaps);
          if (b) {
            delta = b.delta;
            guide = b.at;
            hint = c.t.snapEdge;
          }
        }
        const over = new Map<string, { start: number; end: number }>();
        for (const i of items) over.set(i.t.id, { start: i.s + delta, end: i.e + delta });
        paintPreview(c, over);
        setGuide(c, guide);
        const s = ps + delta,
          en = pe + delta,
          row = S.rowIndex.get(t.id) ?? 0;
        setHdrHi(c, s, en);
        const n = items.length;
        showFloat(
          c,
          `${rangeLabel(c, s, en, t)}${n > 1 ? `<small>${c.t.movedTasks(n, c.t.dayOffset(delta))}</small>` : ''}${hint ? `<small>${hint}</small>` : ''}`,
          (Xr(c, s) + Xr(c, en + 1)) / 2,
          row,
        );
      },
      commit() {
        commitLeaf(c, this);
      },
      click() {
        clickSelect(c, t.id, this);
      },
    },
    e,
    c.els.chart,
  );
}

function startResize(c: EditorCtx, t: Task, side: 'l' | 'r', e: Press): void {
  const { S } = c;
  let snaps: number[] = [];
  const t0 = t.start!,
    t1 = t.end!;
  dragStart(
    c,
    {
      type: side,
      id: t.id,
      thr: 1,
      onStart() {
        if (!S.sel.has(t.id)) {
          S.sel = new Set([t.id]);
          refreshSelection(c);
        }
        const items = [{ t, s: t0, e: t1 }];
        snaps = snapPoints(c, new Set([t.id]));
        markActive(c, t.id);
        renderGhosts(c, items);
      },
      onRebase() {
        renderGhosts(c, [{ t, s: t0, e: t1 }]);
      },
      update() {
        const raw = (chartPt(c, this.cx, this.cy).x - this.sx) / S.ppd;
        let s = t0,
          en = t1,
          guide: number | null = null,
          hint = '';
        if (side === 'l') {
          if (this.alt) {
            s = nearestMonday(t0 + raw);
            guide = s;
            hint = c.t.snapWeek;
          } else {
            s = t0 + Math.round(raw);
            if (this.shift) {
              const b = nearestSnap(c, [t0], raw, snaps);
              if (b) {
                s = b.at;
                guide = b.at;
                hint = c.t.snapEdge;
              }
            }
          }
          s = Math.min(s, t1);
        } else {
          if (this.alt) {
            const m = nearestMonday(t1 + 1 + raw);
            en = m - 1;
            guide = m;
            hint = c.t.snapWeek;
          } else {
            en = t1 + Math.round(raw);
            if (this.shift) {
              const b = nearestSnap(c, [t1 + 1], raw, snaps);
              if (b) {
                en = b.at - 1;
                guide = b.at;
                hint = c.t.snapEdge;
              }
            }
          }
          en = Math.max(en, t0);
        }
        paintPreview(c, new Map([[t.id, { start: s, end: en }]]));
        setGuide(c, guide);
        setHdrHi(c, side === 'l' ? s : en, side === 'l' ? s : en);
        showFloat(
          c,
          `${rangeLabel(c, s, en, t)}${hint ? `<small>${hint}</small>` : ''}`,
          (Xr(c, s) + Xr(c, en + 1)) / 2,
          S.rowIndex.get(t.id) ?? 0,
        );
      },
      commit() {
        commitLeaf(c, this);
      },
      click() {
        clickSelect(c, t.id, this);
      },
    },
    e,
    c.els.chart,
  );
}

function startProgressDrag(c: EditorCtx, t: Task, e: Press): void {
  let val = t.progress;
  dragStart(
    c,
    {
      type: 'prog',
      id: t.id,
      thr: 1,
      onStart() {
        markActive(c, t.id);
      },
      update() {
        const x = chartPt(c, this.cx, this.cy).x,
          w = barW(c, t.start!, t.end!),
          base = Xr(c, t.start!);
        let v = clamp(((x - base) / w) * 100, 0, 100);
        v = this.alt ? Math.round(v) : Math.round(v / 5) * 5;
        val = v;
        paintBar(c, t.id, t.start!, t.end!, v);
        showFloat(c, c.t.progressLabel(v), base + (w * v) / 100, c.S.rowIndex.get(t.id) ?? 0);
      },
      commit() {
        const v = val;
        mutate(c, () => {
          t.progress = v;
        });
      },
    },
    e,
    c.els.chart,
  );
}

function startDepDrag(c: EditorCtx, from: Task, e: Press): void {
  const { S, els } = c;
  const i = S.rowIndex.get(from.id) ?? 0,
    ms = from.kind === 'milestone';
  let tg: Task | null = null,
    err: string | null = null;
  dragStart(
    c,
    {
      type: 'dep',
      id: from.id,
      axes: 'xy',
      thr: 2,
      onStart() {
        els.lyOver.insertAdjacentHTML('beforeend', '<path class="dep-tmp"/>');
        markActive(c, from.id);
      },
      update() {
        const p = chartPt(c, this.cx, this.cy),
          r = pinRowAt(c, this.cy) || S.rows[rowAt(p.y)],
          over = r && r.t;
        const x0 = ms ? Xr(c, from.start! + 0.5) + 12 : Xr(c, from.end! + 1) + 4,
          y0 = i * ROW + ROW / 2;
        const k = Math.max(24, Math.abs(p.x - x0) / 2);
        els.lyOver
          .querySelector('.dep-tmp')
          ?.setAttribute('d', `M${x0} ${y0}C${x0 + k} ${y0} ${p.x - k} ${p.y} ${p.x} ${p.y}`);
        if (tg && tg !== over) markDrop(c, tg.id, false);
        tg = over && over.id !== from.id ? over : null;
        err = tg ? depError(c, from, tg) : null;
        if (tg) markDrop(c, tg.id, !err);
      },
      commit() {
        if (!tg) return;
        if (err) return toast(c, err, true);
        addDep(c, from.id, tg.id);
      },
    },
    e,
    els.chart,
  );
}

export function selectDep(c: EditorCtx, id: string, e: PointerEvent): void {
  flushFocus(c);
  c.S.sel.clear();
  c.S.selMarker = null;
  c.S.selDep = id;
  refreshSelection(c);
  openLinkPop(c, id, e.clientX, e.clientY);
}

/** Drag a marker line or band (part: 'm' the whole, 'l' / 'r' a band's edge). */
export function startMarkerDrag(
  c: EditorCtx,
  mid: string,
  part: string,
  e: PointerEvent,
  cap: Element,
): void {
  const { S, els } = c;
  const m0 = c.P.markers.find((x) => x.id === mid);
  if (!m0) return;
  const pressPart = m0.end == null ? 'm' : part;
  let snaps: number[] = [],
    val: { date: number; end: number | null } | null = null;
  dragStart(
    c,
    {
      type: 'marker',
      id: mid,
      thr: 2,
      onStart() {
        snaps = snapPoints(c, new Set([mid]));
      },
      update() {
        const raw = (chartPt(c, this.cx, this.cy).x - this.sx) / S.ppd;
        const base = pressPart === 'r' ? m0.end! + 1 : m0.date;
        let nb = base + Math.round(raw),
          guide: number | null = null;
        if (this.alt) {
          nb = nearestMonday(base + raw);
          guide = nb;
        } else if (this.shift) {
          const b = nearestSnap(c, [base], raw, snaps);
          if (b) {
            nb = b.at;
            guide = b.at;
          }
        }
        const delta = nb - base;
        let date = m0.date,
          end = m0.end;
        if (pressPart === 'm') {
          date += delta;
          if (end != null) end += delta;
        } else if (pressPart === 'l') date = Math.min(m0.date + delta, m0.end!);
        else end = Math.max(m0.end! + delta, m0.date);
        val = { date, end };
        S.mkOver.set(mid, val);
        els.lyMarkers.innerHTML = markersMarkup(c, chartH(c));
        els.hPills.innerHTML = pillsMarkup(c, headH(c) - 1);
        if (S.pinRows.length) els.pinMarkers.innerHTML = markersMarkup(c, pinH(c), true);
        refreshMarkerSel(c);
        setGuide(c, guide);
        setHdrHi(c, date, end ?? date);
        showFloat(
          c,
          end != null ? `${c.t.date(date)} → ${c.t.date(end)}` : c.t.date(date),
          Xr(c, date),
          rowAt(els.sc.scrollTop) + 1,
        );
      },
      commit() {
        const v = val;
        if (v)
          mutate(c, () => {
            const m = c.P.markers.find((x) => x.id === mid);
            if (m) {
              m.date = v.date;
              m.end = v.end;
            }
          });
        else renderAll(c);
      },
      click() {
        S.sel.clear();
        S.selDep = null;
        S.selMarker = mid;
        refreshSelection(c);
      },
    },
    e,
    cap,
  );
}

/** A press on empty chart space: pan (touch; a long press draws), lasso (Shift / Ctrl), or draw. */
export function startEmptyDrag(c: EditorCtx, e: PointerEvent): void {
  if (e.pointerType === 'touch') {
    const D = startPan(c, e, () => clearSelection(c));
    D.lp = c.life.setTimeout(() => {
      const d = c.D;
      if (d && d.type === 'pan' && !d.active) {
        const ev: SyntheticPress = {
          pointerId: d.pid,
          clientX: d.cx,
          clientY: d.cy,
          altKey: false,
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
        };
        endDrag(c);
        navigator.vibrate?.(15);
        startDraw(c, ev);
        if (c.D) c.D.thr = 3;
      }
    }, 380);
    return;
  }
  if (e.shiftKey || e.ctrlKey || e.metaKey) return startRubber(c, e);
  startDraw(c, e);
}

function startDraw(c: EditorCtx, e: Press): void {
  const { els } = c;
  const p = chartPt(c, e.clientX, e.clientY),
    rowI = Math.max(0, rowAt(p.y));
  let snaps: number[] = [],
    s0 = 0,
    e0 = 0;
  dragStart(
    c,
    {
      type: 'draw',
      thr: 4,
      onStart() {
        els.lyOver.insertAdjacentHTML(
          'beforeend',
          `<rect class="draw-ghost" rx="5" height="20" y="${rowI * ROW + 7}"/>`,
        );
        snaps = snapPoints(c, new Set());
      },
      update() {
        const x = chartPt(c, this.cx, this.cy).x;
        const a = dayAt(c, this.sx),
          b = dayAt(c, x);
        let s = Math.min(a, b),
          en = Math.max(a, b),
          guide: number | null = null;
        if (this.alt) {
          s = monday(s);
          en = monday(en) + 6;
          guide = b >= a ? en + 1 : s;
        } else if (this.shift) {
          const dir = b >= a;
          const hit = nearestSnap(c, [dir ? en + 1 : s], 0, snaps);
          if (hit) {
            if (dir) en = Math.max(s, hit.at - 1);
            else s = Math.min(en, hit.at);
            guide = hit.at;
          }
        }
        s0 = s;
        e0 = en;
        const g = els.lyOver.querySelector('.draw-ghost');
        if (g) {
          g.setAttribute('x', String(Xr(c, s)));
          g.setAttribute('width', String(barW(c, s, en)));
        }
        setGuide(c, guide);
        setHdrHi(c, s, en);
        showFloat(c, rangeLabel(c, s, en), (Xr(c, s) + Xr(c, en + 1)) / 2, rowI);
      },
      commit() {
        createFromDraw(c, rowI, s0, e0);
      },
      click() {
        clearSelection(c);
      },
    },
    e,
    els.chart,
  );
}

/** A drawn range on row rowI: dates an undated task there, or creates a task after it. */
export function createFromDraw(c: EditorCtx, rowI: number, s: number, e: number): Task {
  const { idx } = c;
  const r = c.S.rows[rowI];
  if (r && r.t.kind === 'task' && r.t.start == null && !isSummary(idx, r.t)) {
    const t = r.t;
    mutate(c, () => {
      t.start = s;
      t.end = e;
    });
    selectOnly(c, t.id);
    return t;
  }
  const t = mkTask(c, { start: s, end: e });
  let pt: { parent: string | null; after: string | null };
  if (r)
    pt = isSummary(idx, r.t)
      ? { parent: r.t.id, after: null }
      : { parent: getTask(idx, r.t.parent)?.id ?? null, after: r.t.id };
  else {
    const roots = childrenOf(idx, null),
      last = roots[roots.length - 1];
    pt = last && isSummary(idx, last) ? { parent: last.id, after: null } : { parent: null, after: null };
  }
  mutate(c, () => placeTask(c.P, c.idx, t, pt));
  selectOnly(c, t.id);
  revealRow(c, t.id);
  editCell(c, t.id, 'name');
  return t;
}

function startRubber(c: EditorCtx, e: PointerEvent): void {
  const { S, els, idx } = c;
  const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(S.sel) : new Set<string>();
  dragStart(
    c,
    {
      type: 'rubber',
      axes: 'xy',
      thr: 4,
      onStart() {
        els.lyOver.insertAdjacentHTML('beforeend', '<rect class="rubber"/>');
      },
      update() {
        const p = chartPt(c, this.cx, this.cy);
        p.y = Math.max(p.y, els.sc.scrollTop);
        const x0 = Math.min(this.sx, p.x),
          x1 = Math.max(this.sx, p.x),
          y0 = Math.min(this.sy, p.y),
          y1 = Math.max(this.sy, p.y);
        const g = els.lyOver.querySelector('.rubber');
        if (g) {
          g.setAttribute('x', String(x0));
          g.setAttribute('y', String(y0));
          g.setAttribute('width', String(x1 - x0));
          g.setAttribute('height', String(y1 - y0));
        }
        const sel = new Set(base);
        const a = Math.max(0, rowAt(y0)),
          b = Math.min(S.rows.length - 1, rowAt(y1));
        for (let i = a; i <= b; i++) {
          const t = S.rows[i]!.t;
          if (t.start == null || isSummary(idx, t)) continue;
          const bx0 = t.kind === 'milestone' ? Xr(c, t.start + 0.5) - 9 : Xr(c, t.start),
            bx1 = t.kind === 'milestone' ? bx0 + 18 : Xr(c, t.end! + 1);
          if (bx1 >= x0 && bx0 <= x1) sel.add(t.id);
        }
        S.sel = sel;
        S.selDep = null;
        S.selMarker = null;
        refreshSelectionClasses(c);
      },
      commit() {
        refreshSelection(c);
      },
      click() {
        clearSelection(c);
      },
    },
    e,
    els.chart,
  );
}

/** Row reordering, shared by grid rows and Ctrl+drag on a bar. */
export function startReorder(
  c: EditorCtx,
  id: string,
  e: PointerEvent,
  cap: Element,
  extra: { thr?: number; click?(this: Drag): void } = {},
): void {
  const { S, els, idx } = c;
  const chip = c.host.querySelector<HTMLElement>('#dragChip')!,
    line = c.host.querySelector<HTMLElement>('#dropLine')!,
    band = c.host.querySelector<HTMLElement>('#dropRow')!;
  let moved: Task[] = [],
    tg: MoveTarget | null = null;
  const block = new Set<string>();
  dragStart(
    c,
    {
      type: 'reorder',
      axes: 'y',
      thr: extra.thr ?? 5,
      id,
      onStart() {
        if (!S.sel.has(id)) {
          S.sel = new Set([id]);
          refreshSelection(c);
        }
        moved = topMost(c.P, idx, S.sel);
        for (const t of moved) {
          block.add(t.id);
          for (const d of descendantsOf(idx, t)) block.add(d.id);
        }
        chip.textContent = moved.length > 1 ? c.t.nItems(moved.length) : moved[0]!.name;
        chip.style.display = 'block';
      },
      update() {
        moveChip(c, this.cx, this.cy);
        const y = Math.max(chartPt(c, this.cx, this.cy).y, els.sc.scrollTop),
          n = S.rows.length;
        const i = rowAt(y);
        let target: MoveTarget | null = null,
          lineRow: number | null = null,
          lvl = 0;
        if (i >= n) {
          target = { mode: 'end' };
          lineRow = n;
        } else if (i >= 0) {
          const r = S.rows[i]!,
            frac = (y - i * ROW) / ROW;
          if (!block.has(r.t.id)) {
            const can = isSummary(idx, r.t);
            const mode = can
              ? frac < 0.28
                ? 'before'
                : frac > 0.72
                  ? 'after'
                  : 'inside'
              : frac < 0.5
                ? 'before'
                : 'after';
            const openKids = r.has && !r.t.collapsed;
            target = { mode, id: r.t.id, hasOpenKids: openKids };
            if (mode !== 'inside') {
              lineRow = mode === 'before' ? i : i + 1;
              lvl = mode === 'after' && openKids ? r.lvl + 1 : r.lvl;
            }
            if (mode === 'inside') {
              band.style.display = 'block';
              band.style.top = i * ROW + 'px';
            } else band.style.display = 'none';
          } else band.style.display = 'none';
        }
        if (lineRow == null) line.style.display = 'none';
        else {
          line.style.display = 'block';
          line.style.top = lineRow * ROW - 1 + 'px';
          line.style.left = colLeft(c, 'name') + lvl * 16 + 'px';
          band.style.display = 'none';
        }
        let l = els.lyOver.querySelector('.drop-l');
        if (lineRow != null) {
          if (!l) {
            els.lyOver.insertAdjacentHTML('beforeend', '<line class="drop-l" x1="0"/>');
            l = els.lyOver.querySelector('.drop-l')!;
          }
          const yy = String(lineRow * ROW);
          l.setAttribute('y1', yy);
          l.setAttribute('y2', yy);
          l.setAttribute('x2', String(chartW(c)));
        } else l?.remove();
        tg = target;
      },
      commit() {
        if (tg)
          moveTasks(
            c,
            moved.map((t) => t.id),
            tg,
          );
        else renderAll(c);
      },
      click: extra.click,
    },
    e,
    cap,
  );
}
