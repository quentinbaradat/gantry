/**
 * The column chooser: a popover from the "Columns" button in the task name's header, or
 * from a right click on the grid header. Every column but the task name can be hidden;
 * all can be reordered (drag a row, or its up / down buttons). The choice is view state
 * saved with the plan (Project.view.columns): no undo step, no unsaved change, like the
 * column widths. The plan's custom fields are listed with the built-in columns; "Add a
 * column…" opens their manager (src/editor/fields-panel.ts).
 */
import { esc } from '../core/text';
import { scheduleAutosave } from '../io/autosave';
import { colTitle, hasCol } from '../render/columns';
import type { ColKey } from '../render/view';
import { defaultOrder, storeColumns } from '../viewer/columns';
import { renderAll } from '../viewer/draw';
import { applyIcons } from '../viewer/ui';
import type { EditorCtx } from './context';
import { openFieldsPanel } from './fields-panel';
import { closeMenus, placePop, trackOpener } from './popups';

/** The button in the task name's header (src/viewer/shell.ts, Chrome.nameHead). */
export const COLUMNS_BUTTON =
  '<button class="colsb" id="bColumns" type="button" aria-haspopup="dialog" aria-expanded="false" data-ic="columns" data-i18n-title="columnsTitle" data-i18n-aria="bColumns"></button>';

/** Applies a column order and hidden set: grid, saved view, autosave. */
export function setColumns(c: EditorCtx, order: ColKey[], hidden: Set<ColKey>): void {
  hidden.delete('name');
  c.S.colOrder = order;
  c.S.hiddenCols = hidden;
  storeColumns(c);
  c.hooks.beforeRedraw?.();
  renderAll(c);
  scheduleAutosave(c);
}

const pop = (c: EditorCtx) => c.host.querySelector<HTMLElement>('#colPop');

/** The columns listed: the plan's (not the effort column when the plan does not follow effort). */
const listed = (c: EditorCtx) => c.S.colOrder.filter((k) => hasCol(c.P, k));

/** A new order of the listed columns, the others kept at their place in the full order. */
function withListed(c: EditorCtx, order: ColKey[]): ColKey[] {
  const out = [...order];
  c.S.colOrder.forEach((k, i) => {
    if (!out.includes(k)) out.splice(Math.min(i, out.length), 0, k);
  });
  return out;
}

function listHTML(c: EditorCtx): string {
  const { S, t } = c,
    keys = listed(c),
    n = keys.length;
  return keys
    .map((k, i) => {
      const name = esc(colTitle(c, k)),
        always = k === 'name';
      return (
        `<li class="cc-row" data-k="${esc(k)}"><span class="cc-grip" aria-hidden="true"></span>` +
        `<label><input type="checkbox" data-k="${esc(k)}"${S.hiddenCols.has(k) ? '' : ' checked'}${always ? ` disabled title="${t.columnAlways}"` : ''}> ${name}${always ? ` <small>(${t.columnAlways})</small>` : ''}</label>` +
        `<button type="button" class="cc-mv" data-mv="-1" data-ic="up" title="${t.columnUp(name)}" aria-label="${t.columnUp(name)}"${i === 0 ? ' disabled' : ''}></button>` +
        `<button type="button" class="cc-mv" data-mv="1" data-ic="down" title="${t.columnDown(name)}" aria-label="${t.columnDown(name)}"${i === n - 1 ? ' disabled' : ''}></button></li>`
      );
    })
    .join('');
}

function fill(c: EditorCtx, el: HTMLElement): void {
  const ul = el.querySelector<HTMLElement>('.cc-list')!;
  ul.innerHTML = listHTML(c);
  applyIcons(c, ul);
}

export const columnChooserOpen = (c: EditorCtx): boolean => !!pop(c);

/** Opens the chooser below `anchor`, or at a point (client coordinates) for a right click. */
export function openColumnChooser(c: EditorCtx, anchor: HTMLElement, at?: { x: number; y: number }): void {
  closeMenus(c);
  const { t } = c;
  const el = document.createElement('div');
  el.className = 'pop colpop';
  el.id = 'colPop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t.columnsTitle);
  el.innerHTML = `<div class="cc-title" aria-hidden="true">${t.columnsTitle}</div><ul class="cc-list"></ul><p class="hint">${t.columnsHint}</p><div class="cc-foot"><button type="button" class="btn outline" data-addcol data-ic="plus">${t.addColumn}</button><button type="button" class="btn outline" data-reset title="${t.columnsResetTitle}">${t.columnsReset}</button></div>`;
  applyIcons(c, el);
  fill(c, el);
  const button = c.host.querySelector<HTMLElement>('#bColumns');
  el.addEventListener('change', (e) => {
    const k = (e.target as HTMLInputElement).dataset.k as ColKey | undefined;
    if (!k) return;
    const hidden = new Set(c.S.hiddenCols);
    if ((e.target as HTMLInputElement).checked) hidden.delete(k);
    else hidden.add(k);
    setColumns(c, [...c.S.colOrder], hidden);
  });
  el.addEventListener('click', (e) => {
    const tg = e.target as Element;
    if (tg.closest('[data-reset]')) {
      setColumns(c, defaultOrder(c.P), new Set());
      fill(c, el);
      return;
    }
    if (tg.closest('[data-addcol]')) {
      closeMenus(c);
      openFieldsPanel(c, true);
      return;
    }
    const b = tg.closest<HTMLButtonElement>('[data-mv]');
    if (!b) return;
    const k = b.closest<HTMLElement>('.cc-row')!.dataset.k as ColKey,
      d = +b.dataset.mv!;
    move(c, el, k, d);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenus(c);
      return;
    }
    // Alt+arrow on a row's control moves it, as its buttons do
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const k = (e.target as Element).closest<HTMLElement>('.cc-row')?.dataset.k as ColKey | undefined;
      if (k) {
        e.preventDefault();
        move(c, el, k, e.key === 'ArrowUp' ? -1 : 1, true);
      }
    }
    // the editor's shortcuts (Delete, arrows on the selection…) stay out of the chooser
    if (e.key !== 'Tab' && !e.ctrlKey && !e.metaKey) e.stopPropagation();
  });
  installRowDrag(c, el);
  if (at) placePop(c, el, at.x, at.y);
  else {
    const r = anchor.getBoundingClientRect();
    placePop(c, el, r.left, r.bottom + 4);
  }
  trackOpener(el, button ?? anchor);
  button?.setAttribute('aria-expanded', 'true');
  el.querySelector<HTMLElement>('input:not([disabled])')?.focus();
}

/** Moves column k by d places; the focus stays on the control that moved it. */
function move(c: EditorCtx, el: HTMLElement, k: ColKey, d: number, keepCheckbox = false): void {
  const order = listed(c),
    i = order.indexOf(k),
    j = i + d;
  if (j < 0 || j >= order.length) return;
  order.splice(i, 1);
  order.splice(j, 0, k);
  setColumns(c, withListed(c, order), new Set(c.S.hiddenCols));
  fill(c, el);
  const row = el.querySelector<HTMLElement>(`.cc-row[data-k="${esc(k)}"]`)!;
  const same = row.querySelector<HTMLButtonElement>(keepCheckbox ? 'input' : `[data-mv="${d}"]`)!;
  (same.disabled ? row.querySelector<HTMLElement>(`[data-mv="${-d}"]`)! : same).focus();
}

/** Dragging a row (anywhere but its controls) reorders the columns. */
function installRowDrag(c: EditorCtx, el: HTMLElement): void {
  el.addEventListener('pointerdown', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('.cc-row');
    if (!row || e.button !== 0 || (e.target as Element).closest('input,button,label')) return;
    e.preventDefault();
    const ul = row.parentElement!;
    row.classList.add('dragging');
    // listened to on the window: moving the row in the list would end a pointer capture
    const onMove = (ev: PointerEvent) => {
      const rows = [...ul.children] as HTMLElement[];
      const over = rows.find((r) => {
        const b = r.getBoundingClientRect();
        return r !== row && ev.clientY >= b.top && ev.clientY < b.bottom;
      });
      if (!over) return;
      const b = over.getBoundingClientRect();
      ul.insertBefore(row, ev.clientY < b.top + b.height / 2 ? over : over.nextSibling);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      row.classList.remove('dragging');
      const order = [...ul.children].map((r) => (r as HTMLElement).dataset.k as ColKey);
      if (order.some((k, i) => k !== listed(c)[i]))
        setColumns(c, withListed(c, order), new Set(c.S.hiddenCols));
      fill(c, el);
      // the list was drawn again: the focus goes to the moved row, so it stays in the chooser
      el.querySelector<HTMLElement>(
        `.cc-row[data-k="${CSS.escape(row.dataset.k ?? '')}"] :is(input, button):not([disabled])`,
      )?.focus();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

export function installColumnChooser(c: EditorCtx): void {
  const button = c.host.querySelector<HTMLElement>('#bColumns')!;
  button.addEventListener('click', (e) => {
    e.stopPropagation(); // not a header press (sorting, resizing)
    if (columnChooserOpen(c)) closeMenus(c);
    else openColumnChooser(c, button);
  });
  // the button sits in a column header: a press on it is not a column drag
  button.addEventListener('pointerdown', (e) => e.stopPropagation());
  c.els.colHead.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openColumnChooser(c, button, { x: e.clientX, y: e.clientY });
  });
}
