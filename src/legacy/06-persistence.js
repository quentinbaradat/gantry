/* ============================================================
   6. PERSISTENCE : JSON files, autosave, CSV / XLSX / PNG export
   ============================================================ */
function serialize() {
  return JSON.stringify({
    format: FORMAT, version: SCHEMA_VERSION, name: P.name, start: iso(P.start), description: P.description,
    settings: { workingDays: !!P.settings.workingDays, autoPush: !!P.settings.autoPush, showToday: !!P.settings.showToday },
    tasks: P.tasks.map(t => ({ id: t.id, name: t.name, kind: t.kind, parent: t.parent, owner: t.owner, start: iso(t.start), end: iso(t.end), progress: t.progress, color: t.color, notes: t.notes, collapsed: !!t.collapsed, pinned: !!t.pinned })),
    dependencies: P.deps.map(d => ({ id: d.id, from: d.from, to: d.to })),
    markers: P.markers.map(m => ({ id: m.id, label: m.label, date: iso(m.date), end: iso(m.end), color: m.color, style: m.style })),
  }, null, 2);
}
/** Strict validation: throws an Error with a user-readable French message. */
function deserialize(text) {
  let o;
  try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error("Ce fichier n'est pas un JSON valide."); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error("Ce fichier ne contient pas de projet Gantt.");
  if (typeof o.version !== 'number') throw new Error("Champ « version » manquant : ce fichier n'est pas un projet Gantt.");
  if (o.version > SCHEMA_VERSION) throw new Error(`Ce fichier utilise la version ${o.version} du format, plus récente que celle prise en charge (${SCHEMA_VERSION}).`);
  if (o.version < 1 || !Number.isInteger(o.version)) throw new Error(`Version de format invalide : ${o.version}.`);
  if (!Array.isArray(o.tasks)) throw new Error("La liste « tasks » est manquante.");
  const date = (v, where, nullable) => { if (v == null) { if (nullable) return null; throw new Error(`Date manquante : ${where}.`); } const n = parseIso(v); if (n === undefined) throw new Error(`Date invalide « ${v} » : ${where}.`); return n; };
  const ids = new Set();
  const tasks = o.tasks.map((t, i) => {
    const where = `tâche n° ${i + 1}`;
    if (!t || typeof t !== 'object') throw new Error(`Élément invalide : ${where}.`);
    if (typeof t.id !== 'string' || !t.id) throw new Error(`Identifiant manquant : ${where}.`);
    if (ids.has(t.id)) throw new Error(`Identifiant en double « ${t.id} ».`);
    ids.add(t.id);
    if (typeof t.name !== 'string') throw new Error(`Nom manquant : ${where}.`);
    const kind = t.kind ?? 'task';
    if (!['task', 'group', 'milestone'].includes(kind)) throw new Error(`Type inconnu « ${kind} » : ${where}.`);
    const start = date(t.start, where, true); let end = date(t.end, where, true);
    if ((start == null) !== (end == null)) throw new Error(`Début et fin doivent être renseignés ensemble : ${where}.`);
    if (start != null && end < start) throw new Error(`La fin précède le début : ${where}.`);
    if (kind === 'milestone') end = start;
    const pr = t.progress == null ? 0 : Number(t.progress);
    if (!Number.isFinite(pr)) throw new Error(`Avancement invalide : ${where}.`);
    return { id: t.id, name: t.name, kind, parent: t.parent ?? null, owner: String(t.owner ?? ''), start, end, progress: clamp(Math.round(pr), 0, 100), color: HEX.test(t.color || '') ? t.color : null, notes: String(t.notes ?? ''), collapsed: !!t.collapsed, pinned: !!t.pinned };
  });
  const byId = new Map(tasks.map(t => [t.id, t]));
  for (const t of tasks) {
    if (t.parent != null && !byId.has(t.parent)) throw new Error(`Parent introuvable pour la tâche « ${t.name} ».`);
    if (t.parent != null && byId.get(t.parent).kind === 'milestone') throw new Error(`Un jalon ne peut pas avoir de sous-tâches (« ${t.name} »).`);
    const seen = new Set(); let c = t;
    while (c && c.parent != null) { if (seen.has(c.id)) throw new Error(`Hiérarchie circulaire autour de « ${t.name} ».`); seen.add(c.id); c = byId.get(c.parent); }
  }
  const rawDeps = o.dependencies ?? [];
  if (!Array.isArray(rawDeps)) throw new Error("La liste « dependencies » est invalide.");
  const depIds = new Set();
  const deps = rawDeps.map((d, i) => {
    if (!d || typeof d.from !== 'string' || typeof d.to !== 'string' || !byId.has(d.from) || !byId.has(d.to)) throw new Error(`Dépendance n° ${i + 1} invalide : tâche introuvable.`);
    const id = typeof d.id === 'string' && d.id && !depIds.has(d.id) ? d.id : newId('d'); depIds.add(id);
    return { id, from: d.from, to: d.to };
  });
  const adj = new Map(); deps.forEach(d => { if (!adj.has(d.from)) adj.set(d.from, []); adj.get(d.from).push(d.to); });
  const state = new Map();
  const visit = n => { state.set(n, 1); for (const m of adj.get(n) || []) { if (state.get(m) === 1) throw new Error('Le fichier contient une boucle de dépendances.'); if (!state.get(m)) visit(m); } state.set(n, 2); };
  for (const t of tasks) if (!state.get(t.id)) visit(t.id);
  const rawM = o.markers ?? [];
  if (!Array.isArray(rawM)) throw new Error("La liste « markers » est invalide.");
  const mkIds = new Set();
  const markers = rawM.map((m, i) => {
    const where = `repère n° ${i + 1}`;
    if (!m || typeof m !== 'object') throw new Error(`Élément invalide : ${where}.`);
    const dt = date(m.date, where, false), en = date(m.end, where, true);
    if (en != null && en < dt) throw new Error(`Plage invalide : ${where}.`);
    const id = typeof m.id === 'string' && m.id && !mkIds.has(m.id) ? m.id : newId('mk'); mkIds.add(id);
    return { id, label: String(m.label ?? 'Repère'), date: dt, end: en, color: HEX.test(m.color || '') ? m.color : PALETTE[0], style: ['solid', 'dashed', 'dotted'].includes(m.style) ? m.style : 'solid' };
  });
  const st = o.start != null ? date(o.start, 'début du projet', false) : todayN();
  const s = o.settings || {};
  return { version: SCHEMA_VERSION, name: String(o.name ?? 'Sans titre'), start: st, description: String(o.description ?? ''), settings: { workingDays: !!s.workingDays, autoPush: s.autoPush !== false, showToday: s.showToday !== false }, tasks, deps, markers };
}
const safeName = () => (P.name || 'projet').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'projet';
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const markSaved = () => { S.savedCanon = canon(); setDirtyUI(); flushAutosave(); };
async function saveProject(as) {
  flushFocus();
  const json = serialize(), name = safeName() + '.gantt.json';
  if (window.showSaveFilePicker) {
    try {
      if (as || !S.fileHandle) S.fileHandle = await window.showSaveFilePicker({ suggestedName: S.fileName && !as ? S.fileName : name, types: [{ description: 'Projet Gantt', accept: { 'application/json': ['.json'] } }] });
      const w = await S.fileHandle.createWritable(); await w.write(json); await w.close();
      S.fileName = S.fileHandle.name; markSaved(); toast(`Enregistré : ${S.fileName}`); return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      S.fileHandle = null; toast("Écriture directe impossible : le fichier est téléchargé à la place.", true);
    }
  }
  download(new Blob([json], { type: 'application/json' }), name);
  S.fileName = name; markSaved(); toast(`Téléchargé : ${name}`);
  return true;
}
async function guardDirty() {
  if (!isDirty()) return true;
  const v = await showModal('Modifications non enregistrées', `Le projet <b>${esc(P.name)}</b> contient des modifications qui n'ont pas été enregistrées.`, [{ label: 'Annuler', value: 'cancel' }, { label: 'Ne pas enregistrer', value: 'discard', cls: 'outline danger' }, { label: 'Enregistrer', value: 'save', cls: 'primary' }]);
  if (v === 'save') return await saveProject(false);
  return v === 'discard';
}
function loadDoc(doc, { fileName = null, handle = null } = {}) {
  P = doc; S.undo = []; S.redo = []; S.sel.clear(); S.selDep = null; S.selMarker = null; S.fileHandle = handle; S.fileName = fileName; S.filter = ''; $('#search').value = '';
  V.start = null; V.end = null;
  closeMenus(); if (S.panel.mode && S.panel.mode !== 'markers') closePanel();
  reindex(); recompute();
  S.savedCanon = canon();
  renderAll();
  scrollToProject();
  scheduleAutosave();
}
function scrollToProject() { const e = projectExtent(); sc.scrollLeft = Math.max(0, (e.min - V.start) * S.ppd - 40); sc.scrollTop = 0; onScroll(); }
async function openText(text, opts) {
  let doc;
  try { doc = deserialize(text); } catch (err) { await showModal("Impossible d'ouvrir ce fichier", esc(err.message), [{ label: 'Fermer', value: 1, cls: 'primary' }]); return false; }
  loadDoc(doc, opts); toast(`Projet ouvert : ${doc.name}`);
  return true;
}
async function openProject() {
  if (!(await guardDirty())) return;
  if (window.showOpenFilePicker) {
    try {
      const [h] = await window.showOpenFilePicker({ types: [{ description: 'Projet Gantt', accept: { 'application/json': ['.json'] } }] });
      const f = await h.getFile(); await openText(await f.text(), { fileName: f.name, handle: h });
    } catch (err) { if (!err || err.name !== 'AbortError') $('#fileInput').click(); }
    return;
  }
  $('#fileInput').click();
}
$('#fileInput').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await openText(await f.text(), { fileName: f.name }); });
async function newProject() {
  if (!(await guardDirty())) return;
  loadDoc(blankProject()); openPanel('project');
  const inp = panelBody.querySelector('[data-p="name"]'); inp?.focus(); inp?.select();
}
/* Drag & drop of a .json file */
let dragDepth = 0;
window.addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); dragDepth++; $('#dropZone').style.display = 'flex'; } });
window.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropZone').style.display = 'none'; } });
window.addEventListener('drop', async e => {
  e.preventDefault(); dragDepth = 0; $('#dropZone').style.display = 'none';
  const f = e.dataTransfer.files[0]; if (!f) return;
  if (!(await guardDirty())) return;
  await openText(await f.text(), { fileName: f.name });
});

/* Autosave */
let autosaveTimer = 0;
function scheduleAutosave() { clearTimeout(autosaveTimer); autosaveTimer = setTimeout(flushAutosave, 350); }
function flushAutosave() {
  clearTimeout(autosaveTimer);
  try { localStorage.setItem(LS_KEY, JSON.stringify({ doc: serialize(), dirty: isDirty(), fileName: S.fileName, ui: { ppd: S.ppd, gw: S.gw, colW: S.colW, dark: S.dark, sl: sc.scrollLeft, st: sc.scrollTop, vs: V.start, ve: V.end } })); } catch { /* storage unavailable or full */ }
}
window.addEventListener('pagehide', flushAutosave);
window.addEventListener('beforeunload', e => { flushAutosave(); if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

/* CSV */
function exportCSV() {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [['N°', 'Nom', 'Type', 'Responsable', 'Début', 'Fin', 'Durée (j)', 'Avancement (%)', 'Prédécesseurs', 'Notes'].join(';')];
  const walk = list => list.forEach(t => {
    const preds = (idx.pred.get(t.id) || []).map(d => idx.wbs.get(d.from)).join(', ');
    const type = t.kind === 'group' ? 'Groupe' : t.kind === 'milestone' ? 'Jalon' : isSummary(t) ? 'Récapitulative' : 'Tâche';
    lines.push([idx.wbs.get(t.id), t.name, type, t.owner, fr(t.start), fr(t.end), durationOf(t) ?? '', t.progress, preds, t.notes].map(q).join(';'));
    walk(kidsOf(t.id));
  });
  walk(kidsOf(null));
  download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), safeName() + '.csv');
  toast('CSV exporté');
}
﻿/* XLSX-BEGIN */
/* XLSX : a small OOXML spreadsheet writer (styles, merges, frozen panes, outlines, data bars) in a ZIP container. No dependency. */
const xesc = s => String(s).replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xcol = c => { let s = ''; for (c++; c; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const xargb = c => 'FF' + c.slice(1).toUpperCase();
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = -1; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
async function deflateRaw(u8) {
  if (typeof CompressionStream !== 'function') return null;
  try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
}
/** files: [[path, text]] → Blob (deflate when the browser can, stored otherwise). */
async function zipBlob(files, type) {
  const enc = new TextEncoder(), parts = [], central = [], now = new Date(); let off = 0;
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, text] of files) {
    const raw = enc.encode(text), nm = enc.encode(name), z = await deflateRaw(raw), data = z && z.length < raw.length ? z : raw, crc = crc32(raw);
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0, true); v.setUint16(o + 4, data === raw ? 0 : 8, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, raw.length, true); v.setUint16(o + 22, nm.length, true); };
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); common(h, 4);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, off, true);
    parts.push(h, nm, data); central.push(c, nm); off += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e], { type });
}
function XlsxBook() {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006', X14 = 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main';
  const HEADX = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = [], fmts = [], xfs = [], cache = new Map(), sheets = [], names = [];
  const reg = (arr, xml) => { let i = arr.indexOf(xml); if (i < 0) i = arr.push(xml) - 1; return i; };
  /** o: {b,i,sz,color,fill,fmt,h,v,wrap,indent,bL,bR,bT,bB:[style,color]} → cell style index */
  const style = (o = {}) => {
    const k = JSON.stringify(o); if (cache.has(k)) return cache.get(k);
    const font = reg(fonts, `<font>${o.b ? '<b/>' : ''}${o.i ? '<i/>' : ''}<sz val="${o.sz || 10}"/><color rgb="${xargb(o.color || '#1F2733')}"/><name val="Calibri"/><family val="2"/></font>`);
    const fill = o.fill ? reg(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${xargb(o.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const side = (n, v) => v ? `<${n} style="${v[0]}"><color rgb="${xargb(v[1])}"/></${n}>` : `<${n}/>`;
    const border = reg(borders, `<border>${side('left', o.bL)}${side('right', o.bR)}${side('top', o.bT)}${side('bottom', o.bB)}<diagonal/></border>`);
    const fmt = o.fmt ? 164 + reg(fmts, o.fmt) : 0;
    const al = `<alignment${o.h ? ` horizontal="${o.h}"` : ''} vertical="${o.v || 'center'}"${o.wrap ? ' wrapText="1"' : ''}${o.indent ? ` indent="${o.indent}"` : ''}/>`;
    const i = xfs.push(`<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`) - 1;
    cache.set(k, i); return i;
  };
  style();
  const sheet = (name, opt = {}) => {
    const sh = {
      name, opt, rows: new Map(), cols: [], merges: [], bars: [], filter: null,
      row(r, o) { let R = sh.rows.get(r); if (!R) sh.rows.set(r, R = { cells: [] }); if (o) Object.assign(R, o); return R; },
      set(r, c, v, s) { sh.row(r).cells[c] = { v, s }; return sh; },
      merge(r1, c1, r2, c2) { sh.merges.push(`${xcol(c1)}${r1 + 1}:${xcol(c2)}${r2 + 1}`); return sh; },
      bar(c, r1, r2, color) { if (r2 >= r1) sh.bars.push({ ref: `${xcol(c)}${r1 + 1}:${xcol(c)}${r2 + 1}`, color }); },
    };
    sheets.push(sh); return sh;
  };
  const qn = n => `'${n.replace(/'/g, "''")}'`;
  const sheetXml = (sh, si) => {
    const o = sh.opt; let body = '', maxLvl = 0;
    for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) {
      const R = sh.rows.get(r); let cs = '';
      R.cells.forEach((cell, c) => {
        const at = `r="${xcol(c)}${r + 1}"${cell.s ? ` s="${cell.s}"` : ''}`, v = cell.v;
        cs += typeof v === 'number' && isFinite(v) ? `<c ${at}><v>${v}</v></c>` : v != null && v !== '' ? `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>` : cell.s ? `<c ${at}/>` : '';
      });
      if (R.lvl) maxLvl = Math.max(maxLvl, R.lvl);
      body += `<row r="${r + 1}"${R.ht ? ` ht="${R.ht}" customHeight="1"` : ''}${R.lvl ? ` outlineLevel="${R.lvl}"` : ''}>${cs}</row>`;
    }
    let cols = '';
    for (let a = 0; a < sh.cols.length;) { let b = a; while (b + 1 < sh.cols.length && sh.cols[b + 1] === sh.cols[a]) b++; if (sh.cols[a] != null) cols += `<col min="${a + 1}" max="${b + 1}" width="${sh.cols[a]}" customWidth="1"/>`; a = b + 1; }
    const fz = o.freeze, pane = fz ? `<pane${fz.c ? ` xSplit="${fz.c}"` : ''}${fz.r ? ` ySplit="${fz.r}"` : ''} topLeftCell="${xcol(fz.c || 0)}${(fz.r || 0) + 1}" activePane="${fz.c && fz.r ? 'bottomRight' : fz.r ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
    const gid = k => `{5A1E0000-0000-4000-8000-${String(si * 1000 + k + 1).padStart(12, '0')}}`;
    const cf = sh.bars.map((b, k) => `<conditionalFormatting sqref="${b.ref}"><cfRule type="dataBar" priority="${k + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="${xargb(b.color)}"/></dataBar><extLst><ext xmlns:x14="${X14}" uri="{B025F937-C7B1-47D3-B67F-A62EFF666E3E}"><x14:id>${gid(k)}</x14:id></ext></extLst></cfRule></conditionalFormatting>`).join('');
    const ext = sh.bars.length ? `<extLst><ext xmlns:x14="${X14}" uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}"><x14:conditionalFormattings>${sh.bars.map((b, k) => `<x14:conditionalFormatting xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:cfRule type="dataBar" id="${gid(k)}"><x14:dataBar minLength="0" maxLength="100" gradient="0"><x14:cfvo type="num"><xm:f>0</xm:f></x14:cfvo><x14:cfvo type="num"><xm:f>1</xm:f></x14:cfvo><x14:negativeFillColor rgb="FFFF0000"/><x14:axisColor rgb="FF000000"/></x14:dataBar></x14:cfRule><xm:sqref>${b.ref}</xm:sqref></x14:conditionalFormatting>`).join('')}</x14:conditionalFormattings></ext></extLst>` : '';
    if (sh.filter) names.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${si}" hidden="1">${qn(sh.name)}!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`);
    if (o.titles) names.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${si}">${o.titles.split(',').map(t => qn(sh.name) + '!' + t).join(',')}</definedName>`);
    return `${HEADX}<worksheet xmlns="${NS}"><sheetPr>${o.tab ? `<tabColor rgb="${xargb(o.tab)}"/>` : ''}<outlinePr summaryBelow="0"/><pageSetUpPr fitToPage="1"/></sheetPr>`
      + `<sheetViews><sheetView showGridLines="0"${si ? '' : ' tabSelected="1"'}${o.zoom ? ` zoomScale="${o.zoom}"` : ''} workbookViewId="0">${pane}</sheetView></sheetViews>`
      + `<sheetFormatPr defaultRowHeight="15"${maxLvl ? ` outlineLevelRow="${maxLvl}"` : ''}/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${body}</sheetData>`
      + (sh.filter ? `<autoFilter ref="${sh.filter}"/>` : '') + (sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') + cf
      + `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${o.portrait ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/>${ext}</worksheet>`;
  };
  const files = () => {
    const sx = sheets.map(sheetXml);
    const out = [
      ['[Content_Types].xml', `${HEADX}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${HEADX}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEADX}<workbook xmlns="${NS}" xmlns:r="${NSR}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names.length ? `<definedNames>${names.map(xn => xn.replace(/>([^<]*)</, (m, f) => '>' + xesc(f) + '<')).join('')}</definedNames>` : ''}</workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEADX}<Relationships xmlns="${PKG}/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NSR}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${HEADX}<styleSheet xmlns="${NS}">${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xesc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ];
    sx.forEach((x, i) => out.push([`xl/worksheets/sheet${i + 1}.xml`, x]));
    return out;
  };
  return { style, sheet, files, blob: () => zipBlob(files(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') };
}

/** The workbook: Synthèse, Planning (Gantt drawn with cells), Tâches, Jalons et repères, Dépendances. */
function buildXLSX() {
  const wb = XlsxBook(), today = todayN(), ext = projectExtent();
  const INK = '#1F2733', MUTED = '#6B7686', LINE = '#E3E7ED', HEAD = '#243044', HEAD2 = '#3A4A63', SOFT = '#F3F5F8', ACCENT = '#4F6BC8', WHITE = '#FFFFFF', RED = '#C0392B', GREEN = '#2E7D4F', BAR = '#B5C3EC';
  const DATE = 'dd/mm/yyyy', MO = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], MOS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const st = wb.style, dv = n => n == null ? null : n + 25569 >= 61 ? n + 25569 : fr(n);   // Excel serial (dates before 1900 stay text)
  const list = []; (function walk(l) { l.forEach(t => { list.push(t); walk(kidsOf(t.id)); }); })(kidsOf(null));
  const isMs = t => t.kind === 'milestone', isLeaf = t => !isSummary(t) && !isMs(t);
  const leaves = list.filter(t => isLeaf(t) && t.start != null), miles = list.filter(t => isMs(t) && t.start != null);
  const status = t => t.start == null ? '' : isMs(t) ? (t.progress >= 100 ? 'Atteint' : t.start < today ? 'Passé' : 'À venir') : t.progress >= 100 ? 'Terminé' : t.end < today ? 'En retard' : t.start <= today ? 'En cours' : 'À venir';
  const stColor = { 'Terminé': GREEN, 'Atteint': GREEN, 'En retard': RED, 'En cours': ACCENT, 'À venir': MUTED, 'Passé': MUTED };
  const typeOf = t => t.kind === 'group' ? 'Groupe' : isMs(t) ? 'Jalon' : isSummary(t) ? 'Récapitulative' : 'Tâche';
  const wAvg = ts => { let w = 0, p = 0; for (const t of ts) { const d = t.end - t.start + 1; w += d; p += d * t.progress; } return w ? p / w / 100 : 0; };
  const under = t => { const out = []; (function walk(l) { l.forEach(k => { out.push(k); walk(kidsOf(k.id)); }); })(kidsOf(t.id)); return out; };
  const durLabel = P.settings.workingDays ? 'Durée (j ouvrés)' : 'Durée (j)', days = (s, e) => P.settings.workingDays ? workdays(s, e) : e - s + 1;
  const late = ts => ts.filter(t => status(t) === 'En retard').length;
  const sTitle = st({ b: true, sz: 20, color: HEAD }), sSub = st({ sz: 10, color: MUTED }), sH = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'center' }), sHL = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'left', indent: 1 });
  const sSec = st({ b: true, sz: 12, color: HEAD, bB: ['medium', ACCENT] }), sSecLine = st({ bB: ['medium', ACCENT] });
  const cell = (o = {}) => st(Object.assign({ bB: ['thin', LINE] }, o));
  const title = (sh, sub) => { sh.row(0, { ht: 30 }); sh.set(0, sh.t0 || 0, P.name || 'Projet', sTitle); sh.set(1, sh.t0 || 0, sub, sSub); };
  const stamp = `exporté le ${fr(today)}`;

  /* ---------- Synthèse ---------- */
  const y = wb.sheet('Synthèse', { tab: ACCENT, portrait: true }); y.cols = [1.6, 34, 17, 17, 17, 18, 12, 15]; y.t0 = 1;
  title(y, `Synthèse du projet · ${stamp}`);
  let r = 3;
  if (P.description.trim()) { y.set(r, 1, P.description.trim(), st({ sz: 10, color: INK, wrap: true, v: 'top' })); y.merge(r, 1, r, 7); y.row(r, { ht: Math.min(120, 15 * Math.max(1, Math.ceil(P.description.length / 110) + (P.description.match(/\n/g) || []).length)) }); r += 2; }
  const kpis = [
    ['AVANCEMENT', wAvg(leaves), { fmt: '0%' }], ['DÉBUT', ext.hasTasks ? dv(ext.taskMin) : '—', { fmt: DATE }], ['FIN', ext.hasTasks ? dv(ext.taskMax) : '—', { fmt: DATE }],
    [P.settings.workingDays ? 'DURÉE (J OUVRÉS)' : 'DURÉE (JOURS)', ext.hasTasks ? days(ext.taskMin, ext.taskMax) : '—', {}], ['TÂCHES', leaves.length, {}], ['JALONS', miles.length, {}], ['EN RETARD', late(leaves), late(leaves) ? { color: RED } : {}],
  ];
  kpis.forEach(([lab, val, o], i) => {
    const side = i < kpis.length - 1 ? { bR: ['medium', WHITE] } : {};
    y.set(r, 1 + i, lab, st(Object.assign({ sz: 8, b: true, color: MUTED, fill: SOFT, h: 'left', indent: 1, v: 'bottom' }, side)));
    y.set(r + 1, 1 + i, val, st(Object.assign({ sz: 14, b: true, color: HEAD, fill: SOFT, h: 'left', indent: 1, v: 'top' }, o, side)));
  });
  y.row(r, { ht: 20 }); y.row(r + 1, { ht: 30 }); r += 3;
  const section = (sh, row, c0, c1, label) => { sh.row(row, { ht: 22 }); sh.set(row, c0, label, sSec); for (let c = c0 + 1; c <= c1; c++) sh.set(row, c, null, sSecLine); };
  const header = (sh, row, c0, labels, left = 'L') => { sh.row(row, { ht: 20 }); labels.forEach((l, i) => sh.set(row, c0 + i, l, left[i] === 'L' ? sHL : sH)); };
  section(y, r, 1, 7, 'Phases'); r++;
  header(y, r, 1, ['Phase', 'Début', 'Fin', durLabel, 'Avancement', 'Tâches', 'En retard']); r++;
  let b0 = r;
  for (const t of kidsOf(null)) {
    const sub = isSummary(t) ? under(t).filter(k => isLeaf(k) && k.start != null) : isLeaf(t) && t.start != null ? [t] : [], n = late(sub);
    y.set(r, 0, null, st({ fill: colorOf(t) }));
    y.set(r, 1, t.name, cell({ b: true, h: 'left', indent: 1 })); y.set(r, 2, dv(t.start), cell({ fmt: DATE, h: 'center' })); y.set(r, 3, dv(t.end), cell({ fmt: DATE, h: 'center' }));
    y.set(r, 4, t.start == null || isMs(t) ? null : days(t.start, t.end), cell({ h: 'center' })); y.set(r, 5, isMs(t) ? null : t.progress / 100, cell({ fmt: '0%', h: 'right' }));
    y.set(r, 6, sub.length, cell({ h: 'center' })); y.set(r, 7, n || null, cell({ h: 'center', b: true, color: RED })); y.row(r, { ht: 18 }); r++;
  }
  y.bar(5, b0, r - 1, BAR); r++;
  section(y, r, 1, 7, 'Par responsable'); r++;
  header(y, r, 1, ['Responsable', 'Tâches', 'Charge (j)', 'Terminées', 'Avancement', 'En retard', 'Échéance']); r++;
  const owners = new Map(); for (const t of leaves) { const k = t.owner.trim() || '(non affecté)'; (owners.get(k) || owners.set(k, []).get(k)).push(t); }
  b0 = r;
  for (const [name, ts] of [...owners].sort((a, b) => (a[0][0] === '(') - (b[0][0] === '(') || a[0].localeCompare(b[0], 'fr'))) {
    const n = late(ts), next = Math.min(...ts.filter(t => t.progress < 100).map(t => t.end));
    y.set(r, 1, name, cell({ h: 'left', indent: 1, i: name[0] === '(', color: name[0] === '(' ? MUTED : INK })); y.set(r, 2, ts.length, cell({ h: 'center' }));
    y.set(r, 3, ts.reduce((s, t) => s + days(t.start, t.end), 0), cell({ h: 'center' })); y.set(r, 4, ts.filter(t => t.progress >= 100).length, cell({ h: 'center' }));
    y.set(r, 5, wAvg(ts), cell({ fmt: '0%', h: 'right' })); y.set(r, 6, n || null, cell({ h: 'center', b: true, color: RED })); y.set(r, 7, isFinite(next) ? dv(next) : null, cell({ fmt: DATE, h: 'center' })); y.row(r, { ht: 18 }); r++;
  }
  if (!owners.size) { y.set(r, 1, 'Aucune tâche datée.', cell({ i: true, color: MUTED, indent: 1, h: 'left' })); r++; }
  y.bar(5, b0, r - 1, BAR); r++;
  const nextMs = miles.filter(t => t.start >= today && t.progress < 100).sort((a, b) => a.start - b.start).slice(0, 8);
  if (nextMs.length) {
    section(y, r, 1, 7, 'Prochains jalons'); r++;
    header(y, r, 1, ['Jalon', 'Date', 'Échéance', 'Responsable']); r++;
    for (const t of nextMs) {
      y.set(r, 0, '◆', st({ color: colorOf(t), h: 'center', sz: 9 })); y.set(r, 1, t.name, cell({ h: 'left', indent: 1 })); y.set(r, 2, dv(t.start), cell({ fmt: DATE, h: 'center' }));
      y.set(r, 3, t.start === today ? "aujourd'hui" : `dans ${t.start - today} j`, cell({ h: 'center', color: MUTED })); y.set(r, 4, t.owner, cell({ h: 'center' })); y.row(r, { ht: 18 }); r++;
    }
  }

  /* ---------- Planning : the Gantt chart, one cell per day, week or month ---------- */
  const NL = 7, R0 = 6, span = ext.max - ext.min + 1, mode = span <= 190 ? 'day' : span <= 1400 ? 'week' : 'month';
  const units = [];
  if (mode === 'month') { let [yy, mm] = n2ymd(ext.min); const [ye, me] = n2ymd(ext.max); while ((yy < ye || (yy === ye && mm <= me)) && units.length < 1200) { const s = ymd2n(yy, mm, 1); if (++mm > 12) { mm = 1; yy++; } units.push({ s, e: ymd2n(yy, mm, 1) - 1 }); } }
  else { const step = mode === 'day' ? 1 : 7, last = monday(ext.max) + 6; for (let d = monday(ext.min); d <= last; d += step) units.push({ s: d, e: d + step - 1 }); }
  const U = units.length, [uy0, um0] = n2ymd(units[0].s);
  const uIdx = n => clamp(mode === 'day' ? n - units[0].s : mode === 'week' ? Math.floor((n - units[0].s) / 7) : (n2ymd(n)[0] - uy0) * 12 + n2ymd(n)[1] - um0, 0, U - 1);
  const g = wb.sheet('Planning', { tab: '#2E9E8F', freeze: { c: NL, r: R0 }, titles: `$A:$${xcol(NL - 1)},$4:$6`, zoom: 90 });
  g.cols = [7, 34, 14, 11, 11, 7, 9]; for (let u = 0; u < U; u++) g.cols.push(mode === 'day' ? 2.9 : mode === 'week' ? 4.4 : 6.2);
  title(g, `Planning ${mode === 'day' ? 'jour par jour' : mode === 'week' ? 'par semaine' : 'par mois'} · du ${fr(ext.min)} au ${fr(ext.max)} · ${stamp}`);
  g.set(2, 1, 'Couleur pleine : réalisé  ·  couleur claire : reste à faire  ·  ◆ jalon', st({ sz: 8, color: MUTED, i: true }));
  ['N°', 'Tâche', 'Responsable', 'Début', 'Fin', P.settings.workingDays ? 'J ouv.' : 'Jours', 'Avanc.'].forEach((l, c) => { for (let k = 3; k < 6; k++) g.set(k, c, k === 3 ? l : null, st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: c === 1 ? 'left' : 'center', indent: c === 1 ? 1 : undefined, bR: ['thin', HEAD2] })); g.merge(3, c, 5, c); });
  const ym = n => { const a = n2ymd(n); return a[0] * 12 + a[1] - 1; };
  const runs = (row, key, label, s) => { for (let a = 0, u = 1; u <= U; u++) if (u === U || key(units[u]) !== key(units[a])) { g.set(row, NL + a, label(units[a], u - a), s); for (let k = a + 1; k < u; k++) g.set(row, NL + k, null, s); if (u - a > 1) g.merge(row, NL + a, row, NL + u - 1); a = u; } };
  const sTop = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'center', bL: ['thin', HEAD2] }), sMid = st({ sz: 8, color: WHITE, fill: HEAD2, h: 'center', bL: ['thin', HEAD] });
  const tIn = P.settings.showToday && today >= units[0].s && today <= units[U - 1].e ? uIdx(today) : -1;
  const sBot = (u, we) => st({ sz: 8, b: u === tIn, color: u === tIn ? WHITE : MUTED, fill: u === tIn ? '#E5484D' : we ? '#E4E8EE' : SOFT, h: 'center', bB: ['thin', '#C9D0DA'] });
  if (mode === 'day') {
    runs(3, u => ym(u.s), (u, n) => { const [yy, mm] = n2ymd(u.s); return n >= 6 ? `${MO[mm - 1]} ${yy}` : n >= 3 ? MOS[mm - 1] : ''; }, sTop);
    runs(4, u => monday(u.s), (u, n) => n >= 2 ? 'S' + isoWeek(u.s) : '', sMid);
    units.forEach((u, i) => g.set(5, NL + i, n2ymd(u.s)[2], sBot(i, dow(u.s) >= 5)));
  } else if (mode === 'week') {
    runs(3, u => ym(u.s), (u, n) => { const [yy, mm] = n2ymd(u.s); return n >= 3 ? `${MOS[mm - 1]} ${yy}` : n >= 2 ? MOS[mm - 1] : ''; }, sTop);
    units.forEach((u, i) => { g.set(4, NL + i, 'S' + isoWeek(u.s), sMid); g.set(5, NL + i, n2ymd(u.s)[2], sBot(i, false)); });
  } else {
    runs(3, u => n2ymd(u.s)[0], u => String(n2ymd(u.s)[0]), sTop);
    runs(4, u => Math.floor(ym(u.s) / 3), (u, n) => n >= 2 ? 'T' + (Math.floor((n2ymd(u.s)[1] - 1) / 3) + 1) : '', sMid);
    units.forEach((u, i) => g.set(5, NL + i, MOS[n2ymd(u.s)[1] - 1], sBot(i, false)));
  }
  [3, 4, 5].forEach(k => g.row(k, { ht: k === 3 ? 18 : 14 }));
  // column backgrounds: markers, today, weekends; separators at week / month / year starts
  const bg = new Array(U).fill(null), mkLab = new Map();
  if (mode === 'day') units.forEach((u, i) => { if (dow(u.s) >= 5) bg[i] = '#F1F3F6'; });
  if (tIn >= 0) bg[tIn] = '#FCE4E4';
  for (const m of P.markers) { const a = uIdx(m.date), b = uIdx(m.end ?? m.date), c = safeColor(m.color); if ((m.end ?? m.date) < units[0].s || m.date > units[U - 1].e) continue; for (let u = a; u <= b; u++) bg[u] = mix(c, WHITE, .78); if (m.label) mkLab.set(a, { t: (mkLab.has(a) ? mkLab.get(a).t + ' · ' : '') + m.label, c }); }
  for (const [u, m] of mkLab) g.set(2, NL + u, '▾ ' + m.t, st({ sz: 8, b: true, color: mix(m.c, '#000000', .25) }));
  const sep = units.map((u, i) => i > 0 && (mode === 'day' ? dow(u.s) === 0 : mode === 'week' ? ym(u.s) !== ym(units[i - 1].s) : n2ymd(u.s)[1] === 1));
  const emptyS = units.map((u, i) => st({ fill: bg[i] || undefined, bL: sep[i] ? ['thin', LINE] : undefined }));
  list.forEach((t, i) => {
    const row = R0 + i, d = idx.depth.get(t.id) || 0, sum = isSummary(t), c = colorOf(t), base = { b: sum || undefined, fill: sum && !d ? SOFT : undefined };
    g.row(row, { ht: 17, lvl: Math.min(d, 7) });
    g.set(row, 0, idx.wbs.get(t.id), cell(Object.assign({ color: MUTED, h: 'left', sz: 9 }, base, { b: undefined })));
    g.set(row, 1, t.name, cell(Object.assign({ h: 'left', indent: d + 1 }, base)));
    g.set(row, 2, t.owner, cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined })));
    g.set(row, 3, dv(t.start), cell(Object.assign({ fmt: DATE, h: 'center' }, base))); g.set(row, 4, dv(t.end), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    g.set(row, 5, isMs(t) ? null : durationOf(t), cell(Object.assign({ h: 'center' }, base))); g.set(row, 6, isMs(t) || t.start == null ? null : t.progress / 100, cell(Object.assign({ fmt: '0%', h: 'right', bR: ['thin', '#C9D0DA'] }, base)));
    const a = t.start == null ? -1 : uIdx(t.start), b = t.start == null ? -2 : uIdx(t.end), off = t.start != null && (t.end < units[0].s || t.start > units[U - 1].e);
    const full = sum ? mix(c, HEAD, .5) : c, edge = { bT: ['medium', WHITE], bB: ['medium', WHITE] }, sDone = st(Object.assign({ fill: full }, edge)), sRest = st(Object.assign({ fill: mix(full, WHITE, sum ? .5 : .62) }, edge));
    const doneEnd = t.start == null ? 0 : t.start + Math.round((t.end - t.start + 1) * t.progress / 100) - 1;
    for (let u = 0; u < U; u++) {
      if (u < a || u > b || off) g.set(row, NL + u, null, emptyS[u]);
      else if (isMs(t)) g.set(row, NL + u, '◆', st({ color: c, sz: 11, h: 'center', fill: bg[u] || undefined, bL: sep[u] ? ['thin', LINE] : undefined }));
      else g.set(row, NL + u, null, (Math.max(t.start, units[u].s) + Math.min(t.end, units[u].e)) / 2 <= doneEnd ? sDone : sRest);
    }
  });
  if (!list.length) g.set(R0, 1, 'Aucune tâche.', cell({ i: true, color: MUTED, indent: 1, h: 'left' }));
  g.bar(6, R0, R0 + list.length - 1, BAR);

  /* ---------- Tâches ---------- */
  const k = wb.sheet('Tâches', { tab: '#D2933A', freeze: { c: 2, r: 4 }, titles: '$4:$4' }); k.cols = [8, 46, 15, 18, 12, 12, 13, 13, 12, 15, 60];
  title(k, `Liste des tâches · ${stamp}`);
  header(k, 3, 0, ['N°', 'Tâche', 'Type', 'Responsable', 'Début', 'Fin', durLabel, 'Avancement', 'État', 'Prédécesseurs', 'Notes'], 'LLLL-----LL');
  list.forEach((t, i) => {
    const row = 4 + i, d = idx.depth.get(t.id) || 0, sum = isSummary(t), s = status(t), base = { b: sum || undefined, fill: sum ? SOFT : i % 2 ? '#FAFBFC' : undefined };
    k.row(row, { lvl: Math.min(d, 7) });
    k.set(row, 0, idx.wbs.get(t.id), cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined }))); k.set(row, 1, t.name, cell(Object.assign({ h: 'left', indent: d }, base)));
    k.set(row, 2, typeOf(t), cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined }))); k.set(row, 3, t.owner, cell(Object.assign({ h: 'left' }, base)));
    k.set(row, 4, dv(t.start), cell(Object.assign({ fmt: DATE, h: 'center' }, base))); k.set(row, 5, dv(t.end), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    k.set(row, 6, isMs(t) ? null : durationOf(t), cell(Object.assign({ h: 'center' }, base))); k.set(row, 7, t.start == null || isMs(t) ? null : t.progress / 100, cell(Object.assign({ fmt: '0%', h: 'right' }, base)));
    k.set(row, 8, s, cell(Object.assign({ h: 'center' }, base, { b: s === 'En retard' || undefined, color: stColor[s] })));
    k.set(row, 9, (idx.pred.get(t.id) || []).map(x => idx.wbs.get(x.from)).join(', '), cell(Object.assign({ h: 'left' }, base, { b: undefined })));
    k.set(row, 10, t.notes, cell(Object.assign({ h: 'left', wrap: true, color: MUTED }, base, { b: undefined })));
  });
  k.filter = `A4:K${4 + Math.max(1, list.length)}`; k.bar(7, 4, 3 + list.length, BAR);

  /* ---------- Jalons et repères ---------- */
  const j = wb.sheet('Jalons et repères', { tab: '#8A6BBF', portrait: true }); j.cols = [1.6, 44, 14, 14, 16, 20]; j.t0 = 1;
  title(j, `Jalons et repères · ${stamp}`);
  r = 3; section(j, r, 1, 5, 'Jalons'); r++; header(j, r, 1, ['Jalon', 'N°', 'Date', 'État', 'Responsable']); r++;
  for (const t of [...miles].sort((a, b) => a.start - b.start)) {
    const s = status(t);
    j.set(r, 0, '◆', st({ color: colorOf(t), h: 'center', sz: 9 })); j.set(r, 1, t.name, cell({ h: 'left', indent: 1 })); j.set(r, 2, idx.wbs.get(t.id), cell({ h: 'center', color: MUTED }));
    j.set(r, 3, dv(t.start), cell({ fmt: DATE, h: 'center' })); j.set(r, 4, s, cell({ h: 'center', color: stColor[s] })); j.set(r, 5, t.owner, cell({ h: 'center' })); r++;
  }
  if (!miles.length) { j.set(r, 1, 'Aucun jalon.', cell({ i: true, color: MUTED, indent: 1, h: 'left' })); r++; }
  r++; section(j, r, 1, 5, 'Repères'); r++; header(j, r, 1, ['Repère', 'Type', 'Début', 'Fin', 'Durée (j)']); r++;
  for (const m of [...P.markers].sort((a, b) => a.date - b.date)) {
    j.set(r, 0, null, st({ fill: safeColor(m.color) })); j.set(r, 1, m.label || '(sans libellé)', cell({ h: 'left', indent: 1 })); j.set(r, 2, m.end != null ? 'Période' : 'Date', cell({ h: 'center', color: MUTED }));
    j.set(r, 3, dv(m.date), cell({ fmt: DATE, h: 'center' })); j.set(r, 4, dv(m.end), cell({ fmt: DATE, h: 'center' })); j.set(r, 5, m.end != null ? m.end - m.date + 1 : null, cell({ h: 'center' })); r++;
  }
  if (!P.markers.length) j.set(r, 1, 'Aucun repère.', cell({ i: true, color: MUTED, indent: 1, h: 'left' }));

  /* ---------- Dépendances ---------- */
  const dp = wb.sheet('Dépendances', { tab: '#667489', freeze: { r: 4 }, titles: '$4:$4' }); dp.cols = [8, 38, 13, 5, 8, 38, 13, 12];
  title(dp, `Dépendances (fin → début) · ${stamp}`);
  header(dp, 3, 0, ['N°', 'Prédécesseur', 'Fin', '', 'N°', 'Successeur', 'Début', 'Marge (j)'], 'LL--LL--');
  const deps = P.deps.map(x => [T(x.from), T(x.to)]).filter(x => x[0] && x[1]).sort((a, b) => list.indexOf(a[0]) - list.indexOf(b[0]) || list.indexOf(a[1]) - list.indexOf(b[1]));
  deps.forEach(([a, b], i) => {
    const row = 4 + i, slack = a.end == null || b.start == null ? null : b.start - a.end - (isMs(a) || isMs(b) ? 0 : 1), f = { fill: i % 2 ? '#FAFBFC' : undefined };
    dp.set(row, 0, idx.wbs.get(a.id), cell(Object.assign({ h: 'left', color: MUTED }, f))); dp.set(row, 1, a.name, cell(Object.assign({ h: 'left' }, f))); dp.set(row, 2, dv(a.end), cell(Object.assign({ fmt: DATE, h: 'center' }, f)));
    dp.set(row, 3, '→', cell(Object.assign({ h: 'center', color: MUTED }, f))); dp.set(row, 4, idx.wbs.get(b.id), cell(Object.assign({ h: 'left', color: MUTED }, f))); dp.set(row, 5, b.name, cell(Object.assign({ h: 'left' }, f)));
    dp.set(row, 6, dv(b.start), cell(Object.assign({ fmt: DATE, h: 'center' }, f))); dp.set(row, 7, slack, cell(Object.assign({ h: 'center', b: slack < 0 || undefined, color: slack < 0 ? RED : INK }, f)));
  });
  if (!deps.length) dp.set(4, 1, 'Aucune dépendance.', cell({ i: true, color: MUTED, h: 'left' }));
  else dp.filter = `A4:H${4 + deps.length}`;
  return wb;
}
async function exportXLSX() {
  try { download(await buildXLSX().blob(), safeName() + '.xlsx'); toast('Classeur Excel exporté'); }
  catch (err) { console.error(err); toast("Impossible de générer le classeur Excel.", true); }
}
/* XLSX-END */
/* PNG : standalone SVG → <img> → canvas. Data URL so that file:// never taints the canvas. */
function exportPNG() {
  const e = projectExtent(), days = e.max - e.min + 12, MAX = 16000;
  const ppd = Math.min(S.ppd, (MAX - 800) / days);
  const { svg, W, H } = buildExportSVG(ppd);
  const scale = clamp(Math.min(MAX / W, MAX / H, 2), .25, 2);
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { if (b) { download(b, safeName() + '.png'); toast('Image PNG exportée'); } else toast("Impossible de générer l'image.", true); resolve(c); }, 'image/png');
    };
    img.onerror = () => { toast("Impossible de générer l'image.", true); resolve(null); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
/* Print : replace the app by a full-width SVG of the whole timeline */
window.addEventListener('beforeprint', () => {
  const e = projectExtent(), days = e.max - e.min + 12;
  const ppd = clamp(1250 / days, .5, 40);
  const { svg } = buildExportSVG(ppd);
  const root = $('#printRoot');
  root.className = S.rows.length <= 42 ? 'fit' : '';
  root.innerHTML = `<h1>${esc(P.name)}</h1>` + svg;
});
window.addEventListener('afterprint', () => { $('#printRoot').innerHTML = ''; });
