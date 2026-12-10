/**
 * The iteration bands of the header, live: a click zooms the chart to the band's period.
 * The header is a picture for assistive technology (aria-hidden, inside the grid's table),
 * so the keyboard reaches the bands through a toolbar of buttons outside it (#itNav, read
 * by screen readers, visually hidden): one Tab stop, arrows move between the bands (the
 * focused one is outlined in the header and scrolled into view), Enter or Space zooms.
 */
import { iterationLevels, iterationsOf } from '../core/iterations';
import { esc } from '../core/text';
import { clamp } from '../core/text';
import { iterationLabel, iterationsMarkup } from '../render/iterations';
import { chartW } from '../render/view';
import type { Ctx } from './context';
import { onScroll, renderAll, vpW } from './draw';

/** The band that has the toolbar's Tab stop. */
const focusOf = new WeakMap<Ctx, string>();

const nav = (c: Ctx) => c.host.querySelector<HTMLElement>('#itNav');

/** Draws the header's bands and the toolbar's buttons (after each header draw). */
export function drawIterations(c: Ctx): void {
  const hit = c.host.querySelector<SVGGElement>('#hIt');
  if (hit) hit.innerHTML = iterationsMarkup(c, chartW(c));
  const el = nav(c);
  if (!el) return;
  const list = iterationLevels(c.P).flatMap((l) => iterationsOf(c.P, l));
  el.hidden = !list.length;
  let cur = focusOf.get(c);
  if (!cur || !list.some((x) => x.id === cur)) cur = list[0]?.id;
  const html = list
    .map(
      (it) =>
        `<button type="button" data-it="${esc(it.id)}" tabindex="${it.id === cur ? 0 : -1}">${esc(iterationLabel(c, it))}</button>`,
    )
    .join('');
  if (el.dataset.html === html) return;
  const had = (c.root.activeElement as HTMLElement | null)?.closest?.('#itNav') ? cur : null;
  el.dataset.html = html;
  el.innerHTML = html;
  if (had) el.querySelector<HTMLElement>(`[data-it="${CSS.escape(had)}"]`)?.focus();
}

/** Zooms the chart to an iteration's period (it fills the viewport). */
export function zoomToIteration(c: Ctx, id: string): void {
  const it = c.P.iterations.find((x) => x.id === id);
  if (!it) return;
  const { S, V, els } = c;
  S.ppd = clamp((vpW(c) - 48) / (it.end - it.start + 1), 0.5, 90);
  renderAll(c);
  els.sc.scrollLeft = Math.max(0, (it.start - V.start) * S.ppd - 24);
  onScroll(c);
  c.hooks.viewChanged?.();
}

/** Outlines the band of the focused button and brings it into view. */
function showFocus(c: Ctx, id: string | null): void {
  for (const g of c.host.querySelectorAll('#hIt .itb'))
    g.classList.toggle('kf', (g as SVGGElement).dataset.it === id);
  const it = id && c.P.iterations.find((x) => x.id === id);
  if (!it) return;
  const { S, V, els } = c;
  const x = (it.start - V.start) * S.ppd,
    x2 = (it.end + 1 - V.start) * S.ppd;
  if (x < els.sc.scrollLeft || x2 > els.sc.scrollLeft + vpW(c)) {
    els.sc.scrollLeft = Math.max(0, x - 24);
    onScroll(c);
  }
}

export function installIterations(c: Ctx): void {
  const el = nav(c);
  c.els.hdr.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<SVGGElement>('.itb');
    if (b?.dataset.it) zoomToIteration(c, b.dataset.it);
  });
  if (!el) return;
  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-it]');
    if (b) {
      zoomToIteration(c, b.dataset.it!);
      el.querySelector<HTMLElement>(`[data-it="${CSS.escape(b.dataset.it!)}"]`)?.focus();
    }
  });
  el.addEventListener('focusin', (e) => {
    const id = (e.target as HTMLElement).dataset.it ?? null;
    if (id) focusOf.set(c, id);
    showFocus(c, id);
  });
  el.addEventListener('focusout', () => showFocus(c, null));
  el.addEventListener('keydown', (e) => {
    const all = [...el.querySelectorAll<HTMLElement>('[data-it]')],
      i = all.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? i + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : null;
    // the plan's shortcuts stay out of the toolbar (Enter and Space press the button)
    if (e.key !== 'Tab' && !e.ctrlKey && !e.metaKey) e.stopPropagation();
    if (to == null) return;
    e.preventDefault();
    const b = all[clamp(to, 0, all.length - 1)]!;
    for (const x of all) x.tabIndex = x === b ? 0 : -1;
    b.focus();
  });
}
