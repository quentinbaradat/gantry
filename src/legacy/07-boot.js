/* ============================================================
   7. BOOT : icons, toolbar wiring, restore last session
   ============================================================ */
const ICONS = {
  new: 'M6 3h8l4 4v14H6zM14 3v4h4', open: 'M3 19V6h6l2 2h10v3M3 19l3-8h16l-3 8z', save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  saveas: 'M5 3h11l3 3v6M8 3v5h7V3M5 3v18h7M15 21l1-3 5-5 2 2-5 5z', export: 'M12 15V3M7 8l5-5 5 5M4 15v6h16v-6', undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1', redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0-5 5v1',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5', flag: 'M6 21V4M6 4h11l-2 4 2 4H6', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.01',
  plus: 'M12 5v14M5 12h14', folder: 'M3 19V6h6l2 2h10v11zM12 11v5M9.5 13.5h5', diamond: 'M12 4l8 8-8 8-8-8z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  outdent: 'M4 5h16M12 12h8M12 19h8M4 19h2M8 9l-4 3 4 3', indent: 'M4 5h16M12 12h8M12 19h8M4 19h2M4 9l4 3-4 3', details: 'M4 5h16v14H4zM15 5v14M7 9h5M7 13h5',
  collapse: 'M8 9l4-4 4 4M8 15l4 4 4-4', expand: 'M8 5l4 4 4-4M8 19l4-4 4 4', push: 'M3 7h7v4H3zM14 15h7v4h-7zM10 9h2a2 2 0 0 1 2 2v6l-2-2M14 17l2-2', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', today: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M12 13v5',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9.01V9', table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14', sheet: 'M4 4h16v16H4zM4 9h16M9 9v11M12 13h5M12 16.5h3', print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z', back: 'M15 6l-6 6 6 6', pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6',
};
function applyIcons(root) {
  for (const el of root.querySelectorAll('[data-ic]')) {
    if (el.dataset.done) continue; el.dataset.done = '1';
    el.insertAdjacentHTML('afterbegin', `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[el.dataset.ic]}"/></svg>`);
  }
}
function onResize() { if (!P) return; if (S.editing) commitEdit(); renderAll(); }
function setTheme(dark) { S.dark = dark; host.dataset.theme = dark ? 'dark' : 'light'; }
function bindToolbar() {
  const on = (id, fn) => $('#' + id).addEventListener('click', fn);
  on('bNew', newProject); on('bOpen', openProject); on('bSave', () => saveProject(false)); on('bSaveAs', () => saveProject(true));
  on('bExport', e => { if ($('.menu')) closeMenus(); else openExportMenu(e.currentTarget); });
  on('bUndo', undo); on('bRedo', redo); on('bMarkers', () => { if (S.panel.mode === 'markers' || S.panel.mode === 'marker') closePanel(); else openPanel('markers'); });
  on('bTheme', () => { setTheme(!S.dark); renderAll(); scheduleAutosave(); }); on('bHelp', showHelp);
  on('bAddTask', () => addItem('task')); on('bAddGroup', () => addItem('group')); on('bAddMs', () => addItem('milestone'));
  on('bDup', duplicateSelection); on('bDel', deleteSelection); on('bIndent', indentSelection); on('bOutdent', outdentSelection);
  on('bDetails', () => { if (S.sel.size) openPanel('task', [...S.sel][0]); });
  on('bPin', () => togglePin(S.sel));
  on('bCollapse', () => setAllCollapsed(true)); on('bExpand', () => setAllCollapsed(false));
  on('bPush', () => mutate(() => { P.settings.autoPush = !P.settings.autoPush; }));
  on('bFit', fitProject); on('bToday', goToday);
  on('projName', () => openPanel('project')); on('panelClose', closePanel);
  $('#zoomSeg').addEventListener('click', e => { const z = e.target.dataset.z; if (z) setZoom(ZOOMS[z]); });
  $('#search').addEventListener('input', e => { S.filter = e.target.value; renderAll(); });
  $('#search').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; S.filter = ''; renderAll(); e.target.blur(); e.stopPropagation(); } });
}
function boot() {
  applyIcons(document);
  bindToolbar();
  S.gw = clamp(Math.round((host.clientWidth || innerWidth) * .42), 200, 640);
  let saved = null;
  try { const raw = !LS_KEY ? null : localStorage.getItem(LS_KEY) ?? (LS_KEY_V1 && localStorage.getItem(LS_KEY_V1)); if (raw) saved = JSON.parse(raw); } catch { saved = null; }
  if (opts.project != null) saved = { doc: opts.project, dirty: false, ui: {} };
  let doc = null;
  if (saved && saved.doc) { try { doc = deserialize(saved.doc); } catch { doc = null; } }
  if (doc) {
    const ui = saved.ui || {};
    if (Number.isFinite(ui.ppd)) S.ppd = clamp(ui.ppd, .5, 90);
    if (Number.isFinite(ui.gw)) S.gw = clamp(ui.gw, 180, Math.max(260, sc.clientWidth - 160));
    if (ui.colW) for (const k of COL_KEYS) if (Number.isFinite(ui.colW[k])) S.colW[k] = clamp(ui.colW[k], COL_MIN[k], 2400);
    setTheme(!!ui.dark);
    P = doc; S.fileName = saved.fileName || null; reindex(); recompute();
    S.savedCanon = saved.dirty ? null : canon();
    if (Number.isFinite(ui.vs) && Number.isFinite(ui.ve)) { V.start = ui.vs; V.end = ui.ve; }
    renderAll();
    if (Number.isFinite(ui.sl)) sc.scrollLeft = ui.sl; if (Number.isFinite(ui.st)) sc.scrollTop = ui.st;
    onScroll();
  } else {
    P = sampleProject(); reindex(); recompute(); S.savedCanon = canon();
    renderAll(); scrollToProject(); flushAutosave();
  }
  resizeObs = new ResizeObserver(() => onResize()); resizeObs.observe(sc);
}
