/** Timeline header (two tiers of dates) and the chart background grid. */
import { dow, isoWeek, monday, n2ymd, todayN, ymd2n } from '../core/dates';
import type { DayNumber } from '../core/dates';
import { isSummary } from '../core/project-index';
import { esc } from '../core/text';
import { iterationLinesMarkup } from './iterations';
import { FONT, textW } from './text-measure';
import { type RenderCtx, type Row, ROW, TIER1, TIER2, Xr, zoomMode } from './view';

interface Cell {
  s: DayNumber;
  e: DayNumber;
  t: string;
  now?: boolean;
}

/** Header cells of days d0..d1 at the current zoom: top tier and bottom tier. */
export function headerCells(r: RenderCtx, d0: DayNumber, d1: DayNumber): { top: Cell[]; bot: Cell[] } {
  const t = r.t,
    ppd = r.S.ppd,
    mode = zoomMode(ppd);
  const top: Cell[] = [],
    bot: Cell[] = [],
    td = todayN();
  const eachMonth = (fn: (s: DayNumber, e: DayNumber, y: number, m: number) => void) => {
    let [y, m] = n2ymd(d0);
    for (;;) {
      const s = ymd2n(y, m, 1);
      if (s >= d1) break;
      const ny = m === 12 ? y + 1 : y,
        nm = m === 12 ? 1 : m + 1;
      fn(s, ymd2n(ny, nm, 1), y, m);
      y = ny;
      m = nm;
    }
  };
  const eachYear = (fn: (s: DayNumber, e: DayNumber, y: number) => void) => {
    for (let y = n2ymd(d0)[0]; ; y++) {
      const s = ymd2n(y, 1, 1);
      if (s >= d1) break;
      fn(s, ymd2n(y + 1, 1, 1), y);
    }
  };
  if (mode === 'day') {
    for (let d = monday(d0); d < d1; d += 7) {
      const [y, m] = n2ymd(d + 3);
      top.push({ s: d, e: d + 7, t: `${t.week(isoWeek(d))} · ${t.months[m - 1]} ${y}` });
    }
    for (let d = d0; d < d1; d++)
      bot.push({
        s: d,
        e: d + 1,
        t: ppd >= 30 ? `${t.dayInitials[dow(d)]} ${n2ymd(d)[2]}` : String(n2ymd(d)[2]),
        now: d === td,
      });
  } else if (mode === 'week') {
    eachMonth((s, e, y, m) => top.push({ s, e, t: `${t.months[m - 1]} ${y}` }));
    for (let d = monday(d0); d < d1; d += 7)
      bot.push({
        s: d,
        e: d + 7,
        t:
          ppd * 7 >= 92
            ? `${t.week(isoWeek(d))} · ${t.dayMonth(n2ymd(d)[2], n2ymd(d)[1])}`
            : t.week(isoWeek(d)),
        now: td >= d && td < d + 7,
      });
  } else if (mode === 'month') {
    eachYear((s, e, y) => top.push({ s, e, t: String(y) }));
    eachMonth((s, e, y, m) =>
      bot.push({
        s,
        e,
        t: ppd >= 3.4 ? t.monthsShort[m - 1]! : t.monthsShort[m - 1]!.slice(0, 1).toUpperCase(),
        now: td >= s && td < e,
      }),
    );
  } else {
    eachYear((s, e, y) => top.push({ s, e, t: String(y) }));
    eachMonth((s, e, y, m) => {
      if ((m - 1) % 3 === 0) {
        const [ny, nm] = m + 3 > 12 ? [y + 1, m - 9] : [y, m + 3];
        bot.push({
          s,
          e: ymd2n(ny, nm, 1),
          t: t.quarter((m + 2) / 3),
          now: td >= s && td < ymd2n(ny, nm, 1),
        });
      }
    });
    const [fy, fm0] = n2ymd(d0);
    const fm = fm0 - ((fm0 - 1) % 3);
    const qs = ymd2n(fy, fm, 1);
    if (qs < d0 && !bot.some((b) => b.s === qs)) {
      const [ny, nm] = fm + 3 > 12 ? [fy + 1, fm - 9] : [fy, fm + 3];
      bot.unshift({ s: qs, e: ymd2n(ny, nm, 1), t: `T${(fm + 2) / 3}`, now: false });
    }
  }
  return { top, bot };
}

const TOP_FONT = `600 11.5px ${FONT}`;

/** The header of days d0..d1 for a chart W pixels wide. `exp`: labels clipped to the image. */
export function headerMarkup(r: RenderCtx, d0: DayNumber, d1: DayNumber, W: number, exp = false): string {
  const { top, bot } = headerCells(r, d0, d1);
  let s = '',
    lines = '';
  if (r.S.ppd >= 7.5)
    for (let d = d0; d < d1; d++)
      if (dow(d) === 5)
        s += `<rect class="h-we" x="${Xr(r, d)}" y="${TIER1}" width="${Xr(r, d + 2) - Xr(r, d)}" height="${TIER2}"/>`;
  for (const c of top) {
    const x = Xr(r, c.s);
    lines += `M${x + 0.5} 0V${TIER1 + TIER2}`;
    const tw = Math.ceil(textW(c.t, TOP_FONT));
    if (exp && Math.min(Xr(r, c.e), W) - Math.max(x, 0) < tw + 12) continue;
    s += `<text class="h-top" y="17" x="${exp ? Math.max(x, 0) + 8 : x + 8}" data-s="${c.s}" data-e="${c.e}" data-w="${tw}">${esc(c.t)}</text>`;
  }
  for (const c of bot) {
    const x = Xr(r, c.s),
      x2 = Xr(r, c.e);
    lines += `M${x + 0.5} ${TIER1}V${TIER1 + TIER2}`;
    const a = exp ? Math.max(x, 0) : x,
      b = exp ? Math.min(x2, W) : x2;
    if (b - a > 11 && (!exp || b - a >= textW(c.t) + 6))
      s += `<text class="h-bot${c.now ? ' t' : ''}" x="${(a + b) / 2}" y="${TIER1 + 16}">${esc(c.t)}</text>`;
  }
  lines += `M0 ${TIER1 + 0.5}H${W}M0 ${TIER1 + TIER2 + 0.5}H${W}`;
  return s + `<path class="h-line" d="${lines}" fill="none"/>`;
}

/** Background of rows r0..r1 and days d0..d1: summary bands, weekends, grid lines. */
export function bgMarkup(
  r: RenderCtx,
  d0: DayNumber,
  d1: DayNumber,
  r0: number,
  r1: number,
  W: number,
  H: number,
  exp = false,
  rows: Row[] = r.S.rows,
): string {
  let s = '';
  for (let i = r0; i < Math.min(r1, rows.length); i++)
    if (isSummary(r.idx, rows[i]!.t))
      s += `<rect class="c-g" x="0" y="${i * ROW}" width="${W}" height="${ROW}"/>`;
  if (r.S.ppd >= 7.5)
    for (let d = d0 - 6; d < d1; d++)
      if (dow(d) === 5)
        s += `<rect class="c-we" x="${Xr(r, d)}" y="0" width="${Xr(r, d + 2) - Xr(r, d)}" height="${H}"/>`;
  const { top, bot } = headerCells(r, d0, d1);
  let v = '',
    v2 = '',
    h = '';
  if (exp || r.S.ppd >= 7.5 || zoomMode(r.S.ppd) !== 'day')
    for (const c of bot) v += `M${Xr(r, c.s) + 0.5} 0V${H}`;
  for (const c of top) v2 += `M${Xr(r, c.s) + 0.5} 0V${H}`;
  const rEnd = exp ? rows.length : r1;
  for (let i = r0; i <= rEnd; i++) h += `M0 ${i * ROW + 0.5}H${W}`;
  return (
    s +
    `<path class="c-v" d="${v}"/><path class="c-v2" d="${v2}"/><path class="c-h" d="${h}"/>` +
    iterationLinesMarkup(r, d0, d1, H)
  );
}
