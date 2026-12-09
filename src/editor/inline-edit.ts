/** Editing a grid cell in place (double-click, F2, a new item's name). */
import { fr } from '../core/dates';
import type { Task } from '../core/model';
import { getTask, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { renderAll } from '../viewer/draw';
import { revealRow } from '../viewer/navigation';
import { toast } from '../viewer/ui';
import type { EditorCtx, InlineEdit } from './context';
import { setField } from './model';

const EDIT_ORDER = ['name', 'owner', 'start', 'end', 'dur'];

function editableF(c: EditorCtx, t: Task, f: string): boolean {
  if (isSummary(c.idx, t) && f !== 'name' && f !== 'owner') return false;
  if (t.kind === 'milestone' && (f === 'end' || f === 'dur')) return false;
  return true;
}

export function editCell(c: EditorCtx, id: string, f: string, pin = false): void {
  const { S } = c;
  const t = getTask(c.idx, id);
  if (!t) return;
  if (S.editing) commitEdit(c);
  if (!editableF(c, t, f)) {
    if (isSummary(c.idx, t)) toast(c, 'Ces dates sont calculées à partir des sous-tâches.');
    return;
  }
  if (!pin) revealRow(c, id);
  const rowEl = (pin ? c.pinGridEls : c.gridEls).get(id);
  if (!rowEl) return;
  const cell = rowEl.querySelector<HTMLElement>(`[data-f="${f}"]`);
  if (!cell) return;
  const val =
    f === 'name'
      ? t.name
      : f === 'owner'
        ? t.owner
        : f === 'start'
          ? fr(t.start)
          : f === 'end'
            ? fr(t.end)
            : String(durationOf(c.P.settings, t, t.start, t.end) ?? '');
  const inp = document.createElement('input');
  inp.className = 'cell-input';
  inp.value = val;
  inp.type = 'text';
  inp.setAttribute('aria-label', f);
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
  inp.select();
  inp.addEventListener('keydown', (ev) => {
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
      const dir = ev.shiftKey ? -1 : 1;
      let i = EDIT_ORDER.indexOf(f) + dir;
      while (EDIT_ORDER[i] && !editableF(c, t, EDIT_ORDER[i]!)) i += dir;
      commitEdit(c);
      const next = EDIT_ORDER[i];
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
