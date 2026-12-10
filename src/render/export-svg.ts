/**
 * The whole plan as one standalone SVG (PNG export and print). The PNG export uses the
 * instance's theme: the resolved values of its theme and tokens (r.S.colors), written in.
 * Print is always in the built-in light theme (paper).
 */
import { isSummary, projectExtent } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import { barMarkup } from './bars';
import { depMarkup } from './deps';
import { colTitle, hasCol, numCol, valueText } from './columns';
import { durText } from './grid';
import { layoutPills, markersMarkup, pillsMarkup } from './markers';
import { SVG_CSS } from './svg-css';
import { FONT, fitText, textW } from './text-measure';
import { iterationsMarkup } from './iterations';
import { bgMarkup, headerMarkup } from './timeline';
import { LIGHT_COLORS, type RenderCtx, ROW, THEME_KEYS, chartW, headH } from './view';

export interface ExportedSvg {
  svg: string;
  W: number;
  H: number;
  /** With opts.pageRows: the plan cut into slices of that many rows, each with the header. */
  pages?: string[];
}

export interface ExportOptions {
  /** The built-in light theme whatever the instance shows (print). */
  light?: boolean;
  /** Also cut the image into slices of this many rows, each repeating the header (print). */
  pageRows?: number;
}

/** All rows and the whole time range at `ppd` pixels per day. The view state is restored after. */
export function buildExportSVG(r: RenderCtx, ppd: number, opts: ExportOptions = {}): ExportedSvg {
  const { S, V, Win, P, idx, t: T } = r;
  const saved = {
    ppd: S.ppd,
    start: V.start,
    end: V.end,
    r0: Win.r0,
    r1: Win.r1,
    dark: S.dark,
    colors: S.colors,
  };
  if (opts.light) {
    S.dark = false;
    S.colors = LIGHT_COLORS;
  }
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
  // the grid's columns in their display order, without those hidden by choice (the ones a
  // narrow viewer drops for lack of room are printed: paper has the room)
  const WIDTH: Record<string, number> = {
    wbs: 52,
    name: Math.ceil(nameW),
    owner: 110,
    start: 84,
    end: 84,
    dur: 54,
    effort: 92,
    pi: 86,
    sprint: 80,
  };
  const width = (key: string) => WIDTH[key] ?? 120;
  const cols = S.colOrder.filter((k) => hasCol(P, k) && (!S.hiddenCols.has(k) || S.narrowCols.has(k))),
    gw = cols.reduce((a, k) => a + width(k), 0),
    W = gw + cw;
  let gh = `<rect width="${gw}" height="${hh}" fill="${k.bg2}"/>`;
  let cx = 0;
  for (const key of cols) {
    const end = numCol(P, key),
      tx = end ? cx + width(key) - 8 : cx + 8;
    gh += `<text x="${tx}" y="${hh - 10}" font-size="11.5" font-weight="600" fill="${k.tx2}" text-anchor="${end ? 'end' : 'start'}">${esc(fitText(colTitle(r, key), width(key) - 14, `600 11.5px ${FONT}`))}</text>`;
    cx += width(key);
  }
  let g = '';
  rows.forEach((x, i) => {
    const t = x.t,
      y = hh + i * ROW,
      b = y + 21,
      sum = isSummary(idx, t),
      fw = sum ? ' font-weight="600"' : '';
    if (sum) g += `<rect y="${y}" width="${gw}" height="${ROW}" fill="${k.rowg}"/>`;
    let px = 0;
    for (const key of cols) {
      const cw0 = width(key);
      if (key === 'wbs')
        g += `<text x="${px + 8}" y="${b}" font-size="11.5" fill="${k.tx3}">${esc(idx.wbs.get(t.id))}</text>`;
      else if (key === 'name') {
        const ind = 6 + x.lvl * 16;
        g += `<text x="${px + ind}" y="${b}" font-size="13" fill="${k.tx}"${fw}>${t.kind === 'milestone' ? '◆ ' : ''}${esc(fitText(t.name, cw0 - ind - 8, F13))}</text>`;
      } else if (key === 'owner')
        g += `<text x="${px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}">${esc(fitText(t.owner || '', cw0 - 14, F13))}</text>`;
      else if (key === 'start' || key === 'end')
        g += `<text x="${px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}">${T.date(t[key])}</text>`;
      else if (key !== 'dur') {
        const v = fitText(valueText(r, t, key), cw0 - 14, F13),
          right = numCol(P, key);
        g += `<text x="${right ? px + cw0 - 8 : px + 8}" y="${b}" font-size="12.5" fill="${k.tx2}"${right ? ' text-anchor="end"' : ''}${fw}>${esc(v)}</text>`;
      } else
        g += `<text x="${px + cw0 - 8}" y="${b}" font-size="12.5" fill="${k.tx2}" text-anchor="end">${t.kind === 'milestone' ? T.days(0) : durText(T, durationOf(P.settings, t, t.start, t.end))}</text>`;
      px += cw0;
    }
    g += `<path d="M0 ${y + ROW - 0.5}H${gw}" stroke="${k.grid}"/>`;
  });
  const ch = `<rect width="${cw}" height="${hh}" fill="${k.bg2}"/>${headerMarkup(r, V.start, V.end, cw, true)}${iterationsMarkup(r, cw, true)}${pillsMarkup(r, hh - 1, true)}`;
  let bars = '';
  rows.forEach((x, i) => {
    bars += barMarkup(r, x.t, i, true);
  });
  let deps = '';
  for (const d of P.deps) deps += depMarkup(r, d, true);
  const body = `<g transform="translate(0 ${hh})">${bgMarkup(r, V.start, V.end, 0, rows.length, cw, H, true)}${markersMarkup(r, H, true)}${deps}${bars}</g>`;
  const style = `<style>svg{${THEME_KEYS.map((n) => `--${n}:${k[n]}`).join(';')}}${SVG_CSS}</style>`;
  const line = (h: number) => `<path d="M${gw - 0.5} 0V${h}M0 ${hh - 0.5}H${W}" stroke="${k.line2}"/>`;
  const open = (y: number, h: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 ${y} ${W} ${h}" font-family="${FONT}">${style}`;
  const svg = `${open(0, hh + H)}<rect width="${W}" height="${hh + H}" fill="${k.bg}"/>${gh}${g}${line(hh + H)}<svg x="${gw}" y="0" width="${cw}" height="${hh + H}">${ch}${body}</svg></svg>`;
  // Slices: the same drawing seen through a window of n rows, with the header drawn again on top
  let pages: string[] | undefined;
  const n = opts.pageRows ? Math.max(1, Math.floor(opts.pageRows)) : 0;
  if (n) {
    pages = [];
    for (let a = 0; a < Math.max(1, rows.length); a += n) {
      const y = a * ROW,
        h = hh + Math.min(n, rows.length - a) * ROW + 1;
      pages.push(
        `${open(y, h)}<rect width="${W}" height="${hh + H}" fill="${k.bg}"/>${g}<svg x="${gw}" y="0" width="${cw}" height="${hh + H}">${body}</svg>` +
          `<g transform="translate(0 ${y})">${gh}${line(h)}<svg x="${gw}" y="0" width="${cw}" height="${hh}">${ch}</svg></g></svg>`,
      );
    }
  }
  S.ppd = saved.ppd;
  V.start = saved.start;
  V.end = saved.end;
  Win.r0 = saved.r0;
  Win.r1 = saved.r1;
  S.dark = saved.dark;
  S.colors = saved.colors;
  layoutPills(r);
  return { svg, W, H: hh + H, ...(pages ? { pages } : {}) };
}
