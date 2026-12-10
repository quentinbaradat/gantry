/** Editing a grid cell in place (double-click, F2, a new item's name). */
import { effortOf, fieldOfKey, ownsEffort } from '../core/fields';
import type { Task } from '../core/model';
import { colTitle, hasCol } from '../render/columns';
import type { ColKey } from '../render/view';
import { getTask, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { renderAll } from '../viewer/draw';
import { revealRow } from '../viewer/navigation';
import { toast } from '../viewer/ui';
import type { EditorCtx, InlineEdit } from './context';
import { setField } from './model';

/** The editable columns, in display order (Tab goes from one to the next). */
const editOrder = (c: EditorCtx): string[] =>
  c.S.colOrder.filter((k) => k !== 'wbs' && hasCol(c.P, k) && !c.S.hiddenCols.has(k));

function editableF(c: EditorCtx, t: Task, f: string): boolean {
  // the PI and the sprint are computed from the end date
  if (f === 'pi' || f === 'sprint') return false;
  if (f === 'effort') return ownsEffort(c.idx, t);
  // a custom value: every row has one, groups too
  if (f.startsWith('field:')) return true;
  if (isSummary(c.idx, t) && f !== 'name' && f !== 'owner') return false;
  if (t.kind === 'milestone' && (f === 'end' || f === 'dur')) return false;
  return true;
}

/** The text of a cell's value as it is edited. */
function editText(c: EditorCtx, t: Task, f: string): string {
  if (f === 'name') return t.name;
  if (f === 'owner') return t.owner;
  if (f === 'start' || f === 'end') return c.t.date(t[f]);
  if (f === 'effort') {
    const e = effortOf(c.idx, t);
    return e == null ? '' : c.t.num(e);
  }
  const fd = fieldOfKey(c.P, f);
  if (fd) {
    const v = t.custom[fd.id];
    return typeof v === 'number' ? c.t.num(v) : (v ?? '');
  }
  return String(durationOf(c.P.settings, t, t.start, t.end) ?? '');
}

export function editCell(c: EditorCtx, id: string, f: string, pin = false): void {
  const { S } = c;
  const t = getTask(c.idx, id);
  if (!t) return;
  if (S.editing) commitEdit(c);
  if (!editableF(c, t, f)) {
    if (f === 'pi' || f === 'sprint') toast(c, c.t.iterComputed);
    else if (f === 'effort' && isSummary(c.idx, t)) toast(c, c.t.effortSum);
    else if (isSummary(c.idx, t)) toast(c, c.t.datesComputed);
    return;
  }
  if (!pin) revealRow(c, id);
  const rowEl = (pin ? c.pinGridEls : c.gridEls).get(id);
  if (!rowEl) return;
  const cell = rowEl.querySelector<HTMLElement>(`[data-f="${CSS.escape(f)}"]`);
  if (!cell) return;
  const val = editText(c, t, f);
  // a list's value is chosen in a select (its empty choice clears it)
  const list = fieldOfKey(c.P, f);
  let inp: HTMLInputElement | HTMLSelectElement;
  if (list?.type === 'list') {
    inp = document.createElement('select');
    for (const o of ['', ...list.options]) inp.add(new Option(o, o));
    if (val && !list.options.includes(val)) inp.add(new Option(val, val));
  } else {
    inp = document.createElement('input');
    inp.type = 'text';
    if (f === 'effort' || f === 'dur' || list?.type === 'number') inp.inputMode = 'decimal';
  }
  inp.className = 'cell-input';
  inp.value = val;
  inp.setAttribute(
    'aria-label',
    f === 'name' || f === 'owner' || f === 'start' || f === 'end' || f === 'dur'
      ? f
      : colTitle(c, f as ColKey),
  );
  const ed: InlineEdit = { id, f, inp, orig: val };
  if (f === 'name') {
    cell.querySelector('.lbl')!.replaceWith(inp);
    inp.style.flex = '1';
  } else {
    cell.textContent = '';
    cell.style.padding = '0 3px';
    cell.appendChild(inp);
  }
  S.editing = ed;
  inp.focus();
  if (inp instanceof HTMLInputElement) inp.select();
  // a choice in the list is the edit
  if (inp instanceof HTMLSelectElement) inp.addEventListener('change', () => commitEdit(c));
  (inp as HTMLElement).addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commitEdit(c);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      S.editing = null;
      renderAll(c);
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      const dir = ev.shiftKey ? -1 : 1,
        order = editOrder(c);
      let i = order.indexOf(f) + dir;
      while (order[i] && !editableF(c, t, order[i]!)) i += dir;
      commitEdit(c);
      const next = order[i];
      if (next) editCell(c, id, next, pin);
    }
  });
  inp.addEventListener('blur', () => {
    if (S.editing === ed) commitEdit(c);
  });
}

export function commitEdit(c: EditorCtx): void {
  const ed = c.S.editing;
  if (!ed) return;
  c.S.editing = null;
  if (ed.inp.value === ed.orig) {
    renderAll(c);
    return;
  }
  setField(c, ed.id, ed.f, ed.inp.value);
}
