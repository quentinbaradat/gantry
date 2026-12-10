// The language tables (src/i18n) and the rule that user-visible text lives only there.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { MESSAGE_CODES } from '../../src/core/messages';
import { LANGS, type Strings, langFromTag, message, strings } from '../../src/i18n';
import { editStrings } from '../../src/i18n/edit';
import { enEdit } from '../../src/i18n/en-edit';
import { SAMPLE } from '../../src/i18n/sample';
import { sampleProject } from '../../src/core/project';
import { createIdGenerator } from '../../src/core/ids';
import { frEdit } from '../../src/i18n/fr-edit';
import { EMBED_TEXT } from '../../src/i18n/embed';
import { PAGE_TEXT } from '../../src/i18n/viewer-page';

// The whole tables (viewer part + editor part)
const fr = editStrings('fr'),
  en = editStrings('en');

const ROOT = join(import.meta.dirname, '..', '..');

/** Calls a table function with sample arguments of the types its parameters take. */
const ARGS: unknown[] = [3, 2, 1, 4];
const call = (f: (...a: never[]) => unknown, path: string): unknown => {
  // the few functions taking strings or booleans first
  const byPath: Record<string, unknown[]> = {
    date: [20000],
    daysLong: [3, true],
    fieldDurationUnit: [true],
    windowTitle: ['P'],
    errNewer: [3, 2, '1.0.0'],
    errFeatures: ['calendar', '1.2.0'],
    errNotFound: ['u'],
    errHttp: ['u', 500],
    errNetwork: ['u'],
    errRefused: ['u'],
    helpVersion: ['1.0.0', 2],
    range: ['a', 'b', 2],
    projectStats: ['a', 'b', 2, 1],
    movedTasks: [2, '+1'],
    saved: ['f'],
    downloaded: ['f'],
    unsavedBody: ['P'],
    opened: ['P'],
    'xlsx.exported': ['d'],
    'xlsx.summaryTitle': ['s'],
    'xlsx.kpiDuration': [true],
    'xlsx.duration': [false],
    'xlsx.phaseHeads': ['D'],
    'xlsx.planningTitle': ['week', 'a', 'b', 's'],
    'xlsx.planningHeads': [true],
    'xlsx.tasksTitle': ['s'],
    'xlsx.taskHeads': ['D'],
    'xlsx.milestonesTitle': ['s'],
    'xlsx.depsTitle': ['s'],
  };
  return (f as (...a: unknown[]) => unknown)(...(byPath[path] ?? ARGS));
};

/** Every leaf of a table as [path, value], functions evaluated. `messages` is checked on its own. */
function leaves(o: unknown, path = ''): [string, unknown][] {
  if (typeof o === 'function') return leaves(call(o as never, path), path + '()');
  if (Array.isArray(o)) return o.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (o && typeof o === 'object')
    return Object.entries(o)
      .filter(([k]) => !(path === '' && k === 'messages'))
      .flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [[path, o]];
}
/** Values that are empty on purpose. */
const MAY_BE_EMPTY = new Set(['xlsx.depHeads[3]']);

describe('language tables', () => {
  const tables: Record<string, Strings> = { fr, en };

  it('have the same keys and shapes (also enforced by the Strings type)', () => {
    const shape = (t: Strings) => leaves(t).map(([p]) => p);
    expect(shape(en)).toEqual(shape(fr));
    for (const l of LANGS) expect(shape(editStrings(l))).toEqual(shape(fr));
  });

  it('split into a viewer part and an editor part with no key in both', () => {
    for (const l of LANGS) {
      const view = Object.keys(strings(l));
      expect(view.filter((k) => k in frEdit)).toEqual([]);
      expect(Object.keys(enEdit).sort()).toEqual(Object.keys(frEdit).sort());
    }
  });

  it('the embed and standalone-page tables (milestone 6: moved out of the shared one): same keys, no empty value', () => {
    for (const table of [EMBED_TEXT, PAGE_TEXT] as Record<string, unknown>[]) {
      const shape = (t: unknown) => leaves(t).map(([p]) => p);
      expect(shape(table.en)).toEqual(shape(table.fr));
      for (const [lang, t] of Object.entries(table))
        for (const [p, v] of leaves(t))
          expect(typeof v === 'string' ? v.trim() : String(v), `${lang}: ${p}`).not.toBe('');
    }
    expect(EMBED_TEXT.en.errNewer(3, 2, '1.0.0')).toMatch(/format 3.*version 1\.0\.0.*format 2/);
  });

  it('have no empty value', () => {
    for (const [lang, t] of Object.entries(tables))
      for (const [p, v] of leaves(t)) {
        if (MAY_BE_EMPTY.has(p.replace(/\(\)/g, ''))) continue;
        expect(typeof v === 'string' ? v.trim() : String(v), `${lang}: ${p}`).not.toBe('');
      }
  });

  it('give a text for every core problem code, in every language', () => {
    for (const t of Object.values(tables)) {
      expect(Object.keys(t.messages).sort()).toEqual([...MESSAGE_CODES].sort());
      for (const code of MESSAGE_CODES) {
        const s = message(t, {
          code,
          params: {
            where: 'task:3',
            name: 'N',
            id: 'i',
            n: 2,
            format: 'f',
            version: 3,
            supported: 2,
            kind: 'k',
            value: 'v',
            field: 'f',
            features: 'calendar',
          },
        });
        expect(s.trim(), `${t.lang}: ${code}`).not.toBe('');
        expect(s).not.toMatch(/undefined|task:3/);
      }
    }
    expect(message(fr, { code: 'missingName', params: { where: 'task:3' } })).toBe(
      'Nom manquant : tâche n° 3.',
    );
    expect(message(en, { code: 'missingName', params: { where: 'task:3' } })).toBe('Missing name: task 3.');
  });

  it('name XLSX sheets as Excel allows (they are also print-title and filter targets)', () => {
    for (const t of Object.values(tables)) {
      const x = t.xlsx;
      const names = [x.sheetSummary, x.sheetPlanning, x.sheetTasks, x.sheetMilestones, x.sheetDeps];
      expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
      for (const n of names) {
        expect(n.length, n).toBeLessThanOrEqual(31);
        expect(n, n).not.toMatch(/[[\]:*?/\\]|^'|'$/);
      }
    }
  });

  it('keep the French dates and the English ISO dates; week, quarter and unit labels', () => {
    const d = 20000 + 3; // a day number
    expect(fr.date(d)).toMatch(/^\d\d\/\d\d\/\d{4}$/);
    expect(en.date(d)).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(fr.date(null)).toBe('');
    expect(en.date(null)).toBe('');
    expect([fr.week(46), en.week(46), fr.quarter(2), en.quarter(2)]).toEqual(['S46', 'W46', 'T2', 'Q2']);
    expect([fr.days(5), en.days(5), fr.daysLong(5, true), en.daysLong(1, false)]).toEqual([
      '5 j',
      '5 d',
      '5 j ouvrés',
      '1 day',
    ]);
    expect([fr.percent(40), en.percent(40)]).toEqual(['40 %', '40%']);
    expect([fr.csvSeparator, en.csvSeparator]).toEqual([';', ',']);
    expect([fr.months.length, en.months.length, fr.dayInitials.length, en.dayInitials.length]).toEqual([
      12, 12, 7, 7,
    ]);
  });

  it('pick French for fr* language tags and English otherwise', () => {
    expect(['fr', 'fr-FR', 'FR-ca', 'en', 'en-GB', 'de', '', null].map(langFromTag)).toEqual([
      'fr',
      'fr',
      'fr',
      'en',
      'en',
      'en',
      'en',
      'en',
    ]);
  });

  it('give the sample project the same tasks, markers and dates in every language', () => {
    const shape = (lang: (typeof LANGS)[number]) => {
      const p = sampleProject(20000, createIdGenerator(), SAMPLE[lang]);
      return JSON.stringify(p, (k, v: unknown) =>
        k === 'name' || k === 'label' || k === 'description' ? '' : v,
      );
    };
    for (const lang of LANGS) {
      expect(shape(lang)).toBe(shape('fr'));
      expect(Object.keys(SAMPLE[lang].tasks)).toEqual(Object.keys(SAMPLE.fr.tasks));
      expect(Object.keys(SAMPLE[lang].markers)).toEqual(Object.keys(SAMPLE.fr.markers));
      const p = sampleProject(20000, createIdGenerator(), SAMPLE[lang]);
      expect(p.tasks.every((t) => t.name.trim() !== '')).toBe(true);
    }
  });
});

/* --- No user-visible French outside src/i18n --- */

/** Literal texts that may stay outside the tables, with the reason. */
const ALLOWED: Record<string, string[]> = {
  // People's names in the demo project are the same in every language
  'src/core/project.ts': ['Hugo Lefèvre', 'Inès Roche', 'Claire Morel'],
  // File-format defaults (the original app's): a nameless file must open identically in every language
  'src/core/format.ts': ['Sans titre', 'Repère'],
};

const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : /\.(ts|css|html)$/.test(e.name) ? [join(d, e.name)] : [],
  );

/** String and template literal texts of a TypeScript file (comments excluded); a CSS or HTML file whole. */
function literals(file: string, text: string): string[] {
  if (!file.endsWith('.ts')) return [text.replace(/\/\*[\s\S]*?\*\//g, '')];
  const out: string[] = [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n)) out.push(n.text);
    else if (ts.isTemplateExpression(n)) {
      out.push(n.head.text);
      for (const s of n.templateSpans) out.push(s.literal.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/**
 * Words of the French table's texts that the English table does not use (4 letters or
 * more, case ignored), less a few that are also code: `sans`(-serif) and `<option>`.
 */
function frenchOnlyWords(): Set<string> {
  const words = (t: Strings) =>
    new Set(
      leaves(t)
        .flatMap(
          ([, v]) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').match(/\p{L}{4,}/gu) : []) ?? [],
        )
        .concat(
          Object.values(t.messages).flatMap(
            (f) =>
              f({ where: 'x', name: 'x', id: 'x', n: 1, format: 'x', version: 1, supported: 1 }).match(
                /\p{L}{4,}/gu,
              ) ?? [],
          ),
        ),
    );
  const e = new Set([...words(en)].map((w) => w.toLowerCase()));
  const CODE = new Set(['sans', 'option']);
  return new Set([...words(fr)].map((w) => w.toLowerCase()).filter((w) => !e.has(w) && !CODE.has(w)));
}

describe('user-visible text', () => {
  it('has no French outside src/i18n (allow-list in this test)', () => {
    const fw = frenchOnlyWords();
    const ACCENT = /[àâçéèêëîïôûùüÿœæÀÂÇÉÈÊËÎÏÔÛÙÜŸŒ«»]/;
    const found: string[] = [];
    for (const f of walk(join(ROOT, 'src'))) {
      const rel = relative(ROOT, f).replace(/\\/g, '/');
      if (rel.startsWith('src/i18n/')) continue;
      const allowed = ALLOWED[rel] ?? [];
      for (let lit of literals(f, readFileSync(f, 'utf8'))) {
        for (const a of allowed) lit = lit.split(a).join('');
        const words = lit.replace(/<[^>]*>/g, ' ').match(/\p{L}{4,}/gu) ?? [];
        const hit = ACCENT.test(lit) ? lit : words.find((w) => fw.has(w.toLowerCase()));
        if (hit) found.push(`${rel}: ${JSON.stringify(lit.slice(0, 80))}`);
      }
    }
    expect(found).toEqual([]);
  });
});
