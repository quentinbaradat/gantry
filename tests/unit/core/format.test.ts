import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import {
  FormatError,
  readProject,
  writeProject,
  CURRENT_VERSION,
  KNOWN_FEATURES,
  SCHEMA_BASE,
  schemaUrl,
} from '../../../src/core/format';
import { restore, snapshot } from '../../../src/core/history';
import { duplicateTasks, removeTasks } from '../../../src/core/commands';
import { getTask } from '../../../src/core/project-index';
import { parseIso } from '../../../src/core/dates';
import { PALETTE } from '../../../src/core/colors';
import type { Project } from '../../../src/core/model';
import { message } from '../../../src/i18n';
import { fr } from '../../../src/i18n/fr';
import { en } from '../../../src/i18n/en';
import { MON, counterIds, indexed, project } from './helpers';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures', 'format');
const text = (...p: string[]) => readFileSync(join(FIX, ...p), 'utf8');
const ctx = () => ({ today: MON, newId: counterIds() });
const read = (input: unknown) => readProject(input, ctx());
/** The French message of a refused file (core gives a code; the French table its text), or null. */
const refusal = (input: unknown) => {
  try {
    read(input);
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(FormatError);
    return message(fr, e as FormatError);
  }
};
const v1 = (o: object) => JSON.stringify({ version: 1, ...o });
/** The format 4 schema, compiled. */
const byVersion4 = () => {
  const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (
    a: Ajv2020,
  ) => void;
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  return ajv.compile(JSON.parse(readFileSync(join(ROOT, 'schema', 'gantt-planner-4.schema.json'), 'utf8')));
};

describe('reading version 1 files saved by the original app', () => {
  for (const name of ['sample', 'working-days']) {
    it(`${name}: every field is read as the original app read it`, () => {
      const file = JSON.parse(text('v1', `${name}.gantt.json`));
      const p = read(text('v1', `${name}.gantt.json`));
      const day = (s: string | null) => (s == null ? null : parseIso(s));
      expect(p.name).toBe(file.name);
      expect(p.start).toBe(day(file.start));
      expect(p.description).toBe(file.description);
      // what format 3 added has its defaults: progress followed, no effort, no custom values
      expect(p.settings).toEqual({ ...file.settings, progress: true, effort: 'none' });
      expect(p.tasks).toEqual(
        file.tasks.map((t: Record<string, unknown>) => ({
          ...t,
          start: day(t.start as string),
          end: day(t.end as string),
          effort: null,
          custom: {},
        })),
      );
      expect([p.fields, p.iterations, p.view]).toEqual([[], [], { columns: [], filters: {} }]);
      expect(p.deps).toEqual(file.dependencies);
      expect(p.markers).toEqual(
        file.markers.map((m: Record<string, unknown>) => ({
          ...m,
          date: day(m.date as string),
          end: day(m.end as string),
        })),
      );
      expect(p.version).toBe(CURRENT_VERSION);
    });
  }

  it('the fixtures do hold view state (so the migration is exercised)', () => {
    const p = read(text('v1', 'sample.gantt.json'));
    expect(p.tasks.filter((t) => t.collapsed).map((t) => t.id)).toEqual(['g3']);
    expect(p.tasks.filter((t) => t.pinned).map((t) => t.id)).toEqual(['t21', 't312']);
  });

  it('applies the version 1 coercions', () => {
    const p = read(
      v1({
        settings: { workingDays: 1, autoPush: 0 },
        tasks: [
          { id: 'a', name: 'A', owner: 42, progress: '33.6', color: 'red', notes: null, collapsed: 'yes' },
          { id: 'b', name: 'B', progress: 250, kind: 'milestone', start: '2026-01-05', end: '2026-01-09' },
        ],
        dependencies: [{ id: 5, from: 'a', to: 'b' }],
        markers: [
          { date: '2026-01-05', label: null, color: 'blue', style: 'wavy' },
          { id: 'k', date: '2026-01-06' },
        ],
      }),
    );
    expect(p.name).toBe('Sans titre');
    expect(p.start).toBe(MON); // no start: today
    expect(p.settings).toEqual({
      workingDays: true,
      autoPush: true,
      showToday: true,
      progress: true,
      effort: 'none',
    });
    expect(p.tasks[0]).toMatchObject({
      kind: 'task',
      owner: '42',
      progress: 34,
      color: null,
      notes: '',
      collapsed: true,
    });
    expect(p.tasks[1]).toMatchObject({ progress: 100, end: p.tasks[1]!.start }); // milestone: end = start
    expect(p.deps).toEqual([{ id: 'd1', from: 'a', to: 'b' }]); // a non-string id is replaced
    expect(p.markers[0]).toMatchObject({ id: 'mk1', label: 'Repère', color: PALETTE[0], style: 'solid' });
  });

  it('refuses invalid version 1 files with the messages of the original app', () => {
    const cases: [unknown, string][] = [
      ['not json', "Ce fichier n'est pas un JSON valide."],
      ['[1]', 'Ce fichier ne contient pas de projet Gantt.'],
      ['{"nope":1}', "Champ « version » manquant : ce fichier n'est pas un projet Gantt."],
      [
        '{"version":99,"tasks":[]}',
        'Ce fichier utilise la version 99 du format, plus récente que celle prise en charge (4).',
      ],
      ['{"version":0,"tasks":[]}', 'Version de format invalide : 0.'],
      ['{"version":1.5,"tasks":[]}', 'Version de format invalide : 1.5.'],
      [v1({}), 'La liste « tasks » est manquante.'],
      [v1({ tasks: [null] }), 'Élément invalide : tâche n° 1.'],
      [v1({ tasks: [{ name: 'x' }] }), 'Identifiant manquant : tâche n° 1.'],
      [
        v1({
          tasks: [
            { id: 'a', name: 'x' },
            { id: 'a', name: 'y' },
          ],
        }),
        'Identifiant en double « a ».',
      ],
      [v1({ tasks: [{ id: 'a' }] }), 'Nom manquant : tâche n° 1.'],
      [v1({ tasks: [{ id: 'a', name: 'x', kind: 'epic' }] }), 'Type inconnu « epic » : tâche n° 1.'],
      [
        v1({ tasks: [{ id: 'a', name: 'x', start: '2026-13-45', end: '2026-13-46' }] }),
        'Date invalide « 2026-13-45 » : tâche n° 1.',
      ],
      [
        v1({ tasks: [{ id: 'a', name: 'x', start: '2026-01-05' }] }),
        'Début et fin doivent être renseignés ensemble : tâche n° 1.',
      ],
      [
        v1({ tasks: [{ id: 'a', name: 'x', start: '2026-01-05', end: '2026-01-01' }] }),
        'La fin précède le début : tâche n° 1.',
      ],
      [v1({ tasks: [{ id: 'a', name: 'x', progress: 'abc' }] }), 'Avancement invalide : tâche n° 1.'],
      [v1({ tasks: [{ id: 'a', name: 'x', parent: 'z' }] }), 'Parent introuvable pour la tâche « x ».'],
      [
        v1({
          tasks: [
            { id: 'm', name: 'M', kind: 'milestone' },
            { id: 'a', name: 'x', parent: 'm' },
          ],
        }),
        'Un jalon ne peut pas avoir de sous-tâches (« x »).',
      ],
      [v1({ tasks: [{ id: 'a', name: 'x', parent: 'a' }] }), 'Hiérarchie circulaire autour de « x ».'],
      [v1({ tasks: [], dependencies: {} }), 'La liste « dependencies » est invalide.'],
      [
        v1({ tasks: [{ id: 'a', name: 'x' }], dependencies: [{ from: 'a', to: 'z' }] }),
        'Dépendance n° 1 invalide : tâche introuvable.',
      ],
      [
        v1({
          tasks: [
            { id: 'a', name: 'x' },
            { id: 'b', name: 'y' },
          ],
          dependencies: [
            { from: 'a', to: 'b' },
            { from: 'b', to: 'a' },
          ],
        }),
        'Le fichier contient une boucle de dépendances.',
      ],
      [v1({ tasks: [], markers: 3 }), 'La liste « markers » est invalide.'],
      [v1({ tasks: [], markers: [7] }), 'Élément invalide : repère n° 1.'],
      [v1({ tasks: [], markers: [{}] }), 'Date manquante : repère n° 1.'],
      [
        v1({ tasks: [], markers: [{ date: '2026-01-05', end: '2026-01-01' }] }),
        'Plage invalide : repère n° 1.',
      ],
      [v1({ tasks: [], start: 'demain' }), 'Date invalide « demain » : début du projet.'],
    ];
    for (const [input, msg] of cases) expect(refusal(input), String(input)).toBe(msg);
  });

  it('reports structured errors: code and parameters', () => {
    try {
      read('{"version":99,"tasks":[]}');
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ code: 'newerVersion', params: { version: 99, supported: 4 } });
    }
  });

  it('ignores unknown fields, also in a file from a newer minor revision of version 1', () => {
    const p = read(
      v1({
        future: 1,
        tasks: [{ id: 'a', name: 'x', extra: { y: 2 } }],
        markers: [{ date: '2026-01-05', z: 1 }],
      }),
    );
    expect(Object.keys(p.tasks[0]!)).not.toContain('extra');
  });
});

describe('writing (format 4)', () => {
  const sample = () => read(text('v1', 'sample.gantt.json'));

  it('a version 1 file, and the version 2 and 3 files releases 1.0 and 1.1 saved for it, re-save as the expected version 4 file', () => {
    for (const name of ['sample', 'working-days']) {
      const want = text('v3-to-v4', `${name}.gantt.json`);
      expect(writeProject(read(text('v1', `${name}.gantt.json`)))).toBe(want);
      expect(writeProject(read(text('v1-to-v2', `${name}.gantt.json`)))).toBe(want);
      expect(writeProject(read(text('v2-to-v3', `${name}.gantt.json`)))).toBe(want);
    }
    // a format 3 file saved by release 1.1 with custom fields, iterations, columns and filters
    expect(writeProject(read(text('v3', 'agile.gantt.json')))).toBe(text('v3-to-v4', 'agile.gantt.json'));
  });

  it('load -> save is idempotent and loses nothing', () => {
    for (const name of ['sample', 'working-days']) {
      const p = read(text('v1', `${name}.gantt.json`));
      const once = writeProject(p);
      const q = read(once);
      expect(writeProject(q)).toBe(once);
      // summaries are written without dates: they come back once recomputed (the app does it after loading)
      const leaves = (x: Project) =>
        x.tasks.filter((t) => t.kind !== 'group' && !x.tasks.some((k) => k.parent === t.id));
      expect(leaves(q)).toEqual(leaves(p));
      expect([q.deps, q.markers, q.settings, q.name, q.start, q.description]).toEqual([
        p.deps,
        p.markers,
        p.settings,
        p.name,
        p.start,
        p.description,
      ]);
      expect(q.tasks.map((t) => [t.id, t.collapsed, t.pinned])).toEqual(
        p.tasks.map((t) => [t.id, t.collapsed, t.pinned]),
      );
    }
  });

  it('is laid out for diffs: fixed key order, one item per line, LF, final newline', () => {
    const out = writeProject(sample());
    expect(out.endsWith('}\n')).toBe(true);
    expect(out).not.toContain('\r');
    const lines = out.split('\n');
    expect(lines.slice(0, 9).map((l) => l.split(':')[0]!.trim())).toEqual([
      '{',
      '"$schema"',
      '"format"',
      '"version"',
      '"minor"',
      '"name"',
      '"start"',
      '"description"',
      '"settings"',
    ]);
    const taskLines = lines.filter((l) => l.startsWith('    {"id": "') && l.includes('"kind"'));
    expect(taskLines).toHaveLength(22);
    for (const l of taskLines)
      expect(Object.keys(JSON.parse(l.replace(/,$/, '')))).toEqual([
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
      ]);
    expect(lines.slice(-8)).toEqual([
      '  "view": {',
      '    "collapsed": ["g3"],',
      '    "pinned": ["t21", "t312"],',
      '    "columns": [],',
      '    "filters": {}',
      '  }',
      '}',
      '',
    ]);
  });

  it('writes summaries without dates or progress (derived from their children)', () => {
    const doc = JSON.parse(writeProject(sample()));
    const t = (id: string) => doc.tasks.find((x: { id: string }) => x.id === id);
    expect([t('g1').start, t('g1').end, t('g1').progress]).toEqual([null, null, 0]);
    expect([t('t12').start, t('t12').progress]).toEqual([null, 0]); // a task with children
    expect(t('t121').start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  const diff = (a: string, b: string) => {
    const x = a.split('\n'),
      y = b.split('\n');
    return { changed: x.filter((l, i) => y[i] !== l).length, sizes: [x.length, y.length] };
  };

  it('editing one task changes one line', () => {
    const p = sample(),
      before = writeProject(p);
    const t = p.tasks.find((x) => x.id === 't121')!;
    t.start! += 3;
    t.end! += 3;
    t.name = 'Atelier « ventes »\nsur deux lignes';
    p.tasks.find((x) => x.id === 't12')!.start = 0; // a derived value: not written
    expect(diff(before, writeProject(p))).toEqual({ changed: 1, sizes: [62, 62] });
  });

  it('folding, pinning, renaming the project or editing a marker change one line', () => {
    const edits: ((p: Project) => void)[] = [
      (p) => (p.tasks[0]!.collapsed = true),
      (p) => (p.tasks[3]!.pinned = true),
      (p) => (p.name = 'Autre'),
      (p) => (p.markers[1]!.label = 'Revue'),
      (p) => (p.settings.workingDays = true),
    ];
    for (const e of edits) {
      const p = sample(),
        before = writeProject(p);
      e(p);
      expect(diff(before, writeProject(p)).changed).toBe(1);
    }
  });

  it('inserting a task or a dependency in the middle adds one line', () => {
    const p = sample(),
      before = writeProject(p).split('\n');
    p.tasks.splice(3, 0, { ...p.tasks[2]!, id: 'new' });
    p.deps.splice(1, 0, { id: 'dnew', from: 't11', to: 't13' });
    const after = writeProject(p).split('\n');
    expect(after.length).toBe(before.length + 2);
    expect(after.filter((l) => !before.includes(l))).toHaveLength(2);
  });

  it('an empty project', () => {
    const out = writeProject(project([]));
    expect(out).toContain('  "tasks": [],\n  "dependencies": [],\n  "markers": [],\n');
    expect(read(out).tasks).toEqual([]);
  });

  it('escapes text safely (quotes, newlines, ids with odd characters)', () => {
    const p = project([{ id: 'a", "b', name: 'x"\n y', collapsed: true }]);
    const q = read(writeProject(p));
    expect([q.tasks[0]!.id, q.tasks[0]!.name, q.tasks[0]!.collapsed]).toEqual(['a", "b', 'x"\n y', true]);
  });
});

describe('reading the corpus (version 3)', () => {
  it('reads view lists and ignores unknown ids', () => {
    const p = read(text('valid', 'defaults-and-unknown-fields.gantt.json'));
    expect(p.tasks.map((t) => [t.id, t.collapsed])).toEqual([
      ['g', true],
      ['a', false],
      ['m', false],
    ]);
  });

  it('fills defaults, and replaces missing or repeated dependency and marker ids', () => {
    const p = read(text('valid', 'defaults-and-unknown-fields.gantt.json'));
    expect(p.tasks[0]).toMatchObject({
      kind: 'group',
      parent: null,
      owner: '',
      progress: 0,
      color: null,
      notes: '',
    });
    expect(p.deps.map((d) => d.id)).toEqual(['d1', 'd2']);
    expect(p.markers.map((m) => m.id)).toEqual(['mk1', 'k', 'mk2']);
    expect(p.markers[0]).toMatchObject({ label: 'Repère', color: PALETTE[0], style: 'solid', end: null });
    expect(p.settings).toEqual({
      workingDays: true,
      autoPush: true,
      showToday: true,
      progress: true,
      effort: 'none',
    });
    expect(p.tasks[2]!.end).toBe(p.tasks[2]!.start); // milestone
  });

  it('is stricter on types than version 1 (version 1 coerced them)', () => {
    expect(refusal(text('invalid', 'task-owner-null.gantt.json'))).toBe(
      'Valeur invalide pour « owner » : tâche n° 1.',
    );
    expect(refusal(text('invalid', 'task-progress-string.gantt.json'))).toBe(
      'Avancement invalide : tâche n° 1.',
    );
    expect(refusal(text('invalid', 'format-other.gantt.json'))).toBe(
      "Ce fichier n'est pas un projet Gantt (format « other-app »).",
    );
    expect(refusal(text('invalid', 'version-newer.gantt.json'))).toMatch(/version 5 du format, plus récente/);
    expect(refusal(text('invalid', 'view-pinned-not-list.gantt.json'))).toBe(
      'Le bloc « view » est invalide.',
    );
  });

  // PINNED QUIRK: years 0001-0099 cannot be represented (Date.UTC maps them to 1900-1999),
  // so the loader refuses them; the schema says the same with a pattern.
  it('PINNED QUIRK: dates before year 0100 are refused', () => {
    expect(refusal(text('invalid', 'task-date-year-0050.gantt.json'))).toBe(
      'Date invalide « 0050-01-05 » : tâche n° 1.',
    );
  });
});

describe('the schemas (schema/) agree with the loader', () => {
  const schemaOf = (n: number) =>
    JSON.parse(readFileSync(join(ROOT, 'schema', `gantt-planner-${n}.schema.json`), 'utf8')) as Record<
      string,
      unknown
    >;
  // ajv-formats is CommonJS: its function is the default export, or that export's own default
  const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (
    a: Ajv2020,
  ) => void;
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const byVersion = new Map([2, 3, 4].map((n) => [n, ajv.compile(schemaOf(n))]));
  /** A file is checked against the schema of its version (the current one when that is not 2, 3 or 4). */
  const validate = Object.assign(
    (doc: unknown) => {
      const v = (doc as { version?: unknown }).version;
      const f = byVersion.get(typeof v === 'number' ? v : 0) ?? byVersion.get(CURRENT_VERSION)!;
      const ok = f(doc);
      validate.errors = f.errors;
      return ok;
    },
    { errors: null as unknown },
  );

  it('each schema has its $id under SCHEMA_BASE, and the build ships the current one', () => {
    for (const n of [2, 3, 4]) expect(schemaOf(n).$id).toBe(schemaUrl(n));
    expect(schemaUrl(CURRENT_VERSION)).toBe(`${SCHEMA_BASE}gantt-planner-${CURRENT_VERSION}.schema.json`);
    expect(readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')).toContain(
      `schema/gantt-planner-${CURRENT_VERSION}.schema.json`,
    );
  });
  const files = (dir: string) =>
    existsSync(join(FIX, dir))
      ? readdirSync(join(FIX, dir))
          .filter((f) => f.endsWith('.json'))
          .map((f) => [dir, f] as const)
      : [];
  const loads = (s: string) => refusal(s) === null;

  it('the corpus is not empty', () => {
    expect(files('valid').length + files('v2-to-v3').length).toBeGreaterThanOrEqual(5);
    expect(files('invalid').length).toBeGreaterThanOrEqual(30);
    expect(files('invalid-semantic').length).toBeGreaterThanOrEqual(10);
  });

  for (const [dir, f] of [...files('valid'), ...files('v2-to-v3')])
    it(`accepted by both: ${dir}/${f}`, () => {
      const s = text(dir, f);
      expect(validate(JSON.parse(s)), JSON.stringify(validate.errors)).toBe(true);
      expect(refusal(s)).toBeNull();
    });

  for (const [dir, f] of files('invalid'))
    it(`refused by both: ${f}`, () => {
      const s = text(dir, f);
      expect(validate(JSON.parse(s))).toBe(false);
      expect(loads(s)).toBe(false);
    });

  for (const [dir, f] of files('invalid-semantic'))
    it(`refused by the loader only (beyond JSON Schema): ${f}`, () => {
      const s = text(dir, f);
      expect(validate(JSON.parse(s)), JSON.stringify(validate.errors)).toBe(true);
      expect(loads(s)).toBe(false);
    });

  it('every version 1 fixture, once migrated and written, is valid against the schema', () => {
    for (const [dir, f] of files('v1'))
      expect(validate(JSON.parse(writeProject(read(text(dir, f)))))).toBe(true);
  });

  it('each schema is for its own version: older files are not format 4 files', () => {
    const v4 = byVersion.get(4)!;
    expect(v4(JSON.parse(text('v1', 'sample.gantt.json')))).toBe(false);
    expect(v4(JSON.parse(text('v1-to-v2', 'sample.gantt.json')))).toBe(false);
    expect(v4(JSON.parse(text('v2-to-v3', 'sample.gantt.json')))).toBe(false);
    expect(byVersion.get(3)!(JSON.parse(text('v2-to-v3', 'sample.gantt.json')))).toBe(true);
    expect(byVersion.get(2)!(JSON.parse(text('v1-to-v2', 'sample.gantt.json')))).toBe(true);
    for (const f of ['sample', 'working-days', 'agile'])
      expect(v4(JSON.parse(text('v3-to-v4', `${f}.gantt.json`)))).toBe(true);
  });
});

describe('format 3: settings, effort, custom fields, iterations, columns and filters', () => {
  const agile = () => read(text('valid', 'v3-agile.gantt.json'));

  it('reads every new field, with its defaults', () => {
    const p = agile();
    expect(p.settings).toMatchObject({ progress: false, effort: 'points' });
    expect(p.fields).toEqual([
      { id: 'team', name: 'Équipe', type: 'list', options: ['Web', 'API'] },
      { id: 'risk', name: 'Risque', type: 'number', options: [] },
      { id: 'ref', name: 'Ticket', type: 'text', options: [] }, // options belong to lists only
    ]);
    expect(p.iterations).toEqual([
      { id: 'pi1', name: 'PI 1', level: 'pi', start: parseIso('2026-01-05'), end: parseIso('2026-03-27') },
      {
        id: 's1',
        name: 'Sprint 1',
        level: 'sprint',
        start: parseIso('2026-01-05'),
        end: parseIso('2026-01-16'),
      },
      { id: 's2', name: '', level: 'sprint', start: parseIso('2026-01-19'), end: parseIso('2026-01-30') },
    ]);
    const t = (id: string) => p.tasks.find((x) => x.id === id)!;
    expect([t('a').effort, t('b').effort, t('c').effort]).toEqual([3, 0.5, null]);
    // values of unknown fields are dropped, null is empty
    expect([t('a').custom, t('b').custom, t('g').custom]).toEqual([
      { team: 'Web', risk: 2.5, ref: 'T-1' },
      {},
      { team: 'Web' },
    ]);
    // a repeated column and the columns and filters of unknown fields are dropped
    expect(p.view).toEqual({
      columns: [
        { key: 'owner', hidden: true },
        { key: 'field:team', width: 120 },
        { key: 'dur' },
        { key: 'effort' },
      ],
      filters: { 'field:team': ['Web'], owner: [], start: ['2026-01-05', 3] },
    });
  });

  it('a version 3 file round-trips without loss, deterministically', () => {
    const once = writeProject(agile());
    const q = read(once);
    expect(writeProject(q)).toBe(once);
    expect(read(once)).toEqual(q);
    const p = agile();
    // only the derived values of summaries are not written (the group's effort here)
    p.tasks.find((x) => x.id === 'g')!.effort = null;
    expect(q).toEqual(p);
    expect(once).toContain(
      '"settings": {"workingDays": false, "autoPush": true, "showToday": true, "progress": false, "effort": "points"}',
    );
    expect(once).toContain(
      '    {"id": "team", "name": "Équipe", "type": "list", "options": ["Web", "API"]},\n',
    );
    expect(once).toContain(
      '    {"id": "pi1", "name": "PI 1", "level": "pi", "start": "2026-01-05", "end": "2026-03-27"},\n',
    );
    expect(once).toContain(
      '"effort": 3, "color": null, "notes": "", "custom": {"team": "Web", "risk": 2.5, "ref": "T-1"}}',
    );
    expect(once).toContain(
      '    "columns": [{"key": "owner", "hidden": true}, {"key": "field:team", "width": 120}, {"key": "dur"}, {"key": "effort"}],\n',
    );
    expect(once).toContain(
      '    "filters": {"field:team": ["Web"], "owner": [], "start": ["2026-01-05", 3]}\n',
    );
  });

  it('custom values are written in the order of the fields, whatever the order in memory', () => {
    const p = agile();
    p.tasks.find((x) => x.id === 'a')!.custom = { ref: 'T-1', risk: 2.5, team: 'Web' };
    expect(writeProject(p)).toBe(writeProject(agile()));
  });

  it('a version 2 file opens as before: what version 2 ignored under the new names stays ignored', () => {
    const p = read(
      JSON.stringify({
        format: 'gantt-planner',
        version: 2,
        settings: { progress: 'no', effort: 'hours' },
        fields: 'junk',
        iterations: 3,
        tasks: [{ id: 'a', name: 'A', effort: 'x', custom: [1] }],
        view: { collapsed: ['a'], columns: 7, filters: [] },
      }),
    );
    expect(p.settings).toMatchObject({ progress: true, effort: 'none' });
    expect([p.fields, p.iterations, p.view]).toEqual([[], [], { columns: [], filters: {} }]);
    expect(p.tasks[0]).toMatchObject({ effort: null, custom: {}, collapsed: true });
  });

  it('refuses what is wrong in the new fields, in French and in English', () => {
    const v3 = (o: object) => JSON.stringify({ format: 'gantt-planner', version: 3, tasks: [], ...o });
    const both = (input: string) => {
      try {
        read(input);
        return null;
      } catch (e) {
        return [message(fr, e as FormatError), message(en, e as FormatError)];
      }
    };
    expect(both(v3({ fields: {} }))).toEqual([
      'La liste « fields » est invalide.',
      'The "fields" list is invalid.',
    ]);
    expect(both(v3({ iterations: {} }))).toEqual([
      'La liste « iterations » est invalide.',
      'The "iterations" list is invalid.',
    ]);
    expect(both(v3({ fields: [{ id: 'x', name: 'X', type: 'date' }] }))).toEqual([
      'Valeur invalide pour « type » : champ personnalisé n° 1.',
      'Invalid value for "type": custom field 1.',
    ]);
    expect(both(v3({ iterations: [{ id: 's', start: '2026-01-09', end: '2026-01-05' }] }))).toEqual([
      'Plage invalide : itération n° 1.',
      'Invalid range: iteration 1.',
    ]);
    expect(both(v3({ tasks: [{ id: 'a', name: 'A', effort: -2 }] }))).toEqual([
      'Valeur invalide pour « effort » : tâche n° 1.',
      'Invalid value for "effort": task 1.',
    ]);
    expect(
      both(
        v3({
          fields: [{ id: 'n', name: 'N', type: 'number' }],
          tasks: [{ id: 'a', name: 'A', custom: { n: '3' } }],
        }),
      ),
    ).toEqual(['Valeur invalide pour « custom.n » : tâche n° 1.', 'Invalid value for "custom.n": task 1.']);
    expect(both(v3({ settings: { effort: 'hours' } }))).toEqual([
      'Valeur invalide pour « effort » : projet.',
      'Invalid value for "effort": project.',
    ]);
    expect(both(v3({ view: { columns: [{ key: 'Owner' }] } }))).toEqual([
      'Le bloc « view » est invalide.',
      'The "view" block is invalid.',
    ]);
  });
});

describe('format 4: minor, requires, unknown members, $schema, generator, neutral defaults', () => {
  const unknownPaths = (s: string) => {
    const out: string[] = [];
    readProject(s, { ...ctx(), onUnknown: (p) => out.push(p) });
    return out;
  };

  it('a format 4 file with unknown and x- members at every level round-trips byte for byte', () => {
    for (const f of ['v4-unknown-members', 'v4-minor-7']) {
      const s = text('valid', `${f}.gantt.json`);
      expect(writeProject(read(s)), f).toBe(s);
      // also through an undo snapshot (the editor's history)
      expect(writeProject(restore(read(s), snapshot(read(s)))), f).toBe(s);
    }
  });

  it('names the unknown members (not the x- ones), with their path', () => {
    expect(unknownPaths(text('valid', 'v4-unknown-members.gantt.json'))).toEqual([
      'calendar',
      'settings.weekStart',
      'fields[0].colour',
      'iterations[0].goal',
      'tasks[1].owenr',
      'dependencies[0].lag',
      'markers[0].icon',
      'view.layout',
      'view.columns[0].sort',
    ]);
  });

  it('unknown members survive edits, duplication and deletion of their neighbours; deleting the object deletes them', () => {
    const p = read(text('valid', 'v4-unknown-members.gantt.json'));
    const ix = indexed(p);
    const a = getTask(ix, 'a')!;
    a.name = 'Renamed';
    const [copyId] = duplicateTasks(p, ix, [a], counterIds(), ' (copy)');
    const c = p.tasks.find((t) => t.id === copyId)!;
    expect(c.extra).toEqual(a.extra);
    expect(c.extra).not.toBe(a.extra);
    // a duplicate has its own custom values (1.1.0 shared the object with the original)
    c.custom.team = 'API';
    expect(a.custom.team).toBe('Web');
    const out = writeProject(p);
    expect(out.split('\n').filter((l) => l.includes('"owenr": "Bob"'))).toHaveLength(2);
    removeTasks(p, new Set([copyId!, 'a']));
    p.deps = [];
    expect(writeProject(p)).not.toContain('owenr');
    expect(writeProject(p)).not.toContain('x-jira');
  });

  it('a newer minor opens; it is written back while members it may define are kept, else the smallest that covers the plan', () => {
    const p = read(text('valid', 'v4-minor-7.gantt.json'));
    expect(p.minor).toBe(7);
    expect(writeProject(p)).toContain('\n  "minor": 7,\n');
    // the members of that revision are gone: nothing of 4.7 is left
    delete p.extra;
    delete p.iterations[0]!.extra;
    delete p.tasks[0]!.extra;
    expect(writeProject(p)).toContain('\n  "minor": 0,\n');
    // x- members never raise it
    p.extra = { 'x-a': 1 };
    expect(writeProject(p)).toContain('\n  "minor": 0,\n');
  });

  it('refuses a file that requires a feature this version does not know, naming it, in both languages', () => {
    const s = text('invalid-semantic', 'v4-requires-unknown.gantt.json');
    expect(refusal(s)).toBe(
      'Ce planning utilise des fonctions que cette version ne connaît pas : calendar, dependency-types. Mettez Gantry à jour.',
    );
    try {
      read(s);
    } catch (e) {
      expect(message(en, e as FormatError)).toBe(
        'This plan uses features this version does not know: calendar, dependency-types. Update Gantry.',
      );
    }
    expect(KNOWN_FEATURES).toEqual([]);
    // an empty list, or none, is format 4.0; requires is not written when empty
    expect(refusal('{"format": "gantt-planner", "version": 4, "requires": [], "tasks": []}')).toBeNull();
    expect(
      writeProject(read('{"format": "gantt-planner", "version": 4, "requires": [], "tasks": []}')),
    ).not.toContain('requires');
  });

  it('refuses malformed minor, requires, generator and $schema members', () => {
    for (const f of [
      'v4-minor-negative',
      'v4-minor-fraction',
      'v4-minor-string',
      'v4-requires-not-list',
      'v4-requires-number',
      'v4-requires-repeated',
      'v4-generator-string',
      'v4-generator-version-number',
      'v4-schema-number',
    ])
      expect(refusal(text('invalid', `${f}.gantt.json`)), f).toMatch(
        /^Valeur invalide pour « (minor|requires|generator|\$schema) » : projet\.$/,
      );
  });

  it('files of formats 1 to 3 lose their unknown members (x- members stay), and nothing in them becomes meaningful', () => {
    const v3 = JSON.stringify({
      format: 'gantt-planner',
      version: 3,
      $schema: './gantt.schema.json',
      minor: 9,
      requires: ['calendar'],
      generator: 'me',
      calendar: { holidays: [] },
      'x-tool': 1,
      settings: { weekStart: 1, 'x-s': true },
      tasks: [{ id: 'a', name: 'A', owenr: 'Bob', 'x-jira': 'T-1' }],
      markers: [{ date: '2026-01-05', icon: 'flag' }],
      view: { layout: 1, columns: [{ key: 'owner', sort: 'asc', 'x-c': 2 }] },
    });
    expect(unknownPaths(v3)).toEqual([
      'minor',
      'requires',
      'generator',
      'calendar',
      'settings.weekStart',
      'tasks[0].owenr',
      'markers[0].icon',
      'view.layout',
      'view.columns[0].sort',
    ]);
    const p = read(v3);
    expect([p.minor, p.generator, p.extra, p.settings.extra, p.tasks[0]!.extra, p.markers[0]!.extra]).toEqual(
      [undefined, undefined, { 'x-tool': 1 }, { 'x-s': true }, { 'x-jira': 'T-1' }, undefined],
    );
    expect(p.view.columns).toEqual([{ key: 'owner', extra: { 'x-c': 2 } }]);
    // version 1 kept its x- settings too
    expect(read(v1({ settings: { 'x-s': 1, other: 2 }, tasks: [] })).settings.extra).toEqual({ 'x-s': 1 });
  });

  it('an absent name or marker label is "" in format 4; older formats keep their French defaults, written out', () => {
    const p = read(text('valid', 'v4-minimal.gantt.json'));
    expect([p.name, p.markers[0]!.label]).toEqual(['', '']);
    const q = read(
      JSON.stringify({ format: 'gantt-planner', version: 3, tasks: [], markers: [{ date: '2026-01-05' }] }),
    );
    expect([q.name, q.markers[0]!.label]).toEqual(['Sans titre', 'Repère']);
    const out = writeProject(q);
    expect(out).toContain('"name": "Sans titre"');
    expect(out).toContain('"label": "Repère"');
    expect(writeProject(p)).toContain('"name": ""');
  });

  it('$schema: any string is accepted and rewritten first; generator: kept by a formatter, replaced by an author', () => {
    const p = read(
      '{"$schema": "./whatever.json", "format": "gantt-planner", "version": 4, "generator": {"name": "X", "version": "1", "y": [2]}, "tasks": []}',
    );
    const kept = writeProject(p);
    expect(kept.split('\n')[1]).toBe(`  "$schema": "${schemaUrl(4)}",`);
    expect(kept).toContain('\n  "generator": {"name": "X", "version": "1", "y": [2]},\n');
    const own = writeProject(p, { generator: { name: 'Gantry', version: '1.2.0' } });
    expect(own).toContain('\n  "generator": {"name": "Gantry", "version": "1.2.0"},\n');
    // no generator in the file: a formatter writes none
    expect(writeProject(read('{"format": "gantt-planner", "version": 4, "tasks": []}'))).not.toContain(
      'generator',
    );
  });

  it('the corpus of format 3, read as format 4, gets the same verdict from the format 4 schema and the loader', () => {
    const v4 = byVersion4();
    for (const dir of ['valid', 'invalid', 'invalid-semantic'])
      for (const f of readdirSync(join(FIX, dir))) {
        const doc = JSON.parse(text(dir, f)) as { version?: unknown };
        if (doc.version !== 3) continue;
        doc.version = 4;
        const schemaOk = v4(doc),
          loads = refusal(JSON.stringify(doc)) === null;
        if (dir === 'valid') expect([schemaOk, loads], f).toEqual([true, true]);
        else if (dir === 'invalid') expect([schemaOk, loads], f).toEqual([false, false]);
        else expect([schemaOk, loads], f).toEqual([true, false]);
      }
  });
});

describe('docs/FORMAT.md', () => {
  const doc = readFileSync(join(ROOT, 'docs', 'FORMAT.md'), 'utf8');
  it('its example is a valid file in canonical form, as Gantry writes it', () => {
    const example = doc.split('```json\n')[1]!.split('```')[0]!;
    expect(writeProject(read(example))).toBe(example);
    expect(example).toContain(`"$schema": "${schemaUrl(CURRENT_VERSION)}"`);
  });
  it('names the schema address once in its text (and in its example)', () => {
    expect(doc.split(SCHEMA_BASE).length - 1).toBe(2);
  });
});
