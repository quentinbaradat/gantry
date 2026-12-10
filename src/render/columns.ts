/**
 * The grid's columns as the plan has them: the built-in ones (the effort column only when
 * the plan follows effort) and one per custom field ('field:<id>'). Their titles, which are
 * shown, and the text of the columns that are not dates.
 */
import { effortOf, effortOn, fieldOfKey } from '../core/fields';
import { iterationOfTask } from '../core/iterations';
import type { Project, Task } from '../core/model';
import type { ProjectIndex } from '../core/project-index';
import type { ViewStrings } from '../i18n';
import { type BuiltinCol, type ColKey, COL_KEYS, type ViewState } from './view';

/** Each built-in column's header text (the effort column's names its unit: colTitle). */
export const COL_HEAD = {
  wbs: 'colWbs',
  name: 'colName',
  owner: 'colOwner',
  start: 'colStart',
  end: 'colEnd',
  dur: 'colDur',
  effort: 'colEffort',
  pi: 'colPi',
  sprint: 'colSprint',
} as const satisfies Record<BuiltinCol, keyof ViewStrings>;

export const isFieldCol = (k: string): k is `field:${string}` => k.startsWith('field:');
export const isBuiltinCol = (k: string): k is BuiltinCol => (COL_KEYS as readonly string[]).includes(k);
/** The computed iteration columns. */
export const isIterCol = (k: string): k is 'pi' | 'sprint' => k === 'pi' || k === 'sprint';
/** Columns whose cells and header are made only while shown (custom fields, iterations). */
export const isLazyCol = (k: string): boolean => isFieldCol(k) || isIterCol(k);

/** The plan has this column: a built-in one (effort when followed), or one of its custom fields. */
export function hasCol(P: Project, k: string): boolean {
  if (k === 'effort') return effortOn(P);
  if (k === 'pi' || k === 'sprint') return P.iterations.some((x) => x.level === k);
  return isBuiltinCol(k) || !!fieldOfKey(P, k);
}

/** Every column the plan has, in default order: the built-in ones, then the custom fields. */
export const planCols = (P: Project): ColKey[] => [
  ...COL_KEYS.filter((k) => hasCol(P, k)),
  ...P.fields.map((f): ColKey => `field:${f.id}`),
];

/** The columns shown, in display order. */
export const shownCols = (r: { P: Project; S: Pick<ViewState, 'colOrder' | 'hiddenCols'> }): ColKey[] =>
  r.S.colOrder.filter((k) => hasCol(r.P, k) && !r.S.hiddenCols.has(k));

/** A column's header text. */
export function colTitle(r: { P: Project; t: ViewStrings }, k: ColKey): string {
  if (k === 'effort') return r.t.colEffort(r.P.settings.effort);
  if (isFieldCol(k)) return fieldOfKey(r.P, k)?.name ?? '';
  return r.t[COL_HEAD[k]] as string;
}

/** Columns of numbers (right-aligned). */
export const numCol = (P: Project, k: ColKey): boolean =>
  k === 'dur' || k === 'effort' || fieldOfKey(P, k)?.type === 'number';

/** A number in the UI language ('1,5' in French). */
export const numText = (t: ViewStrings, n: number | null | undefined): string => (n == null ? '' : t.num(n));

/** The text of an effort or custom column's cell. */
export function valueText(r: { P: Project; idx: ProjectIndex; t: ViewStrings }, t: Task, k: ColKey): string {
  if (k === 'effort') return numText(r.t, effortOf(r.idx, t));
  if (k === 'pi' || k === 'sprint') return iterationOfTask(r.P, t, k, r.idx)?.name ?? '';
  const f = fieldOfKey(r.P, k);
  if (!f) return '';
  const v = t.custom[f.id];
  return typeof v === 'number' ? numText(r.t, v) : (v ?? '');
}
