/* ============================================================
   5. PANELS, POPOVERS, MODALS
   ============================================================ */
function toast(msg, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => el.remove(), err ? 4800 : 2600); }
let modalResolve = null;
/** buttons: [{label, value, cls}] → Promise of the value clicked (null on Escape). bodyHTML must be pre-escaped. */
function showModal(title, bodyHTML, buttons) {
  $('#modalTitle').textContent = title; $('#modalBody').innerHTML = bodyHTML;
  const foot = $('#modalFoot'); foot.innerHTML = '';
  return new Promise(res => {
    modalResolve = res;
    buttons.forEach(b => { const el = document.createElement('button'); el.className = 'btn ' + (b.cls || 'outline'); el.textContent = b.label; el.onclick = () => closeModal(b.value); foot.appendChild(el); });
    $('#modalBack').style.display = 'flex';
    foot.lastChild?.focus();
  });
}
function closeModal(v = null) { $('#modalBack').style.display = 'none'; const r = modalResolve; modalResolve = null; r?.(v); }
function showHelp() {
  const row = (k, d) => `<div>${k}</div><div>${d}</div>`, K = s => s.split('+').map(x => `<kbd>${x}</kbd>`).join(' ');
  showModal('Aide et raccourcis', `<div class="keys">
  ${row('Glisser une barre', 'Déplacer (bords : début / fin, triangle : avancement, point : lien)')}
  ${row('Glisser dans le vide', 'Dessiner une barre · double-clic : tâche rapide')}
  ${row(K('Alt') + ' en glissant', 'Aligner sur la semaine')}
  ${row(K('Maj') + ' en glissant', 'Aimanter aux bords des tâches et repères')}
  ${row(K('Ctrl') + ' / ' + K('Maj') + ' + clic', 'Sélection multiple')}
  ${row(K('Maj') + ' + glisser (vide)', 'Sélection au lasso')}
  ${row(K('Ctrl') + ' + glisser barre', 'Réordonner verticalement')}
  ${row(K('←') + ' ' + K('→'), 'Décaler de 1 jour')}
  ${row(K('Maj+←') + ' ' + K('Maj+→'), 'Modifier la fin')}
  ${row(K('Alt+←') + ' ' + K('Alt+→'), 'Modifier le début')}
  ${row(K('Échap'), 'Annuler le glissement en cours')}
  ${row(K('Ctrl+Z') + ' ' + K('Ctrl+Y'), 'Annuler / rétablir')}
  ${row(K('Ctrl+S') + ' ' + K('Ctrl+O'), 'Enregistrer / ouvrir')}
  ${row(K('Suppr'), 'Supprimer la sélection')}
  ${row(K('Ctrl+D'), 'Dupliquer')}
  ${row(K('Tab') + ' ' + K('Maj+Tab'), 'Indenter / désindenter')}
  ${row(K('F2') + ' ' + K('Entrée'), 'Renommer / détails')}
  ${row(K('P'), 'Épingler / détacher la ligne')}
  ${row('Bord de colonne', 'Glisser : redimensionner · double-clic : ajuster au contenu')}
  ${row(K('Ctrl') + ' + molette', 'Zoomer sur la frise')}
  </div>`, [{ label: 'Fermer', value: 1, cls: 'primary' }]);
}
function closeMenus() { $$('.menu').forEach(m => m.remove()); $$('.pop:not(#linkPop)').forEach(m => m.remove()); }
function closeLinkPop() { $('#linkPop')?.remove(); }
function placePop(el, x, y) { document.body.appendChild(el); const w = el.offsetWidth, h = el.offsetHeight; el.style.left = clamp(x, 8, innerWidth - w - 8) + 'px'; el.style.top = clamp(y, 8, innerHeight - h - 8) + 'px'; }
function openLinkPop(id, x, y) {
  closeLinkPop();
  const el = document.createElement('div'); el.className = 'pop'; el.id = 'linkPop';
  el.innerHTML = `<button class="btn danger" data-ic="trash">Supprimer le lien</button>`; applyIcons(el);
  el.firstChild.onclick = () => { S.selDep = id; deleteSelection(); };
  placePop(el, x + 8, y + 8);
}
function swatchesHTML(cur, allowAuto) {
  return `<div class="swatches">${allowAuto ? `<button class="sw auto${cur ? '' : ' on'}" data-c="" title="Couleur du groupe">A</button>` : ''}${PALETTE.map(c => `<button class="sw${(cur || '').toLowerCase() === c.toLowerCase() ? ' on' : ''}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`;
}
function openColorPop(id, anchor) {
  closeMenus();
  const t = T(id), r = anchor.getBoundingClientRect();
  const el = document.createElement('div'); el.className = 'pop'; el.innerHTML = swatchesHTML(t.color, t.parent != null);
  el.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { closeMenus(); setField(id, 'color', b.dataset.c); } });
  placePop(el, r.left, r.bottom + 4);
}
function openExportMenu(anchor) {
  closeMenus();
  const m = document.createElement('div'); m.className = 'menu';
  m.innerHTML = `<button data-a="png" data-ic="image">Image PNG du planning</button><button data-a="xlsx" data-ic="sheet">Classeur Excel (.xlsx)</button><button data-a="csv" data-ic="table">Liste des tâches (CSV)</button><button data-a="print" data-ic="print">Imprimer / PDF</button>`;
  applyIcons(m);
  m.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; closeMenus(); if (a === 'png') exportPNG(); if (a === 'xlsx') exportXLSX(); if (a === 'csv') exportCSV(); if (a === 'print') window.print(); });
  const r = anchor.getBoundingClientRect(); placePop(m, r.left, r.bottom + 4);
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu,.pop,#bExport')) { closeMenus(); closeLinkPop(); } }, true);

/* --- Side panel ------------------------------------------------------------ */
const panelEl = $('#panel'), panelBody = $('#panelBody');
function openPanel(mode, id) {
  S.panel = { mode, id: id ?? null, built: null }; panelEl.classList.add('open'); fillPanel(); updateToolbar(); onResize();
  // The panel narrows the chart: keep the edited item on screen
  const day = mode === 'marker' ? P.markers.find(m => m.id === id)?.date : mode === 'task' ? T(id)?.start : null;
  if (day != null) { const x = (day - V.start) * S.ppd, sl = sc.scrollLeft, vw = vpW(); if (x < sl + 20 || x > sl + vw - 60) { sc.scrollLeft = Math.max(0, x - vw / 2); onScroll(); } }
}
function closePanel() { S.panel = { mode: null, id: null }; panelEl.classList.remove('open'); updateToolbar(); onResize(); }
function syncTaskPanel() { if (S.sel.size === 1) { S.panel.mode = 'task'; S.panel.id = [...S.sel][0]; } else if (S.sel.size > 1) S.panel.mode = 'multi'; else S.panel.id = null; fillPanel(); }
const dateField = (f, label, dis) => `<div class="f"><label>${label}</label><div class="datew"><input type="text" data-f="${f}" placeholder="JJ/MM/AAAA" ${dis ? 'disabled' : ''}>${dis ? '' : `<button type="button" data-pick="${f}" title="Calendrier" data-ic="cal"></button><input type="date" tabindex="-1" data-date="${f}">`}</div></div>`;
/** Build the panel only when its structure changes; otherwise refresh values in place so focus is kept. */
function fillPanel() {
  const { mode, id } = S.panel; if (!mode) return;
  if (mode === 'task') return fillTaskPanel(T(id));
  if (mode === 'multi') { buildOnce('multi', () => { $('#panelTitle').textContent = 'Sélection'; panelBody.innerHTML = `<p class="hint" id="multiN"></p>`; }); $('#multiN').textContent = `${S.sel.size} éléments sélectionnés. Glissez-les ensemble sur la frise, ou utilisez les flèches du clavier.`; return; }
  if (mode === 'project') return fillProjectPanel();
  if (mode === 'markers') return fillMarkersPanel();
  if (mode === 'marker') return fillMarkerPanel(P.markers.find(m => m.id === id));
}
function buildOnce(key, fn) { if (S.panel.built !== key) { S.panel.built = key; fn(); applyIcons(panelBody); } }
function setVal(f, v) { const el = panelBody.querySelector(`[data-f="${f}"]`); if (el && document.activeElement !== el) el.value = v ?? ''; }
function fillTaskPanel(t) {
  if (!t) { buildOnce('none', () => { $('#panelTitle').textContent = 'Détails'; panelBody.innerHTML = `<p class="hint">Sélectionnez une tâche pour afficher ses détails.</p>`; }); return; }
  const sum = isSummary(t), ms = t.kind === 'milestone';
  buildOnce(`task:${t.id}:${sum}:${ms}`, () => {
    $('#panelTitle').textContent = t.kind === 'group' ? 'Groupe' : ms ? 'Jalon' : sum ? 'Tâche récapitulative' : 'Tâche';
    panelBody.innerHTML = `
      <div class="f"><label>Nom</label><input type="text" data-f="name"></div>
      ${t.kind === 'group' || sum ? '' : `<div class="f"><label>Type</label><select data-f="kind"><option value="task">Tâche</option><option value="milestone">Jalon</option></select></div>`}
      <div class="f"><label>Responsable</label><input type="text" data-f="owner" list="ownerList"><datalist id="ownerList"></datalist></div>
      <div class="f2">${dateField('start', ms ? 'Date' : 'Début', sum)}${ms ? '' : dateField('end', 'Fin', sum)}</div>
      ${ms ? '' : `<div class="f"><label id="durLabel">Durée</label><input type="number" min="0" data-f="dur" ${sum ? 'disabled' : ''}></div>
      <div class="f"><label>Avancement</label><div class="range"><input type="range" min="0" max="100" step="5" data-f="progress" ${sum ? 'disabled' : ''}><output id="progOut"></output></div></div>`}
      <div class="f"><span class="flabel">Couleur</span><div id="colorBox"></div></div>
      <div class="f"><label>Notes</label><textarea data-f="notes"></textarea></div>
      ${sum ? `<p class="hint">Les dates et l'avancement sont calculés à partir des sous-tâches.</p>` : `<div class="f"><span class="flabel">Prédécesseurs (fin → début)</span><div class="chips" id="predList"></div><select id="predAdd"></select></div>`}`;
  });
  setVal('name', t.name); setVal('owner', t.owner); setVal('kind', t.kind); setVal('start', fr(t.start)); setVal('end', fr(t.end)); setVal('dur', durationOf(t) ?? ''); setVal('progress', t.progress); setVal('notes', t.notes);
  const lab = $('#durLabel'); if (lab) lab.textContent = P.settings.workingDays ? 'Durée (jours ouvrés)' : 'Durée (jours)';
  const out = $('#progOut'); if (out) out.textContent = t.progress + ' %';
  $('#colorBox').innerHTML = swatchesHTML(t.color, t.parent != null);
  const ol = $('#ownerList'); if (ol) ol.innerHTML = [...new Set(P.tasks.map(x => x.owner).filter(Boolean))].map(o => `<option value="${esc(o)}">`).join('');
  const pl = $('#predList');
  if (pl) {
    const preds = idx.pred.get(t.id) || [];
    pl.innerHTML = preds.map(d => `<div class="chip"><span>${esc(idx.wbs.get(d.from))} · ${esc(T(d.from)?.name)}</span><button class="xbtn" data-delpred="${esc(d.id)}" title="Retirer"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('');
    const cand = P.tasks.filter(x => x.id !== t.id && !isSummary(x) && x.start != null && !depError(x, t));
    const sel = $('#predAdd'); if (document.activeElement !== sel) sel.innerHTML = `<option value="">+ Ajouter un prédécesseur…</option>` + cand.map(x => `<option value="${esc(x.id)}">${esc(idx.wbs.get(x.id))} · ${esc(x.name)}</option>`).join('');
  }
}
function fillProjectPanel() {
  buildOnce('project', () => {
    $('#panelTitle').textContent = 'Propriétés du projet';
    panelBody.innerHTML = `
      <div class="f"><label>Nom du projet</label><input type="text" data-p="name"></div>
      ${`<div class="f"><label>Date de début</label><div class="datew"><input type="text" data-p="start" placeholder="JJ/MM/AAAA"><button type="button" data-pickp="start" title="Calendrier" data-ic="cal"></button><input type="date" tabindex="-1" data-datep="start"></div></div>`}
      <label class="chk"><input type="checkbox" id="pShift"> Décaler tout le planning avec cette date</label>
      <div class="f"><label>Description</label><textarea data-p="description"></textarea></div>
      <label class="chk"><input type="checkbox" data-s="workingDays"> Durées en jours ouvrés (lundi à vendredi)</label>
      <label class="chk"><input type="checkbox" data-s="autoPush"> Décaler automatiquement les successeurs</label>
      <p class="hint" id="pStats"></p>`;
  });
  const pv = (k, v) => { const el = panelBody.querySelector(`[data-p="${k}"]`); if (el && document.activeElement !== el) el.value = v ?? ''; };
  pv('name', P.name); pv('start', fr(P.start)); pv('description', P.description);
  for (const c of panelBody.querySelectorAll('[data-s]')) c.checked = !!P.settings[c.dataset.s];
  const e = projectExtent();
  $('#pStats').textContent = e.hasTasks ? `Du ${fr(e.taskMin)} au ${fr(e.taskMax)}, ${P.tasks.length} éléments, ${P.deps.length} liens.` : '';
}
function fillMarkersPanel() {
  buildOnce('markers', () => {
    $('#panelTitle').textContent = 'Repères';
    panelBody.innerHTML = `<label class="chk"><input type="checkbox" id="mkToday"> Afficher la ligne « Aujourd'hui »</label><div id="mkList" style="margin:8px -6px 10px"></div><button class="btn outline" id="mkAdd" data-ic="plus">Ajouter un repère</button><p class="hint" style="margin-top:12px">Astuce : double-cliquez dans l'en-tête de la frise pour poser un repère à cette date.</p>`;
  });
  $('#mkToday').checked = P.settings.showToday;
  const items = [...P.markers].sort((a, b) => a.date - b.date);
  $('#mkList').innerHTML = items.length ? items.map(m => `<div class="mk-item" data-open="${esc(m.id)}"><div class="mk-c" style="background:${safeColor(m.color)}"></div><div class="mk-t"><b>${esc(m.label)}</b><small>${fr(m.date)}${m.end != null ? ' → ' + fr(m.end) : ''}</small></div><button class="xbtn" data-del="${esc(m.id)}" title="Supprimer"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('') : `<p class="hint" style="padding:0 6px">Aucun repère pour l'instant.</p>`;
}
function fillMarkerPanel(m) {
  if (!m) return openPanel('markers');
  buildOnce('marker:' + m.id, () => {
    $('#panelTitle').textContent = 'Repère';
    panelBody.innerHTML = `
      <button class="btn" id="mkBack" data-ic="back" style="margin:-4px 0 8px -6px">Tous les repères</button>
      <div class="f"><label>Libellé</label><input type="text" data-m="label"></div>
      <div class="f2"><div class="f"><label>Date</label><input type="text" data-m="date" placeholder="JJ/MM/AAAA"></div><div class="f"><label>Fin de plage (option)</label><input type="text" data-m="end" placeholder="JJ/MM/AAAA"></div></div>
      <div class="f"><span class="flabel">Couleur</span><div id="mkColors"></div></div>
      <div class="f"><span class="flabel">Style</span><div class="radios" id="mkStyle"><label data-st="solid"><input type="radio" name="st">Continu</label><label data-st="dashed"><input type="radio" name="st">Tirets</label><label data-st="dotted"><input type="radio" name="st">Pointillés</label></div></div>
      <button class="btn danger" id="mkDelete" data-ic="trash">Supprimer ce repère</button>`;
  });
  const mv = (k, v) => { const el = panelBody.querySelector(`[data-m="${k}"]`); if (el && document.activeElement !== el) el.value = v ?? ''; };
  mv('label', m.label); mv('date', fr(m.date)); mv('end', fr(m.end));
  $('#mkColors').innerHTML = swatchesHTML(m.color, false);
  for (const l of $$('#mkStyle label')) l.classList.toggle('on', l.dataset.st === m.style);
}
function addMarker(date) {
  const m = { id: newId('mk'), label: 'Repère', date, end: null, color: PALETTE[P.markers.length % PALETTE.length], style: 'dashed' };
  mutate(() => P.markers.push(m));
  S.sel.clear(); S.selMarker = m.id; refreshSelection();
  openPanel('marker', m.id);
  const inp = panelBody.querySelector('[data-m="label"]'); inp?.focus(); inp?.select();
  return m;
}
panelBody.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.f && S.panel.mode === 'task') return setField(S.panel.id, el.dataset.f, el.value);
  if (el.dataset.date) { if (el.value) setField(S.panel.id, el.dataset.date, el.value); return; }
  if (el.dataset.datep) { el.value && setProjectStart(el.value); return; }
  if (el.id === 'predAdd') { if (el.value) { const from = el.value, to = S.panel.id; el.value = ''; addDep(from, to); } return; }
  if (el.dataset.p === 'start') return setProjectStart(el.value);
  if (el.dataset.p) { const k = el.dataset.p, v = k === 'name' ? (el.value.trim() || 'Sans titre') : el.value; return void mutate(() => { P[k] = v; }); }
  if (el.dataset.s) { const k = el.dataset.s, v = el.checked; return void mutate(() => { P.settings[k] = v; }); }
  if (el.id === 'mkToday') { const v = el.checked; return void mutate(() => { P.settings.showToday = v; }); }
  if (el.dataset.m) {
    const m = P.markers.find(x => x.id === S.panel.id); if (!m) return;
    const k = el.dataset.m, v = el.value;
    if (k === 'label') return void mutate(() => { m.label = v.trim() || 'Repère'; });
    const d = parseDateInput(v, n2ymd(m.date)[0]);
    if (d === undefined || (k === 'date' && d === null)) { toast('Date invalide. Format attendu : JJ/MM/AAAA.', true); fillPanel(); el.value = k === 'date' ? fr(m.date) : fr(m.end); return; }
    mutate(() => { if (k === 'date') { const span = m.end != null ? m.end - m.date : null; m.date = d; if (span != null) m.end = d + span; } else m.end = d === null ? null : Math.max(d, m.date); });
  }
});
panelBody.addEventListener('input', e => { if (e.target.dataset.f === 'progress') { const o = $('#progOut'); if (o) o.textContent = e.target.value + ' %'; } });
panelBody.addEventListener('click', e => {
  const c = e.target.closest('[data-c]');
  if (c) {
    if (S.panel.mode === 'task') return setField(S.panel.id, 'color', c.dataset.c);
    if (S.panel.mode === 'marker') { const m = P.markers.find(x => x.id === S.panel.id); return void mutate(() => { m.color = c.dataset.c; }); }
  }
  const pick = e.target.closest('[data-pick]');
  if (pick) { const inp = panelBody.querySelector(`[data-date="${pick.dataset.pick}"]`), t = T(S.panel.id); inp.value = iso(pick.dataset.pick === 'start' ? t.start : t.end) || ''; try { inp.showPicker(); } catch { inp.focus(); } return; }
  const pp = e.target.closest('[data-pickp]');
  if (pp) { const inp = panelBody.querySelector('[data-datep]'); inp.value = iso(P.start); try { inp.showPicker(); } catch { inp.focus(); } return; }
  const dp = e.target.closest('[data-delpred]');
  if (dp) { const id = dp.dataset.delpred; return void mutate(() => { P.deps = P.deps.filter(d => d.id !== id); }); }
  if (e.target.closest('#mkAdd')) { const vis = V.start + (sc.scrollLeft + vpW() / 2) / S.ppd; return void addMarker(Math.round(vis)); }
  if (e.target.closest('#mkBack')) return openPanel('markers');
  if (e.target.closest('#mkDelete')) { S.selMarker = S.panel.id; return deleteSelection(); }
  const lbl = e.target.closest('#mkStyle label');
  if (lbl) { const m = P.markers.find(x => x.id === S.panel.id); const st = lbl.dataset.st; e.preventDefault(); return void mutate(() => { m.style = st; }); }
  const del = e.target.closest('[data-del]');
  if (del) { const id = del.dataset.del; e.stopPropagation(); return void mutate(() => { P.markers = P.markers.filter(m => m.id !== id); if (S.selMarker === id) S.selMarker = null; }); }
  const open = e.target.closest('[data-open]');
  if (open) return openPanel('marker', open.dataset.open);
});
function setProjectStart(raw) {
  const d = parseDateInput(raw, n2ymd(P.start)[0]);
  if (d === undefined || d === null) { toast('Date invalide. Format attendu : JJ/MM/AAAA.', true); fillPanel(); panelBody.querySelector('[data-p="start"]').value = fr(P.start); return; }
  const shift = $('#pShift')?.checked, delta = d - P.start;
  mutate(() => { P.start = d; if (shift) { for (const t of P.tasks) if (t.start != null) { t.start += delta; t.end += delta; } for (const m of P.markers) { m.date += delta; if (m.end != null) m.end += delta; } } });
}
