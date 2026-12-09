/* ============================================================
   4. INTERACTIONS : one drag controller for everything.
   pointermove only stores the position; a rAF loop computes the
   preview and touches only the dragged elements. The model and
   the full render change once, on pointer up.
   ============================================================ */
let D = null;
const floatEl = $('#float'), tipEl = $('#tip'), chipEl = $('#dragChip');
const chartPt = (cx, cy) => { const r = chart.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; };
const dayAt = x => V.start + Math.floor(x / S.ppd);
const rowAt = y => Math.floor(y / ROW);

function dragStart(d, e, capEl) {
  flushFocus(); hideTip(); closeLinkPop(); closeMenus();
  const p = chartPt(e.clientX, e.clientY);
  D = Object.assign({ pid: e.pointerId, cx: e.clientX, cy: e.clientY, x0: e.clientX, y0: e.clientY, sx: p.x, sy: p.y, alt: e.altKey, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, active: false, thr: 3, dirty: true, axes: 'x', capEl }, d);
  D.raf = requestAnimationFrame(dragTick);
}
/* Capture only when a drag really starts: capturing on press would retarget click and dblclick. */
/** True when this press must be ignored: a drag from another pointer is running. A stale drag from the same pointer is dropped. */
function busy(e) { if (!D) return false; if (e.pointerId !== D.pid) return true; cancelDrag(); return false; }
function activate() { try { D.capEl.setPointerCapture(D.pid); } catch { /* synthetic pointer */ } D.active = true; D.dirty = true; document.body.classList.add('dragging', 'drag-' + D.type); hideTip(); D.onStart?.(); }
const dragDist = () => Math.hypot(D.cx - D.x0, D.cy - D.y0);
function dragTick() {
  if (!D) return;
  if (!D.active && dragDist() >= D.thr) activate();
  if (D.active) { autoScrollStep(); if (D.dirty) { D.dirty = false; D.update(); } }
  if (D) D.raf = requestAnimationFrame(dragTick);
}
function autoScrollStep() {
  if (!D.axes) return;
  const r = sc.getBoundingClientRect(), M = 46, sp = t => Math.ceil(2 + 20 * t * t);
  const L = r.left + S.gw, R = r.left + sc.clientWidth, Tp = r.top + headH() + pinH(), B = r.top + sc.clientHeight;
  let dx = 0, dy = 0;
  if (D.axes.includes('x') && Math.abs(D.cx - D.x0) > 14) {
    if (D.cx < L + M) dx = -sp(clamp((L + M - D.cx) / M, 0, 1.4)); else if (D.cx > R - M) dx = sp(clamp((D.cx - (R - M)) / M, 0, 1.4));
  }
  if (D.axes.includes('y') && Math.abs(D.cy - D.y0) > 14) {
    if (D.cy < Tp + M) dy = -sp(clamp((Tp + M - D.cy) / M, 0, 1.4)); else if (D.cy > B - M) dy = sp(clamp((D.cy - (B - M)) / M, 0, 1.4));
  }
  if (dx) {
    const sl = sc.scrollLeft, W = chartW(), vw = vpW();
    if (dx > 0 && sl + vw + dx >= W - 4) { V.end += 45; applySizes(); drawWindow(); refreshSelectionClasses(); }
    else if (dx < 0 && sl + dx <= 4) { V.start -= 45; D.sx += 45 * S.ppd; applySizes(); sc.scrollLeft = sl + 45 * S.ppd; drawWindow(); refreshSelectionClasses(); D.onRebase?.(); }
    sc.scrollLeft += dx; D.dirty = true;
  }
  if (dy) { sc.scrollTop += dy; D.dirty = true; }
}
function endDrag() {
  if (!D) return;
  cancelAnimationFrame(D.raf);
  if (D.lp) clearTimeout(D.lp);
  if (D.active) try { D.capEl.releasePointerCapture(D.pid); } catch { /* already released */ }
  document.body.classList.remove('dragging', 'drag-' + D.type);
  for (const el of [...lyBars.querySelectorAll('.active,.drop'), ...pinBars.querySelectorAll('.active,.drop')]) el.classList.remove('active', 'drop');
  lyOver.innerHTML = ''; hOv.innerHTML = ''; pinOv.innerHTML = ''; floatEl.style.display = 'none'; chipEl.style.display = 'none';
  $('#dropLine').style.display = 'none'; $('#dropRow').style.display = 'none';
  S.mkOver.clear();
  D = null;
}
function cancelDrag() { if (!D) return; const was = D.active; D.onCancel?.(); endDrag(); if (was) renderAll(); }
function finishDrag() {
  if (!D) return;
  const d = D;
  if (!d.active && dragDist() >= d.thr) activate();
  if (d.active) { d.update(); const fn = d.commit; const leaf = d; endDrag(); fn?.call(leaf); }
  else { const fn = d.click; endDrag(); fn?.call(d); }
}
window.addEventListener('pointermove', e => { if (!D || e.pointerId !== D.pid) return; D.cx = e.clientX; D.cy = e.clientY; D.alt = e.altKey; D.shift = e.shiftKey; D.ctrl = e.ctrlKey || e.metaKey; D.dirty = true; });
window.addEventListener('pointerup', e => { if (!D || e.pointerId !== D.pid) return; D.cx = e.clientX; D.cy = e.clientY; D.alt = e.altKey; D.shift = e.shiftKey; finishDrag(); });
window.addEventListener('pointercancel', e => { if (D && e.pointerId === D.pid) cancelDrag(); });

/* --- Shared drag feedback ---------------------------------------------- */
function showFloat(html, xCenter, row) {
  if (floatEl.dataset.h !== html || floatEl.style.display === 'none') { floatEl.innerHTML = html; floatEl.dataset.h = html; floatEl.style.display = 'block'; }
  const r = chart.getBoundingClientRect(), box = sc.getBoundingClientRect();
  const fw = floatEl.offsetWidth, top = box.top + headH() + (D && D.pinIdx != null ? 0 : pinH());
  let y = r.top + row * ROW - 26; if (y < top + 2) y = r.top + (row + 1) * ROW + 4;
  if (D && D.pinIdx != null) y = pinChart.getBoundingClientRect().top + (D.pinIdx + 1) * ROW + 4;
  const x = clamp(r.left + xCenter - fw / 2, box.left + S.gw + 6, box.left + sc.clientWidth - fw - 8);
  floatEl.style.transform = `translate(${Math.round(x)}px,${Math.round(clamp(y, top + 2, innerHeight - 30))}px)`;
}
const rangeLabel = (s, e, t) => `${fr(s)} → ${fr(e)}<small>${t && t.kind === 'milestone' ? 'jalon' : durLong(P.settings.workingDays ? workdays(s, e) : e - s + 1)}</small>`;
function setHdrHi(s, e) {
  let el = hOv.firstElementChild;
  if (!el) { hOv.innerHTML = `<rect class="hdr-hi" y="0" height="${TIER1 + TIER2}"/>`; el = hOv.firstElementChild; }
  el.setAttribute('x', Xr(s)); el.setAttribute('width', Math.max(2, Xr(e + 1) - Xr(s)));
}
function setGuide(day) {
  for (const [ly, h] of [[lyOver, chartH()], [pinOv, pinH()]]) {
    let el = ly.querySelector('.guide');
    if (day == null) { if (el) el.remove(); continue; }
    if (!el) { ly.insertAdjacentHTML('beforeend', `<line class="guide" y1="0"/>`); el = ly.querySelector('.guide'); }
    const x = Xr(day) + .5; el.setAttribute('x1', x); el.setAttribute('x2', x); el.setAttribute('y2', h);
  }
}
function snapPoints(exclude) {
  const out = new Set();
  for (const t of P.tasks) { if (exclude.has(t.id) || isSummary(t) || t.start == null) continue; out.add(t.start); out.add(t.kind === 'milestone' ? t.start : t.end + 1); }
  for (const m of allMarkers()) { if (exclude.has(m.id)) continue; out.add(m.date); if (m.end != null) out.add(m.end + 1); }
  return [...out];
}
function nearestSnap(edges, raw, pts) {
  let best = null; const thr = Math.max(10 / S.ppd, .6);
  for (const e of edges) for (const p of pts) { const dist = Math.abs(e + raw - p); if (dist <= thr && (!best || dist < best.dist)) best = { delta: p - e, at: p, dist }; }
  return best;
}
/** Paint a date preview on the affected bars, parents, arrows and grid cells only. */
function paintPreview(over) {
  const leaf = computePush(over);
  // parents follow live
  const parents = new Set(); for (const id of leaf.keys()) for (const a of ancestors(T(id))) parents.add(a);
  const all = new Map(leaf);
  [...parents].sort((a, b) => idx.depth.get(b.id) - idx.depth.get(a.id)).forEach(g => {
    let s = Infinity, e = -Infinity;
    for (const k of kidsOf(g.id)) { const v = all.get(k.id) || k; if (v.start != null) { s = Math.min(s, v.start); e = Math.max(e, v.end); } }
    if (s !== Infinity) all.set(g.id, { start: s, end: e });
  });
  const prev = D.prevKeys || new Set();
  for (const id of prev) if (!all.has(id)) { const t = T(id); paintBar(id, t.start, t.end); paintCells(id, t.start, t.end); }
  for (const [id, v] of all) { paintBar(id, v.start, v.end); paintCells(id, v.start, v.end); }
  const seen = new Set();
  for (const id of new Set([...all.keys(), ...prev])) for (const list of [idx.succ.get(id), idx.pred.get(id)]) if (list) for (const d of list) {
    if (seen.has(d.id)) continue; seen.add(d.id);
    const el = depEls.get(d.id); if (!el) continue;
    const g = depGeom(d, all); if (!g) continue;
    const c = el.children, off = c.length === 3 ? 0 : -1;
    if (off === 0) c[0].setAttribute('d', g.line);
    c[1 + off].setAttribute('d', g.line); c[2 + off].setAttribute('d', g.head);
  }
  D.prevKeys = new Set(all.keys());
  D.leaf = leaf;
}
function paintBar(id, s, e, prog) {
  const t = T(id), ms = t.kind === 'milestone', x = ms ? Xr(s + .5) : Xr(s);
  for (const [el, i] of [[barEls.get(id), S.rowIndex.get(id)], [pinBarEls.get(id), S.pinIndex.get(id)]]) {
    if (!el) continue;
    el.setAttribute('transform', `translate(${x} ${i * ROW + barY(t)})`);
    if (!ms) { const w = barW(s, e); if (+el.getAttribute('data-w') !== w || prog != null) { el.innerHTML = barInner(t, w, prog ?? t.progress); el.setAttribute('data-w', w); el.classList.toggle('short', !isSummary(t) && w < 26); } }
  }
}
function paintCells(id, s, e) {
  const t = T(id);
  for (const row of [gridEls.get(id), pinGridEls.get(id)]) {
    if (!row) continue;
    row.querySelector('.c-start').textContent = fr(s); row.querySelector('.c-end').textContent = fr(e);
    row.querySelector('.c-dur').textContent = t.kind === 'milestone' ? '0 j' : durText(durationOf(t, s, e));
  }
}
const markActive = id => { barEls.get(id)?.classList.add('active'); pinBarEls.get(id)?.classList.add('active'); };
const markDrop = (id, on) => { barEls.get(id)?.classList.toggle('drop', on); pinBarEls.get(id)?.classList.toggle('drop', on); };
/** The pinned row under a screen position, if any. */
function pinRowAt(cy) { const n = S.pinRows.length; if (!n) return null; const top = pinChart.getBoundingClientRect().top; return cy >= top && cy < top + n * ROW ? S.pinRows[Math.floor((cy - top) / ROW)] : null; }
function renderGhosts(items) {
  for (const [ly, index] of [[lyOver, S.rowIndex], [pinOv, S.pinIndex]]) renderGhostsIn(ly, index, items);
}
function renderGhostsIn(ly, index, items) {
  let s = '';
  for (const it of items.slice(0, 200)) {
    const i = index.get(it.t.id); if (i == null) continue;
    if (it.t.kind === 'milestone') { const x = Xr(it.s + .5), y = i * ROW + 17; s += `<path class="ghost" d="M${x} ${y - 9}L${x + 9} ${y}L${x} ${y + 9}L${x - 9} ${y}Z"/>`; }
    else s += `<rect class="ghost" x="${Xr(it.s)}" y="${i * ROW + 7}" width="${barW(it.s, it.e)}" height="20" rx="5"/>`;
  }
  let g = ly.querySelector('.ghosts');
  if (!g) { ly.insertAdjacentHTML('afterbegin', '<g class="ghosts"></g>'); g = ly.querySelector('.ghosts'); }
  g.innerHTML = s;
}

/* --- Selection --------------------------------------------------------- */
function clearSelection() { S.sel.clear(); S.selDep = null; S.selMarker = null; S.anchor = null; refreshSelection(); }
function selectOnly(id) { S.sel = new Set([id]); S.selDep = null; S.selMarker = null; S.anchor = id; refreshSelection(); }
function toggleSel(id) { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); S.selDep = null; S.selMarker = null; S.anchor = id; refreshSelection(); }
function selectRange(id) { const a = S.rowIndex.get(S.anchor), b = S.rowIndex.get(id); if (a == null || b == null) return selectOnly(id); S.sel = new Set(S.rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r.t.id)); S.selDep = null; S.selMarker = null; refreshSelection(); }

/* --- Chart pointer entry point ------------------------------------------- */
chart.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || busy(e)) return;
  const tgt = e.target, z = tgt.dataset && tgt.dataset.z, barEl = tgt.closest('.bar');
  if (S.editing) commitEdit();
  if (z && barEl) return startBarDrag(barEl.dataset.id, z, e);
  const dep = tgt.closest('.dep');
  if (dep) return selectDep(dep.dataset.id, e);
  if (tgt.classList.contains('mk-hit')) return startMarkerDrag(tgt.dataset.mid, tgt.dataset.part, e, chart);
  startEmptyDrag(e);
});
function pressSelect(id, e) { if (!(e.ctrlKey || e.metaKey || e.shiftKey) && !S.sel.has(id)) selectOnly(id); else { S.selDep = null; S.selMarker = null; } }

function startBarDrag(id, z, e, fromPin) {
  const t = T(id); if (!t) return;
  if (z === 'dep') return startDepDrag(t, e);
  pressSelect(id, e);
  if (z === 'prog') startProgressDrag(t, e);
  else if (z === 'l' || z === 'r') startResize(t, z, e);
  else if ((e.ctrlKey || e.metaKey) && !fromPin) startReorder(id, e, chart, { thr: 5, click() { toggleSel(id); } });
  else startMove(t, e);
  if (fromPin && D) D.pinIdx = S.pinIndex.get(id);
}
const clickSelect = (id, d) => { if (d.ctrl || d.shift) toggleSel(id); else selectOnly(id); };

function startMove(t, e) {
  dragStart({
    type: 'move', id: t.id,
    onStart() {
      if (!S.sel.has(t.id)) { if (this.shift) S.sel.add(t.id); else S.sel = new Set([t.id]); refreshSelection(); }
      this.items = leavesOf(S.sel).map(x => ({ t: x, s: x.start, e: x.end }));
      const ex = new Set(this.items.map(i => i.t.id));
      this.snaps = snapPoints(ex);
      this.ps = t.start; this.pe = t.end;
      markActive(t.id);
      renderGhosts(this.items);
    },
    onRebase() { renderGhosts(this.items); },
    update() {
      const raw = (chartPt(this.cx, this.cy).x - this.sx) / S.ppd; let delta = Math.round(raw), guide = null, hint = '';
      if (this.alt) { const m = nearestMonday(this.ps + raw); delta = m - this.ps; guide = m; hint = 'semaine'; }
      else if (this.shift) { const edges = t.kind === 'milestone' ? [this.ps] : [this.ps, this.pe + 1]; const b = nearestSnap(edges, raw, this.snaps); if (b) { delta = b.delta; guide = b.at; hint = 'aimant'; } }
      const over = new Map(); for (const i of this.items) over.set(i.t.id, { start: i.s + delta, end: i.e + delta });
      paintPreview(over);
      setGuide(guide);
      const s = this.ps + delta, en = this.pe + delta, row = S.rowIndex.get(t.id) ?? 0;
      setHdrHi(s, en);
      const sign = delta > 0 ? '+' : '';
      const n = this.items.length;
      showFloat(`${rangeLabel(s, en, t)}${n > 1 ? `<small>${n} tâches · ${sign}${delta} j</small>` : ''}${hint ? `<small>${hint}</small>` : ''}`, (Xr(s) + Xr(en + 1)) / 2, row);
    },
    commit() { const leaf = this.leaf; if (leaf) mutate(() => assignDates(leaf)); else renderAll(); },
    click() { clickSelect(t.id, this); },
  }, e, chart);
}
function startResize(t, side, e) {
  dragStart({
    type: side, id: t.id, thr: 1,
    onStart() {
      if (!S.sel.has(t.id)) { S.sel = new Set([t.id]); refreshSelection(); }
      this.items = [{ t, s: t.start, e: t.end }]; this.snaps = snapPoints(new Set([t.id]));
      markActive(t.id); renderGhosts(this.items);
    },
    onRebase() { renderGhosts(this.items); },
    update() {
      const raw = (chartPt(this.cx, this.cy).x - this.sx) / S.ppd; let s = t.start, en = t.end, guide = null, hint = '';
      if (side === 'l') {
        if (this.alt) { s = nearestMonday(t.start + raw); guide = s; hint = 'semaine'; }
        else { s = t.start + Math.round(raw); if (this.shift) { const b = nearestSnap([t.start], raw, this.snaps); if (b) { s = b.at; guide = b.at; hint = 'aimant'; } } }
        s = Math.min(s, t.end);
      } else {
        if (this.alt) { const m = nearestMonday(t.end + 1 + raw); en = m - 1; guide = m; hint = 'semaine'; }
        else { en = t.end + Math.round(raw); if (this.shift) { const b = nearestSnap([t.end + 1], raw, this.snaps); if (b) { en = b.at - 1; guide = b.at; hint = 'aimant'; } } }
        en = Math.max(en, t.start);
      }
      paintPreview(new Map([[t.id, { start: s, end: en }]]));
      setGuide(guide); setHdrHi(side === 'l' ? s : en, side === 'l' ? s : en);
      showFloat(`${rangeLabel(s, en, t)}${hint ? `<small>${hint}</small>` : ''}`, (Xr(s) + Xr(en + 1)) / 2, S.rowIndex.get(t.id) ?? 0);
    },
    commit() { const leaf = this.leaf; if (leaf) mutate(() => assignDates(leaf)); else renderAll(); },
    click() { clickSelect(t.id, this); },
  }, e, chart);
}
function startProgressDrag(t, e) {
  dragStart({
    type: 'prog', id: t.id, thr: 1,
    onStart() { markActive(t.id); },
    update() {
      const x = chartPt(this.cx, this.cy).x, w = barW(t.start, t.end), base = Xr(t.start);
      let v = clamp((x - base) / w * 100, 0, 100); v = this.alt ? Math.round(v) : Math.round(v / 5) * 5;
      this.val = v; paintBar(t.id, t.start, t.end, v);
      showFloat(`Avancement : ${v} %`, base + w * v / 100, S.rowIndex.get(t.id) ?? 0);
    },
    commit() { const v = this.val; mutate(() => { t.progress = v; }); },
  }, e, chart);
}
function startDepDrag(from, e) {
  const i = S.rowIndex.get(from.id), ms = from.kind === 'milestone';
  dragStart({
    type: 'dep', id: from.id, axes: 'xy', thr: 2,
    onStart() { lyOver.insertAdjacentHTML('beforeend', '<path class="dep-tmp"/>'); markActive(from.id); },
    update() {
      const p = chartPt(this.cx, this.cy), r = pinRowAt(this.cy) || S.rows[rowAt(p.y)], tg = r && r.t;
      const x0 = ms ? Xr(from.start + .5) + 12 : Xr(from.end + 1) + 4, y0 = i * ROW + ROW / 2;
      const c = Math.max(24, Math.abs(p.x - x0) / 2);
      lyOver.querySelector('.dep-tmp')?.setAttribute('d', `M${x0} ${y0}C${x0 + c} ${y0} ${p.x - c} ${p.y} ${p.x} ${p.y}`);
      if (this.tg && this.tg !== tg) markDrop(this.tg.id, false);
      this.tg = tg && tg.id !== from.id ? tg : null;
      this.err = this.tg ? depError(from, this.tg) : null;
      if (this.tg) markDrop(this.tg.id, !this.err);
    },
    commit() { if (!this.tg) return; if (this.err) return toast(this.err, true); addDep(from.id, this.tg.id); },
  }, e, chart);
}
function depError(a, b) {
  if (isSummary(a) || isSummary(b)) return 'Les liens se créent entre tâches ou jalons, pas sur les groupes.';
  if (b.start == null || a.start == null) return "Cette tâche n'a pas encore de dates.";
  if (P.deps.some(d => d.from === a.id && d.to === b.id)) return 'Ce lien existe déjà.';
  if (wouldCycle(a.id, b.id)) return 'Ce lien créerait une boucle de dépendances.';
  return null;
}
function addDep(from, to) { mutate(() => { P.deps.push({ id: newId('d'), from, to }); reindex(); pushFrom([from]); }); }
function selectDep(id, e) {
  flushFocus(); S.sel.clear(); S.selMarker = null; S.selDep = id; refreshSelection(); openLinkPop(id, e.clientX, e.clientY);
}
function startMarkerDrag(mid, part, e, cap) {
  const m0 = P.markers.find(x => x.id === mid); if (!m0) return;
  const pressPart = m0.end == null ? 'm' : part;
  dragStart({
    type: 'marker', id: mid, thr: 2,
    onStart() { this.snaps = snapPoints(new Set([mid])); },
    update() {
      const raw = (chartPt(this.cx, this.cy).x - this.sx) / S.ppd;
      const base = pressPart === 'r' ? m0.end + 1 : m0.date;
      let nb = base + Math.round(raw), guide = null;
      if (this.alt) { nb = nearestMonday(base + raw); guide = nb; }
      else if (this.shift) { const b = nearestSnap([base], raw, this.snaps); if (b) { nb = b.at; guide = b.at; } }
      const delta = nb - base; let date = m0.date, end = m0.end;
      if (pressPart === 'm') { date += delta; if (end != null) end += delta; }
      else if (pressPart === 'l') date = Math.min(m0.date + delta, m0.end);
      else end = Math.max(m0.end + delta, m0.date);
      this.val = { date, end };
      S.mkOver.set(mid, this.val);
      lyMarkers.innerHTML = markersMarkup(chartH()); hPills.innerHTML = pillsMarkup(headH() - 1);
      if (S.pinRows.length) pinMarkers.innerHTML = markersMarkup(pinH(), true);
      refreshMarkerSel();
      setGuide(guide); setHdrHi(date, end ?? date);
      showFloat(end != null ? `${fr(date)} → ${fr(end)}` : fr(date), Xr(date), rowAt(sc.scrollTop) + 1);
    },
    commit() { const v = this.val; if (v) mutate(() => { const m = P.markers.find(x => x.id === mid); m.date = v.date; m.end = v.end; }); else renderAll(); },
    click() { S.sel.clear(); S.selDep = null; S.selMarker = mid; refreshSelection(); },
  }, e, cap);
}
function refreshMarkerSel() { for (const el of lyMarkers.children) el.classList.toggle('sel', el.dataset.mk === S.selMarker); for (const el of hPills.querySelectorAll('.pill')) el.classList.toggle('sel', el.dataset.mid === S.selMarker); }

function startEmptyDrag(e) {
  if (e.pointerType === 'touch') return startPan(e);
  if (e.shiftKey || e.ctrlKey || e.metaKey) return startRubber(e);
  startDraw(e);
}
function startPan(e) {
  dragStart({
    type: 'pan', axes: '', thr: 8, sl0: sc.scrollLeft, st0: sc.scrollTop,
    onStart() { clearTimeout(this.lp); this.lp = null; },
    update() { sc.scrollLeft = this.sl0 - (this.cx - this.x0); sc.scrollTop = this.st0 - (this.cy - this.y0); },
    click() { clearSelection(); },
  }, e, chart);
  D.lp = setTimeout(() => { if (D && D.type === 'pan' && !D.active) { const ev = { pointerId: D.pid, clientX: D.cx, clientY: D.cy, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false }; endDrag(); navigator.vibrate?.(15); startDraw(ev); D.thr = 3; } }, 380);
}
function startDraw(e) {
  const p = chartPt(e.clientX, e.clientY), rowI = Math.max(0, rowAt(p.y));
  dragStart({
    type: 'draw', thr: 4, rowI,
    onStart() { lyOver.insertAdjacentHTML('beforeend', `<rect class="draw-ghost" rx="5" height="20" y="${rowI * ROW + 7}"/>`); this.snaps = snapPoints(new Set()); },
    update() {
      const x = chartPt(this.cx, this.cy).x; const a = dayAt(this.sx), b = dayAt(x);
      let s = Math.min(a, b), en = Math.max(a, b), guide = null;
      if (this.alt) { s = monday(s); en = monday(en) + 6; guide = b >= a ? en + 1 : s; }
      else if (this.shift) { const dir = b >= a; const hit = nearestSnap([dir ? en + 1 : s], 0, this.snaps); if (hit) { if (dir) en = Math.max(s, hit.at - 1); else s = Math.min(en, hit.at); guide = hit.at; } }
      this.s = s; this.e = en;
      const g = lyOver.querySelector('.draw-ghost'); if (g) { g.setAttribute('x', Xr(s)); g.setAttribute('width', barW(s, en)); }
      setGuide(guide); setHdrHi(s, en);
      showFloat(rangeLabel(s, en), (Xr(s) + Xr(en + 1)) / 2, rowI);
    },
    commit() { createFromDraw(rowI, this.s, this.e); },
    click() { clearSelection(); },
  }, e, chart);
}
function createFromDraw(rowI, s, e) {
  const r = S.rows[rowI];
  if (r && r.t.kind === 'task' && r.t.start == null && !isSummary(r.t)) { const t = r.t; mutate(() => { t.start = s; t.end = e; }); selectOnly(t.id); return t; }
  const t = mkTask({ start: s, end: e });
  let pt;
  if (r) pt = isSummary(r.t) ? { parent: r.t.id, after: null } : { parent: T(r.t.parent)?.id ?? null, after: r.t.id };
  else { const roots = kidsOf(null), last = roots[roots.length - 1]; pt = last && isSummary(last) ? { parent: last.id, after: null } : { parent: null, after: null }; }
  mutate(() => placeTask(t, pt));
  selectOnly(t.id); revealRow(t.id); editCell(t.id, 'name');
  return t;
}
function startRubber(e) {
  const base = (e.ctrlKey || e.metaKey || e.shiftKey) ? new Set(S.sel) : new Set();
  dragStart({
    type: 'rubber', axes: 'xy', thr: 4,
    onStart() { lyOver.insertAdjacentHTML('beforeend', '<rect class="rubber"/>'); },
    update() {
      const p = chartPt(this.cx, this.cy); p.y = Math.max(p.y, sc.scrollTop);
      const x0 = Math.min(this.sx, p.x), x1 = Math.max(this.sx, p.x), y0 = Math.min(this.sy, p.y), y1 = Math.max(this.sy, p.y);
      const g = lyOver.querySelector('.rubber'); if (g) { g.setAttribute('x', x0); g.setAttribute('y', y0); g.setAttribute('width', x1 - x0); g.setAttribute('height', y1 - y0); }
      const sel = new Set(base);
      const a = Math.max(0, rowAt(y0)), b = Math.min(S.rows.length - 1, rowAt(y1));
      for (let i = a; i <= b; i++) { const t = S.rows[i].t; if (t.start == null || isSummary(t)) continue; const bx0 = t.kind === 'milestone' ? Xr(t.start + .5) - 9 : Xr(t.start), bx1 = t.kind === 'milestone' ? bx0 + 18 : Xr(t.end + 1); if (bx1 >= x0 && bx0 <= x1) sel.add(t.id); }
      S.sel = sel; S.selDep = null; S.selMarker = null; refreshSelectionClasses();
    },
    commit() { refreshSelection(); },
    click() { clearSelection(); },
  }, e, chart);
}
/* Row reordering, shared by grid rows and Ctrl+drag on a bar */
function startReorder(id, e, cap, extra = {}) {
  dragStart(Object.assign({
    type: 'reorder', axes: 'y', thr: 5, id,
    onStart() {
      if (!S.sel.has(id)) { S.sel = new Set([id]); refreshSelection(); }
      this.moved = topMost(S.sel);
      this.block = new Set(); for (const t of this.moved) { this.block.add(t.id); descendants(t).forEach(d => this.block.add(d.id)); }
      chipEl.textContent = this.moved.length > 1 ? `${this.moved.length} éléments` : this.moved[0].name;
      chipEl.style.display = 'block';
    },
    update() {
      chipEl.style.transform = `translate(${this.cx + 12}px,${this.cy + 10}px)`;
      const y = Math.max(chartPt(this.cx, this.cy).y, sc.scrollTop), n = S.rows.length;
      const line = $('#dropLine'), band = $('#dropRow');
      let i = rowAt(y), tg = null, lineRow = null, lvl = 0;
      if (i >= n) { tg = { mode: 'end' }; lineRow = n; }
      else if (i >= 0) {
        const r = S.rows[i], frac = (y - i * ROW) / ROW;
        if (!this.block.has(r.t.id)) {
          const can = isSummary(r.t);
          const mode = can ? (frac < .28 ? 'before' : frac > .72 ? 'after' : 'inside') : (frac < .5 ? 'before' : 'after');
          const openKids = r.has && !r.t.collapsed;
          tg = { mode, id: r.t.id, hasOpenKids: openKids };
          if (mode === 'inside') lineRow = null; else { lineRow = mode === 'before' ? i : i + 1; lvl = mode === 'after' && openKids ? r.lvl + 1 : r.lvl; }
          if (mode === 'inside') { band.style.display = 'block'; band.style.top = i * ROW + 'px'; } else band.style.display = 'none';
        } else band.style.display = 'none';
      }
      if (lineRow == null) line.style.display = 'none';
      else { line.style.display = 'block'; line.style.top = (lineRow * ROW - 1) + 'px'; line.style.left = (S.colW.wbs + lvl * 16) + 'px'; band.style.display = 'none'; }
      let l = lyOver.querySelector('.drop-l');
      if (lineRow != null) { if (!l) { lyOver.insertAdjacentHTML('beforeend', '<line class="drop-l" x1="0"/>'); l = lyOver.querySelector('.drop-l'); } const yy = lineRow * ROW; l.setAttribute('y1', yy); l.setAttribute('y2', yy); l.setAttribute('x2', chartW()); }
      else if (l) l.remove();
      this.tg = tg;
    },
    commit() { if (this.tg) moveTasks(this.moved.map(t => t.id), this.tg); else renderAll(); },
  }, extra), e, cap);
}

/* A long press must not open the browser's context menu: it would cancel the gesture. */
chart.addEventListener('contextmenu', e => { if (D || S.lastPT === 'touch') e.preventDefault(); });

/* --- Header: marker pills and double-click to add ---------------------- */
hdr.addEventListener('pointerdown', e => {
  if (busy(e)) return;
  const p = e.target.closest('.pill');
  if (p && !p.classList.contains('builtin')) startMarkerDrag(p.dataset.mid, 'm', e, hdr);
});
hdr.addEventListener('dblclick', e => {
  const p = e.target.closest('.pill');
  if (p) { if (p.classList.contains('builtin')) openPanel('markers'); else openPanel('marker', p.dataset.mid); return; }
  const r = hdr.getBoundingClientRect(); addMarker(dayAt(e.clientX - r.left));
});

/* --- Chart: hover, tooltip, double-click ---------------------------------- */
let hoverRow = -1, tipTimer = 0, tipFor = null;
function setHover(i) {
  if (i === hoverRow) return;
  const prev = S.rows[hoverRow]; if (prev) gridEls.get(prev.t.id)?.classList.remove('hover');
  hoverRow = i; const r = S.rows[i];
  if (r) { rowHover.setAttribute('y', i * ROW); rowHover.style.display = ''; gridEls.get(r.t.id)?.classList.add('hover'); } else rowHover.style.display = 'none';
}
function tipHTML(t) {
  const row = (k, v) => v === '' || v == null ? '' : `<tr><td>${k}</td><td>${esc(v)}</td></tr>`;
  const ms = t.kind === 'milestone';
  return `<b>${esc(t.name)}</b><table>${ms ? row('Date', fr(t.start)) : row('Début', fr(t.start)) + row('Fin', fr(t.end)) + row('Durée', durLong(durationOf(t)))}${ms ? '' : row('Avancement', t.progress + ' %')}${row('Responsable', t.owner)}</table>`;
}
function moveTip(cx, cy) { const w = tipEl.offsetWidth, h = tipEl.offsetHeight; tipEl.style.transform = `translate(${Math.round(cx + 14 + w > innerWidth - 8 ? cx - w - 14 : cx + 14)}px,${Math.round(cy + 18 + h > innerHeight - 8 ? cy - h - 12 : cy + 18)}px)`; }
function hideTip() { clearTimeout(tipTimer); tipFor = null; tipEl.style.display = 'none'; }
chart.addEventListener('pointermove', e => {
  if (D) return;
  setHover(rowAt(chartPt(e.clientX, e.clientY).y));
  barTip(e);
});
function barTip(e) {
  if (D) return;
  const el = e.target.closest('.bar'), z = e.target.dataset && e.target.dataset.z;
  if (e.pointerType !== 'touch' && el && z === 'move') {
    if (tipFor !== el.dataset.id) { hideTip(); tipFor = el.dataset.id; const id = tipFor, cx = e.clientX, cy = e.clientY; tipTimer = setTimeout(() => { const t = T(id); if (t && !D) { tipEl.innerHTML = tipHTML(t); tipEl.style.display = 'block'; moveTip(cx, cy); } }, 280); }
    else if (tipEl.style.display === 'block') moveTip(e.clientX, e.clientY);
  } else if (tipFor) hideTip();
}
chart.addEventListener('pointerleave', () => { setHover(-1); hideTip(); });
chart.addEventListener('dblclick', e => {
  const barEl = e.target.closest('.bar'), z = e.target.dataset && e.target.dataset.z;
  if (barEl && z) { selectOnly(barEl.dataset.id); openPanel('task', barEl.dataset.id); return; }
  if (e.target.classList.contains('mk-hit')) { openPanel('marker', e.target.dataset.mid); return; }
  if (e.target.closest('.dep')) return;
  const p = chartPt(e.clientX, e.clientY), i = rowAt(p.y), d = dayAt(p.x), r = S.rows[i];
  if (r && r.t.kind === 'task' && r.t.start == null && !isSummary(r.t)) { const t = r.t; mutate(() => { t.start = d; t.end = d + 4; }); selectOnly(t.id); return; }
  createFromDraw(i, d, d + 4);
});

/* --- Grid --------------------------------------------------------------- */
gridRows.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || busy(e)) return;
  if (e.target.closest('input,[data-act]')) return;
  const rowEl = e.target.closest('.row'); if (!rowEl) return;
  const id = rowEl.dataset.id;
  if (S.editing) commitEdit();
  if (e.pointerType === 'touch' && !e.target.closest('.grip')) return;
  if (!(e.ctrlKey || e.metaKey || e.shiftKey) && !S.sel.has(id)) selectOnly(id);
  const ev = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
  startReorder(id, e, gridRows, { click() { if (ev.shift) selectRange(id); else if (ev.ctrl) toggleSel(id); else selectOnly(id); } });
});
gridRows.addEventListener('click', e => {
  const act = e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'add') { S.sel.clear(); addItem('task'); return; }
    const id = act.closest('.row').dataset.id;
    if (a === 'toggle') toggleCollapse(id);
    if (a === 'pin') togglePin([id]);
    if (a === 'color') openColorPop(id, act);
    return;
  }
  if (e.pointerType === 'touch' || S.lastPT === 'touch') { const r = e.target.closest('.row'); if (r && r.dataset.id) selectOnly(r.dataset.id); }
});
window.addEventListener('pointerdown', e => { S.lastPT = e.pointerType; }, true);
gridRows.addEventListener('dblclick', e => {
  const cell = e.target.closest('[data-f]'), rowEl = e.target.closest('.row');
  if (!cell || !rowEl || e.target.closest('[data-act]')) return;
  editCell(rowEl.dataset.id, cell.dataset.f);
});
gridRows.addEventListener('pointermove', e => { if (D) return; const r = e.target.closest('.row'); if (r && r.dataset.id != null) setHover(S.rowIndex.get(r.dataset.id)); });
gridRows.addEventListener('pointerleave', () => setHover(-1));

/* Inline cell editor */
const EDIT_ORDER = ['name', 'owner', 'start', 'end', 'dur'];
function editableF(t, f) { if (isSummary(t) && f !== 'name' && f !== 'owner') return false; if (t.kind === 'milestone' && (f === 'end' || f === 'dur')) return false; return true; }
function revealRow(id) { const i = S.rowIndex.get(id); if (i == null) return; const y = i * ROW, st = sc.scrollTop, h = vpH(); if (y < st) sc.scrollTop = y; else if (y + ROW > st + h) sc.scrollTop = y + ROW - h; onScroll(); }
function editCell(id, f, pin) {
  const t = T(id); if (!t) return;
  if (S.editing) commitEdit();
  if (!editableF(t, f)) { if (isSummary(t)) toast('Ces dates sont calculées à partir des sous-tâches.'); return; }
  if (!pin) revealRow(id);
  const rowEl = (pin ? pinGridEls : gridEls).get(id); if (!rowEl) return;
  const cell = rowEl.querySelector(`[data-f="${f}"]`); if (!cell) return;
  const val = f === 'name' ? t.name : f === 'owner' ? t.owner : f === 'start' ? fr(t.start) : f === 'end' ? fr(t.end) : String(durationOf(t) ?? '');
  const inp = document.createElement('input'); inp.className = 'cell-input'; inp.value = val; inp.type = 'text'; inp.setAttribute('aria-label', f);
  const ed = { id, f, inp, orig: val };
  if (f === 'name') { const lbl = cell.querySelector('.lbl'); lbl.replaceWith(inp); inp.style.flex = '1'; } else { cell.textContent = ''; cell.style.padding = '0 3px'; cell.appendChild(inp); }
  S.editing = ed;
  inp.focus(); inp.select();
  inp.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); commitEdit(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); S.editing = null; renderAll(); }
    else if (ev.key === 'Tab') {
      ev.preventDefault();
      const dir = ev.shiftKey ? -1 : 1; let i = EDIT_ORDER.indexOf(f) + dir;
      while (EDIT_ORDER[i] && !editableF(t, EDIT_ORDER[i])) i += dir;
      commitEdit(); if (EDIT_ORDER[i]) editCell(id, EDIT_ORDER[i], pin);
    }
  });
  inp.addEventListener('blur', () => { if (S.editing === ed) commitEdit(); });
}
function commitEdit() {
  const ed = S.editing; if (!ed) return;
  S.editing = null;
  if (ed.inp.value === ed.orig) { renderAll(); return; }
  setField(ed.id, ed.f, ed.inp.value);
}
/** Commit whatever text field has focus before a pointer gesture re-renders things. */
function flushFocus() { const a = document.activeElement; if (a && a.matches('input,textarea,select') && a.id !== 'search') a.blur(); }

/* --- Pinned rows: same gestures as the plan, without vertical ones -------- */
pinChart.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || busy(e)) return;
  const z = e.target.dataset && e.target.dataset.z, barEl = e.target.closest('.bar');
  if (S.editing) commitEdit();
  if (z && barEl) startBarDrag(barEl.dataset.id, z, e, true);
});
pinChart.addEventListener('click', e => { if (!e.target.closest('.bar') || !e.target.dataset.z) clearSelection(); });
pinChart.addEventListener('dblclick', e => { const b = e.target.closest('.bar'); if (b && e.target.dataset.z) { selectOnly(b.dataset.id); openPanel('task', b.dataset.id); } });
pinChart.addEventListener('pointermove', barTip);
pinChart.addEventListener('pointerleave', hideTip);
pinChart.addEventListener('contextmenu', e => { if (D || S.lastPT === 'touch') e.preventDefault(); });
pinRowsEl.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('input,[data-act]')) return;
  const r = e.target.closest('.row'); if (!r) return;
  if (S.editing) commitEdit();
  if (e.ctrlKey || e.metaKey) toggleSel(r.dataset.id); else if (e.shiftKey) selectRange(r.dataset.id); else selectOnly(r.dataset.id);
});
pinRowsEl.addEventListener('click', e => {
  const act = e.target.closest('[data-act]'); if (!act) return;
  const id = act.closest('.row').dataset.id;
  if (act.dataset.act === 'pin') togglePin([id]);
  if (act.dataset.act === 'color') openColorPop(id, act);
});
pinRowsEl.addEventListener('dblclick', e => {
  const cell = e.target.closest('[data-f]'), r = e.target.closest('.row');
  if (cell && r && !e.target.closest('[data-act]')) editCell(r.dataset.id, cell.dataset.f, true);
});

/* --- Column resizing: the grid grows or shrinks with the column, so the other columns stay put --- */
const COL_MIN = { wbs: 40, name: 80, owner: 40, start: 60, end: 60, dur: 36 };
const COL_HEAD = { wbs: 'N°', name: 'Tâche', owner: 'Responsable', start: 'Début', end: 'Fin', dur: 'Durée' };
const gwMax = () => Math.max(260, sc.clientWidth - 160);
const gridInnerW = () => S.gw - 1;   // the grid pane has a 1px right border
const shownColW = k => k === 'name' ? Math.max(S.colW.name, gridInnerW() - COL_KEYS.reduce((a, c) => a + (c === 'name' ? 0 : S.colW[c]), 0)) : S.colW[k];
function colContext(key) {
  const i = COL_KEYS.indexOf(key), shown = COL_KEYS.map(shownColW);
  return { key, w0: shown[i], gw0: S.gw, left: shown.slice(0, i).reduce((a, b) => a + b, 0), clipped: shown.reduce((a, b) => a + b, 0) > gridInnerW() + .5 };
}
function setColW(ctx, w) {
  w = Math.round(clamp(w, COL_MIN[ctx.key], 2400));
  let g;
  if (ctx.clipped) g = Math.max(ctx.gw0, Math.min(gwMax(), ctx.left + w + 24));   // right-hand columns were already cut off by a narrow grid
  else {
    g = ctx.gw0 + w - ctx.w0;
    if (g > gwMax() && w > ctx.w0) { w = Math.max(ctx.w0, w - (g - gwMax())); g = ctx.gw0 + w - ctx.w0; }
    if (g < 180) { w += 180 - g; g = 180; }
  }
  S.colW[ctx.key] = w; S.gw = g;
  applyCols(); document.documentElement.style.setProperty('--gw', S.gw + 'px');
}
/** Width that shows every value of a column in full, for all rows (not only the rendered ones). */
function colContentW(key) {
  const F = `13px ${FONT}`, B = `600 13px ${FONT}`, N = `12.5px ${FONT}`;
  let m = Math.ceil(textW(COL_HEAD[key], `600 11.5px ${FONT}`)) + 28;
  for (const r of [...S.rows, ...S.pinRows]) {
    const t = r.t, sum = isSummary(t);
    let w = 0;
    if (key === 'name') w = 2 + r.lvl * 16 + 5 + 18 + 5 + (sum || t.kind === 'milestone' ? 16 : 0) + textW(t.name, sum ? B : F) + 5 + 20 + 8;
    else if (key === 'owner') w = textW(t.owner || '', sum ? B : F) + 16;
    else if (key === 'start') w = textW(fr(t.start), N) + 16;
    else if (key === 'end') w = textW(fr(t.end), N) + 16;
    else if (key === 'dur') w = textW(t.kind === 'milestone' ? '0 j' : durText(durationOf(t)), N) + 16;
    else w = 2 + 15 + textW(String(idx.wbs.get(t.id)), `11.5px ${FONT}`) + 8;
    m = Math.max(m, Math.ceil(w) + 2);
  }
  return m;
}
$('#corner').addEventListener('pointerdown', e => {
  const h = e.target.closest('.col-rs');
  if (!h || (e.pointerType === 'mouse' && e.button !== 0) || busy(e)) return;
  const ctx = colContext(h.dataset.col), saved = { ...S.colW }, gw0 = S.gw;
  dragStart({
    type: 'col', axes: '', thr: 1,
    update() { setColW(ctx, ctx.w0 + this.cx - this.x0); },
    commit() { renderAll(); scheduleAutosave(); },
    onCancel() { S.colW = saved; S.gw = gw0; },
  }, e, $('#corner'));
});
$('#corner').addEventListener('dblclick', e => {
  const h = e.target.closest('.col-rs'); if (!h) return;
  setColW(colContext(h.dataset.col), colContentW(h.dataset.col));
  renderAll(); scheduleAutosave();
});

/* --- Splitter ------------------------------------------------------------ */
$('#split').addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || busy(e)) return;
  const gw0 = S.gw;
  dragStart({
    type: 'splitter', axes: '', thr: 1,
    update() { S.gw = clamp(gw0 + this.cx - this.x0, 180, Math.max(260, sc.clientWidth - 160)); document.documentElement.style.setProperty('--gw', S.gw + 'px'); },
    commit() { renderAll(); scheduleAutosave(); },
    onCancel() { S.gw = gw0; document.documentElement.style.setProperty('--gw', S.gw + 'px'); },
  }, e, $('#split'));
});

/* --- Zoom & navigation ---------------------------------------------------- */
function setZoom(ppd, anchorDay, anchorVX) {
  ppd = clamp(ppd, .5, 90);
  const vw = vpW();
  if (anchorDay == null) { anchorDay = V.start + (sc.scrollLeft + vw / 2) / S.ppd; anchorVX = vw / 2; }
  S.ppd = ppd;
  renderAll();
  sc.scrollLeft = (anchorDay - V.start) * S.ppd - anchorVX;
  onScroll(); scheduleAutosave();
}
function fitProject() {
  const e = projectExtent(), days = e.max - e.min + 1, vw = vpW();
  S.ppd = clamp((vw - 150) / days, .5, 90);
  renderAll();
  sc.scrollLeft = Math.max(0, (e.min - V.start) * S.ppd - 24);
  onScroll(); scheduleAutosave();
}
function goToday() {
  const d = todayN();
  V.start = Math.min(V.start, d - 45); V.end = Math.max(V.end, d + 60);
  renderAll();
  sc.scrollLeft = Math.max(0, (d - V.start) * S.ppd - vpW() / 3);
  onScroll();
}
let wheelAcc = 0, wheelRaf = 0, wheelEv = null;
sc.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  wheelAcc += clamp(e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, -160, 160); wheelEv = e;
  if (wheelRaf) return;
  wheelRaf = requestAnimationFrame(() => {
    wheelRaf = 0;
    const r = chart.getBoundingClientRect(), x = clamp(wheelEv.clientX - r.left, sc.scrollLeft, sc.scrollLeft + vpW());
    setZoom(S.ppd * Math.exp(-wheelAcc * .0016), V.start + x / S.ppd, x - sc.scrollLeft);
    wheelAcc = 0;
  });
}, { passive: false });
sc.addEventListener('scroll', onScroll, { passive: true });

/* --- Keyboard ------------------------------------------------------------- */
document.addEventListener('keydown', e => {
  if (D) {
    if (e.key === 'Escape') { e.preventDefault(); cancelDrag(); return; }
    if (e.key === 'Alt' || e.key === 'Shift' || e.key === 'Control') { e.preventDefault(); D.alt = e.altKey; D.shift = e.shiftKey; D.ctrl = e.ctrlKey; D.dirty = true; return; }
    if (e.altKey) e.preventDefault();
    return;
  }
  const inField = e.target.matches && e.target.matches('input,textarea,select');
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
  if (mod && k === 'o') { e.preventDefault(); openProject(); return; }
  if ($('#modalBack').style.display === 'flex') { if (e.key === 'Escape') closeModal(); return; }
  if (inField) { if (e.key === 'Escape') e.target.blur(); return; }
  if (mod && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSelection(); return; }
  if (mod && k === 'a') { e.preventDefault(); S.sel = new Set(S.rows.map(r => r.t.id)); refreshSelection(); return; }
  switch (e.key) {
    case 'ArrowLeft': case 'ArrowRight': {
      if (!S.sel.size && !S.selMarker) return;
      e.preventDefault();
      nudge(e.shiftKey ? 'end' : e.altKey ? 'start' : 'move', e.key === 'ArrowLeft' ? -1 : 1);
      break;
    }
    case 'ArrowUp': case 'ArrowDown': {
      if (!S.sel.size) return;
      e.preventDefault();
      const ids = [...S.sel].map(id => S.rowIndex.get(id)).filter(v => v != null);
      if (!ids.length) return;
      const i = clamp((e.key === 'ArrowUp' ? Math.min(...ids) - 1 : Math.max(...ids) + 1), 0, S.rows.length - 1);
      selectOnly(S.rows[i].t.id); revealRow(S.rows[i].t.id);
      break;
    }
    case 'Delete': case 'Backspace': e.preventDefault(); deleteSelection(); break;
    case 'Tab': if (S.sel.size) { e.preventDefault(); if (e.shiftKey) outdentSelection(); else indentSelection(); } break;
    case 'Enter': if (S.sel.size) { e.preventDefault(); openPanel('task', [...S.sel][0]); } break;
    case 'p': case 'P': if (S.sel.size && !mod && !e.altKey) { e.preventDefault(); togglePin(S.sel); } break;
    case 'F2': if (S.sel.size) { e.preventDefault(); editCell([...S.sel][0], 'name'); } break;
    case 'Insert': e.preventDefault(); addItem('task'); break;
    case 'Escape': closeMenus(); closeLinkPop(); if (S.sel.size || S.selDep || S.selMarker) clearSelection(); else if (S.panel.mode) closePanel(); break;
    case '?': showHelp(); break;
  }
});
document.addEventListener('keyup', e => {
  if (D && (e.key === 'Alt' || e.key === 'Shift' || e.key === 'Control')) { e.preventDefault(); D.alt = e.altKey; D.shift = e.shiftKey; D.ctrl = e.ctrlKey; D.dirty = true; return; }
  if (e.key === 'Alt') e.preventDefault();
});
