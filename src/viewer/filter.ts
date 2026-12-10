/**
 * Column filters, in the viewer and the editor alike: the Filters button beside the search
 * box opens a popover listing the filterable columns (the owner, the custom fields) with
 * their values and counts; the filters in force show as removable chips above the plan.
 * AND across columns, OR among one column's values, with the search box; a parent stays
 * when one of its tasks is kept (render/grid.ts). View state: no undo step, no unsaved
 * change; the editor saves it with the plan (Project.view.filters), the viewer reports it
 * as a view preference.
 */
import { filterKeys, hasFilters, valuesOf } from '../core/fields';
import { esc } from '../core/text';
import { colTitle } from '../render/columns';
import type { ColKey } from '../render/view';
import type { Ctx } from './context';
import { renderAll } from './draw';
import { placeAt } from './ui';

const pop = (c: Ctx) => c.host.querySelector<HTMLElement>('#filterPop');
const button = (c: Ctx) => c.host.querySelector<HTMLElement>('#bFilter');

/** A value as shown: '' is "(empty)", or "(none)" for an iteration column. */
const valText = (c: Ctx, v: string | number, k: string) =>
  v === ''
    ? k === 'pi' || k === 'sprint'
      ? c.t.filterNoIteration
      : c.t.filterEmpty
    : typeof v === 'number'
      ? c.t.num(v)
      : String(v);

/** Sets the filters and redraws: rows, chips, the button, the saved view. */
export function setFilters(c: Ctx, f: Record<string, (string | number)[]>): void {
  c.S.colFilters = Object.fromEntries(Object.entries(f).filter(([, v]) => v.length));
  c.hooks.beforeRedraw?.();
  renderAll(c);
  c.hooks.viewChanged?.();
}

/** The chips of the filters in force, and the button's state (after every render). */
export function drawFilterBar(c: Ctx): void {
  const bar = c.host.querySelector<HTMLElement>('#filterBar'),
    b = button(c);
  const on = hasFilters(c.S.colFilters);
  if (b) {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  if (!bar) return;
  bar.hidden = !on;
  if (!on) return void bar.replaceChildren();
  const chips = Object.entries(c.S.colFilters)
    .filter(([, v]) => v.length)
    .map(([k, v]) => {
      const what = c.t.filterChip(colTitle(c, k as ColKey), v.map((x) => valText(c, x, k)).join(', '));
      return `<span class="fchip"><span>${esc(what)}</span><button type="button" class="xbtn" data-fdel="${esc(k)}" title="${esc(c.t.filterRemove(what))}" aria-label="${esc(c.t.filterRemove(what))}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span>`;
    })
    .join('');
  bar.innerHTML =
    chips +
    `<button type="button" class="btn" data-fclear title="${c.t.filterClearTitle}">${c.t.filterClear}</button>`;
  syncPop(c);
}

/** The popover's boxes follow the filters (changed from the chips or "Clear all"); built once, the focus stays. */
function syncPop(c: Ctx): void {
  const el = pop(c);
  if (!el) return;
  for (const inp of el.querySelectorAll<HTMLInputElement>('input[data-fk]')) {
    const v = JSON.parse(inp.dataset.fv!) as string | number;
    inp.checked = (c.S.colFilters[inp.dataset.fk!] ?? []).some((x) => String(x) === String(v));
  }
  const clear = el.querySelector<HTMLButtonElement>('[data-fclear]');
  if (clear) clear.disabled = !hasFilters(c.S.colFilters);
}

function fillPop(c: Ctx): void {
  const el = pop(c)!;
  const cols = filterKeys(c.P)
    .map((k, i) => {
      const vals = valuesOf(c.P, k, c.idx);
      if (!vals.length) return '';
      const kept = c.S.colFilters[k] ?? [];
      return (
        `<fieldset class="fp-col"><legend id="fpl${i}">${esc(colTitle(c, k as ColKey))}</legend>` +
        vals
          .map(
            ({ value, count }) =>
              `<label><input type="checkbox" data-fk="${esc(k)}" data-fv="${esc(JSON.stringify(value))}"${kept.some((x) => String(x) === String(value)) ? ' checked' : ''}><span class="fv${value === '' ? ' empty' : ''}">${esc(valText(c, value, k))}</span><span class="cnt">${count}</span></label>`,
          )
          .join('') +
        '</fieldset>'
      );
    })
    .join('');
  el.innerHTML =
    (cols || `<p class="hint">${c.t.filterNone}</p>`) +
    `<div class="fp-foot"><button type="button" class="btn" data-fclear title="${c.t.filterClearTitle}"${hasFilters(c.S.colFilters) ? '' : ' disabled'}>${c.t.filterClear}</button></div>`;
}

export const filterOpen = (c: Ctx): boolean => !!pop(c);

export function closeFilter(c: Ctx, focusButton = false): void {
  const el = pop(c);
  if (!el) return;
  const inside = el.contains(c.root.activeElement);
  el.id = ''; // closing: its focusout is not a second close
  // the focus first (removing the focused element would drop it on the page)
  if (focusButton || inside) button(c)?.focus();
  el.remove();
  button(c)?.setAttribute('aria-expanded', 'false');
}

export function openFilter(c: Ctx): void {
  const b = button(c);
  if (!b || pop(c)) return;
  c.hooks.closePopups?.();
  const el = document.createElement('div');
  el.className = 'fpop';
  el.id = 'filterPop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', c.t.bFilter);
  el.tabIndex = -1; // a press on its text keeps the focus inside
  c.host.appendChild(el);
  fillPop(c);
  const r = b.getBoundingClientRect();
  placeAt(c, el, r.right - el.offsetWidth, r.bottom + 4);
  b.setAttribute('aria-expanded', 'true');
  el.querySelector<HTMLElement>('input, button:not([disabled])')?.focus();
  el.addEventListener('change', (e) => {
    const inp = e.target as HTMLInputElement,
      k = inp.dataset.fk;
    if (!k) return;
    const v = JSON.parse(inp.dataset.fv!) as string | number;
    const cur = (c.S.colFilters[k] ?? []).filter((x) => String(x) !== String(v));
    setFilters(c, { ...c.S.colFilters, [k]: inp.checked ? [...cur, v] : cur });
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeFilter(c, true);
    }
    // the plan's shortcuts stay out of the popover
    if (e.key !== 'Tab' && !e.ctrlKey && !e.metaKey) e.stopPropagation();
  });
  // the focus leaving it (a press elsewhere, Tab out) closes it; its button toggles it
  el.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (!to || (!el.contains(to) && to !== b)) closeFilter(c);
  });
}

export function installFilter(c: Ctx): void {
  const b = button(c);
  c.hooks.afterRender = () => drawFilterBar(c);
  b?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (pop(c)) closeFilter(c);
    else openFilter(c);
  });
  // chips and "clear all", in the bar and in the popover
  c.host.addEventListener('click', (e) => {
    const t = e.target as Element;
    const del = t.closest<HTMLElement>('[data-fdel]');
    if (del) {
      setFilters(
        c,
        Object.fromEntries(Object.entries(c.S.colFilters).filter(([k]) => k !== del.dataset.fdel)),
      );
      // the chip is gone: the focus goes to the next one, else the Filters button
      const next = c.host.querySelector<HTMLElement>(
        '#filterBar:not([hidden]) :is([data-fdel], [data-fclear])',
      );
      (next ?? b)?.focus();
      return;
    }
    if (t.closest('[data-fclear]')) {
      setFilters(c, {});
      if (!pop(c)) b?.focus();
    }
  });
}
