/** The editor's chrome around the plan: file bar, edit toolbar, drag feedback, dialogs. */
import type { Chrome } from '../viewer/shell';

export const EDITOR_CHROME: Chrome = {
  bars: `  <header id="topbar" class="bar-top">
    <div class="brand" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h9M8 12h11M6 18h7"/></svg></div>
    <button id="projName" title="Propriétés du projet"><span id="projNameText"></span><span id="dirtyDot" title="Modifications non enregistrées">●</span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bNew" data-ic="new" title="Nouveau projet"></button>
    <button class="btn icon" id="bOpen" data-ic="open" title="Ouvrir… (Ctrl+O)"></button>
    <button class="btn" id="bSave" data-ic="save" title="Enregistrer (Ctrl+S)"><span class="tx">Enregistrer</span></button>
    <button class="btn" id="bSaveAs" data-ic="saveas" title="Enregistrer sous… (Ctrl+Maj+S)"><span class="tx">Enregistrer sous</span></button>
    <button class="btn" id="bExport" data-ic="export" title="Exporter ou imprimer"><span class="tx">Exporter</span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bUndo" data-ic="undo" title="Annuler (Ctrl+Z)"></button>
    <button class="btn icon" id="bRedo" data-ic="redo" title="Rétablir (Ctrl+Y)"></button>
    <div class="spacer"></div>
    <div class="searchwrap"><span data-ic="search"></span><input id="search" type="search" placeholder="Nom ou responsable…" aria-label="Filtrer" autocomplete="off"></div>
    <button class="btn" id="bMarkers" data-ic="flag" title="Gérer les repères verticaux"><span class="tx">Repères</span></button>
    <button class="btn icon" id="bTheme" data-ic="moon" title="Mode clair / sombre"></button>
    <button class="btn icon" id="bHelp" data-ic="help" title="Aide et raccourcis (?)"></button>
  </header>
  <div id="toolbar" class="bar-top">
    <button class="btn" id="bAddTask" data-ic="plus" title="Ajouter une tâche (Inser)"><span class="tx">Tâche</span></button>
    <button class="btn" id="bAddGroup" data-ic="folder" title="Ajouter un groupe / une phase"><span class="tx">Groupe</span></button>
    <button class="btn" id="bAddMs" data-ic="diamond" title="Ajouter un jalon"><span class="tx">Jalon</span></button>
    <div class="sep"></div>
    <button class="btn icon" id="bDup" data-ic="copy" title="Dupliquer (Ctrl+D)"></button>
    <button class="btn icon" id="bDel" data-ic="trash" title="Supprimer (Suppr)"></button>
    <button class="btn icon" id="bOutdent" data-ic="outdent" title="Désindenter (Maj+Tab)"></button>
    <button class="btn icon" id="bIndent" data-ic="indent" title="Indenter (Tab)"></button>
    <button class="btn icon" id="bDetails" data-ic="details" title="Détails de la tâche (Entrée)"></button>
    <button class="btn icon" id="bPin" data-ic="pin" title="Épingler / détacher la ligne (P)"></button>
    <div class="sep"></div>
    <button class="btn icon" id="bCollapse" data-ic="collapse" title="Tout réduire"></button>
    <button class="btn icon" id="bExpand" data-ic="expand" title="Tout développer"></button>
    <div class="sep"></div>
    <button class="btn" id="bPush" data-ic="push" title="Décaler automatiquement les successeurs quand un prédécesseur bouge"><span class="tx">Décalage auto</span></button>
    <div class="spacer"></div>
    <div class="seg" id="zoomSeg" role="group" aria-label="Zoom">
      <button data-z="day">Jour</button><button data-z="week">Semaine</button><button data-z="month">Mois</button><button data-z="quarter">Trimestre</button>
    </div>
    <button class="btn" id="bFit" data-ic="fit" title="Ajuster le projet à l'écran"><span class="tx">Ajuster</span></button>
    <button class="btn" id="bToday" data-ic="today" title="Aller à aujourd'hui"><span class="tx">Aujourd'hui</span></button>
  </div>`,
  gridExtras: '<div id="dropRow"></div><div id="dropLine"></div>',
  empty:
    '<strong>Votre planning est vide</strong>Dessinez une barre sur la frise, ou cliquez sur « Ajouter une tâche ».',
  overlays: `<div id="float"></div><div id="tip"></div><div id="dragChip"></div><div id="toasts" aria-live="polite"></div>
<div id="modalBack"><div id="modal" role="dialog" aria-modal="true"><h2 id="modalTitle"></h2><div id="modalBody"></div><div id="modalFoot"></div></div></div>
<div id="dropZone">Déposez le fichier .json pour l'ouvrir</div>
<input id="fileInput" type="file" accept=".json,application/json" hidden>
<div id="printRoot"></div>`,
  hint: 'Glisser sur la frise : créer  ·  Maj+glisser dans le vide : lasso  ·  Alt : aligner sur la semaine  ·  Maj : aimanter aux bords  ·  Ctrl+glisser une barre : réordonner  ·  Échap : annuler',
};
