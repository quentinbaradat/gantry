/** The editable side panel: task form, project properties, markers list, one marker. */
import { PALETTE, safeColor } from '../core/colors';
import { fr, iso, n2ymd, parseDateInput } from '../core/dates';
import type { Marker, MarkerStyle, Task } from '../core/model';
import { getTask, isSummary, projectExtent } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import { refreshSelection, vpW } from '../viewer/draw';
import { buildOnce, fillPanel, openPanel } from '../viewer/panel';
import { activeEl, toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import { addDep, deleteSelection, depError, mutate, setField } from './model';
import { swatchesHTML } from './popups';

const q = <E extends HTMLElement = HTMLElement>(c: EditorCtx, sel: string) => c.host.querySelector<E>(sel);
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const dateField = (f: string, label: string, dis: boolean) =>
  `<div class="f"><label>${label}</label><div class="datew"><input type="text" data-f="${f}" placeholder="JJ/MM/AAAA" ${dis ? 'disabled' : ''}>${dis ? '' : `<button type="button" data-pick="${f}" title="Calendrier" data-ic="cal"></button><input type="date" tabindex="-1" data-date="${f}">`}</div></div>`;

/** Sets a field's value unless the user is typing in it. */
function setIn(c: EditorCtx, attr: string, k: string, v: unknown): void {
  const el = c.els.panelBody.querySelector<Field>(`[${attr}="${k}"]`);
  if (el && activeEl(c) !== el) el.value = v == null ? '' : String(v);
}

function fillTaskPanel(c: EditorCtx, id: string | null): void {
  const { els, idx, P } = c;
  const t = getTask(idx, id);
  if (!t) {
    buildOnce(c, 'none', () => {
      els.panelTitle.textContent = 'Détails';
      els.panelBody.innerHTML = `<p class="hint">Sélectionnez une tâche pour afficher ses détails.</p>`;
    });
    return;
  }
  const sum = isSummary(idx, t),
    ms = t.kind === 'milestone';
  buildOnce(c, `task:${t.id}:${sum}:${ms}`, () => {
    els.panelTitle.textContent =
      t.kind === 'group' ? 'Groupe' : ms ? 'Jalon' : sum ? 'Tâche récapitulative' : 'Tâche';
    els.panelBody.innerHTML = `
      <div class="f"><label>Nom</label><input type="text" data-f="name"></div>
      ${t.kind === 'group' || sum ? '' : `<div class="f"><label>Type</label><select data-f="kind"><option value="task">Tâche</option><option value="milestone">Jalon</option></select></div>`}
      <div class="f"><label>Responsable</label><input type="text" data-f="owner" list="ownerList"><datalist id="ownerList"></datalist></div>
      <div class="f2">${dateField('start', ms ? 'Date' : 'Début', sum)}${ms ? '' : dateField('end', 'Fin', sum)}</div>
      ${
        ms
          ? ''
          : `<div class="f"><label id="durLabel">Durée</label><input type="number" min="0" data-f="dur" ${sum ? 'disabled' : ''}></div>
      <div class="f"><label>Avancement</label><div class="range"><input type="range" min="0" max="100" step="5" data-f="progress" ${sum ? 'disabled' : ''}><output id="progOut"></output></div></div>`
      }
      <div class="f"><span class="flabel">Couleur</span><div id="colorBox"></div></div>
      <div class="f"><label>Notes</label><textarea data-f="notes"></textarea></div>
      ${sum ? `<p class="hint">Les dates et l'avancement sont calculés à partir des sous-tâches.</p>` : `<div class="f"><span class="flabel">Prédécesseurs (fin → début)</span><div class="chips" id="predList"></div><select id="predAdd"></select></div>`}`;
  });
  const sv = (k: string, v: unknown) => setIn(c, 'data-f', k, v);
  sv('name', t.name);
  sv('owner', t.owner);
  sv('kind', t.kind);
  sv('start', fr(t.start));
  sv('end', fr(t.end));
  sv('dur', durationOf(P.settings, t, t.start, t.end) ?? '');
  sv('progress', t.progress);
  sv('notes', t.notes);
  const lab = q(c, '#durLabel');
  if (lab) lab.textContent = P.settings.workingDays ? 'Durée (jours ouvrés)' : 'Durée (jours)';
  const out = q(c, '#progOut');
  if (out) out.textContent = t.progress + ' %';
  q(c, '#colorBox')!.innerHTML = swatchesHTML(t.color, t.parent != null);
  const ol = q(c, '#ownerList');
  if (ol)
    ol.innerHTML = [...new Set(P.tasks.map((x) => x.owner).filter(Boolean))]
      .map((o) => `<option value="${esc(o)}">`)
      .join('');
  const pl = q(c, '#predList');
  if (pl) {
    const preds = idx.pred.get(t.id) || [];
    pl.innerHTML = preds
      .map(
        (d) =>
          `<div class="chip"><span>${esc(idx.wbs.get(d.from))} · ${esc(getTask(idx, d.from)?.name)}</span><button class="xbtn" data-delpred="${esc(d.id)}" title="Retirer"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`,
      )
      .join('');
    const cand = P.tasks.filter(
      (x) => x.id !== t.id && !isSummary(idx, x) && x.start != null && !depError(c, x, t),
    );
    const sel = q(c, '#predAdd')!;
    if (activeEl(c) !== sel)
      sel.innerHTML =
        `<option value="">+ Ajouter un prédécesseur…</option>` +
        cand
          .map((x) => `<option value="${esc(x.id)}">${esc(idx.wbs.get(x.id))} · ${esc(x.name)}</option>`)
          .join('');
  }
}

function fillMultiPanel(c: EditorCtx): void {
  buildOnce(c, 'multi', () => {
    c.els.panelTitle.textContent = 'Sélection';
    c.els.panelBody.innerHTML = `<p class="hint" id="multiN"></p>`;
  });
  q(c, '#multiN')!.textContent =
    `${c.S.sel.size} éléments sélectionnés. Glissez-les ensemble sur la frise, ou utilisez les flèches du clavier.`;
}

function fillProjectPanel(c: EditorCtx): void {
  const { els, P } = c;
  buildOnce(c, 'project', () => {
    els.panelTitle.textContent = 'Propriétés du projet';
    els.panelBody.innerHTML = `
      <div class="f"><label>Nom du projet</label><input type="text" data-p="name"></div>
      <div class="f"><label>Date de début</label><div class="datew"><input type="text" data-p="start" placeholder="JJ/MM/AAAA"><button type="button" data-pickp="start" title="Calendrier" data-ic="cal"></button><input type="date" tabindex="-1" data-datep="start"></div></div>
      <label class="chk"><input type="checkbox" id="pShift"> Décaler tout le planning avec cette date</label>
      <div class="f"><label>Description</label><textarea data-p="description"></textarea></div>
      <label class="chk"><input type="checkbox" data-s="workingDays"> Durées en jours ouvrés (lundi à vendredi)</label>
      <label class="chk"><input type="checkbox" data-s="autoPush"> Décaler automatiquement les successeurs</label>
      <p class="hint" id="pStats"></p>`;
  });
  setIn(c, 'data-p', 'name', P.name);
  setIn(c, 'data-p', 'start', fr(P.start));
  setIn(c, 'data-p', 'description', P.description);
  for (const cb of els.panelBody.querySelectorAll<HTMLInputElement>('[data-s]'))
    cb.checked = !!P.settings[cb.dataset.s as 'workingDays' | 'autoPush'];
  const e = projectExtent(P);
  q(c, '#pStats')!.textContent = e.hasTasks
    ? `Du ${fr(e.taskMin)} au ${fr(e.taskMax)}, ${P.tasks.length} éléments, ${P.deps.length} liens.`
    : '';
}

function fillMarkersPanel(c: EditorCtx): void {
  const { els, P } = c;
  buildOnce(c, 'markers', () => {
    els.panelTitle.textContent = 'Repères';
    els.panelBody.innerHTML = `<label class="chk"><input type="checkbox" id="mkToday"> Afficher la ligne « Aujourd'hui »</label><div id="mkList" style="margin:8px -6px 10px"></div><button class="btn outline" id="mkAdd" data-ic="plus">Ajouter un repère</button><p class="hint" style="margin-top:12px">Astuce : double-cliquez dans l'en-tête de la frise pour poser un repère à cette date.</p>`;
  });
  q<HTMLInputElement>(c, '#mkToday')!.checked = P.settings.showToday;
  const items = [...P.markers].sort((a, b) => a.date - b.date);
  q(c, '#mkList')!.innerHTML = items.length
    ? items
        .map(
          (m) =>
            `<div class="mk-item" data-open="${esc(m.id)}"><div class="mk-c" style="background:${safeColor(m.color)}"></div><div class="mk-t"><b>${esc(m.label)}</b><small>${fr(m.date)}${m.end != null ? ' → ' + fr(m.end) : ''}</small></div><button class="xbtn" data-del="${esc(m.id)}" title="Supprimer"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`,
        )
        .join('')
    : `<p class="hint" style="padding:0 6px">Aucun repère pour l'instant.</p>`;
}

function fillMarkerPanel(c: EditorCtx, id: string | null): void {
  const m = c.P.markers.find((x) => x.id === id);
  if (!m) return openPanel(c, 'markers');
  buildOnce(c, 'marker:' + m.id, () => {
    c.els.panelTitle.textContent = 'Repère';
    c.els.panelBody.innerHTML = `
      <button class="btn" id="mkBack" data-ic="back" style="margin:-4px 0 8px -6px">Tous les repères</button>
      <div class="f"><label>Libellé</label><input type="text" data-m="label"></div>
      <div class="f2"><div class="f"><label>Date</label><input type="text" data-m="date" placeholder="JJ/MM/AAAA"></div><div class="f"><label>Fin de plage (option)</label><input type="text" data-m="end" placeholder="JJ/MM/AAAA"></div></div>
      <div class="f"><span class="flabel">Couleur</span><div id="mkColors"></div></div>
      <div class="f"><span class="flabel">Style</span><div class="radios" id="mkStyle"><label data-st="solid"><input type="radio" name="st">Continu</label><label data-st="dashed"><input type="radio" name="st">Tirets</label><label data-st="dotted"><input type="radio" name="st">Pointillés</label></div></div>
      <button class="btn danger" id="mkDelete" data-ic="trash">Supprimer ce repère</button>`;
  });
  setIn(c, 'data-m', 'label', m.label);
  setIn(c, 'data-m', 'date', fr(m.date));
  setIn(c, 'data-m', 'end', fr(m.end));
  q(c, '#mkColors')!.innerHTML = swatchesHTML(m.color, false);
  for (const l of c.host.querySelectorAll<HTMLElement>('#mkStyle label'))
    l.classList.toggle('on', l.dataset.st === m.style);
}

export function addMarker(c: EditorCtx, date: number): Marker {
  const m: Marker = {
    id: c.newId('mk'),
    label: 'Repère',
    date,
    end: null,
    color: PALETTE[c.P.markers.length % PALETTE.length]!,
    style: 'dashed',
  };
  mutate(c, () => c.P.markers.push(m));
  c.S.sel.clear();
  c.S.selMarker = m.id;
  refreshSelection(c);
  openPanel(c, 'marker', m.id);
  const inp = c.els.panelBody.querySelector<HTMLInputElement>('[data-m="label"]');
  inp?.focus();
  inp?.select();
  return m;
}

function setProjectStart(c: EditorCtx, raw: string): void {
  const { P } = c;
  const d = parseDateInput(raw, n2ymd(P.start)[0]);
  if (d === undefined || d === null) {
    toast(c, 'Date invalide. Format attendu : JJ/MM/AAAA.', true);
    fillPanel(c);
    c.els.panelBody.querySelector<HTMLInputElement>('[data-p="start"]')!.value = fr(P.start);
    return;
  }
  const shift = q<HTMLInputElement>(c, '#pShift')?.checked,
    delta = d - P.start;
  mutate(c, () => {
    c.P.start = d;
    if (shift) {
      for (const t of c.P.tasks)
        if (t.start != null) {
          t.start += delta;
          t.end! += delta;
        }
      for (const m of c.P.markers) {
        m.date += delta;
        if (m.end != null) m.end += delta;
      }
    }
  });
}

const markerOf = (c: EditorCtx) => c.P.markers.find((x) => x.id === c.S.panel.id);

export function installEditPanels(c: EditorCtx): void {
  const pb = c.els.panelBody;
  c.panelModes.task = (_c, id) => fillTaskPanel(c, id);
  c.panelModes.multi = () => fillMultiPanel(c);
  c.panelModes.project = () => fillProjectPanel(c);
  c.panelModes.markers = () => fillMarkersPanel(c);
  c.panelModes.marker = (_c, id) => fillMarkerPanel(c, id);

  pb.addEventListener('change', (e) => {
    const { S } = c;
    const el = e.target as HTMLInputElement;
    const ds = el.dataset;
    if (ds.f && S.panel.mode === 'task') return setField(c, S.panel.id!, ds.f, el.value);
    if (ds.date) {
      if (el.value) setField(c, S.panel.id!, ds.date, el.value);
      return;
    }
    if (ds.datep) {
      if (el.value) setProjectStart(c, el.value);
      return;
    }
    if (el.id === 'predAdd') {
      if (el.value) {
        const from = el.value,
          to = S.panel.id!;
        el.value = '';
        addDep(c, from, to);
      }
      return;
    }
    if (ds.p === 'start') return setProjectStart(c, el.value);
    if (ds.p) {
      const k = ds.p as 'name' | 'description',
        v = k === 'name' ? el.value.trim() || 'Sans titre' : el.value;
      return void mutate(c, () => {
        c.P[k] = v;
      });
    }
    if (ds.s) {
      const k = ds.s as 'workingDays' | 'autoPush',
        v = el.checked;
      return void mutate(c, () => {
        c.P.settings[k] = v;
      });
    }
    if (el.id === 'mkToday') {
      const v = el.checked;
      return void mutate(c, () => {
        c.P.settings.showToday = v;
      });
    }
    if (ds.m) {
      const m = markerOf(c);
      if (!m) return;
      const k = ds.m,
        v = el.value;
      if (k === 'label')
        return void mutate(c, () => {
          m.label = v.trim() || 'Repère';
        });
      const d = parseDateInput(v, n2ymd(m.date)[0]);
      if (d === undefined || (k === 'date' && d === null)) {
        toast(c, 'Date invalide. Format attendu : JJ/MM/AAAA.', true);
        fillPanel(c);
        el.value = k === 'date' ? fr(m.date) : fr(m.end);
        return;
      }
      mutate(c, () => {
        if (k === 'date') {
          const span = m.end != null ? m.end - m.date : null;
          m.date = d!;
          if (span != null) m.end = d! + span;
        } else m.end = d === null ? null : Math.max(d, m.date);
      });
    }
  });
  pb.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.f === 'progress') {
      const o = q(c, '#progOut');
      if (o) o.textContent = el.value + ' %';
    }
  });
  pb.addEventListener('click', (e) => {
    const { S, V, els } = c;
    const tg = e.target as Element;
    const sw = tg.closest<HTMLElement>('[data-c]');
    if (sw) {
      if (S.panel.mode === 'task') return setField(c, S.panel.id!, 'color', sw.dataset.c!);
      if (S.panel.mode === 'marker') {
        const m = markerOf(c);
        if (m)
          mutate(c, () => {
            m.color = sw.dataset.c!;
          });
        return;
      }
    }
    const pick = tg.closest<HTMLElement>('[data-pick]');
    if (pick) {
      const inp = pb.querySelector<HTMLInputElement>(`[data-date="${pick.dataset.pick}"]`)!,
        t = getTask(c.idx, S.panel.id) as Task;
      inp.value = iso(pick.dataset.pick === 'start' ? t.start : t.end) || '';
      try {
        inp.showPicker();
      } catch {
        inp.focus();
      }
      return;
    }
    if (tg.closest('[data-pickp]')) {
      const inp = pb.querySelector<HTMLInputElement>('[data-datep]')!;
      inp.value = iso(c.P.start);
      try {
        inp.showPicker();
      } catch {
        inp.focus();
      }
      return;
    }
    const dp = tg.closest<HTMLElement>('[data-delpred]');
    if (dp) {
      const id = dp.dataset.delpred;
      return void mutate(c, () => {
        c.P.deps = c.P.deps.filter((d) => d.id !== id);
      });
    }
    if (tg.closest('#mkAdd')) {
      const vis = V.start + (els.sc.scrollLeft + vpW(c) / 2) / S.ppd;
      return void addMarker(c, Math.round(vis));
    }
    if (tg.closest('#mkBack')) return openPanel(c, 'markers');
    if (tg.closest('#mkDelete')) {
      S.selMarker = S.panel.id;
      return deleteSelection(c);
    }
    const lbl = tg.closest<HTMLElement>('#mkStyle label');
    if (lbl) {
      const m = markerOf(c),
        st = lbl.dataset.st as MarkerStyle;
      e.preventDefault();
      if (m)
        mutate(c, () => {
          m.style = st;
        });
      return;
    }
    const del = tg.closest<HTMLElement>('[data-del]');
    if (del) {
      const id = del.dataset.del;
      e.stopPropagation();
      return void mutate(c, () => {
        c.P.markers = c.P.markers.filter((m) => m.id !== id);
        if (S.selMarker === id) S.selMarker = null;
      });
    }
    const open = tg.closest<HTMLElement>('[data-open]');
    if (open) return openPanel(c, 'marker', open.dataset.open);
  });
}
