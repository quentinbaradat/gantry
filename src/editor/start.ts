/**
 * How a plan starts: the editor opens an empty plan when it has nothing to restore, with a
 * hint under the empty chart (add a first task, open or drop a file, load the example).
 * The example is also in the help dialog, and the test pages load it explicitly
 * (EditorDebug.loadSample); it is never opened on its own.
 */
import { todayN } from '../core/dates';
import { blankProject, sampleProject } from '../core/project';
import { esc } from '../core/text';
import { SAMPLE } from '../i18n/sample';
import { flushAutosave } from '../io/autosave';
import { canon } from '../io/context';
import { guardDirty, loadDoc, openProject } from '../io/file';
import { renderAll, resetView, reindex } from '../viewer/draw';
import { applyPlanColumns } from '../viewer/columns';
import { planName } from '../viewer/ui';
import type { EditorCtx } from './context';
import { addItem } from './model';

/** The empty plan of a first start: no name (the name shows as a placeholder), today as its start. */
export function startEmpty(c: EditorCtx): void {
  c.P = blankProject(todayN(), '');
  applyPlanColumns(c);
  resetView(c);
  reindex(c);
  c.S.savedCanon = canon(c);
  renderAll(c);
}

/** Opens the example project now, as a new unsaved-free document (no question asked). */
export function loadSample(c: EditorCtx): void {
  loadDoc(c, sampleProject(todayN(), c.newId, SAMPLE[c.lang]));
  flushAutosave(c);
}

/** Nothing would be lost by replacing the plan: no task, link, marker, field or iteration. */
const isEmptyPlan = (c: EditorCtx): boolean =>
  !c.P.tasks.length &&
  !c.P.deps.length &&
  !c.P.markers.length &&
  !c.P.fields.length &&
  !c.P.iterations.length;

/** "Load the example": asks first when the plan is not empty (or has unsaved changes). */
export async function loadExample(c: EditorCtx): Promise<void> {
  if (!isEmptyPlan(c)) {
    const v = await c.modal(c.t.exampleTitle, c.t.exampleBody(esc(planName(c))), [
      { label: c.t.cancel, value: 'cancel' },
      { label: c.t.exampleReplace, value: 'replace', cls: 'primary' },
    ]);
    if (v !== 'replace') return;
  } else if (!(await guardDirty(c))) return;
  loadSample(c);
}

/** The controls under the empty-plan message (src/viewer/shell.ts). */
export const EMPTY_ACTS = `<div class="empty-acts"><button class="btn primary" data-start="add" data-ic="plus"><span data-i18n="emptyAdd"></span></button><button class="btn outline" data-start="open" data-ic="open"><span data-i18n="emptyOpen"></span></button><button class="btn outline" data-start="example" data-ic="sample"><span data-i18n="loadExample"></span></button><span class="empty-drop" data-i18n="emptyDrop"></span></div>`;

export function installEmptyStart(c: EditorCtx): void {
  c.els.empty.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-start]')?.dataset.start;
    if (a === 'add') addItem(c, 'task');
    else if (a === 'open') void openProject(c);
    else if (a === 'example') void loadExample(c);
  });
}
