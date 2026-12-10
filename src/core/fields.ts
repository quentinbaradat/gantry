/**
 * Effort, custom fields and filters: the values of the columns that are not dates, how
 * they are typed in, summed and matched. Pure functions over the project and its index;
 * the edits return a Problem (src/core/messages.ts) when a value is refused.
 */
import type { CustomField, FieldType, Project, Task } from './model';
import type { Problem } from './messages';
import { type ProjectIndex, childrenOf, isSummary } from './project-index';
import { norm } from './text';
import type { NewId } from './ids';
import { iterationOfTask } from './iterations';

/** Effort is followed in this plan (settings.effort is a unit). */
export const effortOn = (p: Project): boolean => p.settings.effort !== 'none';

/** A task that carries its own effort: not a summary, not a milestone. */
export const ownsEffort = (ix: ProjectIndex, t: Task): boolean => t.kind !== 'milestone' && !isSummary(ix, t);

/**
 * The effort shown for a task: its own, or for a summary the sum over its leaf tasks (null
 * when none is estimated). A milestone has none.
 */
export function effortOf(ix: ProjectIndex, t: Task): number | null {
  if (t.kind === 'milestone') return null;
  if (!isSummary(ix, t)) return t.effort;
  let sum: number | null = null;
  const walk = (list: Task[]) => {
    for (const k of list) {
      if (isSummary(ix, k)) walk(childrenOf(ix, k.id));
      else if (k.kind !== 'milestone' && k.effort != null) sum = (sum ?? 0) + k.effort;
    }
  };
  walk(childrenOf(ix, t.id));
  return sum == null ? null : round(sum);
}

/** Sum of the efforts of the leaf tasks among `ids` and under them (each counted once). */
export function effortTotal(ix: ProjectIndex, tasks: Iterable<Task>): number {
  const seen = new Set<string>();
  let sum = 0;
  const add = (t: Task) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    if (isSummary(ix, t)) for (const k of childrenOf(ix, t.id)) add(k);
    else if (t.kind !== 'milestone' && t.effort != null) sum += t.effort;
  };
  for (const t of tasks) add(t);
  return round(sum);
}

/** Rounds away floating-point noise (0.1 + 0.2), keeping three decimals. */
export const round = (n: number): number => Math.round(n * 1000) / 1000;

/** A number as typed: '1,5' or '1.5' (no thousands separator). undefined when it is not one. */
export function parseNumber(raw: string): number | undefined {
  const s = String(raw).trim().replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? round(n) : undefined;
}

/** An effort as typed: '' clears it; a number >= 0; else a problem. */
export function parseEffort(raw: string): number | null | Problem {
  if (!String(raw).trim()) return null;
  const n = parseNumber(raw);
  return n === undefined || n < 0 ? { code: 'invalidEffort' } : n;
}

export const fieldKey = (id: string): `field:${string}` => `field:${id}`;
/** The custom field of a column key ('field:<id>'), if the plan has it. */
export const fieldOfKey = (p: Project, key: string): CustomField | undefined =>
  key.startsWith('field:') ? p.fields.find((f) => f.id === key.slice(6)) : undefined;

/** A custom value as typed: '' clears it; a number field takes a number. */
export function parseCustom(f: CustomField, raw: string): string | number | null | Problem {
  const s = String(raw).trim();
  if (!s) return null;
  if (f.type !== 'number') return s;
  const n = parseNumber(s);
  return n === undefined ? { code: 'invalidNumber' } : n;
}

/** Sets (or clears, with null) a task's value of a field. */
export function setCustom(t: Task, id: string, v: string | number | null): void {
  if (v == null) Reflect.deleteProperty(t.custom, id);
  else t.custom[id] = v;
}

/** How many tasks have a value of the field. */
export const valueCount = (p: Project, id: string): number =>
  p.tasks.filter((t) => t.custom[id] != null).length;

/** A new custom field (text), after the others. */
export function addField(p: Project, newId: NewId, name: string): CustomField {
  const f: CustomField = { id: newId('f'), name, type: 'text', options: [] };
  p.fields.push(f);
  return f;
}

/** Removes a field and its values. */
export function removeField(p: Project, id: string): void {
  p.fields = p.fields.filter((f) => f.id !== id);
  for (const t of p.tasks) Reflect.deleteProperty(t.custom, id);
}

/**
 * Changes a field's type and converts its values: to a number, those that read as one
 * (the others are cleared); to text or a list, numbers become text. A new list gets the
 * distinct values as its options.
 */
export function setFieldType(p: Project, f: CustomField, type: FieldType): void {
  if (f.type === type) return;
  for (const t of p.tasks) {
    const v = t.custom[f.id];
    if (v == null) continue;
    if (type === 'number') setCustom(t, f.id, typeof v === 'number' ? v : (parseNumber(v) ?? null));
    else t.custom[f.id] = String(v);
  }
  if (type === 'list' && !f.options.length)
    f.options = [
      ...new Set(
        p.tasks
          .map((t) => t.custom[f.id])
          .filter((v) => v != null)
          .map(String),
      ),
    ];
  if (type !== 'list') f.options = [];
  f.type = type;
}

/** Renames a list option, and the values that had it. */
export function renameOption(p: Project, f: CustomField, i: number, name: string): void {
  const old = f.options[i],
    v = name.trim();
  if (old == null || !v || f.options.includes(v)) return;
  f.options[i] = v;
  for (const t of p.tasks) if (t.custom[f.id] === old) t.custom[f.id] = v;
}

/** Removes a list option; the values that had it are cleared. */
export function removeOption(p: Project, f: CustomField, i: number): void {
  const old = f.options[i];
  if (old == null) return;
  f.options.splice(i, 1);
  for (const t of p.tasks) if (t.custom[f.id] === old) Reflect.deleteProperty(t.custom, f.id);
}

/* --- Filters: by column key, the values kept; '' is "empty" --- */

export type Filters = Record<string, (string | number)[]>;

/** The columns that can be filtered: the owner, then each custom field. */
export const filterKeys = (p: Project): string[] => [
  'owner',
  ...(['pi', 'sprint'] as const).filter((l) => p.iterations.some((x) => x.level === l)),
  ...p.fields.map((f) => fieldKey(f.id)),
];

/**
 * A task's value in a filterable column ('' when empty). The PI and sprint columns hold
 * the name of the iteration holding the task's end date (none for a summary: with the
 * index, a task with subtasks too; without it, a group).
 */
export function filterValue(p: Project, t: Task, key: string, ix?: ProjectIndex): string | number {
  if (key === 'owner') return t.owner.trim();
  if (key === 'pi' || key === 'sprint') return iterationOfTask(p, t, key, ix)?.name ?? '';
  const f = fieldOfKey(p, key);
  return f ? (t.custom[f.id] ?? '') : '';
}

/** The distinct values of a column with their task counts, in a natural order ('' last). */
export function valuesOf(
  p: Project,
  key: string,
  ix?: ProjectIndex,
): { value: string | number; count: number }[] {
  const m = new Map<string | number, number>();
  for (const t of p.tasks) {
    const v = filterValue(p, t, key, ix);
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  const f = fieldOfKey(p, key);
  // a list in its order, iterations by date
  const its = key === 'pi' || key === 'sprint' ? p.iterations.filter((x) => x.level === key) : [];
  its.sort((a, b) => a.start - b.start);
  const rank = (v: string | number) =>
    f?.type === 'list' ? f.options.indexOf(String(v)) : its.length ? its.findIndex((x) => x.name === v) : -1;
  return [...m]
    .map(([value, count]) => ({ value, count }))
    .sort(
      (a, b) =>
        Number(a.value === '') - Number(b.value === '') ||
        rank(a.value) - rank(b.value) ||
        (typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : String(a.value).localeCompare(String(b.value))),
    );
}

/** The task passes every filter: AND across columns, OR among one column's values. */
export function passes(p: Project, t: Task, filters: Filters, ix?: ProjectIndex): boolean {
  for (const key in filters) {
    const vals = filters[key]!;
    if (!vals.length) continue;
    const v = filterValue(p, t, key, ix);
    if (!vals.some((x) => x === v || String(x) === String(v))) return false;
  }
  return true;
}

/** Filters active (some column keeps some values). */
export const hasFilters = (f: Filters): boolean => Object.values(f).some((v) => v.length > 0);

/**
 * The plan's saved filters for its current content: columns it does not have and values
 * no task has are left out (a filter must not hide everything because a value went away).
 */
export function cleanFilters(p: Project, f: Filters, ix?: ProjectIndex): Filters {
  const out: Filters = {};
  for (const key of filterKeys(p)) {
    const vals = f[key];
    if (!vals?.length) continue;
    const have = new Set(valuesOf(p, key, ix).map((x) => String(x.value)));
    const keep = vals.filter((v) => have.has(String(v)));
    if (keep.length) out[key] = keep;
  }
  return out;
}

/** A filterable column named in text: `owner`, `pi`, `sprint`, `field:<id>`, or a custom field's name (any case). */
export function columnOf(p: Project, name: string): string | null {
  const low = name.trim().toLowerCase();
  if (low === 'owner') return 'owner';
  if ((low === 'pi' || low === 'sprint') && filterKeys(p).includes(low)) return low;
  const f = fieldOfKey(p, name) ?? p.fields.find((x) => norm(x.name).trim() === norm(name).trim());
  return f ? fieldKey(f.id) : null;
}

/**
 * A filter written as text (the embed's data-filter): `column=value|value;column=value`.
 * A column is `owner`, a custom field's name (any case) or `field:<id>`; an empty value is
 * "empty". Returns the filters and the entries that name no column (or are not `a=b`).
 */
export function parseFilterSpec(p: Project, spec: string): { filters: Filters; bad: string[] } {
  const filters: Filters = {},
    bad: string[] = [];
  for (const part of spec.split(';')) {
    if (!part.trim()) continue;
    const eq = part.indexOf('=');
    const col = eq < 0 ? '' : part.slice(0, eq).trim();
    const key = columnOf(p, col);
    if (!key) {
      bad.push(part.trim());
      continue;
    }
    const num = fieldOfKey(p, key)?.type === 'number';
    const vals = part
      .slice(eq + 1)
      .split('|')
      .map((v) => v.trim())
      .map((v) => (num && v ? (parseNumber(v) ?? v) : v));
    filters[key] = [...new Set([...(filters[key] ?? []), ...vals])];
  }
  return { filters, bad };
}
