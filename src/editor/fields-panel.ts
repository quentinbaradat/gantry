/**
 * The custom columns' manager, a side panel mode ('fields'), opened from the project
 * properties and from the column chooser ("Add a column…"): add, rename, set the type
 * (text, number, list), edit a list's values (add, rename, remove, reorder), delete (after
 * a confirmation that says how many tasks have a value). Document changes: undoable, they
 * make the plan unsaved (mutate).
 */
import {
  addField,
  fieldOfKey,
  removeField,
  removeOption,
  renameOption,
  setFieldType,
  valueCount,
} from '../core/fields';
import { type CustomField, FIELD_TYPES, type FieldType } from '../core/model';
import { esc, norm } from '../core/text';
import { buildOnce, openPanel } from '../viewer/panel';
import { applyIcons, toast } from '../viewer/ui';
import type { EditorCtx } from './context';
import { mutate } from './model';
import { showModal } from './popups';

const X =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const typeName = (c: EditorCtx, t: FieldType) =>
  t === 'number' ? c.t.typeNumber : t === 'list' ? c.t.typeList : c.t.typeText;

function fieldHTML(c: EditorCtx, f: CustomField): string {
  const T = c.t,
    id = esc(f.id),
    n = f.options.length;
  const opts =
    f.type !== 'list'
      ? ''
      : `<div class="f"><span class="flabel">${T.listValues}</span><ul class="fd-opts">` +
        f.options
          .map((o, i) => {
            const v = esc(o);
            return `<li><input type="text" data-fo="${i}" value="${v}" aria-label="${T.listValue(i + 1)}"><button type="button" class="cc-mv" data-fomv="-1" data-i="${i}" data-ic="up" title="${T.valueUp(v)}" aria-label="${T.valueUp(v)}"${i === 0 ? ' disabled' : ''}></button><button type="button" class="cc-mv" data-fomv="1" data-i="${i}" data-ic="down" title="${T.valueDown(v)}" aria-label="${T.valueDown(v)}"${i === n - 1 ? ' disabled' : ''}></button><button type="button" class="xbtn" data-form="${i}" title="${T.valueRemove(v)}" aria-label="${T.valueRemove(v)}">${X}</button></li>`;
          })
          .join('') +
        `</ul><div class="fd-add"><input type="text" data-foadd aria-label="${T.newValue}" placeholder="${T.newValue}"><button type="button" class="btn outline" data-foaddb>${T.addValue}</button></div></div>`;
  return (
    `<section class="fd" data-fid="${id}">` +
    `<div class="f"><label>${T.columnName}</label><input type="text" data-fd="name" value="${esc(f.name)}"></div>` +
    `<div class="f"><label>${T.columnType}</label><select data-fd="type">${FIELD_TYPES.map((t) => `<option value="${t}"${t === f.type ? ' selected' : ''}>${typeName(c, t)}</option>`).join('')}</select></div>` +
    opts +
    `<button type="button" class="btn danger" data-fddel data-ic="trash">${T.deleteColumn}</button></section>`
  );
}

function fillFieldsPanel(c: EditorCtx): void {
  const { els, P } = c,
    T = c.t;
  buildOnce(c, 'fields:' + JSON.stringify(P.fields), () => {
    els.panelTitle.textContent = T.customColumns;
    els.panelBody.innerHTML =
      `<button class="btn" id="fdBack" data-ic="back" style="margin:-4px 0 8px -6px">${T.backToProject}</button>` +
      `<p class="hint">${T.customHint}</p>` +
      (P.fields.length
        ? P.fields.map((f) => fieldHTML(c, f)).join('')
        : `<p class="hint">${T.noCustom}</p>`) +
      `<button class="btn outline" id="fdAdd" data-ic="plus">${T.addColumn.replace('…', '')}</button>`;
  });
}

/** Opens the manager; with `add`, adds a column first and puts the focus on its name. */
export function openFieldsPanel(c: EditorCtx, add = false): void {
  openPanel(c, 'fields');
  if (add) addColumn(c);
}

function addColumn(c: EditorCtx): void {
  let f: CustomField | null = null;
  // a name no other column has: "New column", "New column 2"…
  const taken = new Set(c.P.fields.map((x) => norm(x.name)));
  let name = c.t.newColumn;
  for (let i = 2; taken.has(norm(name)); i++) name = `${c.t.newColumn} ${i}`;
  mutate(c, () => {
    f = addField(c.P, c.newId, name);
  });
  const inp = focusIn(c, f!.id, '[data-fd="name"]') as HTMLInputElement | null;
  inp?.select();
}

/** Focuses a control of a field's section (the panel may have been rebuilt). */
function focusIn(c: EditorCtx, fid: string, sel: string): HTMLElement | null {
  const el = c.els.panelBody.querySelector<HTMLElement>(`.fd[data-fid="${CSS.escape(fid)}"] ${sel}`);
  el?.focus();
  return el;
}

async function deleteColumn(c: EditorCtx, f: CustomField): Promise<void> {
  const v = await showModal(
    c,
    c.t.deleteColumnTitle,
    c.t.deleteColumnBody(esc(f.name), valueCount(c.P, f.id)),
    [
      { label: c.t.deleteColumn, value: 'delete', cls: 'danger' },
      { label: c.t.cancel, value: 'cancel' },
    ],
  );
  if (v !== 'delete') return;
  mutate(c, () => removeField(c.P, f.id));
  c.els.panelBody.querySelector<HTMLElement>('#fdAdd')?.focus();
}

function addOption(c: EditorCtx, f: CustomField, inp: HTMLInputElement): void {
  const v = inp.value.trim();
  if (!v || f.options.includes(v)) return void (inp.value = '');
  mutate(c, () => f.options.push(v));
  focusIn(c, f.id, '[data-foadd]');
}

export function installFieldsPanel(c: EditorCtx): void {
  const pb = c.els.panelBody;
  c.panelModes.fields = () => fillFieldsPanel(c);
  const fieldOf = (el: Element) => {
    const id = el.closest<HTMLElement>('.fd')?.dataset.fid;
    return id == null ? undefined : fieldOfKey(c.P, 'field:' + id);
  };
  pb.addEventListener('change', (e) => {
    if (c.S.panel.mode !== 'fields') return;
    const el = e.target as HTMLInputElement,
      f = fieldOf(el);
    if (!f) return;
    if (el.dataset.fd === 'name') {
      const v = el.value.trim();
      if (!v || v === f.name) return void (el.value = f.name);
      if (c.P.fields.some((x) => x !== f && norm(x.name) === norm(v))) {
        toast(c, c.t.nameTaken, true);
        el.value = f.name;
        return;
      }
      mutate(c, () => {
        f.name = v;
      });
      return;
    }
    if (el.dataset.fd === 'type') {
      mutate(c, () => setFieldType(c.P, f, el.value as FieldType));
      focusIn(c, f.id, '[data-fd="type"]');
      return;
    }
    if (el.dataset.fo != null) {
      const i = +el.dataset.fo,
        v = el.value.trim();
      if (!v || f.options.some((o, j) => j !== i && o === v)) {
        if (v) toast(c, c.t.nameTaken, true);
        el.value = f.options[i] ?? '';
        return;
      }
      mutate(c, () => renameOption(c.P, f, i, v));
    }
  });
  pb.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement;
    if (e.key === 'Enter' && el.matches('[data-foadd]')) {
      e.preventDefault();
      const f = fieldOf(el);
      if (f) addOption(c, f, el);
    }
  });
  pb.addEventListener('click', (e) => {
    if (c.S.panel.mode !== 'fields') return;
    const tg = e.target as Element;
    if (tg.closest('#fdBack')) return openPanel(c, 'project');
    if (tg.closest('#fdAdd')) return addColumn(c);
    const f = fieldOf(tg);
    if (!f) return;
    if (tg.closest('[data-fddel]')) return void deleteColumn(c, f);
    if (tg.closest('[data-foaddb]')) {
      const inp = tg.closest('.fd')!.querySelector<HTMLInputElement>('[data-foadd]')!;
      return addOption(c, f, inp);
    }
    const rm = tg.closest<HTMLElement>('[data-form]');
    if (rm) {
      const i = +rm.dataset.form!;
      mutate(c, () => removeOption(c.P, f, i));
      if (!focusIn(c, f.id, `[data-form="${Math.min(i, f.options.length - 1)}"]`))
        focusIn(c, f.id, '[data-foadd]');
      return;
    }
    const mv = tg.closest<HTMLElement>('[data-fomv]');
    if (mv) {
      const i = +mv.dataset.i!,
        d = +mv.dataset.fomv!,
        j = i + d;
      if (j < 0 || j >= f.options.length) return;
      mutate(c, () => {
        const [o] = f.options.splice(i, 1);
        f.options.splice(j, 0, o!);
      });
      const b = focusIn(c, f.id, `[data-fomv="${d}"][data-i="${j}"]`) as HTMLButtonElement | null;
      if (b?.disabled) focusIn(c, f.id, `[data-fomv="${-d}"][data-i="${j}"]`);
    }
  });
  applyIcons(c, pb);
}
