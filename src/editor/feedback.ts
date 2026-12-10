/**
 * Drag feedback: the floating date label, the header highlight, the snap guide, ghosts of
 * the original positions, and the preview painted on the dragged bars, their parents,
 * arrows and grid cells only (the full render waits for the drop).
 */
import { workdays } from '../core/dates';
import type { Task } from '../core/model';
import { ancestorsOf, childrenOf, getTask, isSummary } from '../core/project-index';
import { type DateOverrides, computePush, durationOf } from '../core/schedule';
import { clamp } from '../core/text';
import { barInner } from '../render/bars';
import { depGeom } from '../render/deps';
import { durText } from '../render/grid';
import { allMarkers } from '../render/markers';
import { ROW, TIER1, TIER2, Xr, barW, barY, headH } from '../render/view';
import type { Row } from '../render/view';
import { chartH, pinH } from '../viewer/draw';
import { hostBox } from '../viewer/ui';
import type { EditorCtx } from './context';

const el = (c: EditorCtx, id: string) => c.host.querySelector<HTMLElement>('#' + id)!;

/** The floating label above (or under) the dragged row, centred on xCenter (chart pixels). */
export function showFloat(c: EditorCtx, html: string, xCenter: number, row: number): void {
  const { els, S, D } = c;
  const f = el(c, 'float');
  if (f.dataset.h !== html || f.style.display === 'none') {
    f.innerHTML = html;
    f.dataset.h = html;
    f.style.display = 'block';
  }
  const r = els.chart.getBoundingClientRect(),
    box = els.sc.getBoundingClientRect(),
    hb = hostBox(c);
  const inPin = !!D && D.pinIdx != null;
  const fw = f.offsetWidth,
    top = box.top + headH(c) + (inPin ? 0 : pinH(c));
  let y = r.top + row * ROW - 26;
  if (y < top + 2) y = r.top + (row + 1) * ROW + 4;
  if (inPin) y = els.pinChart.getBoundingClientRect().top + (D.pinIdx! + 1) * ROW + 4;
  const x = clamp(r.left + xCenter - fw / 2, box.left + S.gw + 6, box.left + els.sc.clientWidth - fw - 8);
  const yy = clamp(y, top + 2, hb.top + hb.h - 30);
  f.style.transform = `translate(${Math.round(x - hb.left)}px,${Math.round(yy - hb.top)}px)`;
}

/** The reorder chip next to the pointer (client coordinates). */
export function moveChip(c: EditorCtx, cx: number, cy: number): void {
  const hb = hostBox(c);
  el(c, 'dragChip').style.transform =
    `translate(${Math.round(cx + 12 - hb.left)}px,${Math.round(cy + 10 - hb.top)}px)`;
}

/** Hides the editor's drag feedback (hooks.dragEnd). */
export function clearFeedback(c: EditorCtx): void {
  el(c, 'float').style.display = 'none';
  el(c, 'dragChip').style.display = 'none';
  el(c, 'dropLine').style.display = 'none';
  el(c, 'dropRow').style.display = 'none';
}

export const durLong = (c: EditorCtx, n: number | null): string => c.t.daysLong(n, c.P.settings.workingDays);

export const rangeLabel = (c: EditorCtx, s: number, e: number, t?: Task): string =>
  `${c.t.date(s)} → ${c.t.date(e)}<small>${t && t.kind === 'milestone' ? c.t.milestoneWord : durLong(c, c.P.settings.workingDays ? workdays(s, e) : e - s + 1)}</small>`;

/** Highlights days s..e in the header. */
export function setHdrHi(c: EditorCtx, s: number, e: number): void {
  const hOv = c.els.hOv;
  let r = hOv.firstElementChild;
  if (!r) {
    hOv.innerHTML = `<rect class="hdr-hi" y="0" height="${TIER1 + TIER2}"/>`;
    r = hOv.firstElementChild!;
  }
  r.setAttribute('x', String(Xr(c, s)));
  r.setAttribute('width', String(Math.max(2, Xr(c, e + 1) - Xr(c, s))));
}

/** The vertical snap guide at the start of `day` (null: none). */
export function setGuide(c: EditorCtx, day: number | null): void {
  for (const [ly, h] of [
    [c.els.lyOver, chartH(c)],
    [c.els.pinOv, pinH(c)],
  ] as const) {
    let g = ly.querySelector('.guide');
    if (day == null) {
      g?.remove();
      continue;
    }
    if (!g) {
      ly.insertAdjacentHTML('beforeend', `<line class="guide" y1="0"/>`);
      g = ly.querySelector('.guide')!;
    }
    const x = String(Xr(c, day) + 0.5);
    g.setAttribute('x1', x);
    g.setAttribute('x2', x);
    g.setAttribute('y2', String(h));
  }
}

/** Day boundaries that Shift snaps to: task edges and markers. */
export function snapPoints(c: EditorCtx, exclude: Set<string>): number[] {
  const out = new Set<number>();
  for (const t of c.P.tasks) {
    if (exclude.has(t.id) || isSummary(c.idx, t) || t.start == null) continue;
    out.add(t.start);
    out.add(t.kind === 'milestone' ? t.start : t.end! + 1);
  }
  for (const m of allMarkers(c)) {
    if (exclude.has(m.id)) continue;
    out.add(m.date);
    if (m.end != null) out.add(m.end + 1);
  }
  return [...out];
}

export interface Snap {
  delta: number;
  at: number;
  dist: number;
}
export function nearestSnap(c: EditorCtx, edges: number[], raw: number, pts: number[]): Snap | null {
  let best: Snap | null = null;
  const thr = Math.max(10 / c.S.ppd, 0.6);
  for (const e of edges)
    for (const p of pts) {
      const dist = Math.abs(e + raw - p);
      if (dist <= thr && (!best || dist < best.dist)) best = { delta: p - e, at: p, dist };
    }
  return best;
}

/** Paints a date preview on the affected bars, parents, arrows and grid cells only. */
export function paintPreview(c: EditorCtx, over: DateOverrides): void {
  const { idx, D } = c;
  if (!D) return;
  const leaf = computePush(c.P, idx, over);
  // parents follow live
  const parents = new Set<Task>();
  for (const id of leaf.keys()) for (const a of ancestorsOf(idx, getTask(idx, id)!)) parents.add(a);
  const all: DateOverrides = new Map(leaf);
  [...parents]
    .sort((a, b) => idx.depth.get(b.id)! - idx.depth.get(a.id)!)
    .forEach((g) => {
      let s = Infinity,
        e = -Infinity;
      for (const k of childrenOf(idx, g.id)) {
        const v = all.get(k.id) || k;
        if (v.start != null) {
          s = Math.min(s, v.start);
          e = Math.max(e, v.end!);
        }
      }
      if (s !== Infinity) all.set(g.id, { start: s, end: e });
    });
  const prev = D.prevKeys || new Set<string>();
  for (const id of prev)
    if (!all.has(id)) {
      const t = getTask(idx, id)!;
      paintBar(c, id, t.start!, t.end!);
      paintCells(c, id, t.start, t.end);
    }
  for (const [id, v] of all) {
    paintBar(c, id, v.start!, v.end!);
    paintCells(c, id, v.start, v.end);
  }
  const seen = new Set<string>();
  for (const id of new Set([...all.keys(), ...prev]))
    for (const list of [idx.succ.get(id), idx.pred.get(id)])
      if (list)
        for (const d of list) {
          if (seen.has(d.id)) continue;
          seen.add(d.id);
          const g0 = c.depEls.get(d.id);
          if (!g0) continue;
          const g = depGeom(c, d, all);
          if (!g) continue;
          const ch = g0.children,
            off = ch.length === 3 ? 0 : -1;
          if (off === 0) ch[0]!.setAttribute('d', g.line);
          ch[1 + off]!.setAttribute('d', g.line);
          ch[2 + off]!.setAttribute('d', g.head);
        }
  D.prevKeys = new Set(all.keys());
  D.leaf = leaf;
}

/** Moves (and resizes) a bar to s..e; prog: a progress preview. */
export function paintBar(c: EditorCtx, id: string, s: number, e: number, prog?: number): void {
  const t = getTask(c.idx, id)!,
    ms = t.kind === 'milestone',
    x = ms ? Xr(c, s + 0.5) : Xr(c, s);
  for (const [g, i] of [
    [c.barEls.get(id), c.S.rowIndex.get(id)],
    [c.pinBarEls.get(id), c.S.pinIndex.get(id)],
  ] as const) {
    if (!g || i == null) continue;
    g.setAttribute('transform', `translate(${x} ${i * ROW + barY(c, t)})`);
    if (!ms) {
      const w = barW(c, s, e);
      if (+g.getAttribute('data-w')! !== w || prog != null) {
        g.innerHTML = barInner(c, t, w, prog ?? (c.P.settings.progress ? t.progress : 0));
        g.setAttribute('data-w', String(w));
        g.classList.toggle('short', !isSummary(c.idx, t) && w < 26);
      }
    }
  }
}

function paintCells(c: EditorCtx, id: string, s: number | null, e: number | null): void {
  const t = getTask(c.idx, id)!;
  for (const row of [c.gridEls.get(id), c.pinGridEls.get(id)]) {
    if (!row) continue;
    row.querySelector('.c-start')!.textContent = c.t.date(s);
    row.querySelector('.c-end')!.textContent = c.t.date(e);
    row.querySelector('.c-dur')!.textContent =
      t.kind === 'milestone' ? c.t.days(0) : durText(c.t, durationOf(c.P.settings, t, s, e));
  }
}

export const markActive = (c: EditorCtx, id: string): void => {
  c.barEls.get(id)?.classList.add('active');
  c.pinBarEls.get(id)?.classList.add('active');
};
export const markDrop = (c: EditorCtx, id: string, on: boolean): void => {
  c.barEls.get(id)?.classList.toggle('drop', on);
  c.pinBarEls.get(id)?.classList.toggle('drop', on);
};

/** The pinned row under a client y, if any. */
export function pinRowAt(c: EditorCtx, cy: number): Row | null {
  const n = c.S.pinRows.length;
  if (!n) return null;
  const top = c.els.pinChart.getBoundingClientRect().top;
  return cy >= top && cy < top + n * ROW ? c.S.pinRows[Math.floor((cy - top) / ROW)]! : null;
}

export interface DragItem {
  t: Task;
  s: number;
  e: number;
}
/** Outlines of the dragged items at their original dates. */
export function renderGhosts(c: EditorCtx, items: DragItem[]): void {
  for (const [ly, index] of [
    [c.els.lyOver, c.S.rowIndex],
    [c.els.pinOv, c.S.pinIndex],
  ] as const) {
    let s = '';
    for (const it of items.slice(0, 200)) {
      const i = index.get(it.t.id);
      if (i == null) continue;
      if (it.t.kind === 'milestone') {
        const x = Xr(c, it.s + 0.5),
          y = i * ROW + 17;
        s += `<path class="ghost" d="M${x} ${y - 9}L${x + 9} ${y}L${x} ${y + 9}L${x - 9} ${y}Z"/>`;
      } else
        s += `<rect class="ghost" x="${Xr(c, it.s)}" y="${i * ROW + 7}" width="${barW(c, it.s, it.e)}" height="20" rx="5"/>`;
    }
    let g = ly.querySelector('.ghosts');
    if (!g) {
      ly.insertAdjacentHTML('afterbegin', '<g class="ghosts"></g>');
      g = ly.querySelector('.ghosts')!;
    }
    g.innerHTML = s;
  }
}
