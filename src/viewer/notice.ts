/**
 * The newer-revision notice: a plan saved with a higher `minor` than this build knows opens
 * (format 4 never refuses one), and a line under the bars says so. It is a status region:
 * assistive technology reads it when it appears, the focus stays where it is, and its
 * dismiss button is in the Tab order. Shown again for each plan opened.
 */
import { FORMAT_MINOR } from '../core/format';
import type { Ctx } from './context';
import { applyStrings } from './shell';

const CLOSE =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const box = (c: Ctx) => c.host.querySelector<HTMLElement>('#notice');

/** After a plan is loaded: the notice when it comes from a newer minor revision, else none. */
export function showNotice(c: Ctx): void {
  const el = box(c);
  if (!el) return;
  const newer = (c.P.minor ?? 0) > FORMAT_MINOR;
  // the status region stays in the page: its text is what is announced
  el.innerHTML = newer
    ? `<span class="notice-i" aria-hidden="true">i</span><span class="notice-t" data-i18n="newerMinor"></span><button type="button" class="xbtn" id="noticeClose" data-i18n-title="noticeDismiss" data-i18n-aria="noticeDismiss">${CLOSE}</button>`
    : '';
  if (newer) applyStrings(c.t, el);
}

export function installNotice(c: Ctx): void {
  box(c)?.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('#noticeClose')) return;
    box(c)!.innerHTML = '';
    // the button is gone: the focus goes to the chart rather than to the page
    if (c.els.sc.tabIndex >= 0) c.els.sc.focus({ preventScroll: true });
  });
}
