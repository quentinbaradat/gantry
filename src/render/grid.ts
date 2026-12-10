/** The task list: which rows are shown, and their markup. */
import { safeColor } from '../core/colors';
import { hasFilters, passes } from '../core/fields';
import type { Task } from '../core/model';
import { childrenOf, getTask, isSummary, taskColor } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { esc, norm } from '../core/text';
import type { ViewStrings } from '../i18n';
import { hasCol, isIterCol, isLazyCol, numCol, valueText } from './columns';
import { type ColKey, type RenderCtx, type Row, ROW, showsProgress } from './view';

/** A duration in the grid ("5 j"); a milestone is 0. */
export const durText = (t: ViewStrings, n: number | null | undefined): string => (n == null ? '' : t.days(n));

/** The task matches the search box and the column filters. */
export function matches(r: Pick<RenderCtx, 'P' | 'S' | 'idx'>, t: Task): boolean {
  const f = norm(r.S.filter).trim();
  return (
    (!f || norm(t.name).includes(f) || norm(t.owner).includes(f)) && passes(r.P, t, r.S.colFilters, r.idx)
  );
}

/** The search box or a column filter keeps only some rows. */
export const filtering = (r: Pick<RenderCtx, 'S'>): boolean =>
  !!norm(r.S.filter).trim() || hasFilters(r.S.colFilters);

/** S.rows: the tree in display order, folded, or filtered (matches and their ancestors). */
export function buildRows(r: RenderCtx): void {
  const { P, idx, S } = r;
  let keep: Set<string> | null = null;
  if (filtering(r)) {
    keep = new Set();
    for (const t of P.tasks)
      if (matches(r, t)) {
        let c = getTask(idx, t.id);
        while (c && !keep.has(c.id)) {
          keep.add(c.id);
          c = getTask(idx, c.parent);
        }
      }
  }
  const rows: Row[] = [];
  const walk = (list: readonly import('../core/model').Task[], lvl: number) => {
    for (const t of list) {
      if (keep && !keep.has(t.id)) continue;
      const ks = childrenOf(idx, t.id);
      rows.push({ t, lvl, has: ks.length > 0 });
      if (ks.length && (keep || !t.collapsed)) walk(ks, lvl + 1);
    }
  };
  walk(childrenOf(idx, null), 0);
  S.rows = rows;
  S.rowIndex = new Map(rows.map((x, i) => [x.t.id, i]));
  S.filterSet = keep;
}

/** S.pinRows: pinned rows in plan order (also under a folded parent), at most `cap`. */
export function buildPins(r: RenderCtx, cap: number): void {
  const { idx, S } = r;
  const out: Row[] = [];
  const walk = (list: readonly import('../core/model').Task[]) => {
    for (const t of list) {
      if (t.pinned && (!S.filterSet || S.filterSet.has(t.id))) out.push({ t, lvl: 0, has: false });
      walk(childrenOf(idx, t.id));
    }
  };
  walk(childrenOf(idx, null));
  S.pinHidden = Math.max(0, out.length - cap);
  S.pinRows = out.slice(0, cap);
  S.pinIndex = new Map(S.pinRows.map((x, i) => [x.t.id, i]));
}

const CHEV =
  '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>';
const PIN =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6"/></svg>';

/** One grid row at index i. `pin`: in the pinned band. Editable rows have a reorder grip and a colour dot (r.edit). */
export function rowHTML(r: RenderCtx, row: Row, i: number, pin = false): string {
  const t = row.t,
    sum = isSummary(r.idx, t),
    f = filtering(r);
  const dim = f && !matches(r, t);
  const col = safeColor(taskColor(r.idx, t));
  const tw = row.has
    ? `<button class="tw${t.collapsed && !f ? ' closed' : ''}" data-act="toggle" title="${r.t.toggleRow}" aria-label="${r.t.toggleRow}" aria-expanded="${!(t.collapsed && !f)}" tabindex="-1">${CHEV}</button>`
    : '<span class="tw-sp"></span>';
  const ic =
    t.kind === 'milestone'
      ? `<span class="msi" style="color:${col}">◆</span>`
      : !sum
        ? ''
        : r.edit
          ? r.edit.colorDot(col, r.t)
          : `<span class="cdot" style="background:${col};cursor:default"></span>`;
  const lead = pin
    ? '<span style="width:14px;flex:none"></span>'
    : r.edit
      ? r.edit.grip(r.t)
      : '<span style="width:14px;flex:none"></span>';
  // the editor's reorder grip goes with the task name when the number column is hidden
  const gripInName = !pin && !!r.edit && r.S.hiddenCols.has('wbs');
  const pinTitle = t.pinned ? r.t.unpinRow : r.t.pinRow;
  // Assistive structure (src/viewer/shell.ts): a table row, named by the task cell, which
  // also says what the chart shows of it (kind, progress); the row's buttons have keys
  // (arrows fold, P pins) and stay out of the Tab order
  const what = [
    t.kind === 'milestone' ? r.t.kindMilestone : sum ? r.t.kindGroup : '',
    t.kind !== 'milestone' && t.progress > 0 && showsProgress(r)
      ? `${r.t.fieldProgress} ${t.progress} %`
      : '',
  ].filter(Boolean);
  const cell: Record<string, string> = {
    wbs: `<div class="c c-wbs" role="cell">${gripInName ? '' : lead}<span>${esc(r.idx.wbs.get(t.id))}</span></div>`,
    name: `<div class="c c-name" data-f="name" role="rowheader">${gripInName ? lead : ''}<span style="width:${row.lvl * 16}px;flex:none"></span>${tw}${ic}<span class="lbl" title="${esc(t.name)}">${esc(t.name)}</span>${what.length ? `<span class="sr">, ${what.join(', ')}</span>` : ''}<button class="pinb${t.pinned ? ' on' : ''}" data-act="pin" title="${pinTitle}" aria-label="${pinTitle}" aria-pressed="${!!t.pinned}" tabindex="-1">${PIN}</button></div>`,
    owner: `<div class="c c-owner" data-f="owner" role="cell">${esc(t.owner)}</div>`,
    start: `<div class="c c-start" data-f="start" role="cell">${r.t.date(t.start)}</div>`,
    end: `<div class="c c-end" data-f="end" role="cell">${r.t.date(t.end)}</div>`,
    dur: `<div class="c c-dur" data-f="dur" role="cell">${t.kind === 'milestone' ? r.t.days(0) : durText(r.t, durationOf(r.P.settings, t, t.start, t.end))}</div>`,
  };
  // the built-in cells are always there (CSS hides a hidden column: nocol-*), the effort
  // cell when the plan follows effort, a custom field's when it is shown
  const extra = (k: ColKey) => {
    const v = esc(valueText(r, t, k));
    const body = k === 'effort' && sum && v ? `<span class="sumv" title="${r.t.effortSum}">Σ ${v}</span>` : v;
    return `<div class="c ${k === 'effort' ? 'c-effort' : isIterCol(k) ? `c-fld c-${k}` : 'c-fld'}${numCol(r.P, k) ? ' num' : ''}" data-f="${esc(k)}" role="cell"${k !== 'effort' && v ? ` title="${v}"` : ''}>${body}</div>`;
  };
  const keys = r.S.colOrder.filter((k) =>
    isLazyCol(k) ? hasCol(r.P, k) && !r.S.hiddenCols.has(k) : hasCol(r.P, k),
  );
  return (
    `<div class="row cols${sum ? ' group' : ''}${r.S.sel.has(t.id) ? ' sel' : ''}${dim ? ' dim' : ''}" data-id="${esc(t.id)}" style="top:${i * ROW}px"${pin ? '' : ` role="row" aria-rowindex="${i + 2}"`}>` +
    keys.map((k) => cell[k] ?? extra(k)).join('') +
    '</div>'
  );
}

/** Rows of the drawn window, plus the editor's "add a task" row at the end. */
export function gridMarkup(r: RenderCtx): string {
  let s = '';
  const n = r.S.rows.length;
  for (let i = r.Win.r0; i < Math.min(r.Win.r1, n); i++) s += rowHTML(r, r.S.rows[i]!, i);
  if (r.edit && !filtering(r) && r.Win.r1 >= n) s += r.edit.addRow(n, r.t);
  return s;
}
