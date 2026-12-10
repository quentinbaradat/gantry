/** Vertical markers (lines and bands) and their pills in the header. */
import { contrastText, safeColor } from '../core/colors';
import { todayN } from '../core/dates';
import type { Marker } from '../core/model';
import { esc } from '../core/text';
import { FONT, fitText, textW } from './text-measure';
import { type RenderCtx, TIER1, TIER2, Xr, iterH } from './view';

/** A marker as drawn: the built-in today line has `builtin`. */
export type DrawnMarker = Marker & { builtin?: boolean };

/** The markers with their drag overrides, plus the today line when shown. */
export function allMarkers(r: RenderCtx): DrawnMarker[] {
  const list: DrawnMarker[] = r.P.markers.map((m) => {
    const o = r.S.mkOver.get(m.id);
    return o ? { ...m, ...o } : m;
  });
  if (r.P.settings.showToday)
    list.push({
      id: '__today',
      label: r.t.today,
      date: todayN(),
      end: null,
      color: r.S.colors.today,
      style: 'solid',
      builtin: true,
    });
  return list;
}
const markerX = (r: RenderCtx, m: DrawnMarker) => (m.builtin ? Xr(r, m.date + 0.5) : Xr(r, m.date));
const DASH = { solid: '', dashed: '6 4', dotted: '1.5 3.5' } as const;

/** Lines and bands over the chart, H pixels high; the editor adds hit zones. */
export function markersMarkup(r: RenderCtx, H: number, exp = false): string {
  let s = '';
  const ed = exp ? null : r.edit;
  for (const m of allMarkers(r)) {
    const x = markerX(r, m),
      c = safeColor(m.color),
      dash = DASH[m.style] ?? '',
      da = dash ? ` stroke-dasharray="${dash}"` : '';
    const sel = r.S.selMarker === m.id && !exp ? ' sel' : '';
    let g = '';
    if (m.end != null) {
      const x2 = Xr(r, m.end + 1);
      g += `<rect class="mk-band" x="${x}" y="0" width="${Math.max(2, x2 - x)}" height="${H}" fill="${c}" fill-opacity=".10"/>`;
      g += `<line class="mk-line" x1="${x + 0.5}" x2="${x + 0.5}" y1="0" y2="${H}" stroke="${c}" stroke-opacity=".65" stroke-width="1.5"${da}/><line class="mk-line" x1="${x2 + 0.5}" x2="${x2 + 0.5}" y1="0" y2="${H}" stroke="${c}" stroke-opacity=".65" stroke-width="1.5"${da}/>`;
      if (ed) g += ed.markerHits(m.id, x, x2, H);
    } else {
      g += `<line class="mk-line" x1="${x + 0.5}" x2="${x + 0.5}" y1="0" y2="${H}" stroke="${c}" stroke-width="1.5"${da}/>`;
      if (ed && !m.builtin) g += ed.markerHits(m.id, x, null, H);
    }
    s += `<g class="mk${sel}" data-mk="${esc(m.id)}">${g}</g>`;
  }
  return s;
}

const PILL_FONT = `600 11px ${FONT}`;
// a marker without a label has a pill without text (its handle)
const pillLabel = (m: DrawnMarker) => fitText(m.label, 150, PILL_FONT);
const pillW = (m: DrawnMarker) => Math.ceil(textW(pillLabel(m), PILL_FONT)) + 14;

/** Spreads the pills over up to three header lanes (S.lanes, S.laneCount). */
export function layoutPills(r: RenderCtx): void {
  const list = allMarkers(r)
    .map((m) => ({ m, x: markerX(r, m), w: pillW(m) }))
    .sort((a, b) => a.x - b.x);
  const ends: number[] = [];
  r.S.lanes.clear();
  for (const it of list) {
    let lane = ends.findIndex((e) => e + 5 <= it.x);
    if (lane < 0) {
      if (ends.length < 3) {
        lane = ends.length;
        ends.push(0);
      } else lane = ends.indexOf(Math.min(...ends));
    }
    ends[lane] = it.x + it.w;
    r.S.lanes.set(it.m.id, lane);
  }
  r.S.laneCount = ends.length;
}

/** The pills and their stems, for a header hh pixels high. */
export function pillsMarkup(r: RenderCtx, hh: number, exp = false): string {
  let s = '';
  for (const m of allMarkers(r)) {
    const x = markerX(r, m),
      lane = r.S.lanes.get(m.id) ?? 0,
      y = TIER1 + TIER2 + iterH(r) + 4 + lane * 19,
      c = safeColor(m.color),
      w = pillW(m);
    const cls = 'pill' + (m.builtin ? ' builtin' : '') + (r.S.selMarker === m.id && !exp ? ' sel' : '');
    s += `<line x1="${x + 0.5}" x2="${x + 0.5}" y1="${y}" y2="${hh}" stroke="${c}" stroke-width="1.5"/>`;
    s += `<g class="${cls}" data-mid="${esc(m.id)}" data-part="m" transform="translate(${x} ${y})"><rect width="${w}" height="17" rx="4" fill="${c}"/><text class="pill-t" x="7" y="12.5" fill="${contrastText(c)}">${esc(pillLabel(m))}</text></g>`;
  }
  return s;
}
