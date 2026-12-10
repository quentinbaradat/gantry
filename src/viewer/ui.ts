/** Small UI services shared by the viewer and the editor: toasts, icons, overlay placement, downloads. */
import type { Project } from '../core/model';
import { clamp } from '../core/text';
import type { ViewStrings } from '../i18n';
import type { Ctx } from './context';

export function toast(c: Ctx, msg: string, err = false): void {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  c.els.toasts.appendChild(el);
  c.life.setTimeout(() => el.remove(), err ? 4800 : 2600);
}

/** Icon paths (24x24 viewBox) by `data-ic` name. */
export const ICONS: Record<string, string> = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  details: 'M4 5h16v14H4zM15 5v14M7 9h5M7 13h5',
  collapse: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  expand: 'M8 5l4 4 4-4M8 19l4-4 4 4',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  today: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M12 13v5',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9.01V9',
  pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6',
  maximize: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  minimize: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  filter: 'M4 5h16l-6 7v6l-4 2v-8z',
};

/** Inserts the icon of each [data-ic] element under root (once), from the instance's icon set. */
export function applyIcons(c: Ctx, root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-ic]')) {
    if (el.dataset.done) continue;
    el.dataset.done = '1';
    el.insertAdjacentHTML(
      'afterbegin',
      `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${c.icons[el.dataset.ic!] ?? ''}"/></svg>`,
    );
  }
}

/**
 * Overlays (tooltip, drag label, menus) are positioned inside the instance element, not
 * in the viewport: a transformed or `contain`ed ancestor would otherwise shift them.
 * Converts client coordinates to the instance's, and gives the instance's size.
 */
export function hostBox(c: Ctx): { left: number; top: number; w: number; h: number } {
  const r = c.host.getBoundingClientRect();
  return { left: r.left, top: r.top, w: c.host.clientWidth, h: c.host.clientHeight };
}

/** Places el (position:absolute in the instance) at client x, y, kept inside the instance. */
export function placeAt(c: Ctx, el: HTMLElement, x: number, y: number): void {
  const b = hostBox(c),
    w = el.offsetWidth,
    h = el.offsetHeight;
  el.style.left = clamp(x - b.left, 8, b.w - w - 8) + 'px';
  el.style.top = clamp(y - b.top, 8, b.h - h - 8) + 'px';
}

export const activeEl = (c: Ctx): Element | null => c.root.activeElement;

/** Commits whatever text field has focus before a pointer gesture re-renders things. */
export function flushFocus(c: Ctx): void {
  const a = activeEl(c);
  if (a instanceof HTMLElement && a.matches('input,textarea,select') && a.id !== 'search') a.blur();
}

/**
 * The project name as shown and used (titles, region names, messages, file names): a plan
 * without a name (stored "") is "Untitled" in the UI language.
 */
export const planName = (c: { P: Project; t: ViewStrings }): string => c.P.name || c.t.untitled;

/** The project name as a file name. */
export const fileBaseName = (c: { P: Project; t: ViewStrings }): string =>
  planName(c)
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .trim() || c.t.fileBase;

export function download(c: Ctx, blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  c.life.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
