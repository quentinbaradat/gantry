/* ============================================================
   2. STATE & MODEL
   ============================================================ */
const SCHEMA_VERSION = 1, FORMAT = 'gantt-planner', LS_KEY = 'gantt.autosave.v1', UNDO_LIMIT = 200;
let P = null;                 // the project document (dates = day integers)
let seq = 0;
const newId = p => `${p}${Date.now().toString(36)}${(++seq).toString(36)}`;

// Derived indexes, rebuilt by reindex()
const idx = { byId: new Map(), kids: new Map(), succ: new Map(), pred: new Map(), topo: [], wbs: new Map(), depth: new Map() };
const T = id => idx.byId.get(id);
const kidsOf = id => idx.kids.get(id ?? null) || [];
const isSummary = t => t.kind === 'group' || kidsOf(t.id).length > 0;

// UI state (not part of the document)
const S = {
  ppd: 16, gw: 640, dark: false, rows: [], rowIndex: new Map(), filter: '',
  sel: new Set(), selDep: null, selMarker: null, anchor: null,
  pinRows: [], pinIndex: new Map(), pinHidden: 0,
  colW: { wbs: 62, name: 150, owner: 104, start: 86, end: 86, dur: 58 },   // name = minimum: it absorbs the free space
  undo: [], redo: [], savedCanon: null, fileHandle: null, fileName: null,
  panel: { mode: null, id: null }, editing: null, lanes: new Map(), laneCount: 0, mkOver: new Map(),
};
const V = { start: null, end: null };  // visible timeline range (day integers, end excluded)

function blankProject(name = 'Nouveau projet') {
  return { version: SCHEMA_VERSION, name, start: todayN(), description: '', settings: { workingDays: false, autoPush: true, showToday: true }, tasks: [], deps: [], markers: [] };
}
function mkTask(o) {
  return Object.assign({ id: newId('t'), name: 'Nouvelle tâche', kind: 'task', parent: null, owner: '', start: null, end: null, progress: 0, color: null, notes: '', collapsed: false, pinned: false }, o);
}

function reindex() {
  idx.byId.clear(); idx.kids.clear(); idx.succ.clear(); idx.pred.clear(); idx.wbs.clear(); idx.depth.clear();
  for (const t of P.tasks) idx.byId.set(t.id, t);
  for (const t of P.tasks) { const k = t.parent != null && idx.byId.has(t.parent) ? t.parent : null; if (!idx.kids.has(k)) idx.kids.set(k, []); idx.kids.get(k).push(t); }
  const walk = (list, prefix, d) => list.forEach((t, i) => { const w = prefix + (i + 1); idx.wbs.set(t.id, w); idx.depth.set(t.id, d); walk(kidsOf(t.id), w + '.', d + 1); });
  walk(kidsOf(null), '', 0);
  for (const d of P.deps) { (idx.succ.get(d.from) || idx.succ.set(d.from, []).get(d.from)).push(d); (idx.pred.get(d.to) || idx.pred.set(d.to, []).get(d.to)).push(d); }
  // Kahn topological order, used to push successors in a single pass
  const inDeg = new Map(), order = [], q = [];
  for (const t of P.tasks) { const n = (idx.pred.get(t.id) || []).length; inDeg.set(t.id, n); if (!n) q.push(t.id); }
  while (q.length) { const id = q.pop(); order.push(id); for (const d of idx.succ.get(id) || []) { const n = inDeg.get(d.to) - 1; inDeg.set(d.to, n); if (!n) q.push(d.to); } }
  idx.topo = order;
}
/** Summary dates and progress come from the children. */
function recompute() {
  const walk = t => {
    const ks = kidsOf(t.id);
    if (!ks.length) { if (t.kind === 'group') { t.start = t.end = null; t.progress = 0; } return; }
    ks.forEach(walk);
    let s = Infinity, e = -Infinity, wt = 0, pr = 0;
    for (const k of ks) if (k.start != null) { s = Math.min(s, k.start); e = Math.max(e, k.end); if (k.kind !== 'milestone') { const dk = k.end - k.start + 1; wt += dk; pr += dk * k.progress; } }
    if (s === Infinity) { t.start = t.end = null; t.progress = 0; } else { t.start = s; t.end = e; t.progress = wt ? Math.round(pr / wt) : 0; }
  };
  kidsOf(null).forEach(walk);
}
function buildRows() {
  const f = norm(S.filter).trim();
  let keep = null;
  if (f) {
    keep = new Set();
    for (const t of P.tasks) if (norm(t.name).includes(f) || norm(t.owner).includes(f)) { let c = t; while (c && !keep.has(c.id)) { keep.add(c.id); c = T(c.parent); } }
  }
  const rows = [];
  const walk = (list, lvl) => { for (const t of list) { if (keep && !keep.has(t.id)) continue; const ks = kidsOf(t.id); rows.push({ t, lvl, has: ks.length > 0 }); if (ks.length && (keep || !t.collapsed)) walk(ks, lvl + 1); } };
  walk(kidsOf(null), 0);
  S.rows = rows; S.rowIndex = new Map(rows.map((r, i) => [r.t.id, i]));
  S.filterSet = keep;
}
/** Pinned rows, in plan order. They stay listed even when their parent is collapsed. */
function buildPins() {
  const out = [];
  const walk = list => { for (const t of list) { if (t.pinned && (!S.filterSet || S.filterSet.has(t.id))) out.push({ t, lvl: 0, has: false }); walk(kidsOf(t.id)); } };
  walk(kidsOf(null));
  const cap = maxPins();
  S.pinHidden = Math.max(0, out.length - cap);
  S.pinRows = out.slice(0, cap);
  S.pinIndex = new Map(S.pinRows.map((r, i) => [r.t.id, i]));
}
const colorOf = t => { let c = t; while (c) { if (HEX.test(c.color || '')) return c.color; c = T(c.parent); } return PALETTE[Math.max(0, kidsOf(null).indexOf(rootOf(t))) % PALETTE.length]; };
const rootOf = t => { let c = t; while (T(c.parent)) c = T(c.parent); return c; };
const ancestors = t => { const a = []; let c = T(t.parent); while (c) { a.push(c); c = T(c.parent); } return a; };
const descendants = t => { const a = []; const w = x => kidsOf(x.id).forEach(k => { a.push(k); w(k); }); w(t); return a; };
const durationOf = (t, s = t.start, e = t.end) => t.kind === 'milestone' ? 0 : s == null ? null : P.settings.workingDays ? workdays(s, e) : e - s + 1;
const durText = n => n == null ? '' : n + ' j';
const durLong = n => n + (P.settings.workingDays ? ' j ouvrés' : ' j');
const endFromDur = (s, n) => P.settings.workingDays ? addWorkdays(s, n) : s + n - 1;
/** Expand a list of ids to the movable tasks: summaries move through their leaves. */
function leavesOf(ids) { const out = new Map(); for (const id of ids) { const t = T(id); if (!t) continue; if (isSummary(t)) { for (const d of descendants(t)) if (!isSummary(d) && d.start != null) out.set(d.id, d); } else if (t.start != null) out.set(t.id, t); } return [...out.values()]; }
/** Keep only the topmost items of a selection, in display order. */
function topMost(ids) { const set = new Set(ids); return P.tasks.filter(t => set.has(t.id) && !ancestors(t).some(a => set.has(a.id))); }

/* --- Dependencies ------------------------------------------------ */
const earliestAfter = (p, t) => { const e = (p.kind === 'milestone' || t.kind === 'milestone') ? p.end : p.end + 1; if (!P.settings.workingDays || t.kind === 'milestone') return e; let d = e; while (dow(d) >= 5) d++; return d; };
function reaches(from, to) { const seen = new Set(), st = [from]; while (st.length) { const c = st.pop(); if (c === to) return true; if (seen.has(c)) continue; seen.add(c); for (const d of idx.succ.get(c) || []) st.push(d.to); } return false; }
const wouldCycle = (from, to) => from === to || reaches(to, from);
const depViolated = d => { const a = T(d.from), b = T(d.to); return a && b && a.end != null && b.start != null && b.start < earliestAfter(a, b); };
/** over: Map id→{start,end}. Returns over + the successors pushed forward. */
function computePush(over) {
  if (!P.settings.autoPush || !P.deps.length) return over;
  const out = new Map(over), changed = new Set();
  for (const [id, v] of over) { const t = T(id); if (t && (t.start !== v.start || t.end !== v.end)) changed.add(id); }
  if (!changed.size) return out;
  for (const id of idx.topo) {
    const preds = idx.pred.get(id);
    if (!preds || !preds.some(d => changed.has(d.from))) continue;
    const t = T(id); const cur = out.get(id) || t;
    if (cur.start == null) continue;
    let min = -Infinity;
    for (const d of preds) { const raw = T(d.from), p = out.get(d.from) || raw; if (p.end != null) min = Math.max(min, earliestAfter({ kind: raw.kind, end: p.end }, t)); }
    if (cur.start < min) { const dl = min - cur.start; out.set(id, { start: cur.start + dl, end: cur.end + dl }); changed.add(id); }
  }
  return out;
}

/* --- Undo / dirty --------------------------------------------------- */
const canon = () => JSON.stringify(P, (k, v) => (k === 'collapsed' || k === 'pinned') ? undefined : v);
function setDirtyUI() { const d = isDirty(); $('#dirtyDot').classList.toggle('on', d); document.title = (d ? '● ' : '') + (P.name || 'Sans titre') + ' — Gantt'; $('#bUndo').disabled = !S.undo.length; $('#bRedo').disabled = !S.redo.length; }
const isDirty = () => S.savedCanon !== canon();
/** The single entry point for every document change. */
function mutate(fn) {
  const before = JSON.stringify(P), beforeC = canon();
  fn(); reindex(); recompute();
  const changed = canon() !== beforeC;
  if (changed) { S.undo.push(before); if (S.undo.length > UNDO_LIMIT) S.undo.shift(); S.redo.length = 0; scheduleAutosave(); }
  renderAll();
  return changed;
}
function restoreSnapshot(json) {
  const col = new Map(P.tasks.map(t => [t.id, [t.collapsed, t.pinned]]));
  P = JSON.parse(json);
  for (const t of P.tasks) if (col.has(t.id)) [t.collapsed, t.pinned] = col.get(t.id);
  reindex(); recompute();
  for (const id of [...S.sel]) if (!T(id)) S.sel.delete(id);
  if (!P.deps.some(d => d.id === S.selDep)) S.selDep = null;
  if (!P.markers.some(m => m.id === S.selMarker)) S.selMarker = null;
  scheduleAutosave(); renderAll();
}
function undo() { if (!S.undo.length) return; S.redo.push(JSON.stringify(P)); restoreSnapshot(S.undo.pop()); }
function redo() { if (!S.redo.length) return; S.undo.push(JSON.stringify(P)); restoreSnapshot(S.redo.pop()); }

/* --- Editing operations --------------------------------------------- */
function assignDates(map) { for (const [id, v] of map) { const t = T(id); if (t && !isSummary(t)) { t.start = v.start; t.end = v.end; } } }
function pushFrom(ids) {
  if (!P.settings.autoPush || !P.deps.length) return;
  reindex();
  const changed = new Set(ids);
  for (const id of idx.topo) {
    const preds = idx.pred.get(id);
    if (!preds || !preds.some(d => changed.has(d.from))) continue;
    const t = T(id); if (t.start == null) continue;
    let min = -Infinity;
    for (const d of preds) { const p = T(d.from); if (p.end != null) min = Math.max(min, earliestAfter(p, t)); }
    if (t.start < min) { const dl = min - t.start; t.start += dl; t.end += dl; changed.add(id); }
  }
}

/** Apply one field edit, keeping start / end / duration consistent. Returns an error string or null. */
function applyField(t, f, raw) {
  const sum = isSummary(t);
  switch (f) {
    case 'name': { const v = String(raw).trim(); if (v) t.name = v; return null; }
    case 'owner': t.owner = String(raw).trim(); return null;
    case 'notes': t.notes = String(raw); return null;
    case 'color': t.color = HEX.test(raw || '') ? raw : null; return null;
    case 'progress': if (sum) return null; { const v = parseInt(raw, 10); if (isNaN(v)) return 'Avancement invalide.'; t.progress = clamp(v, 0, 100); return null; }
    case 'kind':
      if (sum || t.kind === raw) return null;
      if (raw === 'milestone') { t.kind = 'milestone'; if (t.start != null) t.end = t.start; }
      else { t.kind = 'task'; if (t.start != null) t.end = endFromDur(t.start, 5); }
      pushFrom([t.id]); return null;
    case 'start': case 'end': {
      if (sum) return null;
      const d = parseDateInput(raw, t.start != null ? n2ymd(t.start)[0] : undefined);
      if (d === undefined) return 'Date invalide. Format attendu : JJ/MM/AAAA.';
      if (d === null) { t.start = t.end = null; return null; }
      if (t.kind === 'milestone') t.start = t.end = d;
      else if (f === 'start') { if (t.start == null) { t.start = d; t.end = endFromDur(d, 5); } else { const n = durationOf(t); t.start = d; t.end = endFromDur(d, n); } }
      else { if (t.start == null) t.start = d; if (d < t.start) t.start = d; t.end = d; }
      pushFrom([t.id]); return null;
    }
    case 'dur': {
      if (sum) return null;
      const n = parseInt(raw, 10);
      if (isNaN(n) || n < 0) return 'Durée invalide.';
      if (n === 0) { t.kind = 'milestone'; if (t.start == null) t.start = P.start; t.end = t.start; }
      else { if (t.kind === 'milestone') t.kind = 'task'; if (t.start == null) t.start = P.start; t.end = endFromDur(t.start, n); }
      pushFrom([t.id]); return null;
    }
  }
  return null;
}
function setField(id, f, raw) {
  const t = T(id); if (!t) return;
  let err = null;
  mutate(() => { err = applyField(t, f, raw); });
  if (err) toast(err, true);
}
/** Where a new item goes, given the current selection. */
function insertionPoint() {
  const sel = topMost(S.sel), ref = sel[sel.length - 1];
  if (ref) { if (isSummary(ref)) return { parent: ref.id, after: null }; return { parent: T(ref.parent)?.id ?? null, after: ref.id }; }
  const roots = kidsOf(null), last = roots[roots.length - 1];
  if (last && isSummary(last)) return { parent: last.id, after: null };
  return { parent: null, after: null };
}
function placeTask(t, pt) {
  t.parent = pt.parent;
  if (pt.after != null) { const i = P.tasks.findIndex(x => x.id === pt.after); P.tasks.splice(i + 1, 0, t); }
  else P.tasks.push(t);
  if (pt.parent != null && T(pt.parent)) T(pt.parent).collapsed = false;
}
function defaultStart(pt) {
  const a = pt.after != null ? T(pt.after) : null;
  if (a && a.end != null) return a.end + (a.kind === 'milestone' ? 0 : 1);
  const p = pt.parent != null ? T(pt.parent) : null;
  if (p && p.end != null) return p.end + 1;
  if (P.tasks.length) { const ext = projectExtent(); if (ext.hasTasks) return ext.taskMax + 1; }
  return P.start;
}
function addItem(kind) {
  const pt = insertionPoint();
  if (kind === 'group') {
    const roots = kidsOf(null).filter(isSummary);
    const g = mkTask({ kind: 'group', name: 'Nouvelle phase', color: PALETTE[roots.length % PALETTE.length] });
    mutate(() => { P.tasks.push(g); });
    selectOnly(g.id); revealRow(g.id); editCell(g.id, 'name');
    return g;
  }
  const s = defaultStart(pt);
  const t = mkTask(kind === 'milestone' ? { kind, name: 'Nouveau jalon', start: s, end: s } : { start: s, end: s + 4 });
  mutate(() => placeTask(t, pt));
  selectOnly(t.id); revealRow(t.id); editCell(t.id, 'name');
  return t;
}
function deleteSelection() {
  if (S.selDep) { const id = S.selDep; S.selDep = null; closeLinkPop(); mutate(() => { P.deps = P.deps.filter(d => d.id !== id); }); return; }
  if (S.selMarker) { const id = S.selMarker; S.selMarker = null; if (S.panel.mode === 'marker') openPanel('markers'); mutate(() => { P.markers = P.markers.filter(m => m.id !== id); }); return; }
  if (!S.sel.size) return;
  const del = new Set(); for (const t of topMost(S.sel)) { del.add(t.id); descendants(t).forEach(d => del.add(d.id)); }
  S.sel.clear();
  mutate(() => { P.tasks = P.tasks.filter(t => !del.has(t.id)); P.deps = P.deps.filter(d => !del.has(d.from) && !del.has(d.to)); });
}
function duplicateSelection() {
  const tops = topMost(S.sel); if (!tops.length) return;
  const created = [];
  mutate(() => {
    const map = new Map();
    for (const top of tops) {
      const all = [top, ...descendants(top)];
      const clones = all.map(o => { const c = mkTask({ ...o, id: newId('t'), pinned: false }); map.set(o.id, c.id); return c; });
      clones.forEach((c, i) => { if (i === 0) c.name += ' (copie)'; else c.parent = map.get(all[i].parent); });
      const lastOf = all.reduce((m, o) => Math.max(m, P.tasks.indexOf(o)), 0);
      P.tasks.splice(lastOf + 1, 0, ...clones);
      created.push(clones[0].id);
    }
    for (const d of [...P.deps]) if (map.has(d.from) && map.has(d.to)) P.deps.push({ id: newId('d'), from: map.get(d.from), to: map.get(d.to) });
  });
  S.sel = new Set(created); refreshSelection();
}
function indentSelection() {
  const tops = topMost(S.sel); if (!tops.length) return;
  mutate(() => {
    for (const t of tops) {
      const sib = kidsOf(t.parent ?? null), i = sib.indexOf(t);
      let prev = null; for (let j = i - 1; j >= 0; j--) if (sib[j].kind !== 'milestone') { prev = sib[j]; break; }
      if (!prev || (idx.depth.get(t.id) ?? 0) >= 7) continue;
      t.parent = prev.id; prev.collapsed = false; reindex();
    }
  });
}
function outdentSelection() {
  const tops = topMost(S.sel).reverse(); if (!tops.length) return;
  mutate(() => {
    for (const t of tops) {
      const p = T(t.parent); if (!p) continue;
      t.parent = p.parent ?? null;
      P.tasks.splice(P.tasks.indexOf(t), 1);
      P.tasks.splice(P.tasks.indexOf(p) + 1, 0, t);
      reindex();
    }
  });
}
function moveTasks(ids, tg) {
  mutate(() => {
    const moved = topMost(ids), set = new Set(moved.map(t => t.id));
    P.tasks = P.tasks.filter(t => !set.has(t.id));
    let parent = null, at = P.tasks.length;
    if (tg.mode !== 'end') {
      const ref = T(tg.id);
      if (tg.mode === 'before') { parent = ref.parent ?? null; at = P.tasks.indexOf(ref); }
      else if (tg.mode === 'inside') { parent = ref.id; ref.collapsed = false; }
      else if (tg.hasOpenKids) { parent = ref.id; at = Math.min(...kidsOf(ref.id).filter(k => !set.has(k.id)).map(k => P.tasks.indexOf(k)), P.tasks.length); }
      else { parent = ref.parent ?? null; at = P.tasks.indexOf(ref) + 1; }
    }
    moved.forEach(t => { t.parent = parent; });
    P.tasks.splice(at, 0, ...moved);
  });
}
function nudge(kind, dir) {
  if (S.selMarker && kind === 'move') { const m = P.markers.find(x => x.id === S.selMarker); if (m) mutate(() => { m.date += dir; if (m.end != null) m.end += dir; }); return; }
  if (!S.sel.size) return;
  const list = kind === 'move' ? leavesOf(S.sel) : [...S.sel].map(T).filter(t => t && !isSummary(t) && t.kind !== 'milestone' && t.start != null);
  if (!list.length) return;
  mutate(() => {
    const over = new Map();
    for (const t of list) {
      if (kind === 'move') over.set(t.id, { start: t.start + dir, end: t.end + dir });
      else if (kind === 'end') over.set(t.id, { start: t.start, end: Math.max(t.start, t.end + dir) });
      else over.set(t.id, { start: Math.min(t.end, t.start + dir), end: t.end });
    }
    assignDates(computePush(over));
  });
}
function setAllCollapsed(v) { for (const t of P.tasks) if (kidsOf(t.id).length) t.collapsed = v; scheduleAutosave(); renderAll(); }
/** Pinning is a view preference: saved with the file, but not an undo step and not an unsaved change. */
function togglePin(ids) {
  const list = [...ids].map(T).filter(Boolean); if (!list.length) return;
  const on = !list.every(t => t.pinned);
  if (on && P.tasks.filter(t => t.pinned).length + list.filter(t => !t.pinned).length > maxPins()) { toast(`${maxPins()} lignes épinglées au maximum à cette taille de fenêtre.`, true); return; }
  const h0 = pinH();
  list.forEach(t => { t.pinned = on; });
  scheduleAutosave(); renderAll();
  if (sc.scrollTop > 0) sc.scrollTop += pinH() - h0;   // the rows under the cursor do not jump
}
function toggleCollapse(id) { const t = T(id); if (!t) return; t.collapsed = !t.collapsed; scheduleAutosave(); renderAll(); }
function projectExtent() {
  let lo = Infinity, hi = -Infinity, tlo = Infinity, thi = -Infinity;
  for (const t of P.tasks) if (t.start != null) { tlo = Math.min(tlo, t.start); thi = Math.max(thi, t.end); }
  lo = tlo; hi = thi;
  for (const m of P.markers) { lo = Math.min(lo, m.date); hi = Math.max(hi, m.end ?? m.date); }
  const hasTasks = tlo !== Infinity;
  if (lo === Infinity) { lo = P.start; hi = P.start + 30; }
  return { min: lo, max: hi, hasTasks, taskMin: tlo, taskMax: thi };
}

/* --- Sample project (dates relative to today, so "today" is on screen) --- */
function sampleProject() {
  const b = monday(todayN()) - 14;
  const p = blankProject('Refonte du portail client');
  p.start = b;
  p.description = "Exemple de planning : refonte du portail client, du cadrage à la mise en production.";
  const add = (id, name, kind, parent, owner, s, e, progress, color) => { p.tasks.push(mkTask({ id, name, kind, parent, owner, start: s == null ? null : b + s, end: e == null ? null : b + e, progress: progress || 0, color: color || null })); };
  add('g1', 'Cadrage', 'group', null, 'Claire Morel', null, null, 0, PALETTE[0]);
  add('t11', 'Recueil des besoins', 'task', 'g1', 'Claire Morel', 0, 6, 100);
  add('t12', 'Ateliers métiers', 'task', 'g1', 'Hugo Lefèvre', 7, 15, 80);
  add('t121', 'Atelier ventes', 'task', 't12', 'Hugo Lefèvre', 7, 10, 100);
  add('t122', 'Atelier logistique', 'task', 't12', 'Inès Roche', 11, 15, 60);
  add('t13', 'Note de cadrage', 'task', 'g1', 'Claire Morel', 16, 18, 40);
  add('m1', 'Cadrage validé', 'milestone', 'g1', 'Claire Morel', 18, 18);
  add('g2', 'Conception', 'group', null, 'Nadia Benali', null, null, 0, PALETTE[2]);
  add('t21', 'Maquettes UX', 'task', 'g2', 'Nadia Benali', 21, 32, 15);
  add('t22', 'Architecture technique', 'task', 'g2', 'Paul Girard', 21, 29, 20);
  add('t23', 'Spécifications détaillées', 'task', 'g2', 'Nadia Benali', 30, 39, 0);
  add('g3', 'Réalisation', 'group', null, 'Paul Girard', null, null, 0, PALETTE[5]);
  add('t31', 'API', 'task', 'g3', 'Paul Girard', 42, 66, 0);
  add('t311', 'Authentification', 'task', 't31', 'Lucas Petit', 42, 51, 0);
  add('t312', 'Catalogue produits', 'task', 't31', 'Paul Girard', 52, 66, 0);
  add('t32', 'Interface web', 'task', 'g3', 'Sarah Vidal', 45, 73, 0);
  add('t33', 'Intégration continue', 'task', 'g3', 'Lucas Petit', 67, 73, 0);
  add('g4', 'Recette et déploiement', 'group', null, 'Claire Morel', null, null, 0, PALETTE[7]);
  add('t41', 'Tests de bout en bout', 'task', 'g4', 'Inès Roche', 74, 83, 0);
  add('t42', 'Recette client', 'task', 'g4', 'Claire Morel', 84, 93, 0);
  add('t43', 'Formation des équipes', 'task', 'g4', 'Hugo Lefèvre', 88, 94, 0);
  add('m2', 'Mise en production', 'milestone', 'g4', 'Paul Girard', 95, 95);
  const dep = (from, to) => p.deps.push({ id: 'd' + from + to, from, to });
  dep('t11', 't121'); dep('t122', 't13'); dep('t13', 'm1'); dep('m1', 't21'); dep('m1', 't22'); dep('t22', 't23');
  dep('t23', 't311'); dep('t311', 't312'); dep('t312', 't33'); dep('t33', 't41'); dep('t41', 't42'); dep('t42', 'm2');
  p.markers.push({ id: 'mk1', label: 'Kick-off', date: b, end: null, color: PALETTE[8], style: 'solid' });
  p.markers.push({ id: 'mk2', label: 'Revue client', date: b + 42, end: null, color: PALETTE[6], style: 'dashed' });
  p.markers.push({ id: 'mk3', label: 'Congés équipe', date: b + 56, end: b + 62, color: PALETTE[9], style: 'dotted' });
  return p;
}
