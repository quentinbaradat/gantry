/**
 * The whole plan as one standalone SVG (PNG export and print), in the instance's theme:
 * the colours are the resolved values of its theme and tokens (r.S.colors), written in.
 */
import { isSummary, projectExtent } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import { barMarkup } from './bars';
import { depMarkup } from './deps';
import { durText } from './grid';
import { layoutPills, markersMarkup, pillsMarkup } from './markers';
import { SVG_CSS } from './svg-css';
import { FONT, fitText, textW } from './text-measure';
import { bgMarkup, headerMarkup } from './timeline';
import { type RenderCtx, ROW, THEME_KEYS, chartW, headH } from './view';

export interface ExportedSvg {
  svg: string;
  W: number;
  H: number;
}

/** All rows and the whole time range at `ppd` pixels per day. The view state is restored after. */
export function buildExportSVG(r: RenderCtx, ppd: number): ExportedSvg {
  const { S, V, Win, P, idx, t: T } = r;
  const saved = { ppd: S.ppd, start: V.start, end: V.end, r0: Win.r0, r1: Win.r1 };
  const e = projectExtent(P),
    k = S.colors;
  S.ppd = ppd;
  V.start = e.min - 3;
  V.end = e.max + 8;
  for (const { t } of S.rows)
    if (t.start != null)
      V.end = Math.max(
        V.end,
        Math.ceil(
          (t.kind === 'milestone' ? t.start + 1 : t.end! + 1) +
            (textW(t.name, `600 12px ${FONT}`) + 44) / ppd,
        ),
      );
  layoutPills(r);
  const rows = S.rows,
    cw = chartW(r),
    hh = headH(r),
    H = rows.length * ROW + 1;
  const F13 = `13px ${FONT}`;
  let nameW = 160;
  for (const x of rows)
    nameW = Math.max(nameW, Math.min(340, textW(x.t.name, `600 13px ${FONT}`) + x.lvl * 16 + 26));
  const cols = [52, Math.ceil(nameW), 110, 84, 84, 54] as const,
    gw = cols.reduce((a, b) => a + b, 0),
    W = gw + cw;
  let g = `<rect width="${gw}" height="${hh}" fill="${k.bg2}"/>`;
  const heads = [T.colWbs, T.colName, T.colOwner, T.colStart, T.colEnd, T.colDur];
  let cx = 0;
  heads.forEach((h, i) => {
    const anchor = i === 5 ? 'end' : 'start',
      tx = i === 5 ? cx + cols[i]! - 8 : cx + 8;
    g += `<text x="${tx}" y="${hh - 10}" font-size="11.5" font-weight="600" fill="${k.tx2}" text-anchor="${anchor}">${esc(h)}</text>`;
    cx += cols[i]!;
  });
  rows.forEach((x, i) => {
    const t = x.t,
      y = hh + i * ROW,
      b = y + 21,
      sum = isSummary(idx, t),
      fw = sum ? ' font-weight="600"' : '';
    if (sum) g += `<rect y="${y}" width="${gw}" height="${ROW}" fill="${k.rowg}"/>`;
    let px = 0;
    g += `<text x="${px + 8}" y="${b}" font-size="11.5" fill="${k.tx3}">${esc(idx.wbs.get(t.id))}</text>`;
    px += cols[0];
    const ind = 6 + x.lvl * 16;
    g += `<text x="${px + ind}" y="${b}" font-size="13" fill="${k.tx}"${fw}>${t.kind === 'milestone' ? '◆ ' : ''}${esc(fitText(t.name, cols[1] - ind - 8, F13))}</text>`;
    px += cols[1];
    g += `<text x="${px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}">${esc(fitText(t.owner || '', cols[2] - 14, F13))}</text>`;
    px += cols[2];
    g += `<text x="${px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}">${T.date(t.start)}</text>`;
    px += cols[3];
    g += `<text x="${px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}">${T.date(t.end)}</text>`;
    px += cols[4];
    g += `<text x="${px + cols[5] - 8}" y="${b}" font-size="12.5" fill="${k.tx2}" text-anchor="end">${t.kind === 'milestone' ? T.days(0) : durText(T, durationOf(P.settings, t, t.start, t.end))}</text>`;
    g += `<path d="M0 ${y + ROW - 0.5}H${gw}" stroke="${k.grid}"/>`;
  });
  let c = `<rect width="${cw}" height="${hh}" fill="${k.bg2}"/>${headerMarkup(r, V.start, V.end, cw, true)}${pillsMarkup(r, hh - 1, true)}`;
  let bars = '';
  rows.forEach((x, i) => {
    bars += barMarkup(r, x.t, i, true);
  });
  let deps = '';
  for (const d of P.deps) deps += depMarkup(r, d, true);
  c += `<g transform="translate(0 ${hh})">${bgMarkup(r, V.start, V.end, 0, rows.length, cw, H, true)}${markersMarkup(r, H, true)}${deps}${bars}</g>`;
  c = `<svg x="${gw}" y="0" width="${cw}" height="${hh + H}">${c}</svg>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${hh + H}" viewBox="0 0 ${W} ${hh + H}" font-family="${FONT}"><style>svg{${THEME_KEYS.map((n) => `--${n}:${k[n]}`).join(';')}}${SVG_CSS}</style><rect width="${W}" height="${hh + H}" fill="${k.bg}"/>${g}<path d="M${gw - 0.5} 0V${hh + H}M0 ${hh - 0.5}H${W}" stroke="${k.line2}"/>${c}</svg>`;
  S.ppd = saved.ppd;
  V.start = saved.start;
  V.end = saved.end;
  Win.r0 = saved.r0;
  Win.r1 = saved.r1;
  layoutPills(r);
  return { svg, W, H: hh + H };
}
