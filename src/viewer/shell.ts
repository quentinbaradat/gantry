/**
 * The instance markup: the plan area (grid, header, chart, pinned band, side panel,
 * status bar) is common; the bars above it and the overlays come from the assembly
 * (the viewer's, or the editor's chrome in src/editor/chrome.ts).
 */
export interface Chrome {
  /** Bars above the plan. */
  bars: string;
  /** Extra layers of the grid body (drop indicators). */
  gridExtras: string;
  /** Content of the empty-plan message. */
  empty: string;
  /** Elements after #app: tooltip, toasts, and the assembly's own overlays. */
  overlays: string;
  /** Status bar hint. */
  hint: string;
}

const RS = 'title="Glisser pour redimensionner, double-cliquer pour ajuster"';

export function shellHTML(ch: Chrome): string {
  return `<div id="app">
${ch.bars}
  <main id="main">
    <div id="viewport">
      <div id="scroller">
        <div id="sheet">
          <div id="corner"><div id="cornerInfo"></div><div class="cols"><div>N°<span class="col-rs" data-col="wbs" ${RS}></span></div><div>Tâche<span class="col-rs" data-col="name" ${RS}></span></div><div>Responsable<span class="col-rs" data-col="owner" ${RS}></span></div><div>Début<span class="col-rs" data-col="start" ${RS}></span></div><div>Fin<span class="col-rs" data-col="end" ${RS}></span></div><div class="h-dur">Durée<span class="col-rs" data-col="dur" ${RS}></span></div></div></div>
          <div id="hdrWrap"><svg id="hdr" xmlns="http://www.w3.org/2000/svg"><g id="hBg"></g><g id="hOv"></g><g id="hPills"></g></svg></div>
          <div id="pinGrid"><div id="pinRows"></div></div>
          <div id="pinWrap"><svg id="pinChart" xmlns="http://www.w3.org/2000/svg"><g id="pinBg"></g><g id="pinSel"></g><g id="pinMarkers"></g><g id="pinBars"></g><g id="pinOv"></g></svg></div>
          <div id="gridBody"><div id="gridRows"></div>${ch.gridExtras}</div>
          <div id="chartWrap">
            <svg id="chart" xmlns="http://www.w3.org/2000/svg">
              <g id="lyBg"></g><g id="lySel"></g><rect id="rowHover" x="0" width="0" height="34" fill="var(--hover)" style="pointer-events:none;display:none"></rect>
              <g id="lyMarkers"></g><g id="lyDeps"></g><g id="lyBars"></g><g id="lyOver"></g>
            </svg>
          </div>
        </div>
      </div>
      <div id="split" title="Redimensionner"></div>
      <div id="empty">${ch.empty}</div>
    </div>
    <aside id="panel"><div id="panelHead"><span id="panelTitle"></span><button class="xbtn" id="panelClose" title="Fermer" aria-label="Fermer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div id="panelBody"></div></aside>
  </main>
  <footer id="status"><span id="stCount"></span><span id="stHint"></span></footer>
</div>
${ch.overlays}`;
}

/** The read-only viewer's bar and overlays. */
export const VIEWER_CHROME: Chrome = {
  bars: `  <header id="topbar" class="bar-top">
    <div class="brand" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h9M8 12h11M6 18h7"/></svg></div>
    <div id="projName" class="ro"><span id="projNameText"></span></div>
    <div class="spacer"></div>
    <div class="searchwrap"><span data-ic="search"></span><input id="search" type="search" placeholder="Nom ou responsable…" aria-label="Filtrer" autocomplete="off"></div>
    <button class="btn icon" id="bCollapse" data-ic="collapse" title="Tout réduire"></button>
    <button class="btn icon" id="bExpand" data-ic="expand" title="Tout développer"></button>
    <div class="seg" id="zoomSeg" role="group" aria-label="Zoom">
      <button data-z="day">Jour</button><button data-z="week">Semaine</button><button data-z="month">Mois</button><button data-z="quarter">Trimestre</button>
    </div>
    <button class="btn" id="bFit" data-ic="fit" title="Ajuster le projet à l'écran"><span class="tx">Ajuster</span></button>
    <button class="btn" id="bToday" data-ic="today" title="Aller à aujourd'hui"><span class="tx">Aujourd'hui</span></button>
    <button class="btn icon" id="bDetails" data-ic="details" title="Détails de la tâche (Entrée)"></button>
    <button class="btn icon" id="bPng" data-ic="image" title="Image PNG du planning"></button>
    <button class="btn icon" id="bTheme" data-ic="moon" title="Mode clair / sombre"></button>
  </header>`,
  gridExtras: '',
  empty: '<strong>Ce planning est vide</strong>Aucune tâche à afficher.',
  overlays: '<div id="tip"></div><div id="toasts" aria-live="polite"></div>',
  hint: 'Glisser : faire défiler  ·  Ctrl+molette : zoomer  ·  Double-clic sur une barre : détails  ·  P : épingler la ligne',
};
