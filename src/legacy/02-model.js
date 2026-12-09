/* ============================================================
   2. STATE & MODEL
   ============================================================ */
// Autosave: the v2 key holds format-2 documents; the v1 key belongs to builds before format 2
// (they cannot read format 2), it is only read once, when there is no v2 autosave yet.
const LS_KEY = opts.autosaveKey, LS_KEY_V1 = LS_KEY === DEFAULT_AUTOSAVE_KEY ? 'gantt.autosave.v1' : null, UNDO_LIMIT = 200;
let P = null;                 // the project document (dates = day integers)
const newId = createIdGenerator();

// Derived indexes, rebuilt by reindex()
const idx = IX.createIndex();
const T = id => IX.getTask(idx, id);
const kidsOf = id => IX.childrenOf(idx, id);
const isSummary = t => IX.isSummary(idx, t);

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

function blankProject(name) { return PROJ.blankProject(todayN(), name); }
function mkTask(o) { return PROJ.makeTask(newId, o); }

function reindex() { IX.indexProject(idx, P); }
/** Summary dates and progress come from the children. */
function recompute() { SCHED.recomputeSummaries(idx); }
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
const colorOf = t => IX.taskColor(idx, t);
const rootOf = t => IX.rootOf(idx, t);
const ancestors = t => IX.ancestorsOf(idx, t);
const descendants = t => IX.descendantsOf(idx, t);
const durationOf = (t, s = t.start, e = t.end) => SCHED.durationOf(P.settings, t, s, e);
const durText = n => n == null ? '' : n + ' j';
const durLong = n => n + (P.settings.workingDays ? ' j ouvrés' : ' j');
const endFromDur = (s, n) => SCHED.endFromDuration(P.settings, s, n);
/** Expand a list of ids to the movable tasks: summaries move through their leaves. */
function leavesOf(ids) { return IX.movableLeaves(idx, ids); }
/** Keep only the topmost items of a selection, in display order. */
function topMost(ids) { return IX.topMost(P, idx, ids); }

/* --- Dependencies ------------------------------------------------ */
const earliestAfter = (p, t) => SCHED.earliestStart(P.settings, p, t);
function reaches(from, to) { return SCHED.reaches(idx, from, to); }
const wouldCycle = (from, to) => SCHED.wouldCycle(idx, from, to);
const depViolated = d => SCHED.isDependencyViolated(P.settings, idx, d);
/** over: Map id→{start,end}. Returns over + the successors pushed forward. */
function computePush(over) { return SCHED.computePush(P, idx, over); }

/* --- Undo / dirty --------------------------------------------------- */
const canon = () => HIST.canonical(P);
function setDirtyUI() { const d = isDirty(); $('#dirtyDot').classList.toggle('on', d); if (opts.title) document.title = (d ? '● ' : '') + (P.name || 'Sans titre') + ' — Gantt'; $('#bUndo').disabled = !S.undo.length; $('#bRedo').disabled = !S.redo.length; }
const isDirty = () => S.savedCanon !== canon();
/** The single entry point for every document change. */
function mutate(fn) {
  const before = HIST.snapshot(P), beforeC = canon();
  fn(); reindex(); recompute();
  const changed = canon() !== beforeC;
  if (changed) { HIST.record(S, before, UNDO_LIMIT); scheduleAutosave(); }
  renderAll();
  return changed;
}
function restoreSnapshot(json) {
  P = HIST.restore(P, json);
  reindex(); recompute();
  for (const id of [...S.sel]) if (!T(id)) S.sel.delete(id);
  if (!P.deps.some(d => d.id === S.selDep)) S.selDep = null;
  if (!P.markers.some(m => m.id === S.selMarker)) S.selMarker = null;
  scheduleAutosave(); renderAll();
}
function undo() { const j = HIST.stepBack(S, P); if (j != null) restoreSnapshot(j); }
function redo() { const j = HIST.stepForward(S, P); if (j != null) restoreSnapshot(j); }

/* --- Editing operations (document changes in core/commands; UI follow-up here) --- */
function assignDates(map) { SCHED.assignDates(idx, map); }
function pushFrom(ids) { SCHED.pushFrom(P, idx, ids); }

/** Apply one field edit, keeping start / end / duration consistent. Returns an error string or null. */
function applyField(t, f, raw) { const e = CMD.applyField(P, idx, t, f, raw, todayN()); return e && messageFr(e); }
function setField(id, f, raw) {
  const t = T(id); if (!t) return;
  let err = null;
  mutate(() => { err = applyField(t, f, raw); });
  if (err) toast(err, true);
}
/** Where a new item goes, given the current selection. */
function insertionPoint() { return CMD.insertionPoint(P, idx, S.sel); }
function placeTask(t, pt) { CMD.placeTask(P, idx, t, pt); }
function defaultStart(pt) { return CMD.defaultStart(P, idx, pt); }
function addItem(kind) {
  const pt = insertionPoint();
  if (kind === 'group') {
    const g = CMD.newGroup(idx, newId);
    mutate(() => { P.tasks.push(g); });
    selectOnly(g.id); revealRow(g.id); editCell(g.id, 'name');
    return g;
  }
  const t = CMD.newItem(kind, defaultStart(pt), newId);
  mutate(() => placeTask(t, pt));
  selectOnly(t.id); revealRow(t.id); editCell(t.id, 'name');
  return t;
}
function deleteSelection() {
  if (S.selDep) { const id = S.selDep; S.selDep = null; closeLinkPop(); mutate(() => CMD.removeDependency(P, id)); return; }
  if (S.selMarker) { const id = S.selMarker; S.selMarker = null; if (S.panel.mode === 'marker') openPanel('markers'); mutate(() => CMD.removeMarker(P, id)); return; }
  if (!S.sel.size) return;
  const del = CMD.subtreeIds(P, idx, S.sel);
  S.sel.clear();
  mutate(() => CMD.removeTasks(P, del));
}
function duplicateSelection() {
  const tops = topMost(S.sel); if (!tops.length) return;
  let created = [];
  mutate(() => { created = CMD.duplicateTasks(P, idx, tops, newId); });
  S.sel = new Set(created); refreshSelection();
}
function indentSelection() {
  const tops = topMost(S.sel); if (!tops.length) return;
  mutate(() => CMD.indentTasks(P, idx, tops));
}
function outdentSelection() {
  const tops = topMost(S.sel).reverse(); if (!tops.length) return;
  mutate(() => CMD.outdentTasks(P, idx, tops));
}
function moveTasks(ids, tg) { mutate(() => CMD.moveTasks(P, idx, ids, tg)); }
function nudge(kind, dir) {
  if (S.selMarker && kind === 'move') { const m = P.markers.find(x => x.id === S.selMarker); if (m) mutate(() => CMD.shiftMarker(m, dir)); return; }
  if (!S.sel.size) return;
  const list = CMD.nudgeTargets(idx, S.sel, kind);
  if (!list.length) return;
  mutate(() => CMD.nudgeTasks(P, idx, list, kind, dir));
}
function setAllCollapsed(v) { CMD.setAllCollapsed(P, idx, v); scheduleAutosave(); renderAll(); }
/** Pinning is a view preference: saved with the file, but not an undo step and not an unsaved change. */
function togglePin(ids) {
  const h0 = pinH();
  const r = CMD.togglePins(P, idx, ids, maxPins());
  if (r === 'tooMany') { toast(`${maxPins()} lignes épinglées au maximum à cette taille de fenêtre.`, true); return; }
  if (r === 'none') return;
  scheduleAutosave(); renderAll();
  if (sc.scrollTop > 0) sc.scrollTop += pinH() - h0;   // the rows under the cursor do not jump
}
function toggleCollapse(id) { const t = T(id); if (!t) return; t.collapsed = !t.collapsed; scheduleAutosave(); renderAll(); }
function projectExtent() { return IX.projectExtent(P); }

function sampleProject() { return PROJ.sampleProject(todayN(), newId); }
