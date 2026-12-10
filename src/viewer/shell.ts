/**
 * The instance markup: the plan area (grid, header, chart, pinned band, side panel,
 * status bar) is common; the bars above it and the overlays come from the assembly
 * (the viewer's, or the editor's chrome in src/editor/chrome.ts).
 *
 * The markup has no text of its own: elements name their text with data-i18n attributes
 * (keys of the language table), and applyStrings fills them, again on a language change.
 *   data-i18n="key"       text content
 *   data-i18n-html="key"  inner HTML (the table's value is trusted markup)
 *   data-i18n-title, data-i18n-aria, data-i18n-ph   title, aria-label, placeholder
 */
import { type TextKey, type ViewStrings, textOf } from '../i18n';

export interface Chrome {
  /** Bars above the plan. */
  bars: string;
  /** Extra layers of the grid body (drop indicators). */
  gridExtras: string;
  /** Text key of the empty-plan message. */
  empty: TextKey;
  /** Controls under the empty-plan message (the editor's ways to start). */
  emptyActs?: string;
  /** Controls in the task name's column header (the editor's column chooser). */
  nameHead?: string;
  /** Elements after #app: tooltip, toasts, and the assembly's own overlays. */
  overlays: string;
  /** Text key of the status bar hint. */
  hint: TextKey;
}

const RS = 'data-i18n-title="colResize"';

/** The Filters button, beside the search box in both bars (src/viewer/filter.ts). */
export const FILTER_BUTTON =
  '<button class="btn" id="bFilter" aria-haspopup="dialog" aria-expanded="false" aria-pressed="false" data-ic="filter" data-i18n-title="bFilterTitle"><span class="tx" data-i18n="bFilter"></span></button>';

export function shellHTML(ch: Chrome): string {
  return `<div id="app">
${ch.bars}
  <div id="notice" class="notice" role="status"></div>
  <div id="filterBar" role="region" data-i18n-aria="filterBar" hidden></div>
  <div id="main">
    <div id="viewport">
      <div id="itNav" class="sr" role="toolbar" data-i18n-aria="iterations" hidden></div>
      <div id="scroller">
        <div id="sheet" role="table" data-i18n-aria="gridLabel" aria-describedby="cornerInfo">
          <div id="corner" role="rowgroup"><div id="cornerInfo" aria-hidden="true"></div><div class="cols" id="colHead" role="row" aria-rowindex="1"><div class="hc-wbs" role="columnheader"><span data-i18n="colWbs"></span><span class="col-rs" data-col="wbs" ${RS}></span></div><div class="hc-name" role="columnheader"><span data-i18n="colName"></span>${ch.nameHead ?? ''}<span class="col-rs" data-col="name" ${RS}></span></div><div class="hc-owner" role="columnheader"><span data-i18n="colOwner"></span><span class="col-rs" data-col="owner" ${RS}></span></div><div class="hc-start" role="columnheader"><span data-i18n="colStart"></span><span class="col-rs" data-col="start" ${RS}></span></div><div class="hc-end" role="columnheader"><span data-i18n="colEnd"></span><span class="col-rs" data-col="end" ${RS}></span></div><div class="h-dur hc-dur" role="columnheader"><span data-i18n="colDur"></span><span class="col-rs" data-col="dur" ${RS}></span></div></div></div>
          <div id="hdrWrap" aria-hidden="true"><svg id="hdr" xmlns="http://www.w3.org/2000/svg"><g id="hBg"></g><g id="hIt"></g><g id="hOv"></g><g id="hPills"></g></svg></div>
          <div id="pinGrid" aria-hidden="true"><div id="pinRows"></div></div>
          <div id="pinWrap" aria-hidden="true"><svg id="pinChart" xmlns="http://www.w3.org/2000/svg"><g id="pinBg"></g><g id="pinSel"></g><g id="pinMarkers"></g><g id="pinBars"></g><g id="pinOv"></g></svg></div>
          <div id="gridBody" role="rowgroup"><div id="gridRows" role="none"></div>${ch.gridExtras}</div>
          <div id="chartWrap" aria-hidden="true">
            <svg id="chart" xmlns="http://www.w3.org/2000/svg">
              <g id="lyBg"></g><g id="lySel"></g><rect id="rowHover" x="0" width="0" height="34" fill="var(--hover)" style="pointer-events:none;display:none"></rect>
              <g id="lyMarkers"></g><g id="lyDeps"></g><g id="lyBars"></g><g id="lyOver"></g>
            </svg>
          </div>
        </div>
      </div>
      <div id="split" data-i18n-title="split"></div>
      <div id="empty"><div data-i18n-html="${ch.empty}"></div>${ch.emptyActs ?? ''}</div>
    </div>
    <div id="panel" role="region" aria-labelledby="panelTitle"><div id="panelHead"><span id="panelTitle"></span><button class="xbtn" id="panelClose" data-i18n-title="close" data-i18n-aria="close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div id="panelBody"></div></div>
  </div>
  <div id="status"><span id="stCount"></span><span id="stHint"></span></div>
</div>
${ch.overlays}`;
}

/** The read-only viewer's bar and overlays. */
export const VIEWER_CHROME: Chrome = {
  bars: `  <div id="topbar" class="bar-top">
    <div class="brand" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h9M8 12h11M6 18h7"/></svg></div>
    <div id="projName" class="ro"><span id="projNameText"></span></div>
    <div class="spacer"></div>
    <div class="searchwrap"><span data-ic="search"></span><input id="search" type="search" data-i18n-ph="searchPlaceholder" data-i18n-aria="searchLabel" autocomplete="off"></div>
    ${FILTER_BUTTON}
    <button class="btn icon" id="bCollapse" data-ic="collapse" data-i18n-title="bCollapse"></button>
    <button class="btn icon" id="bExpand" data-ic="expand" data-i18n-title="bExpand"></button>
    <div class="seg" id="zoomSeg" role="group" data-i18n-aria="zoom">
      <button data-z="day" data-i18n="zoomDay"></button><button data-z="week" data-i18n="zoomWeek"></button><button data-z="month" data-i18n="zoomMonth"></button><button data-z="quarter" data-i18n="zoomQuarter"></button>
    </div>
    <button class="btn" id="bFit" data-ic="fit" data-i18n-title="bFitTitle"><span class="tx" data-i18n="bFit"></span></button>
    <button class="btn" id="bToday" data-ic="today" data-i18n-title="bTodayTitle"><span class="tx" data-i18n="bToday"></span></button>
    <button class="btn icon" id="bDetails" data-ic="details" data-i18n-title="bDetails"></button>
    <button class="btn icon" id="bPng" data-ic="image" data-i18n-title="bPng"></button>
    <a class="btn icon" id="bJson" data-ic="download" data-i18n-title="bJson" hidden></a>
    <button class="btn icon" id="bTheme" data-ic="moon" data-i18n-title="bTheme"></button>
    <button class="btn icon" id="bFull" data-ic="maximize" data-i18n-title="bFullscreen" hidden></button>
  </div>`,
  gridExtras: '',
  empty: 'emptyViewer',
  overlays: '<div id="tip"></div><div id="toasts" aria-live="polite"></div>',
  hint: 'hintViewer',
};

/** Fills the data-i18n texts and attributes under `root` from the table `t`. */
export function applyStrings(t: ViewStrings, root: ParentNode): void {
  const get = (k: string | undefined) => (k ? textOf(t, k) : '');
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = get(el.dataset.i18n);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-html]'))
    el.innerHTML = get(el.dataset.i18nHtml);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    el.title = get(el.dataset.i18nTitle);
    // an icon-only button is named by its title (screen readers do not all read titles)
    if (el.classList.contains('icon') && !el.dataset.i18nAria) el.setAttribute('aria-label', el.title);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]'))
    el.setAttribute('aria-label', get(el.dataset.i18nAria));
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-ph]'))
    el.placeholder = get(el.dataset.i18nPh);
}
