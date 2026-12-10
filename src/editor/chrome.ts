/** The editor's chrome around the plan: file bar, edit toolbar, drag feedback, dialogs. */
import { type Chrome, FILTER_BUTTON } from '../viewer/shell';
import { COLUMNS_BUTTON } from './columns-pop';
import { EMPTY_ACTS } from './start';

export const EDITOR_CHROME: Chrome = {
  bars: `  <header id="topbar" class="bar-top">
    <div class="brand" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h9M8 12h11M6 18h7"/></svg></div>
    <button id="projName" data-i18n-title="projectProps"><span id="projNameText"></span><span id="dirtyDot" data-i18n-title="unsavedDot">●</span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bNew" data-ic="new" data-i18n-title="bNew"></button>
    <button class="btn icon" id="bOpen" data-ic="open" data-i18n-title="bOpen"></button>
    <button class="btn" id="bSave" data-ic="save" data-i18n-title="bSaveTitle"><span class="tx" data-i18n="bSave"></span></button>
    <button class="btn" id="bSaveAs" data-ic="saveas" data-i18n-title="bSaveAsTitle"><span class="tx" data-i18n="bSaveAs"></span></button>
    <button class="btn" id="bExport" aria-haspopup="menu" aria-expanded="false" data-ic="export" data-i18n-title="bExportTitle"><span class="tx" data-i18n="bExport"></span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bUndo" data-ic="undo" data-i18n-title="bUndo"></button>
    <button class="btn icon" id="bRedo" data-ic="redo" data-i18n-title="bRedo"></button>
    <div class="spacer"></div>
    <div class="searchwrap"><span data-ic="search"></span><input id="search" type="search" data-i18n-ph="searchPlaceholder" data-i18n-aria="searchLabel" autocomplete="off"></div>
    ${FILTER_BUTTON}
    <button class="btn" id="bMarkers" data-ic="flag" data-i18n-title="bMarkersTitle"><span class="tx" data-i18n="bMarkers"></span></button>
    <button class="btn" id="bIter" data-ic="iter" data-i18n-title="bIterTitle"><span class="tx" data-i18n="bIter"></span></button>
    <select id="langSel" class="btn" data-i18n-title="bLang" data-i18n-aria="bLang"></select>
    <button class="btn icon" id="bTheme" data-ic="moon" data-i18n-title="bTheme"></button>
    <button class="btn icon" id="bHelp" data-ic="help" data-i18n-title="bHelp"></button>
  </header>
  <div id="toolbar" class="bar-top" role="region" data-i18n-aria="editToolbar">
    <button class="btn" id="bAddTask" data-ic="plus" data-i18n-title="bAddTaskTitle"><span class="tx" data-i18n="bAddTask"></span></button>
    <button class="btn" id="bAddGroup" data-ic="folder" data-i18n-title="bAddGroupTitle"><span class="tx" data-i18n="bAddGroup"></span></button>
    <button class="btn" id="bAddMs" data-ic="diamond" data-i18n-title="bAddMsTitle"><span class="tx" data-i18n="bAddMs"></span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bDup" data-ic="copy" data-i18n-title="bDup"></button>
    <button class="btn icon" id="bDel" data-ic="trash" data-i18n-title="bDel"></button>
    <button class="btn icon" id="bOutdent" data-ic="outdent" data-i18n-title="bOutdent"></button>
    <button class="btn icon" id="bIndent" data-ic="indent" data-i18n-title="bIndent"></button>
    <button class="btn icon" id="bDetails" data-ic="details" data-i18n-title="bDetails"></button>
    <button class="btn icon" id="bPin" data-ic="pin" data-i18n-title="bPin"></button>
    <div class="sep"></div>
    <button class="btn icon" id="bCollapse" data-ic="collapse" data-i18n-title="bCollapse"></button>
    <button class="btn icon" id="bExpand" data-ic="expand" data-i18n-title="bExpand"></button>
    <div class="sep"></div>
    <button class="btn" id="bPush" data-ic="push" data-i18n-title="bPushTitle"><span class="tx" data-i18n="bPush"></span></button>
    <div class="spacer"></div>
    <div class="seg" id="zoomSeg" role="group" data-i18n-aria="zoom">
      <button data-z="day" data-i18n="zoomDay"></button><button data-z="week" data-i18n="zoomWeek"></button><button data-z="month" data-i18n="zoomMonth"></button><button data-z="quarter" data-i18n="zoomQuarter"></button>
    </div>
    <button class="btn" id="bFit" data-ic="fit" data-i18n-title="bFitTitle"><span class="tx" data-i18n="bFit"></span></button>
    <button class="btn" id="bToday" data-ic="today" data-i18n-title="bTodayTitle"><span class="tx" data-i18n="bToday"></span></button>
  </div>`,
  gridExtras: '<div id="dropRow" aria-hidden="true"></div><div id="dropLine" aria-hidden="true"></div>',
  empty: 'emptyEditor',
  emptyActs: EMPTY_ACTS,
  nameHead: COLUMNS_BUTTON,
  overlays: `<div id="float"></div><div id="tip"></div><div id="dragChip"></div><div id="toasts" aria-live="polite"></div>
<div id="modalBack"><div id="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><h2 id="modalTitle"></h2><div id="modalBody"></div><div id="modalFoot"></div></div></div>
<div id="dropZone" data-i18n="dropFile"></div>
<input id="fileInput" type="file" accept=".json,.xml,application/json,application/xml,text/xml" hidden>
<div id="printRoot"></div>`,
  hint: 'hintEditor',
};
