/**
 * The iterations panel ('iterations'), opened from the top bar like the markers: the PIs
 * and the sprints with their names and dates (edit, add, delete, delete all), and a
 * generator of a cadence with a live preview. Every change is a document change (mutate:
 * undoable, unsaved). Two iterations of the same level may not share a day; sprints may
 * leave gaps; a sprint belongs to the PI holding its first day.
 */
import { monday, n2ymd, parseDateInput } from '../core/dates';
import type { DayNumber } from '../core/dates';
import { type CadenceOptions, DEFAULT_CADENCE, cadence, iterationsOf, overlaps } from '../core/iterations';
import type { Iteration, IterationLevel } from '../core/model';
import { clamp, esc } from '../core/text';
import { buildOnce, openPanel } from '../viewer/panel';
import { activeEl, applyIcons, toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import { mutate } from './model';
import { showModal } from './popups';

const X =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const q = <E extends HTMLElement = HTMLElement>(c: EditorCtx, sel: string) =>
  c.els.panelBody.querySelector<E>(sel);

function itemHTML(c: EditorCtx, it: Iteration): string {
  const T = c.t,
    id = esc(it.id),
    n = esc(it.name);
  return (
    `<div class="it-item" data-iid="${id}">` +
    `<input type="text" data-ik="name" value="${n}" aria-label="${T.iterName}">` +
    `<input type="text" data-ik="start" value="${T.date(it.start)}" aria-label="${n}, ${T.fieldStart}" placeholder="${T.datePlaceholder}">` +
    `<input type="text" data-ik="end" value="${T.date(it.end)}" aria-label="${n}, ${T.fieldEnd}" placeholder="${T.datePlaceholder}">` +
    `<button type="button" class="xbtn" data-idel title="${esc(T.deleteIteration(it.name))}" aria-label="${esc(T.deleteIteration(it.name))}">${X}</button></div>`
  );
}

function listHTML(c: EditorCtx): string {
  const T = c.t;
  const level = (l: IterationLevel, title: string, add: string) => {
    const list = iterationsOf(c.P, l);
    return (
      `<div class="it-lv"><h2 class="flabel">${title}</h2>` +
      list.map((it) => itemHTML(c, it)).join('') +
      (l === 'pi'
        ? '<button type="button" class="btn outline" data-iadd="pi" data-ic="plus">'
        : '<button type="button" class="btn outline" data-iadd="sprint" data-ic="plus">') +
      `${add}</button></div>`
    );
  };
  return (
    (c.P.iterations.length ? '' : `<p class="hint">${T.noIterations}</p>`) +
    level('pi', T.iterPis, T.addPi) +
    level('sprint', T.iterSprints, T.addSprint) +
    (c.P.iterations.length
      ? `<button type="button" class="btn danger" id="itDelAll" data-ic="trash">${T.deleteAllIterations}</button>`
      : '')
  );
}

const num = (c: EditorCtx, k: string, d: number, lo: number, hi: number) => {
  const v = Math.round(Number(q<HTMLInputElement>(c, `[data-g="${k}"]`)?.value));
  return Number.isFinite(v) && v > 0 ? clamp(v, lo, hi) : d;
};

/** The generator's choices as typed (defaults for what is not valid). */
function readGen(c: EditorCtx): CadenceOptions {
  const only = !!q<HTMLInputElement>(c, '[data-g="sprintsOnly"]')?.checked;
  const raw = q<HTMLInputElement>(c, '[data-g="start"]')?.value ?? '';
  const start = parseDateInput(raw, n2ymd(c.P.start)[0]) ?? defaultStart(c);
  return {
    start,
    weeks: num(c, 'weeks', DEFAULT_CADENCE.weeks, 1, 8),
    perPI: num(c, 'perPI', DEFAULT_CADENCE.perPI, 1, 20),
    pis: num(c, 'pis', DEFAULT_CADENCE.pis, 1, 20),
    sprints: num(c, 'sprints', DEFAULT_CADENCE.sprints, 1, 100),
    sprintsOnly: only,
    ip: !only && !!q<HTMLInputElement>(c, '[data-g="ip"]')?.checked,
    piName: q<HTMLInputElement>(c, '[data-g="piName"]')?.value.trim() || DEFAULT_CADENCE.piName,
    sprintName:
      q<HTMLInputElement>(c, '[data-g="sprintName"]')?.value.trim() ||
      (only ? 'Sprint {n}' : DEFAULT_CADENCE.sprintName),
    from: num(c, 'from', 1, 1, 999),
  };
}

/** The generator's first day: after the last iteration, else the Monday of the project start. */
function defaultStart(c: EditorCtx): DayNumber {
  const last = Math.max(...c.P.iterations.map((x) => x.end));
  return Number.isFinite(last) ? last + 1 : monday(c.P.start);
}

function genHTML(c: EditorCtx): string {
  const T = c.t,
    D = DEFAULT_CADENCE;
  const f = (k: string, label: string, v: string | number, type = 'number') =>
    `<div class="f" data-gf="${k}"><label for="gen-${k}">${label}</label><input id="gen-${k}" type="${type === 'number' ? 'number' : 'text'}" data-g="${k}" value="${esc(v)}"${type === 'number' ? ' min="1"' : ''}></div>`;
  const piCount = c.P.iterations.filter((x) => x.level === 'pi').length;
  return (
    `<details class="it-gen"${c.P.iterations.length ? '' : ' open'}><summary>${T.iterGen}</summary>` +
    f('start', T.genFirst, T.date(defaultStart(c)), 'text') +
    f('weeks', T.genWeeks, D.weeks) +
    `<label class="chk"><input type="checkbox" data-g="sprintsOnly"> ${T.genSprintsOnly}</label>` +
    `<div class="f2">${f('perPI', T.genPerPi, D.perPI)}${f('pis', T.genPis, D.pis)}</div>` +
    f('sprints', T.genSprints, D.sprints) +
    `<label class="chk" data-gf="ip"><input type="checkbox" data-g="ip"> ${T.genIp}</label>` +
    `<div class="f2">${f('piName', T.genPiName, D.piName, 'text')}${f('sprintName', T.genSprintName, D.sprintName, 'text')}</div>` +
    f('from', T.genFrom, piCount + 1) +
    `<p class="hint">${T.genNamesHint}</p>` +
    `<p class="hint it-prev" id="itPreview" aria-live="polite"></p>` +
    `<button type="button" class="btn primary" id="itGen">${T.genGo}</button></details>`
  );
}

/** The preview line and which inputs apply (PIs or sprints only). */
function syncGen(c: EditorCtx): void {
  const o = readGen(c);
  for (const k of ['perPI', 'pis', 'ip', 'piName'])
    q(c, `[data-gf="${k}"]`)?.toggleAttribute('hidden', o.sprintsOnly);
  q(c, '[data-gf="sprints"]')?.toggleAttribute('hidden', !o.sprintsOnly);
  const sn = q<HTMLInputElement>(c, '[data-g="sprintName"]');
  // the sprints' default name follows the choice, unless one was typed
  if (sn && (sn.value === DEFAULT_CADENCE.sprintName || sn.value === 'Sprint {n}'))
    sn.value = o.sprintsOnly ? 'Sprint {n}' : DEFAULT_CADENCE.sprintName;
  const list = cadence(readGen(c), (p) => p);
  const names = list.slice(0, o.sprintsOnly ? 4 : 1 + Math.min(4, o.perPI)).map((x) => x.name);
  const head = names.join(', ');
  const end = Math.max(...list.map((x) => x.end));
  const el = q(c, '#itPreview');
  if (el) el.textContent = c.t.genPreview(head, c.t.date(end));
}

function fillIterationsPanel(c: EditorCtx): void {
  const { els } = c,
    T = c.t;
  buildOnce(c, 'iterations', () => {
    els.panelTitle.textContent = T.bIter;
    els.panelBody.innerHTML = `<p class="hint">${T.iterHint}</p><div id="itList"></div>${genHTML(c)}`;
    syncGen(c);
  });
  const list = q(c, '#itList')!,
    html = listHTML(c);
  if (list.dataset.html === html) return;
  // rebuilt after a change: the focus goes back to the same control
  const a = activeEl(c) as HTMLElement | null;
  const at = a && list.contains(a) ? [a.closest<HTMLElement>('[data-iid]')?.dataset.iid, a.dataset.ik] : null;
  list.dataset.html = html;
  list.innerHTML = html;
  applyIcons(c, list);
  if (at?.[0] && at[1])
    list.querySelector<HTMLElement>(`[data-iid="${CSS.escape(at[0])}"] [data-ik="${at[1]}"]`)?.focus();
}

function addOne(c: EditorCtx, level: IterationLevel): void {
  const same = iterationsOf(c.P, level),
    last = same[same.length - 1];
  const len = last ? last.end - last.start + 1 : level === 'pi' ? 70 : 14;
  const start = last ? last.end + 1 : monday(c.P.start);
  const it: Iteration = {
    id: c.newId('it'),
    name: level === 'pi' ? c.t.newPi(same.length + 1) : c.t.newSprint(same.length + 1),
    start,
    end: start + len - 1,
    level,
  };
  mutate(c, () => c.P.iterations.push(it));
  const inp = q<HTMLInputElement>(c, `[data-iid="${CSS.escape(it.id)}"] [data-ik="name"]`);
  inp?.focus();
  inp?.select();
}

async function generate(c: EditorCtx): Promise<void> {
  const o = readGen(c),
    n = c.P.iterations.length;
  let mode = 'replace';
  if (n) {
    const v = await showModal(c, c.t.genTitle, esc(c.t.genBody(n)), [
      { label: c.t.genAppend, value: 'append', cls: 'primary' },
      { label: c.t.genReplace, value: 'replace' },
      { label: c.t.cancel, value: 'cancel' },
    ]);
    if (v !== 'append' && v !== 'replace') return;
    mode = v;
  }
  const made = cadence(o, c.newId);
  if (mode === 'append' && made.some((x) => overlaps(c.P, x.level, x.start, x.end)))
    return toast(c, c.t.iterOverlap, true);
  mutate(c, () => {
    c.P.iterations = mode === 'append' ? [...c.P.iterations, ...made] : made;
  });
  // ready for a next cadence: after this one, numbered on
  const set = (k: string, v: string | number) => {
    const el = q<HTMLInputElement>(c, `[data-g="${k}"]`);
    if (el) el.value = String(v);
  };
  set('start', c.t.date(defaultStart(c)));
  set('from', o.from + (o.sprintsOnly ? o.sprints : o.pis));
  syncGen(c);
  toast(c, c.t.genDone(made.length));
}

/** Applies a typed name or date; refuses an overlap or an invalid date. */
function setItem(c: EditorCtx, it: Iteration, k: string, el: HTMLInputElement): void {
  const T = c.t;
  if (k === 'name') {
    const v = el.value.trim();
    if (!v) return void (el.value = it.name);
    return void mutate(c, () => {
      it.name = v;
    });
  }
  const d = parseDateInput(el.value, n2ymd(it.start)[0]);
  if (d == null) {
    toast(c, T.invalidDate, true);
    el.value = T.date(k === 'start' ? it.start : it.end);
    return;
  }
  // a new start moves the period (its length kept); a new end sets its last day
  const start = k === 'start' ? d : it.start,
    end = k === 'start' ? d + (it.end - it.start) : Math.max(d, it.start);
  if (overlaps(c.P, it.level, start, end, it.id)) {
    toast(c, T.iterOverlap, true);
    el.value = T.date(k === 'start' ? it.start : it.end);
    return;
  }
  mutate(c, () => {
    it.start = start;
    it.end = end;
  });
}

export const openIterationsPanel = (c: EditorCtx): void => openPanel(c, 'iterations');

export function installIterationsPanel(c: EditorCtx): void {
  const pb = c.els.panelBody;
  c.panelModes.iterations = () => fillIterationsPanel(c);
  const itemOf = (el: Element) => {
    const id = el.closest<HTMLElement>('[data-iid]')?.dataset.iid;
    return id == null ? undefined : c.P.iterations.find((x) => x.id === id);
  };
  pb.addEventListener('input', (e) => {
    if (c.S.panel.mode === 'iterations' && (e.target as HTMLElement).dataset.g) syncGen(c);
  });
  pb.addEventListener('change', (e) => {
    if (c.S.panel.mode !== 'iterations') return;
    const el = e.target as HTMLInputElement;
    if (el.dataset.g) return syncGen(c);
    const it = itemOf(el);
    if (it && el.dataset.ik) setItem(c, it, el.dataset.ik, el);
  });
  pb.addEventListener('click', (e) => {
    if (c.S.panel.mode !== 'iterations') return;
    const tg = e.target as Element;
    const add = tg.closest<HTMLElement>('[data-iadd]');
    if (add) return addOne(c, add.dataset.iadd as IterationLevel);
    if (tg.closest('#itGen')) return void generate(c);
    if (tg.closest('#itDelAll')) {
      const n = c.P.iterations.length;
      void showModal(c, c.t.deleteAllTitle, esc(c.t.deleteAllBody(n)), [
        { label: c.t.deleteAllIterations, value: 'delete', cls: 'danger' },
        { label: c.t.cancel, value: 'cancel' },
      ]).then((v) => {
        if (v !== 'delete') return;
        mutate(c, () => {
          c.P.iterations = [];
        });
        q(c, '[data-iadd="pi"]')?.focus();
      });
      return;
    }
    if (tg.closest('[data-idel]')) {
      const it = itemOf(tg);
      if (!it) return;
      const next = tg.closest('.it-item')?.nextElementSibling;
      const nid = (next as HTMLElement | null)?.dataset.iid;
      mutate(c, () => {
        c.P.iterations = c.P.iterations.filter((x) => x !== it);
      });
      (nid
        ? q(c, `[data-iid="${CSS.escape(nid)}"] [data-idel]`)
        : q(c, `[data-iadd="${it.level}"]`)
      )?.focus();
    }
  });
}
