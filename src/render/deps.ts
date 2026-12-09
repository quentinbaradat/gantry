/** Dependency arrows. */
import type { Dependency } from '../core/model';
import { getTask } from '../core/project-index';
import { type DateOverrides, isDependencyViolated } from '../core/schedule';
import { esc } from '../core/text';
import { type RenderCtx, ROW, Xr } from './view';

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Path through the points with rounded corners. */
function roundPoly(pts: [number, number][], r: number): string {
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1]!,
      [bx, by] = pts[i]!,
      [cx, cy] = pts[i + 1]!;
    const l1 = Math.hypot(bx - ax, by - ay),
      l2 = Math.hypot(cx - bx, cy - by),
      q = Math.min(r, l1 / 2, l2 / 2);
    if (q < 0.5) {
      d += `L${bx} ${by}`;
      continue;
    }
    d += `L${round1(bx - ((bx - ax) / l1) * q)} ${round1(by - ((by - ay) / l1) * q)}Q${bx} ${by} ${round1(bx + ((cx - bx) / l2) * q)} ${round1(by + ((cy - by) / l2) * q)}`;
  }
  const l = pts[pts.length - 1]!;
  return d + `L${l[0]} ${l[1]}`;
}

export interface DepGeometry {
  line: string;
  head: string;
  /** First and last row the arrow crosses. */
  r0: number;
  r1: number;
}

/** The arrow's path, with the dates of `over` when given (drag preview); null when not drawable. */
export function depGeom(r: RenderCtx, d: Dependency, over?: DateOverrides): DepGeometry | null {
  const ia = r.S.rowIndex.get(d.from),
    ib = r.S.rowIndex.get(d.to);
  if (ia == null || ib == null) return null;
  const A = getTask(r.idx, d.from)!,
    B = getTask(r.idx, d.to)!,
    a = over?.get(d.from) || A,
    b = over?.get(d.to) || B;
  if (a.end == null || b.start == null) return null;
  const y1 = ia * ROW + ROW / 2,
    y2 = ib * ROW + ROW / 2;
  const sx = A.kind === 'milestone' ? Xr(r, a.start! + 0.5) + 10 : Xr(r, a.end + 1) + 1;
  const tx = B.kind === 'milestone' ? Xr(r, b.start + 0.5) - 10 : Xr(r, b.start) - 1;
  let pts: [number, number][];
  if (ia === ib)
    pts = [
      [sx, y1],
      [tx - 5, y2],
    ];
  else if (tx - sx >= 18) {
    const mx = sx + 9;
    pts = [
      [sx, y1],
      [mx, y1],
      [mx, y2],
      [tx - 5, y2],
    ];
  } else {
    const ym = (ib > ia ? ia + 1 : ia) * ROW,
      l = tx - 13;
    pts = [
      [sx, y1],
      [sx + 8, y1],
      [sx + 8, ym],
      [l, ym],
      [l, y2],
      [tx - 5, y2],
    ];
  }
  return {
    line: roundPoly(pts, 4),
    head: `M${tx} ${y2}l-6.5 -3.8v7.6z`,
    r0: Math.min(ia, ib),
    r1: Math.max(ia, ib),
  };
}

/** An arrow's group ('' when off the drawn rows, unless exporting). */
export function depMarkup(r: RenderCtx, d: Dependency, exp = false): string {
  const g = depGeom(r, d);
  if (!g) return '';
  if (!exp && (g.r1 < r.Win.r0 || g.r0 > r.Win.r1)) return '';
  const cls =
    'dep' +
    (isDependencyViolated(r.P.settings, r.idx, d) ? ' bad' : '') +
    (r.S.selDep === d.id && !exp ? ' sel' : '');
  return `<g class="${cls}" data-id="${esc(d.id)}">${r.edit && !exp ? r.edit.depHit(g.line) : ''}<path class="dep-line" d="${g.line}"/><path class="dep-head" d="${g.head}"/></g>`;
}
