/** The editable side panel: task form, project properties, markers list, one marker. */
import { PALETTE, safeColor } from '../core/colors';
import { iso, n2ymd, parseDateInput } from '../core/dates';
import { effortOf, effortOn } from '../core/fields';
import { EFFORT_UNITS, type EffortUnit, type Marker, type MarkerStyle, type Task } from '../core/model';
import { getTask, isSummary, projectExtent } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import { refreshSelection, vpW } from '../viewer/draw';
import { buildOnce, fillPanel, openPanel } from '../viewer/panel';
import { activeEl, toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import { addDep, deleteSelection, depError, mutate, setField } from './model';
import { openFieldsPanel } from './fields-panel';
import { swatchesHTML } from './popups';

const q = <E extends HTMLElement = HTMLElement>(c: EditorCtx, sel: string) => c.host.querySelector<E>(sel);
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** The project settings with a checkbox in the project panel. */
type ProjectFlag = 'workingDays' | 'autoPush' | 'progress';

const dateField = (c: EditorCtx, f: string, label: string, dis: boolean) =>
  `<div class="f"><label>${label}</label><div class="datew"><input type="text" data-f="${f}" placeholder="${c.t.datePlaceholder}" ${dis ? 'disabled' : ''}>${dis ? '' : `<button type="button" data-pick="${f}" title="${c.t.calendar}" data-ic="cal"></button><input type="date" tabindex="-1" data-date="${f}">`}</div></div>`;

/** Sets a field's value unless the user is typing in it. */
function setIn(c: EditorCtx, attr: string, k: string, v: unknown): void {
  const el = c.els.panelBody.querySelector<Field>(`[${attr}="${k}"]`);
  if (el && activeEl(c) !== el) el.value = v == null ? '' : String(v);
}

function fillTaskPanel(c: EditorCtx, id: string | null): void {
  const { els, idx, P } = c,
    T = c.t;
  const t = getTask(idx, id);
  if (!t) {
    buildOnce(c, 'none', () => {
      els.panelTitle.textContent = T.details;
      els.panelBody.innerHTML = `<p class="hint">${T.selectTaskHint}</p>`;
    });
    return;
  }
  const sum = isSummary(idx, t),
    ms = t.kind === 'milestone';
  const prog = P.settings.progress,
    effort = effortOn(P) && !ms;
  const fieldsKey = P.fields.map((f) => `${f.id}/${f.type}/${f.name}/${f.options.join('|')}`).join(',');
  buildOnce(c, `task:${t.id}:${sum}:${ms}:${prog}:${P.settings.effort}:${fieldsKey}:${c.lang}`, () => {
    els.panelTitle.textContent =
      t.kind === 'group' ? T.kindGroup : ms ? T.kindMilestone : sum ? T.kindSummaryLong : T.kindTask;
    els.panelBody.innerHTML = `
      <div class="f"><label>${T.fieldName}</label><input type="text" data-f="name"></div>
      ${t.kind === 'group' || sum ? '' : `<div class="f"><label>${T.fieldType}</label><select data-f="kind"><option value="task">${T.kindTask}</option><option value="milestone">${T.kindMilestone}</option></select></div>`}
      <div class="f"><label>${T.fieldOwner}</label><input type="text" data-f="owner" list="ownerList"><datalist id="ownerList"></datalist></div>
      <div class="f2">${dateField(c, 'start', ms ? T.fieldDate : T.fieldStart, sum)}${ms ? '' : dateField(c, 'end', T.fieldEnd, sum)}</div>
      ${
        ms
          ? ''
          : `<div class="f"><label id="durLabel">${T.fieldDuration}</label><input type="number" min="0" data-f="dur" ${sum ? 'disabled' : ''}></div>` +
            (prog
              ? `<div class="f"><label>${T.fieldProgress}</label><div class="range"><input type="range" min="0" max="100" step="5" data-f="progress" ${sum ? 'disabled' : ''}><output id="progOut"></output></div></div>`
              : '')
      }
      ${effort ? `<div class="f"><label>${T.fieldEffort(P.settings.effort)}${sum ? ` <small>(${T.effortSum.toLowerCase()})</small>` : ''}</label><input type="text" inputmode="decimal" data-f="effort" ${sum ? 'disabled' : ''}></div>` : ''}
      ${P.fields
        .map(
          (f) =>
            `<div class="f"><label>${esc(f.name)}</label>${
              f.type === 'list'
                ? `<select data-f="field:${esc(f.id)}"><option value=""></option>${f.options.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`
                : `<input type="text"${f.type === 'number' ? ' inputmode="decimal"' : ''} data-f="field:${esc(f.id)}">`
            }</div>`,
        )
        .join('')}
      <div class="f"><span class="flabel">${T.fieldColor}</span><div id="colorBox"></div></div>
      <div class="f"><label>${T.fieldNotes}</label><textarea data-f="notes"></textarea></div>
      ${sum ? `<p class="hint">${prog ? T.summaryHint : T.summaryHintNoProgress}</p>` : `<div class="f"><span class="flabel">${T.fieldPreds}</span><div class="chips" id="predList"></div><select id="predAdd"></select></div>`}`;
  });
  const sv = (k: string, v: unknown) => setIn(c, 'data-f', k, v);
  sv('name', t.name);
  sv('owner', t.owner);
  sv('kind', t.kind);
  sv('start', T.date(t.start));
  sv('end', T.date(t.end));
  sv('dur', durationOf(P.settings, t, t.start, t.end) ?? '');
  sv('progress', t.progress);
  sv('notes', t.notes);
  if (effort) {
    const e = effortOf(idx, t);
    sv('effort', e == null ? '' : T.num(e));
  }
  for (const f of P.fields) {
    const v = t.custom[f.id];
    sv(`field:${f.id}`, typeof v === 'number' ? T.num(v) : (v ?? ''));
  }
  const lab = q(c, '#durLabel');
  if (lab) lab.textContent = T.fieldDurationUnit(P.settings.workingDays);
  const out = q(c, '#progOut');
  if (out) out.textContent = T.percent(t.progress);
  q(c, '#colorBox')!.innerHTML = swatchesHTML(c, t.color, t.parent != null);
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
          `<div class="chip"><span>${esc(idx.wbs.get(d.from))} · ${esc(getTask(idx, d.from)?.name)}</span><button class="xbtn" data-delpred="${esc(d.id)}" title="${T.removePred}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`,
      )
      .join('');
    const cand = P.tasks.filter(
      (x) => x.id !== t.id && !isSummary(idx, x) && x.start != null && !depError(c, x, t),
    );
    const sel = q(c, '#predAdd')!;
    if (activeEl(c) !== sel)
      sel.innerHTML =
        `<option value="">${T.addPred}</option>` +
        cand
          .map((x) => `<option value="${esc(x.id)}">${esc(idx.wbs.get(x.id))} · ${esc(x.name)}</option>`)
          .join('');
  }
}

function fillMultiPanel(c: EditorCtx): void {
  buildOnce(c, 'multi', () => {
    c.els.panelTitle.textContent = c.t.selection;
    c.els.panelBody.innerHTML = `<p class="hint" id="multiN"></p>`;
  });
  q(c, '#multiN')!.textContent = c.t.multiEditor(c.S.sel.size);
}

function fillProjectPanel(c: EditorCtx): void {
  const { els, P } = c,
    T = c.t;
  buildOnce(c, 'project', () => {
    els.panelTitle.textContent = T.projectProps;
    els.panelBody.innerHTML = `
      <div class="f"><label>${T.projectName}</label><input type="text" data-p="name" placeholder="${T.untitled}"></div>
      <div class="f"><label>${T.projectStart}</label><div class="datew"><input type="text" data-p="start" placeholder="${T.datePlaceholder}"><button type="button" data-pickp="start" title="${T.calendar}" data-ic="cal"></button><input type="date" tabindex="-1" data-datep="start"></div></div>
      <label class="chk"><input type="checkbox" id="pShift"> ${T.projectShift}</label>
      <div class="f"><label>${T.description}</label><textarea data-p="description"></textarea></div>
      <label class="chk"><input type="checkbox" data-s="workingDays"> ${T.workingDays}</label>
      <label class="chk"><input type="checkbox" data-s="autoPush"> ${T.autoPush}</label>
      <label class="chk"><input type="checkbox" data-s="progress"> ${T.followProgress}</label>
      <div class="f"><label>${T.effortSetting}</label><select data-effort>${EFFORT_UNITS.map((u) => `<option value="${u}">${u === 'none' ? T.effortNone : u === 'points' ? T.effortPoints : T.effortDays}</option>`).join('')}</select></div>
      <button type="button" class="btn outline" id="pFields" data-ic="columns">${T.customColumnsOpen}</button>
      <p class="hint" id="pStats"></p>`;
  });
  setIn(c, 'data-p', 'name', P.name);
  setIn(c, 'data-p', 'start', T.date(P.start));
  setIn(c, 'data-p', 'description', P.description);
  for (const cb of els.panelBody.querySelectorAll<HTMLInputElement>('[data-s]'))
    cb.checked = !!P.settings[cb.dataset.s as ProjectFlag];
  setIn(c, 'data-effort', '', P.settings.effort);
  const e = projectExtent(P);
  q(c, '#pStats')!.textContent = e.hasTasks
    ? T.projectStats(T.date(e.taskMin), T.date(e.taskMax), P.tasks.length, P.deps.length)
    : '';
}

function fillMarkersPanel(c: EditorCtx): void {
  const { els, P } = c,
    T = c.t;
  buildOnce(c, 'markers', () => {
    els.panelTitle.textContent = T.markers;
    els.panelBody.innerHTML = `<label class="chk"><input type="checkbox" id="mkToday"> ${T.showToday}</label><div id="mkList" style="margin:8px -6px 10px"></div><button class="btn outline" id="mkAdd" data-ic="plus">${T.addMarker}</button><p class="hint" style="margin-top:12px">${T.markersTip}</p>`;
  });
  q<HTMLInputElement>(c, '#mkToday')!.checked = P.settings.showToday;
  const items = [...P.markers].sort((a, b) => a.date - b.date);
  q(c, '#mkList')!.innerHTML = items.length
    ? items
        .map(
          (m) =>
            `<div class="mk-item" data-open="${esc(m.id)}"><div class="mk-c" style="background:${safeColor(m.color)}"></div><button type="button" class="mk-t"><b>${esc(m.label || T.marker)}</b><small>${T.date(m.date)}${m.end != null ? ' → ' + T.date(m.end) : ''}</small></button><button class="xbtn" data-del="${esc(m.id)}" title="${T.delete}" aria-label="${T.delete}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`,
        )
        .join('')
    : `<p class="hint" style="padding:0 6px">${T.noMarkers}</p>`;
}

function fillMarkerPanel(c: EditorCtx, id: string | null): void {
  const m = c.P.markers.find((x) => x.id === id),
    T = c.t;
  if (!m) return openPanel(c, 'markers');
  buildOnce(c, 'marker:' + m.id, () => {
    c.els.panelTitle.textContent = T.marker;
    c.els.panelBody.innerHTML = `
      <button class="btn" id="mkBack" data-ic="back" style="margin:-4px 0 8px -6px">${T.allMarkers}</button>
      <div class="f"><label>${T.markerLabel}</label><input type="text" data-m="label"></div>
      <div class="f2"><div class="f"><label>${T.fieldDate}</label><input type="text" data-m="date" placeholder="${T.datePlaceholder}"></div><div class="f"><label>${T.markerEnd}</label><input type="text" data-m="end" placeholder="${T.datePlaceholder}"></div></div>
      <div class="f"><span class="flabel">${T.fieldColor}</span><div id="mkColors"></div></div>
      <div class="f"><span class="flabel">${T.markerStyle}</span><div class="radios" id="mkStyle"><label data-st="solid"><input type="radio" name="st">${T.styleSolid}</label><label data-st="dashed"><input type="radio" name="st">${T.styleDashed}</label><label data-st="dotted"><input type="radio" name="st">${T.styleDotted}</label></div></div>
      <button class="btn danger" id="mkDelete" data-ic="trash">${T.deleteMarker}</button>`;
  });
  setIn(c, 'data-m', 'label', m.label);
  setIn(c, 'data-m', 'date', T.date(m.date));
  setIn(c, 'data-m', 'end', T.date(m.end));
  q(c, '#mkColors')!.innerHTML = swatchesHTML(c, m.color, false);
  for (const l of c.host.querySelectorAll<HTMLElement>('#mkStyle label'))
    l.classList.toggle('on', l.dataset.st === m.style);
}

export function addMarker(c: EditorCtx, date: number): Marker {
  const m: Marker = {
    id: c.newId('mk'),
    label: c.t.marker,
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
    toast(c, c.t.invalidDate, true);
    fillPanel(c);
    c.els.panelBody.querySelector<HTMLInputElement>('[data-p="start"]')!.value = c.t.date(P.start);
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
      for (const x of c.P.iterations) {
        x.start += delta;
        x.end += delta;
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
        // an empty name is stored empty (it shows as "Untitled" in the UI language)
        v = k === 'name' ? el.value.trim() : el.value;
      return void mutate(c, () => {
        c.P[k] = v;
      });
    }
    if (ds.effort != null) {
      const u = el.value as EffortUnit;
      return void mutate(c, () => {
        c.P.settings.effort = u;
      });
    }
    if (ds.s) {
      const k = ds.s as ProjectFlag,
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
          // an empty label is stored empty: the marker shows without one
          m.label = v.trim();
        });
      const d = parseDateInput(v, n2ymd(m.date)[0]);
      if (d === undefined || (k === 'date' && d === null)) {
        toast(c, c.t.invalidDate, true);
        fillPanel(c);
        el.value = c.t.date(k === 'date' ? m.date : m.end);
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
      if (o) o.textContent = c.t.percent(el.value);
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
    if (tg.closest('#pFields')) return openFieldsPanel(c);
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
