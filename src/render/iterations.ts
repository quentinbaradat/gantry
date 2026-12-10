/**
 * Iterations on the timeline: a header row per level (PIs, then sprints) under the dates,
 * and their boundaries down the chart, lighter than the marker lines. In the live chart a
 * band is a button (zooms to it: src/viewer/iterations.ts); its tooltip gives the full name,
 * the dates and the effort of the tasks that end in it.
 */
import { todayN } from '../core/dates';
import type { DayNumber } from '../core/dates';
import { effortOn } from '../core/fields';
import { iterationEffort, iterationLevels, iterationsOf, tasksIn } from '../core/iterations';
import type { Iteration } from '../core/model';
import { esc, norm } from '../core/text';
import { numText } from './columns';
import { FONT, fitText, textW } from './text-measure';
import { ITER_ROW, type RenderCtx, TIER1, TIER2, Xr } from './view';

const IT_FONT = `600 11px ${FONT}`,
  IT_FONT_NOW = `700 11px ${FONT}`;

/** The effort of an iteration as text ("21 pts"), '' when effort is off or nothing is estimated. */
export function iterationEffortText(r: RenderCtx, it: Iteration): string {
  if (!effortOn(r.P)) return '';
  const e = iterationEffort(r.P, r.idx, it);
  return e == null ? '' : `${numText(r.t, e)} ${r.t.effortUnit(r.P.settings.effort)}`;
}

/** "Sprint 1.2" (the level's word unless the name starts with it: "PI 1"). */
export function iterationTitle(r: RenderCtx, it: Iteration): string {
  const word = it.level === 'pi' ? r.t.colPi : r.t.colSprint;
  return norm(it.name).startsWith(norm(word)) ? it.name : `${word} ${it.name}`.trim();
}

/** A band's accessible name: what, dates, effort. */
export const iterationLabel = (r: RenderCtx, it: Iteration): string =>
  r.t.iterBand(iterationTitle(r, it), r.t.date(it.start), r.t.date(it.end), iterationEffortText(r, it));

/**
 * The iteration rows of the header for a chart W pixels wide. `exp`: an image (labels
 * clipped to it; no tooltip). The live header is aria-hidden: the keyboard and assistive
 * technology reach the bands through buttons outside it (src/viewer/iterations.ts).
 */
export function iterationsMarkup(r: RenderCtx, W: number, exp = false): string {
  const levels = iterationLevels(r.P);
  if (!levels.length) return '';
  const td = todayN();
  let s = '',
    lines = '';
  levels.forEach((level, row) => {
    const y = TIER1 + TIER2 + row * ITER_ROW;
    for (const it of iterationsOf(r.P, level)) {
      if (it.end < r.V.start || it.start >= r.V.end) continue;
      const x = Xr(r, it.start),
        x2 = Xr(r, it.end + 1),
        a = Math.max(x, 0),
        b = Math.min(x2, W),
        now = td >= it.start && td <= it.end;
      if (b <= a) continue;
      // the label: the name, with the effort when it fits, else the name cut, else nothing
      // (the current one is drawn bolder: measured so)
      const eff = iterationEffortText(r, it),
        room = b - a - 8,
        font = now ? IT_FONT_NOW : IT_FONT;
      let label = eff && textW(`${it.name} · ${eff}`, font) <= room ? `${it.name} · ${eff}` : it.name;
      label = room >= 14 ? fitText(label, room, font) : '';
      const tw = Math.ceil(textW(label, font));
      const body =
        `<rect class="it-b ${level}" x="${a}" y="${y + 2}" width="${b - a}" height="${ITER_ROW - 4}" rx="3"/>` +
        (label
          ? `<text class="it-t" x="${a + 4}" y="${y + 14}" data-s="${it.start}" data-e="${it.end + 1}" data-w="${tw}">${esc(label)}</text>`
          : '');
      if (exp) s += `<g class="itb${now ? ' now' : ''}">${body}</g>`;
      else {
        const name = iterationLabel(r, it),
          n = tasksIn(r.P, r.idx, it).length;
        s += `<g class="itb${now ? ' now' : ''}" data-it="${esc(it.id)}"><title>${esc(`${name}\n${r.t.iterTasks(n)}\n${r.t.iterZoom}`)}</title>${body}</g>`;
      }
    }
    lines += `M0 ${y + ITER_ROW + 0.5}H${W}`;
  });
  return `<g>${s}</g><path class="h-line" d="${lines}" fill="none"/>`;
}

/** The iteration boundaries over days d0..d1, H pixels high (sprints light, PIs a little stronger). */
export function iterationLinesMarkup(r: RenderCtx, d0: DayNumber, d1: DayNumber, H: number): string {
  let s = '';
  for (const level of iterationLevels(r.P)) {
    const at = new Set<number>();
    for (const it of iterationsOf(r.P, level))
      for (const d of [it.start, it.end + 1]) if (d >= d0 && d <= d1) at.add(Xr(r, d));
    if (at.size)
      s += `<path class="c-it ${level}" d="${[...at].map((x) => `M${x + 0.5} 0V${H}`).join('')}"/>`;
  }
  return s;
}
