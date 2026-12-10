/**
 * The `.gantt.json` file format: reading (any supported version, through a chain of
 * migrations, with strict validation) and writing (always the current version, in a
 * deterministic layout meant for diffs and version control). The specification of the
 * current format is docs/FORMAT.md; its JSON Schema is schema/gantt-planner-4.schema.json.
 *
 * Reading: parse -> version checks -> migrate step by step up to CURRENT_VERSION ->
 * validate and build the in-memory Project. Problems are FormatError (code + params;
 * src/i18n gives the text in the UI language).
 *
 * Version 2 differs from version 1 in two ways:
 * - folding and pinning are view state: they moved from each task (`collapsed`,
 *   `pinned`) to a `view` block of id lists;
 * - the dates and progress of summaries (groups, tasks with children) are derived, so
 *   they are written as null / 0; editing a task changes one line of the file.
 * Version 3 adds, all optional with defaults that give the version 2 plan:
 * - settings `progress` (progress is followed) and `effort` (its unit: none, points, days);
 * - per task `effort` (a number or null) and `custom` (values of the custom fields);
 * - `fields` (custom fields) and `iterations` (planning increments and sprints);
 * - in `view`: `columns` (grid columns: order, hidden, width) and `filters`.
 * Version 4 (current) is meant to be the last breaking one:
 * - `minor` (additive revisions within 4, never refused) and `requires` (additions a reader
 *   must know: unknown names are refused), so that `version` need not move again;
 * - members this version does not know are kept, at every level, and written back
 *   (`Extra`, model.ts); names starting with `x-` are extensions;
 * - `$schema` (written first, never read) and `generator` (who wrote the file);
 * - an absent `name` or marker `label` is "" (formats 1 to 3 had French defaults: the
 *   migration writes them).
 */
import { HEX, PALETTE } from './colors';
import { iso, parseIso, type DayNumber } from './dates';
import type { NewId } from './ids';
import { where as at, type MessageCode, type Params, type Problem } from './messages';
import {
  EFFORT_UNITS,
  FIELD_TYPES,
  ITERATION_LEVELS,
  type ColumnView,
  type CustomField,
  type Dependency,
  type EffortUnit,
  type FieldType,
  type Iteration,
  type IterationLevel,
  type Marker,
  type MarkerStyle,
  type Project,
  type Task,
  type TaskKind,
} from './model';
import { FORMAT_VERSION } from './project';
import { clamp } from './text';

export const FORMAT = 'gantt-planner';
/** The (major) version written; files up to this version are read. */
export const CURRENT_VERSION = FORMAT_VERSION;
/** The minor revision of format 4 that this build knows in full. */
export const FORMAT_MINOR = 0;

/**
 * Where the JSON Schemas of the format are published (schema/ in the repository). The one
 * place that names it in the code: each schema's `$id` is this plus its file name (a unit
 * test checks), and every written file starts with `"$schema": schemaUrl(CURRENT_VERSION)`.
 */
export const SCHEMA_BASE = 'https://raw.githubusercontent.com/quentinbaradat/gantry/main/schema/';
export const schemaUrl = (version: number): string => `${SCHEMA_BASE}gantt-planner-${version}.schema.json`;

/**
 * Additions within format 4: the minor revision that defines each, whether a reader must
 * know it to open the file (then a file that uses it lists it in `requires`), and whether a
 * plan uses it. A file is written with the smallest minor that covers what it uses. Adding
 * a feature is one line here (plus its reading and writing).
 */
export interface FormatFeature {
  name: string;
  minor: number;
  required: boolean;
  used: (p: Project) => boolean;
}
export const FEATURES: readonly FormatFeature[] = [];
/** The feature names this build knows (what `requires` may name). */
export const KNOWN_FEATURES: readonly string[] = FEATURES.map((f) => f.name);

/**
 * What a format 1 to 3 file without a name or a marker label was read with. These were part
 * of the file format (the original app's values), not UI text. Format 4 reads an absent
 * name or label as "" (shown as "Untitled" in the UI language, or no label); the migration
 * from format 3 writes these values, so that an older file opens as before.
 */
export const DEFAULT_NAME = 'Sans titre';
export const DEFAULT_MARKER_LABEL = 'Repère';

export class FormatError extends Error implements Problem {
  readonly code: MessageCode;
  readonly params: Params;
  constructor(code: MessageCode, params: Params = {}) {
    // The text is produced in the UI language at the edge (i18n `message`); this one is for developers.
    super(`${code} ${JSON.stringify(params)}`);
    this.name = 'FormatError';
    this.code = code;
    this.params = params;
  }
}

/** What reading needs from outside: today (for a file without a start date) and new ids (for missing ones). */
export interface ReadContext {
  today: DayNumber;
  newId: NewId;
  /**
   * Told the path of each member this version does not know and that is not an extension
   * (`x-`): `tasks[3].owenr` (0-based indexes). Kept in a format 4 file; dropped from an
   * older one by the migration. For gantt-validate's warnings.
   */
  onUnknown?: (path: string) => void;
}

const KINDS: readonly TaskKind[] = ['task', 'group', 'milestone'];
/** A column key in `view`: a built-in column ('owner'…) or 'field:<custom field id>'. */
const COLUMN_KEY = /^(?:[a-z][a-zA-Z0-9]*|field:.+)$/s;
const STYLES: readonly MarkerStyle[] = ['solid', 'dashed', 'dotted'];

type Obj = Record<string, unknown>;
/** Version 2 defaults apply to absent fields only (null is a value, checked like any other). */
const or = <T>(v: unknown, d: T): unknown => (v === undefined ? d : v);
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object';
const isPlain = (v: unknown): v is Obj => isObj(v) && !Array.isArray(v);
/** A deep copy of a JSON value (the caller's object is never shared). */
const copy = (v: unknown): unknown => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isExtension = (k: string) => k.startsWith('x-');

/** The members of each object of format 4 (in their written order). */
const KNOWN = {
  root: [
    '$schema',
    'format',
    'version',
    'minor',
    'requires',
    'generator',
    'name',
    'start',
    'description',
    'settings',
    'fields',
    'iterations',
    'tasks',
    'dependencies',
    'markers',
    'view',
  ],
  settings: ['workingDays', 'autoPush', 'showToday', 'progress', 'effort'],
  field: ['id', 'name', 'type', 'options'],
  iteration: ['id', 'name', 'level', 'start', 'end'],
  task: [
    'id',
    'name',
    'kind',
    'parent',
    'owner',
    'start',
    'end',
    'progress',
    'effort',
    'color',
    'notes',
    'custom',
  ],
  dependency: ['id', 'from', 'to'],
  marker: ['id', 'label', 'date', 'end', 'color', 'style'],
  view: ['collapsed', 'pinned', 'columns', 'filters'],
  column: ['key', 'hidden', 'width'],
} as const;
type Kind = keyof typeof KNOWN;
/**
 * The members of each object of format 3: what the migration to format 4 keeps. Fixed, not
 * derived from KNOWN: a member added to a later revision of format 4 must not become
 * meaningful when it stands, stray, in an older file.
 */
const KNOWN_IN_3: Record<Kind, readonly string[]> = {
  root: [
    'format',
    'version',
    'name',
    'start',
    'description',
    'settings',
    'fields',
    'iterations',
    'tasks',
    'dependencies',
    'markers',
    'view',
  ],
  settings: ['workingDays', 'autoPush', 'showToday', 'progress', 'effort'],
  field: ['id', 'name', 'type', 'options'],
  iteration: ['id', 'name', 'level', 'start', 'end'],
  task: [
    'id',
    'name',
    'kind',
    'parent',
    'owner',
    'start',
    'end',
    'progress',
    'effort',
    'color',
    'notes',
    'custom',
  ],
  dependency: ['id', 'from', 'to'],
  marker: ['id', 'label', 'date', 'end', 'color', 'style'],
  view: ['collapsed', 'pinned', 'columns', 'filters'],
  column: ['key', 'hidden', 'width'],
};
const known = (kind: Kind, version: number): readonly string[] =>
  version < 4 ? KNOWN_IN_3[kind] : KNOWN[kind];

/**
 * The members of a format 4 object `o` that `kind` does not have: reported (but extensions),
 * and returned (a copy), or undefined when there is none.
 */
function unknownOf(
  o: Obj,
  kind: Kind,
  path: string,
  report: ((path: string) => void) | undefined,
): Obj | undefined {
  const names = known(kind, 4);
  let out: Obj | undefined;
  for (const k of Object.keys(o)) {
    if (names.includes(k)) continue;
    if (!isExtension(k)) report?.(path ? `${path}.${k}` : k);
    (out ??= {})[k] = copy(o[k]);
  }
  return out;
}

/**
 * Runs `f` on every object of the file that has known members, with its kind and path
 * (arrays and their items, `settings`, `view` and its columns). Objects that are not plain
 * objects are left to validation.
 */
function eachObject(o: Obj, f: (x: Obj, kind: Kind, path: string) => void): void {
  f(o, 'root', '');
  if (isPlain(o.settings)) f(o.settings, 'settings', 'settings');
  const each = (list: unknown, kind: Kind, name: string) => {
    if (Array.isArray(list)) list.forEach((x, i) => isPlain(x) && f(x, kind, `${name}[${i}]`));
  };
  each(o.fields, 'field', 'fields');
  each(o.iterations, 'iteration', 'iterations');
  each(o.tasks, 'task', 'tasks');
  each(o.dependencies, 'dependency', 'dependencies');
  each(o.markers, 'marker', 'markers');
  if (isPlain(o.view)) {
    f(o.view, 'view', 'view');
    each(o.view.columns, 'column', 'view.columns');
  }
}
const fail = (code: MessageCode, params?: Params): never => {
  throw new FormatError(code, params);
};

/* --- Migrations ------------------------------------------------------- */

/**
 * Version 1 -> 2. Reproduces the coercions the version 1 reader applied (so that every
 * version 1 file that opened before opens the same way), never throws (the version 2
 * validation reports what is wrong, with the same messages), and moves the view flags.
 */
function v1ToV2(o: Obj): Obj {
  const s: Obj = isObj(o.settings) ? o.settings : {};
  const collapsed: string[] = [],
    pinned: string[] = [];
  const tasks = Array.isArray(o.tasks)
    ? o.tasks.map((t: unknown) => {
        if (!isObj(t)) return t;
        const { collapsed: c, pinned: p, ...r } = t;
        if (typeof t.id === 'string') {
          if (c) collapsed.push(t.id);
          if (p) pinned.push(t.id);
        }
        const pr = t.progress == null ? 0 : Number(t.progress);
        return {
          ...r,
          kind: t.kind ?? 'task',
          parent: t.parent ?? null,
          owner: String(t.owner ?? ''),
          progress: Number.isFinite(pr) ? clamp(Math.round(pr), 0, 100) : t.progress,
          color: HEX.test(typeof t.color === 'string' ? t.color : '') ? t.color : null,
          notes: String(t.notes ?? ''),
        };
      })
    : o.tasks;
  // version 1 replaced an id that was not a non-empty string: version 2 does the same for a missing id
  const withId = (x: unknown) => {
    if (!isObj(x) || typeof x.id === 'string') return x;
    const r = { ...x };
    delete r.id;
    return r;
  };
  const dependencies = Array.isArray(o.dependencies) ? o.dependencies.map(withId) : (o.dependencies ?? []);
  const markers = Array.isArray(o.markers)
    ? o.markers.map((m: unknown) => {
        if (!isObj(m)) return m;
        return {
          ...(withId(m) as Obj),
          label: String(m.label ?? DEFAULT_MARKER_LABEL),
          color: HEX.test(typeof m.color === 'string' ? m.color : '') ? m.color : PALETTE[0],
          style: STYLES.includes(m.style as MarkerStyle) ? m.style : 'solid',
        };
      })
    : (o.markers ?? []);
  const { start: st, ...rest } = o;
  return {
    ...rest,
    ...(st != null && { start: st }),
    format: FORMAT,
    version: 2,
    name: String(o.name ?? DEFAULT_NAME),
    description: String(o.description ?? ''),
    settings: {
      ...Object.fromEntries(Object.entries(s).filter(([k]) => isExtension(k))),
      workingDays: !!s.workingDays,
      autoPush: s.autoPush !== false,
      showToday: s.showToday !== false,
    },
    tasks,
    dependencies,
    markers,
    view: { collapsed, pinned },
  };
}

/**
 * Version 2 -> 3. Every new field has a default that gives the version 2 plan, so this only
 * removes what a version 2 reader ignored under the new names (a version 2 file opens the
 * same way as before, whatever it holds besides).
 */
function v2ToV3(o: Obj): Obj {
  const out: Obj = { ...o, version: 3 };
  delete out.fields;
  delete out.iterations;
  if (isObj(o.settings) && !Array.isArray(o.settings)) {
    const s = { ...o.settings };
    delete s.progress;
    delete s.effort;
    out.settings = s;
  }
  if (Array.isArray(o.tasks))
    out.tasks = o.tasks.map((t: unknown) => {
      if (!isObj(t)) return t;
      const r = { ...t };
      delete r.effort;
      delete r.custom;
      return r;
    });
  if (isObj(o.view) && !Array.isArray(o.view)) {
    const v = { ...o.view };
    delete v.columns;
    delete v.filters;
    out.view = v;
  }
  return out;
}

/**
 * Version 3 -> 4. Versions 1 to 3 never kept the members they did not know: they are dropped
 * here (and reported), so that a stray `minor`, `requires`, `calendar`… in an older file never
 * becomes meaningful; extensions (`x-`) are kept. The French defaults of an absent project
 * name and marker label become explicit (format 4 reads an absent one as "").
 */
function v3ToV4(o: Obj, report?: (path: string) => void): Obj {
  const out: Obj = JSON.parse(JSON.stringify(o));
  eachObject(out, (x, kind, path) => {
    const names = known(kind, 3);
    for (const k of Object.keys(x))
      if (!names.includes(k) && !isExtension(k)) {
        // `$schema` was the usual way to name a schema in a hand-written file: no warning
        if (!(kind === 'root' && k === '$schema')) report?.(path ? `${path}.${k}` : k);
        Reflect.deleteProperty(x, k);
      }
    if (kind === 'marker' && x.label === undefined) x.label = DEFAULT_MARKER_LABEL;
  });
  if (out.name === undefined) out.name = DEFAULT_NAME;
  out.version = 4;
  return out;
}

/** MIGRATIONS[v] turns a version v object into a version v + 1 object. */
const MIGRATIONS: Record<number, (o: Obj, report?: (path: string) => void) => Obj> = {
  1: v1ToV2,
  2: v2ToV3,
  3: v3ToV4,
};

/* --- Reading ---------------------------------------------------------- */

/**
 * Reads a project file (text, or an already parsed object). Throws FormatError with a
 * problem (code + params) for anything that is not a valid project of a supported version.
 */
export function readProject(input: unknown, ctx: ReadContext): Project {
  let o: unknown;
  try {
    o = typeof input === 'string' ? JSON.parse(input) : input;
  } catch {
    return fail('notJson');
  }
  if (!isObj(o) || Array.isArray(o)) return fail('notProject');
  const v = o.version;
  if (typeof v !== 'number') return fail('noVersion');
  if (v > CURRENT_VERSION) return fail('newerVersion', { version: v, supported: CURRENT_VERSION });
  if (v < 1 || !Number.isInteger(v)) return fail('badVersion', { version: v });
  let doc: Obj = o;
  for (let n = v; n < CURRENT_VERSION; n++) doc = MIGRATIONS[n]!(doc, ctx.onUnknown);
  return readCurrent(doc, ctx, v);
}

/**
 * Validates a current-version object and builds the project. Checks run in the version 1
 * order, after the members that say whether the file can be read at all (`requires`).
 * `from` is the version of the file (older ones were migrated: their unknown members are
 * already gone).
 */
function readCurrent(o: Obj, ctx: ReadContext, from: number): Project {
  if (o.format === undefined) fail('notProject');
  if (o.format !== FORMAT) fail('wrongFormat', { format: String(o.format) });
  const req = or(o.requires, []);
  if (!Array.isArray(req) || !req.every((x) => typeof x === 'string') || new Set(req).size !== req.length)
    fail('invalidField', { field: 'requires', where: at.project });
  const unknownFeatures = (req as string[]).filter((x) => !KNOWN_FEATURES.includes(x));
  if (unknownFeatures.length) fail('unknownFeatures', { features: unknownFeatures.join(', ') });
  const minor = or(o.minor, 0);
  if (typeof minor !== 'number' || !Number.isInteger(minor) || minor < 0)
    fail('invalidField', { field: 'minor', where: at.project });
  if (o.$schema !== undefined && typeof o.$schema !== 'string')
    fail('invalidField', { field: '$schema', where: at.project });
  const gen = o.generator;
  if (
    gen !== undefined &&
    !(isPlain(gen) && ['name', 'version'].every((k) => gen[k] === undefined || typeof gen[k] === 'string'))
  )
    fail('invalidField', { field: 'generator', where: at.project });
  if (!Array.isArray(o.tasks)) return fail('noTasks');
  // the members this version does not know: kept (format 4 on; an older file has none left)
  const extras = new Map<Obj, Obj>();
  eachObject(o, (x, kind, path) => {
    const e = unknownOf(x, kind, path, from >= 4 ? ctx.onUnknown : undefined);
    if (e) extras.set(x, e);
  });
  const ex = (x: unknown) => (isObj(x) && extras.has(x) ? { extra: extras.get(x)! } : {});
  const date = (val: unknown, where: string, nullable: boolean): DayNumber | null => {
    if (val == null) return nullable ? null : fail('missingDate', { where });
    const n = parseIso(val);
    return n === undefined ? fail('invalidDateValue', { value: String(val), where }) : n;
  };
  const str = (val: unknown, dflt: string, field: string, where: string): string => {
    if (val === undefined) return dflt;
    return typeof val === 'string' ? val : fail('invalidField', { field, where });
  };
  const rawF = or(o.fields, []);
  if (!Array.isArray(rawF)) return fail('invalidFields');
  const fieldIds = new Set<string>();
  const fields = rawF.map((f: unknown, i): CustomField => {
    const where = at.field(i);
    if (!isObj(f)) return fail('invalidElement', { where });
    if (typeof f.id !== 'string' || !f.id) return fail('missingId', { where });
    if (fieldIds.has(f.id)) fail('duplicateId', { id: f.id });
    fieldIds.add(f.id);
    if (typeof f.name !== 'string') return fail('missingName', { where });
    const type = f.type as FieldType;
    if (!FIELD_TYPES.includes(type)) fail('invalidField', { field: 'type', where });
    const opts = or(f.options, []);
    if (!Array.isArray(opts) || !opts.every((x) => typeof x === 'string'))
      fail('invalidField', { field: 'options', where });
    return {
      id: f.id,
      name: f.name,
      type,
      options: type === 'list' ? [...(opts as string[])] : [],
      ...ex(f),
    };
  });
  const ids = new Set<string>();
  const tasks = (o.tasks as unknown[]).map((t, i): Task => {
    const where = at.task(i);
    if (!isObj(t)) return fail('invalidElement', { where });
    if (typeof t.id !== 'string' || !t.id) return fail('missingId', { where });
    if (ids.has(t.id)) fail('duplicateId', { id: t.id });
    ids.add(t.id);
    if (typeof t.name !== 'string') return fail('missingName', { where });
    const kind = or(t.kind, 'task') as TaskKind;
    if (!KINDS.includes(kind)) fail('unknownKind', { kind: String(kind), where });
    const start = date(t.start, where, true);
    let end = date(t.end, where, true);
    if ((start == null) !== (end == null)) fail('datesTogether', { where });
    if (start != null && end! < start) fail('endBeforeStart', { where });
    if (kind === 'milestone') end = start;
    const pr = or(t.progress, 0);
    if (typeof pr !== 'number' || !Number.isInteger(pr) || pr < 0 || pr > 100)
      fail('invalidProgressValue', { where });
    const parent = or(t.parent, null);
    const color = or(t.color, null);
    if (color !== null && !(typeof color === 'string' && HEX.test(color)))
      fail('invalidField', { field: 'color', where });
    const effort = or(t.effort, null);
    if (effort !== null && !(typeof effort === 'number' && Number.isFinite(effort) && effort >= 0))
      fail('invalidField', { field: 'effort', where });
    const cu = or(t.custom, {});
    if (!isObj(cu) || Array.isArray(cu)) return fail('invalidField', { field: 'custom', where });
    // values of unknown fields are dropped; null is an empty value
    const custom: Record<string, string | number> = {};
    for (const f of fields) {
      const val = cu[f.id];
      if (val == null) continue;
      if (f.type === 'number' ? !(typeof val === 'number' && Number.isFinite(val)) : typeof val !== 'string')
        fail('invalidField', { field: 'custom.' + f.id, where });
      custom[f.id] = val as string | number;
    }
    return {
      id: t.id,
      name: t.name,
      kind,
      parent: parent as string | null, // checked below: it must be the id of a task
      owner: str(t.owner, '', 'owner', where),
      start,
      end,
      progress: pr as number,
      effort: effort as number | null,
      color: color as string | null,
      notes: str(t.notes, '', 'notes', where),
      custom,
      collapsed: false,
      pinned: false,
      ...ex(t),
    };
  });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) {
    if (t.parent != null && !byId.has(t.parent)) fail('missingParent', { name: t.name });
    if (t.parent != null && byId.get(t.parent)!.kind === 'milestone')
      fail('milestoneParent', { name: t.name });
    const seen = new Set<string>();
    let c: Task | undefined = t;
    while (c && c.parent != null) {
      if (seen.has(c.id)) fail('circularHierarchy', { name: t.name });
      seen.add(c.id);
      c = byId.get(c.parent);
    }
  }
  const rawDeps = or(o.dependencies, []);
  if (!Array.isArray(rawDeps)) return fail('invalidDependencies');
  const depIds = new Set<string>();
  const deps = rawDeps.map((d: unknown, i): Dependency => {
    if (
      !isObj(d) ||
      typeof d.from !== 'string' ||
      typeof d.to !== 'string' ||
      !byId.has(d.from) ||
      !byId.has(d.to)
    )
      return fail('invalidDependency', { n: i + 1 });
    if (d.id !== undefined && typeof d.id !== 'string')
      fail('invalidField', { field: 'id', where: at.dependency(i) });
    const id = typeof d.id === 'string' && d.id && !depIds.has(d.id) ? d.id : ctx.newId('d');
    depIds.add(id);
    return { id, from: d.from, to: d.to, ...ex(d) };
  });
  const adj = new Map<string, string[]>();
  for (const d of deps) (adj.get(d.from) ?? adj.set(d.from, []).get(d.from)!).push(d.to);
  const state = new Map<string, number>();
  const visit = (n: string) => {
    state.set(n, 1);
    for (const m of adj.get(n) || []) {
      if (state.get(m) === 1) fail('dependencyCycle');
      if (!state.get(m)) visit(m);
    }
    state.set(n, 2);
  };
  for (const t of tasks) if (!state.get(t.id)) visit(t.id);
  const rawM = or(o.markers, []);
  if (!Array.isArray(rawM)) return fail('invalidMarkers');
  const mkIds = new Set<string>();
  const markers = rawM.map((m: unknown, i): Marker => {
    const where = at.marker(i);
    if (!isObj(m)) return fail('invalidElement', { where });
    const dt = date(m.date, where, false)!,
      en = date(m.end, where, true);
    if (en != null && en < dt) fail('invalidRange', { where });
    if (m.id !== undefined && typeof m.id !== 'string') fail('invalidField', { field: 'id', where });
    const id = typeof m.id === 'string' && m.id && !mkIds.has(m.id) ? m.id : ctx.newId('mk');
    mkIds.add(id);
    const color = or(m.color, PALETTE[0]);
    if (!(typeof color === 'string' && HEX.test(color))) fail('invalidField', { field: 'color', where });
    const style = or(m.style, 'solid') as MarkerStyle;
    if (!STYLES.includes(style)) fail('invalidField', { field: 'style', where });
    return {
      id,
      label: str(m.label, '', 'label', where),
      date: dt,
      end: en,
      color: color as string,
      style,
      ...ex(m),
    };
  });
  const start = o.start !== undefined ? date(o.start, at.projectStart, false)! : ctx.today;
  const s = or(o.settings, {});
  if (!isObj(s) || Array.isArray(s)) return fail('invalidField', { field: 'settings', where: at.project });
  const flag = (k: string, dflt: boolean) => {
    const val = or(s[k], dflt);
    return typeof val === 'boolean' ? val : fail('invalidField', { field: k, where: at.project });
  };
  const unit = or(s.effort, 'none') as EffortUnit;
  if (!EFFORT_UNITS.includes(unit)) fail('invalidField', { field: 'effort', where: at.project });
  const settings = {
    workingDays: flag('workingDays', false),
    autoPush: flag('autoPush', true),
    showToday: flag('showToday', true),
    progress: flag('progress', true),
    effort: unit,
    ...ex(s),
  };
  const rawI = or(o.iterations, []);
  if (!Array.isArray(rawI)) return fail('invalidIterations');
  const itIds = new Set<string>();
  const iterations = rawI.map((x: unknown, i): Iteration => {
    const where = at.iteration(i);
    if (!isObj(x)) return fail('invalidElement', { where });
    if (typeof x.id !== 'string' || !x.id) return fail('missingId', { where });
    if (itIds.has(x.id)) fail('duplicateId', { id: x.id });
    itIds.add(x.id);
    const st = date(x.start, where, false)!,
      en = date(x.end, where, false)!;
    if (en < st) fail('invalidRange', { where });
    const level = or(x.level, 'sprint') as IterationLevel;
    if (!ITERATION_LEVELS.includes(level)) fail('invalidField', { field: 'level', where });
    return { id: x.id, name: str(x.name, '', 'name', where), start: st, end: en, level, ...ex(x) };
  });
  const view = or(o.view, {});
  const idList = (val: unknown): string[] =>
    val === undefined
      ? []
      : Array.isArray(val) && val.every((x) => typeof x === 'string')
        ? val
        : fail('invalidView');
  if (!isObj(view) || Array.isArray(view)) fail('invalidView');
  for (const id of idList((view as Obj).collapsed)) if (byId.has(id)) byId.get(id)!.collapsed = true;
  for (const id of idList((view as Obj).pinned)) if (byId.has(id)) byId.get(id)!.pinned = true;
  // a column or a filter of an unknown custom field is dropped, as its values are
  const knownKey = (k: string) => !k.startsWith('field:') || fieldIds.has(k.slice(6));
  const rawC = or((view as Obj).columns, []);
  if (!Array.isArray(rawC)) fail('invalidView');
  const columns: ColumnView[] = [];
  for (const x of rawC as unknown[]) {
    if (!isObj(x) || typeof x.key !== 'string' || !COLUMN_KEY.test(x.key)) return fail('invalidView');
    const hidden = or(x.hidden, false),
      width = or(x.width, null);
    if (typeof hidden !== 'boolean') fail('invalidView');
    if (width !== null && !(typeof width === 'number' && Number.isFinite(width) && width > 0))
      fail('invalidView');
    if (!knownKey(x.key) || columns.some((y) => y.key === x.key)) continue;
    columns.push({
      key: x.key,
      ...(hidden ? { hidden: true } : {}),
      ...(width !== null ? { width: width as number } : {}),
      ...ex(x),
    });
  }
  const rawFl = or((view as Obj).filters, {});
  if (!isObj(rawFl) || Array.isArray(rawFl)) fail('invalidView');
  const filters: Record<string, (string | number)[]> = {};
  for (const [k, vals] of Object.entries(rawFl as Obj)) {
    const okVal = (x: unknown) => typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x));
    if (!COLUMN_KEY.test(k) || !Array.isArray(vals) || !vals.every(okVal)) fail('invalidView');
    if (knownKey(k)) filters[k] = [...(vals as (string | number)[])];
  }
  return {
    version: CURRENT_VERSION,
    ...(minor ? { minor: minor as number } : {}),
    ...(gen !== undefined ? { generator: copy(gen) as Obj } : {}),
    name: str(o.name, '', 'name', at.project),
    start,
    description: str(o.description, '', 'description', at.project),
    settings,
    tasks,
    deps,
    markers,
    fields,
    iterations,
    view: { columns, filters, ...ex(view) },
    ...ex(o),
  };
}

/* --- Writing ---------------------------------------------------------- */

/** One object on one line, keys in the given order: `{"id": "a", "n": [1, 2], "o": {"k": 1}}`. */
const line = (o: Obj): string =>
  '{' +
  Object.entries(o)
    .map(([k, v]) => `${JSON.stringify(k)}: ${value(v)}`)
    .join(', ') +
  '}';
const value = (v: unknown): string =>
  Array.isArray(v) ? '[' + v.map(value).join(', ') + ']' : isObj(v) ? line(v) : JSON.stringify(v);
/** A value this version does not interpret, on one line, the members of its objects sorted by name. */
const opaque = (v: unknown): string =>
  Array.isArray(v)
    ? '[' + v.map(opaque).join(', ') + ']'
    : isObj(v)
      ? '{' +
        sortedKeys(v)
          .map((k) => `${JSON.stringify(k)}: ${opaque(v[k])}`)
          .join(', ') +
        '}'
      : JSON.stringify(v);
const sortedKeys = (o: Obj) => Object.keys(o).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
/** The known members, then the unknown ones (sorted by name; their values opaque). */
const withExtra = (o: Obj, extra: Obj | undefined): string => {
  const known = line(o);
  if (!extra) return known;
  const more = sortedKeys(extra).map((k) => `${JSON.stringify(k)}: ${opaque(extra[k])}`);
  return known === '{}' ? `{${more.join(', ')}}` : `${known.slice(0, -1)}, ${more.join(', ')}}`;
};
const list = (name: string, items: string[], indent: string, last = false): string =>
  `${indent}${JSON.stringify(name)}: ` +
  (items.length ? `[\n${items.map((x) => indent + '  ' + x).join(',\n')}\n${indent}]` : '[]') +
  (last ? '\n' : ',\n');

/** Some member of the plan is one this version does not know (and not an extension). */
export function hasUnknownMembers(p: Project): boolean {
  const any = (e: Obj | undefined) => !!e && Object.keys(e).some((k) => !isExtension(k));
  return (
    any(p.extra) ||
    any(p.settings.extra) ||
    any(p.view.extra) ||
    [p.tasks, p.deps, p.markers, p.fields, p.iterations, p.view.columns].some((l) =>
      (l as { extra?: Obj }[]).some((x) => any(x.extra)),
    )
  );
}

/**
 * The minor revision a plan is written with: the smallest that defines what it uses, and
 * never below the file's own when members of that file this version does not know are kept.
 */
export function minorOf(p: Project): number {
  return Math.max(
    0,
    ...FEATURES.filter((f) => f.used(p)).map((f) => f.minor),
    hasUnknownMembers(p) ? (p.minor ?? 0) : 0,
  );
}

/** Who wrote a file: the `generator` member. */
export interface Generator {
  name: string;
  version: string;
}

/**
 * The project as a current-version file. Deterministic: fixed key order, one task,
 * dependency, marker, custom field or iteration per line in document order, no volatile
 * field, LF line ends and a final newline. Summaries are written without dates, progress
 * or effort (derived). Custom values follow the order of the fields. Members this version
 * does not know follow the known ones in each object, sorted by name.
 * `generator`: the writer's own (the editor); absent, the one of the file read is kept (a
 * formatter such as gantt-validate --format), or none.
 */
export function writeProject(p: Project, opts: { generator?: Generator } = {}): string {
  const hasKids = new Set(p.tasks.map((t) => t.parent).filter((x): x is string => x != null));
  const tasks = p.tasks.map((t) => {
    const sum = t.kind === 'group' || hasKids.has(t.id);
    return withExtra(
      {
        id: t.id,
        name: t.name,
        kind: t.kind,
        parent: t.parent,
        owner: t.owner,
        start: sum ? null : iso(t.start),
        end: sum ? null : iso(t.end),
        progress: sum ? 0 : t.progress,
        effort: sum ? null : t.effort,
        color: t.color,
        notes: t.notes,
        custom: Object.fromEntries(
          p.fields.filter((f) => t.custom[f.id] != null).map((f) => [f.id, t.custom[f.id]]),
        ),
      },
      t.extra,
    );
  });
  const deps = p.deps.map((d) => withExtra({ id: d.id, from: d.from, to: d.to }, d.extra));
  const fields = p.fields.map((f) =>
    withExtra(
      { id: f.id, name: f.name, type: f.type, ...(f.type === 'list' && { options: f.options }) },
      f.extra,
    ),
  );
  const iterations = p.iterations.map((x) =>
    withExtra({ id: x.id, name: x.name, level: x.level, start: iso(x.start), end: iso(x.end) }, x.extra),
  );
  const columns = p.view.columns.map((x) =>
    withExtra(
      {
        key: x.key,
        ...(x.hidden ? { hidden: true } : {}),
        ...(x.width != null ? { width: x.width } : {}),
      },
      x.extra,
    ),
  );
  const filters = line(
    Object.fromEntries(
      Object.keys(p.view.filters)
        .sort()
        .map((k) => [k, p.view.filters[k]]),
    ),
  );
  const markers = p.markers.map((m) =>
    withExtra(
      { id: m.id, label: m.label, date: iso(m.date), end: iso(m.end), color: m.color, style: m.style },
      m.extra,
    ),
  );
  const s = p.settings;
  const settings = withExtra(
    {
      workingDays: !!s.workingDays,
      autoPush: !!s.autoPush,
      showToday: !!s.showToday,
      progress: !!s.progress,
      effort: s.effort,
    },
    s.extra,
  );
  const requires = FEATURES.filter((f) => f.required && f.used(p)).map((f) => f.name);
  const gen: Obj | undefined = opts.generator ? { ...opts.generator } : p.generator;
  const generator =
    gen &&
    withExtra(
      {
        ...(gen.name !== undefined && { name: gen.name }),
        ...(gen.version !== undefined && { version: gen.version }),
      },
      Object.keys(gen).some((k) => k !== 'name' && k !== 'version')
        ? Object.fromEntries(Object.entries(gen).filter(([k]) => k !== 'name' && k !== 'version'))
        : undefined,
    );
  const member = (k: string, v: string) => `  ${JSON.stringify(k)}: ${v},\n`;
  const view = p.view.extra
    ? sortedKeys(p.view.extra)
        .map((k) => `,\n    ${JSON.stringify(k)}: ${opaque(p.view.extra![k])}`)
        .join('')
    : '';
  const root = p.extra
    ? sortedKeys(p.extra)
        .map((k) => `,\n  ${JSON.stringify(k)}: ${opaque(p.extra![k])}`)
        .join('')
    : '';
  const ids = (f: (t: Task) => boolean) =>
    '[' +
    p.tasks
      .filter(f)
      .map((t) => JSON.stringify(t.id))
      .join(', ') +
    ']';
  return (
    '{\n' +
    member('$schema', JSON.stringify(schemaUrl(CURRENT_VERSION))) +
    member('format', JSON.stringify(FORMAT)) +
    member('version', String(CURRENT_VERSION)) +
    member('minor', String(minorOf(p))) +
    (requires.length ? member('requires', value(requires)) : '') +
    (generator ? member('generator', generator) : '') +
    member('name', JSON.stringify(p.name)) +
    member('start', JSON.stringify(iso(p.start))) +
    member('description', JSON.stringify(p.description)) +
    member('settings', settings) +
    list('fields', fields, '  ') +
    list('iterations', iterations, '  ') +
    list('tasks', tasks, '  ') +
    list('dependencies', deps, '  ') +
    list('markers', markers, '  ') +
    '  "view": {\n' +
    `    "collapsed": ${ids((t) => !!t.collapsed)},\n` +
    `    "pinned": ${ids((t) => !!t.pinned)},\n` +
    `    "columns": [${columns.join(', ')}],\n` +
    `    "filters": ${filters}` +
    view +
    '\n  }' +
    root +
    '\n}\n'
  );
}
