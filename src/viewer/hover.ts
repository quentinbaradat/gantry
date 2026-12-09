/** Row hover highlight and the bar tooltip. */
import { fr } from '../core/dates';
import type { Task } from '../core/model';
import { getTask } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import { ROW } from '../render/view';
import type { Ctx } from './context';
import { hostBox } from './ui';

export function setHover(c: Ctx, i: number): void {
  if (i === c.hoverRow) return;
  const { S, els } = c;
  const prev = S.rows[c.hoverRow];
  if (prev) c.gridEls.get(prev.t.id)?.classList.remove('hover');
  c.hoverRow = i;
  const r = S.rows[i];
  if (r) {
    els.rowHover.setAttribute('y', String(i * ROW));
    els.rowHover.style.display = '';
    c.gridEls.get(r.t.id)?.classList.add('hover');
  } else els.rowHover.style.display = 'none';
}

const durLong = (c: Ctx, n: number | null) => n + (c.P.settings.workingDays ? ' j ouvrés' : ' j');

function tipHTML(c: Ctx, t: Task): string {
  const row = (k: string, v: string | number | null) =>
    v === '' || v == null ? '' : `<tr><td>${k}</td><td>${esc(v)}</td></tr>`;
  const ms = t.kind === 'milestone';
  return `<b>${esc(t.name)}</b><table>${ms ? row('Date', fr(t.start)) : row('Début', fr(t.start)) + row('Fin', fr(t.end)) + row('Durée', durLong(c, durationOf(c.P.settings, t, t.start, t.end)))}${ms ? '' : row('Avancement', t.progress + ' %')}${row('Responsable', t.owner)}</table>`;
}

/** Places the tooltip next to the pointer (client coordinates), inside the instance. */
function moveTip(c: Ctx, cx: number, cy: number): void {
  const tip = c.els.tip,
    b = hostBox(c);
  const x = cx - b.left,
    y = cy - b.top,
    w = tip.offsetWidth,
    h = tip.offsetHeight;
  tip.style.transform = `translate(${Math.round(x + 14 + w > b.w - 8 ? x - w - 14 : x + 14)}px,${Math.round(y + 18 + h > b.h - 8 ? y - h - 12 : y + 18)}px)`;
}

export function hideTip(c: Ctx): void {
  c.life.clearTimeout(c.tipTimer);
  c.tipFor = null;
  c.els.tip.style.display = 'none';
}

/** Shows the tooltip of the bar under the pointer after a short delay. */
export function barTip(c: Ctx, e: PointerEvent): void {
  if (c.D) return;
  const tg = e.target as Element;
  const el = tg.closest<SVGGElement>('.bar'),
    z = (tg as HTMLElement).dataset?.z;
  const tip = c.els.tip;
  if (e.pointerType !== 'touch' && el && z === 'move') {
    if (c.tipFor !== el.dataset.id) {
      hideTip(c);
      const id = el.dataset.id!,
        cx = e.clientX,
        cy = e.clientY;
      c.tipFor = id;
      c.tipTimer = c.life.setTimeout(() => {
        const t = getTask(c.idx, id);
        if (t && !c.D) {
          tip.innerHTML = tipHTML(c, t);
          tip.style.display = 'block';
          moveTip(c, cx, cy);
        }
      }, 280);
    } else if (tip.style.display === 'block') moveTip(c, e.clientX, e.clientY);
  } else if (c.tipFor) hideTip(c);
}
