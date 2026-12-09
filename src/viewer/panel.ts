/**
 * The side panel. Each mode ('task', 'multi', and the editor's 'project', 'markers',
 * 'marker') has a fill function in c.panelModes; the viewer's show the task read-only.
 */
import { getTask, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc } from '../core/text';
import type { Ctx } from './context';
import { onResize, onScroll, updateToolbar, vpW } from './draw';
import { applyIcons } from './ui';

export function openPanel(c: Ctx, mode: string, id?: string | null): void {
  const { S, V, els, P } = c;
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
  c.S.panel = { mode: null, id: null };
  c.els.panel.classList.remove('open');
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
  }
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
  const key = `ro:${t.id}:${P.tasks.length}:${t.name}:${t.start}:${t.end}:${t.progress}:${t.owner}:${t.notes}`;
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
          f(T.fieldProgress, t.start == null ? '' : T.percent(t.progress))) +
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
