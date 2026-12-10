/** Bar markup: tasks, summaries, milestones. */
import { mix, safeColor } from '../core/colors';
import type { Task } from '../core/model';
import { isSummary, taskColor } from '../core/project-index';
import { clamp, esc } from '../core/text';
import { type RenderCtx, ROW, Xr, barW, barY, showsProgress } from './view';

interface Shade {
  soft: string;
  prog: string;
  base: string;
}
/** Derived colours per base colour and theme (a pure cache, shared by all instances). */
const shades = new Map<string, Shade>();
function shade(c: string, dark: boolean, bg: string): Shade {
  const k = c + (dark ? 'd' : 'l') + bg;
  let v = shades.get(k);
  if (!v) {
    v = dark
      ? { soft: mix(c, bg, 0.52), prog: mix(c, '#ffffff', 0.1), base: mix(c, bg, 0.3) }
      : { soft: mix(c, bg, 0.64), prog: mix(c, '#000000', 0.1), base: mix(c, bg, 0.45) };
    shades.set(k, v);
  }
  return v;
}

function progressPath(p: number, w: number, h: number, r: number): string {
  if (p >= w)
    return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  const q = Math.min(r, p);
  return `M${q} 0H${p}V${h}H${q}A${q} ${r} 0 0 1 0 ${h - r}V${r}A${q} ${r} 0 0 1 ${q} 0Z`;
}

/**
 * The inside of a bar's group. `exp`: for the exported image (no hit zone). Otherwise the
 * bar has a selection ring and a body zone (data-z="move"); an editable chart (r.edit)
 * adds the resize, progress and connector handles.
 */
export function barInner(r: RenderCtx, t: Task, w: number, prog: number, exp = false): string {
  const c = shade(safeColor(taskColor(r.idx, t)), r.S.dark, r.S.colors.bg);
  const name = esc(t.name);
  const ed = exp ? null : r.edit;
  const linked = r.idx.succ.get(t.id)?.length;
  if (t.kind === 'milestone') {
    const s = `<path d="M0 -9L9 0L0 9L-9 0Z" fill="${c.prog}" stroke="${r.S.dark ? '#0000' : '#fff'}" stroke-width="1"/><text class="b-label" x="${linked ? 26 : 15}" y="4.5">${name}</text>`;
    if (exp) return s;
    if (ed) return ed.milestone(s);
    return `<path class="b-ring" d="M0 -11L11 0L0 11L-11 0Z"/>${s}<rect class="z" data-z="move" x="-13" y="-13" width="26" height="26"/>`;
  }
  if (isSummary(r.idx, t)) {
    const tx = Math.min(6, w / 2),
      p = Math.round((w * prog) / 100);
    // without progress, a summary is in its full colour, as its tasks are
    let s = `<path d="M2 0H${w - 2}Q${w} 0 ${w} 2V14L${w - tx} 9H${tx}L0 14V2Q0 0 2 0Z" fill="${showsProgress(r) ? c.base : c.prog}"/>`;
    if (p > 0) s += `<rect width="${p}" height="9" rx="2" fill="${c.prog}"/>`;
    s += `<text class="b-label" x="${w + 8}" y="11">${name}</text>`;
    if (exp) return s;
    if (ed) return ed.summary(w, s);
    return `<path class="b-ring" d="M0 -2H${w}V16H0Z"/>${s}<rect class="z" data-z="move" x="0" y="-5" width="${w}" height="24"/>`;
  }
  const p = Math.round((w * clamp(prog, 0, 100)) / 100),
    on = showsProgress(r);
  // without progress, a task is one solid colour (the light one reads as "nothing done")
  let s = `<rect width="${w}" height="20" rx="5" fill="${on ? c.soft : c.prog}"/>`;
  if (p > 0) s += `<path d="${progressPath(p, w, 20, 5)}" fill="${c.prog}"/>`;
  s += `<text class="b-label" x="${w + (linked ? 20 : 8)}" y="14.5">${name}</text>`;
  if (exp) return s;
  if (ed) return ed.task(w, on ? p : null, s);
  return `<rect class="b-ring" x="-1.5" y="-1.5" width="${w + 3}" height="23" rx="6.5"/>${s}<rect class="z" data-z="move" x="0" y="0" width="${w}" height="20"/>`;
}

/** A bar's group at row i ('' for an undated task). */
export function barMarkup(r: RenderCtx, t: Task, i: number, exp = false): string {
  if (t.start == null) return '';
  const ms = t.kind === 'milestone',
    sum = isSummary(r.idx, t);
  const x = ms ? Xr(r, t.start + 0.5) : Xr(r, t.start),
    w = ms ? 0 : barW(r, t.start, t.end!);
  const cls =
    'bar' +
    (sum ? ' sum' : ms ? ' ms' : '') +
    (!ms && !sum && w < 26 ? ' short' : '') +
    (r.S.sel.has(t.id) && !exp ? ' sel' : '');
  return `<g class="${cls}" data-id="${esc(t.id)}" data-w="${w}" transform="translate(${x} ${i * ROW + barY(r, t)})">${barInner(r, t, w, showsProgress(r) ? t.progress : 0, exp)}</g>`;
}
