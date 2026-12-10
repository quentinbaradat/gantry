/**
 * The side panel. Each mode ('task', 'multi', and the editor's 'project', 'markers',
 * 'marker') has a fill function in c.panelModes; the viewer's show the task read-only.
 */
import { effortOn } from '../core/fields';
import { getTask, isSummary } from '../core/project-index';
import { valueText } from '../render/columns';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import type { Ctx } from './context';
import { onResize, onScroll, updateToolbar, vpW } from './draw';
import { applyIcons } from './ui';

/** The element that had the focus when the panel opened: it gets it back when it closes. */
const opener = new WeakMap<Ctx, HTMLElement>();

export function openPanel(c: Ctx, mode: string, id?: string | null): void {
  const { S, V, els, P } = c;
  const a = c.root.activeElement;
  if (!S.panel.mode && a instanceof HTMLElement && c.host.contains(a) && !els.panel.contains(a))
    opener.set(c, a);
  S.panel = { mode, id: id ?? null, built: null };
  els.panel.classList.add('open');
  fillPanel(c);
  updateToolbar(c);
  onResize(c);
  // The panel narrows the chart: keep the item on screen
  const day =
    mode === 'marker'
      ? P.markers.find((m) => m.id === id)?.date
      : mode === 'task'
        ? getTask(c.idx, id)?.start
        : null;
  if (day != null) {
    const sc = els.sc,
      x = (day - V.start) * S.ppd,
      sl = sc.scrollLeft,
      vw = vpW(c);
    if (x < sl + 20 || x > sl + vw - 60) {
      sc.scrollLeft = Math.max(0, x - vw / 2);
      onScroll(c);
    }
  }
}

export function closePanel(c: Ctx): void {
  const a = c.root.activeElement,
    back = opener.get(c);
  opener.delete(c);
  c.S.panel = { mode: null, id: null };
  c.els.panel.classList.remove('open');
  // the focus was in the panel (now hidden): back to what opened it, else the chart
  if (a && c.els.panel.contains(a)) (back?.isConnected ? back : c.els.sc).focus({ preventScroll: true });
  updateToolbar(c);
  onResize(c);
}

/** The task panel follows the selection. */
export function syncTaskPanel(c: Ctx): void {
  const { S } = c;
  if (S.sel.size === 1) {
    S.panel.mode = 'task';
    S.panel.id = [...S.sel][0]!;
  } else if (S.sel.size > 1) S.panel.mode = 'multi';
  else S.panel.id = null;
  fillPanel(c);
}

export function fillPanel(c: Ctx): void {
  const { mode, id } = c.S.panel;
  if (mode) c.panelModes[mode]?.(c, id);
}

/** Builds the panel's structure only when its key changes, so that focus is kept on refreshes. */
export function buildOnce(c: Ctx, key: string, fn: () => void): void {
  if (c.S.panel.built !== key) {
    c.S.panel.built = key;
    fn();
    applyIcons(c, c.els.panelBody);
    labelFields(c.els.panelBody);
  }
}

let fieldIds = 0;
/**
 * Ties each field's label to its control (the markup puts them side by side in a `.f`), and
 * names the hidden date pickers, the controls labelled by a `.flabel` and the bare checkboxes.
 */
function labelFields(root: HTMLElement): void {
  for (const f of root.querySelectorAll<HTMLElement>('.f')) {
    const label = f.querySelector<HTMLElement>(':scope > label, :scope > .flabel');
    const ctl = f.querySelector<HTMLElement>(
      'input:not([type="date"]):not([type="radio"]), select, textarea',
    );
    if (!label || !ctl) continue;
    label.id ||= `gf${++fieldIds}`;
    if (label.tagName === 'LABEL' && !ctl.id) {
      ctl.id = `gf${++fieldIds}`;
      label.setAttribute('for', ctl.id);
    } else if (label.tagName === 'LABEL') label.setAttribute('for', ctl.id);
    else ctl.setAttribute('aria-labelledby', label.id);
  }
  // the picker beside its button, which has the name
  for (const d of root.querySelectorAll<HTMLElement>('input[type="date"]'))
    d.setAttribute('aria-label', d.previousElementSibling?.getAttribute('title') ?? '');
}

/** Read-only details of one task. */
function fillTaskDetails(c: Ctx, id: string | null): void {
  const { els, idx, P } = c,
    T = c.t;
  const t = getTask(idx, id);
  if (!t) {
    buildOnce(c, 'none', () => {
      els.panelTitle.textContent = c.t.details;
      els.panelBody.innerHTML = `<p class="hint">${c.t.selectTaskHint}</p>`;
    });
    return;
  }
  const sum = isSummary(idx, t),
    ms = t.kind === 'milestone';
  const effort = effortOn(P) && !ms ? valueText(c, t, 'effort') : null;
  const custom = P.fields.map((fd) => [fd.name, valueText(c, t, `field:${fd.id}`)] as const);
  const key = `ro:${t.id}:${P.tasks.length}:${t.name}:${t.start}:${t.end}:${P.settings.progress && t.progress}:${t.owner}:${t.notes}:${effort}:${JSON.stringify(custom)}`;
  buildOnce(c, key, () => {
    els.panelTitle.textContent =
      t.kind === 'group' ? T.kindGroup : ms ? T.kindMilestone : sum ? T.kindSummaryLong : T.kindTask;
    const f = (label: string, v: string) =>
      `<div class="f"><span class="flabel">${label}</span><div class="ro-val">${v === '' ? '—' : esc(v)}</div></div>`;
    const preds = (idx.pred.get(t.id) || []).map(
      (d) => `${idx.wbs.get(d.from) ?? ''} · ${getTask(idx, d.from)?.name ?? ''}`,
    );
    const dur = durationOf(P.settings, t, t.start, t.end);
    els.panelBody.innerHTML =
      f(T.fieldName, t.name) +
      f(T.fieldOwner, t.owner) +
      (ms
        ? f(T.fieldDate, T.date(t.start))
        : `<div class="f2">${f(T.fieldStart, T.date(t.start))}${f(T.fieldEnd, T.date(t.end))}</div>` +
          f(T.fieldDurationUnit(P.settings.workingDays), dur == null ? '' : String(dur)) +
          (P.settings.progress ? f(T.fieldProgress, t.start == null ? '' : T.percent(t.progress)) : '')) +
      (effort != null
        ? f(T.fieldEffort(P.settings.effort) + (sum ? ` (${T.effortSum.toLowerCase()})` : ''), effort)
        : '') +
      custom.map(([name, v]) => f(esc(name), v)).join('') +
      f(T.fieldNotes, t.notes) +
      (sum ? '' : f(T.fieldPreds, preds.join('\n')));
  });
}

function fillMultiDetails(c: Ctx): void {
  buildOnce(c, 'multi', () => {
    c.els.panelTitle.textContent = c.t.selection;
    c.els.panelBody.innerHTML = `<p class="hint" id="multiN"></p>`;
  });
  c.host.querySelector('#multiN')!.textContent = c.t.multiViewer(c.S.sel.size);
}

/** The read-only panel modes. */
export function installDetailsPanel(c: Ctx): void {
  c.panelModes.task = fillTaskDetails;
  c.panelModes.multi = fillMultiDetails;
}
