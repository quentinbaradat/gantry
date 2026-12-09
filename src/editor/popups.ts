/** Modal dialog, help, menus and popovers (link, colour, export). All live inside the instance element. */
import { PALETTE } from '../core/colors';
import { getTask } from '../core/project-index';
import type { ModalButton } from '../io/context';
import { exportCSV } from '../io/csv';
import { exportXLSX } from '../io/xlsx';
import { exportPNG } from '../viewer/export-png';
import { applyIcons, placeAt } from '../viewer/ui';
import type { EditorCtx } from './context';
import { deleteSelection, setField } from './model';

const q = <E extends HTMLElement = HTMLElement>(c: EditorCtx, id: string) =>
  c.host.querySelector<E>('#' + id)!;

/** A modal dialog; resolves with the value of the button clicked, null on Escape. bodyHTML must be escaped. */
export function showModal(c: EditorCtx, title: string, bodyHTML: string, buttons: ModalButton[]) {
  q(c, 'modalTitle').textContent = title;
  q(c, 'modalBody').innerHTML = bodyHTML;
  const foot = q(c, 'modalFoot');
  foot.innerHTML = '';
  return new Promise<string | number | null>((res) => {
    c.modalResolve = res;
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || 'outline');
      el.textContent = b.label;
      el.onclick = () => closeModal(c, b.value);
      foot.appendChild(el);
    }
    // the focus goes back where it was when the dialog closes
    const was = c.root.activeElement;
    returnFocus.set(c, was instanceof HTMLElement ? was : null);
    q(c, 'modalBack').style.display = 'flex';
    (foot.lastChild as HTMLElement | null)?.focus();
  });
}

const returnFocus = new WeakMap<EditorCtx, HTMLElement | null>();

/** Tab and Shift+Tab while the dialog is open: the focus cycles through its controls (aria-modal). */
export function trapTab(c: EditorCtx, e: KeyboardEvent): void {
  const items = [
    ...q(c, 'modal').querySelectorAll<HTMLElement>(
      'button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
    ),
  ].filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null);
  e.preventDefault();
  if (!items.length) return;
  const i = items.indexOf(c.root.activeElement as HTMLElement);
  const next = i < 0 ? 0 : (i + (e.shiftKey ? items.length - 1 : 1)) % items.length;
  items[next]!.focus();
}

export function closeModal(c: EditorCtx, v: string | number | null = null): void {
  q(c, 'modalBack').style.display = 'none';
  const back = returnFocus.get(c);
  returnFocus.delete(c);
  if (back?.isConnected) back.focus();
  const r = c.modalResolve;
  c.modalResolve = null;
  r?.(v);
}

export const modalOpen = (c: EditorCtx): boolean => q(c, 'modalBack').style.display === 'flex';

export function showHelp(c: EditorCtx): void {
  const row = (k: string, d: string) => `<div>${k}</div><div>${d}</div>`,
    K = (s: string) =>
      s
        .split('+')
        .map((x) => `<kbd>${x}</kbd>`)
        .join(' ');
  void showModal(
    c,
    c.t.helpTitle,
    `<div class="keys">
${c.t.helpRows
  .map(
    ([k, d]) =>
      '  ' +
      row(
        k.replace(/\{([^}]+)\}/g, (_m, x: string) => K(x)),
        d,
      ),
  )
  .join('\n')}
  </div>`,
    [{ label: c.t.close, value: 1, cls: 'primary' }],
  );
}

export function closeMenus(c: EditorCtx): void {
  for (const m of c.host.querySelectorAll('.menu,.pop:not(#linkPop)')) m.remove();
}
export function closeLinkPop(c: EditorCtx): void {
  c.host.querySelector('#linkPop')?.remove();
}

function placePop(c: EditorCtx, el: HTMLElement, x: number, y: number): void {
  c.host.appendChild(el);
  placeAt(c, el, x, y);
}

export function openLinkPop(c: EditorCtx, id: string, x: number, y: number): void {
  closeLinkPop(c);
  const el = document.createElement('div');
  el.className = 'pop';
  el.id = 'linkPop';
  el.innerHTML = `<button class="btn danger" data-ic="trash">${c.t.deleteLink}</button>`;
  applyIcons(c, el);
  (el.firstChild as HTMLElement).onclick = () => {
    c.S.selDep = id;
    deleteSelection(c);
  };
  placePop(c, el, x + 8, y + 8);
}

export function swatchesHTML(c: EditorCtx, cur: string | null | undefined, allowAuto: boolean): string {
  return `<div class="swatches">${allowAuto ? `<button class="sw auto${cur ? '' : ' on'}" data-c="" title="${c.t.autoColor}">A</button>` : ''}${PALETTE.map((col) => `<button class="sw${(cur || '').toLowerCase() === col.toLowerCase() ? ' on' : ''}" data-c="${col}" style="background:${col}" title="${col}"></button>`).join('')}</div>`;
}

export function openColorPop(c: EditorCtx, id: string, anchor: Element): void {
  closeMenus(c);
  const t = getTask(c.idx, id);
  if (!t) return;
  const r = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'pop';
  el.innerHTML = swatchesHTML(c, t.color, t.parent != null);
  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-c]');
    if (b) {
      closeMenus(c);
      setField(c, id, 'color', b.dataset.c!);
    }
  });
  placePop(c, el, r.left, r.bottom + 4);
}

export function openExportMenu(c: EditorCtx, anchor: Element): void {
  closeMenus(c);
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = `<button data-a="png" data-ic="image">${c.t.exportPng}</button><button data-a="xlsx" data-ic="sheet">${c.t.exportXlsx}</button><button data-a="csv" data-ic="table">${c.t.exportCsv}</button><button data-a="print" data-ic="print">${c.t.print}</button>`;
  applyIcons(c, m);
  m.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-a]')?.dataset.a;
    closeMenus(c);
    if (a === 'png') void exportPNG(c);
    if (a === 'xlsx') void exportXLSX(c);
    if (a === 'csv') exportCSV(c);
    if (a === 'print') window.print();
  });
  const r = anchor.getBoundingClientRect();
  placePop(c, m, r.left, r.bottom + 4);
}

/** A press outside the menus and popovers closes them. */
export function installPopupDismiss(c: EditorCtx): void {
  c.life.listen(
    document,
    'pointerdown',
    (e) => {
      const tg = e.composedPath()[0] as Element;
      if (!tg.closest?.('.menu,.pop,#bExport')) {
        closeMenus(c);
        closeLinkPop(c);
      }
    },
    true,
  );
}
