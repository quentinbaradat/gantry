// Microsoft Project XML: the export builder and the import's text helpers (the import itself
// needs DOMParser: tests/e2e/mspdi.spec.ts).
import { describe, expect, it } from 'vitest';
import { recomputeSummaries } from '../../src/core/schedule';
import {
  buildMSPDI,
  durationMinutes,
  looksLikeXml,
  NUMBER_FIELDS,
  rtfToText,
  TEXT_FIELDS,
  xmlDuration,
} from '../../src/io/mspdi';
import { indexed, project } from './core/helpers';

const build = (p: ReturnType<typeof project>) => {
  const ix = indexed(p);
  recomputeSummaries(ix);
  return buildMSPDI(p, ix);
};
/** The text of each <Task> element. */
const tasksOf = (xml: string) => [...xml.matchAll(/<Task>([\s\S]*?)<\/Task>/g)].map((m) => m[1]!);
const tag = (s: string, name: string) => s.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

describe('MSPDI export', () => {
  const p = project(
    [
      { id: 'g', kind: 'group', name: 'Phase <1> & co' },
      { id: 'a', parent: 'g', start: 0, end: 4, owner: 'Ana', progress: 40, notes: 'line 1\nline 2' },
      { id: 'b', parent: 'g', start: 7, end: 8, owner: 'Ana' },
      { id: 'm', kind: 'milestone', start: 9, end: 9 },
      { id: 'u', name: 'Later' },
    ],
    ['a>b', 'b>m'],
    { workingDays: true },
  );
  const { xml, leftOut } = build(p);
  const tasks = tasksOf(xml);

  it('writes the namespace, the required members and one task per row, in outline order', () => {
    expect(
      xml.startsWith(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project">',
      ),
    ).toBe(true);
    expect(tag(xml, 'SaveVersion')).toBe('12');
    expect(tag(xml, 'CurrencyCode')).toBe('USD');
    expect(tag(xml, 'StartDate')).toBe('2026-11-09T08:00:00');
    expect(tag(xml, 'FinishDate')).toBe('2026-11-18T17:00:00');
    expect(tasks.map((t) => [tag(t, 'UID'), tag(t, 'OutlineNumber'), tag(t, 'OutlineLevel')])).toEqual([
      ['1', '1', '1'],
      ['2', '1.1', '2'],
      ['3', '1.2', '2'],
      ['4', '2', '1'],
      ['5', '3', '1'],
    ]);
    expect(leftOut).toEqual([]);
  });

  it('escapes text and keeps line breaks in notes', () => {
    expect(tag(tasks[0]!, 'Name')).toBe('Phase &lt;1&gt; &amp; co');
    expect(tasks[1]).toContain('<Notes>line 1\nline 2</Notes>');
  });

  it('writes dates at 8:00 and 17:00, durations in working days, and a constraint on the start', () => {
    const a = tasks[1]!;
    expect([tag(a, 'Start'), tag(a, 'Finish'), tag(a, 'Duration')]).toEqual([
      '2026-11-09T08:00:00',
      '2026-11-13T17:00:00',
      'PT40H0M0S',
    ]);
    expect([
      tag(a, 'ConstraintType'),
      tag(a, 'ConstraintDate'),
      tag(a, 'Type'),
      tag(a, 'PercentComplete'),
    ]).toEqual(['4', '2026-11-09T08:00:00', '1', '40']);
    const m = tasks[3]!;
    expect([tag(m, 'Milestone'), tag(m, 'Start'), tag(m, 'Finish'), tag(m, 'Duration')]).toEqual([
      '1',
      '2026-11-18T08:00:00',
      '2026-11-18T08:00:00',
      'PT0H0M0S',
    ]);
  });

  it('writes summaries without a constraint, and undated tasks without dates', () => {
    const g = tasks[0]!;
    expect([tag(g, 'Summary'), tag(g, 'ConstraintType'), tag(g, 'Start')]).toEqual([
      '1',
      '0',
      '2026-11-09T08:00:00',
    ]);
    const u = tasks[4]!;
    expect([tag(u, 'Start'), tag(u, 'Finish'), tag(u, 'Duration'), tag(u, 'ConstraintType')]).toEqual([
      undefined,
      undefined,
      undefined,
      '0',
    ]);
  });

  it('writes the links as finish-to-start without lag, on the successor', () => {
    expect(tasks[2]).toContain(
      '<PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><CrossProject>0</CrossProject><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>',
    );
    expect(tasks[3]).toContain('<PredecessorUID>3</PredecessorUID>');
    expect(tasks[1]).not.toContain('PredecessorLink');
  });

  it('makes one resource per owner and one assignment per owned task', () => {
    expect(xml.match(/<Resource>/g)).toHaveLength(1);
    expect(xml.match(/<Assignment>/g)).toHaveLength(2);
    expect(xml).toContain(
      '<Assignment><UID>1</UID><TaskUID>2</TaskUID><ResourceUID>1</ResourceUID><Units>1</Units></Assignment>',
    );
  });

  it('a Monday to Friday calendar with working days, every day without', () => {
    expect(xml.match(/<DayWorking>0<\/DayWorking>/g)).toHaveLength(2);
    expect(tag(xml, 'MinutesPerWeek')).toBe('2400');
    const seven = build(project([{ id: 'a', start: 0, end: 9 }])).xml;
    expect(seven.match(/<DayWorking>0<\/DayWorking>/g)).toBeNull();
    expect(tag(tasksOf(seven)[0]!, 'Duration')).toBe('PT80H0M0S');
  });

  it('leaves progress out when it is not followed', () => {
    const x = build(project([{ id: 'a', start: 0, end: 1, progress: 50 }], [], { progress: false })).xml;
    expect(x).not.toContain('PercentComplete');
  });

  it('effort in days is work, in points a Number field with an alias', () => {
    const d = build(
      project([{ id: 'a', start: 0, end: 1, effort: 1.5, owner: 'Bo' }], [], { effort: 'days' }),
    ).xml;
    expect(tag(tasksOf(d)[0]!, 'Work')).toBe('PT12H0M0S');
    expect(d).toContain('<Units>0.75</Units><Work>PT12H0M0S</Work>');
    const pt = build(project([{ id: 'a', start: 0, end: 1, effort: 5 }], [], { effort: 'points' })).xml;
    expect(pt).toContain(
      '<FieldID>188743767</FieldID><FieldName>Number1</FieldName><CFType>5</CFType><ElemType>20</ElemType><Alias>Story points</Alias>',
    );
    expect(tasksOf(pt)[0]).toContain(
      '<ExtendedAttribute><FieldID>188743767</FieldID><Value>5</Value></ExtendedAttribute>',
    );
    expect(tasksOf(pt)[0]).not.toContain('<Work>');
  });

  it('custom fields go to Text1-30 and Number1-20; the others are left out', () => {
    const p2 = project([{ id: 'a', start: 0, end: 1 }]);
    for (let i = 0; i < 32; i++)
      p2.fields.push({ id: 'x' + i, name: 'T' + i, type: i % 2 ? 'list' : 'text', options: [] });
    for (let i = 0; i < 21; i++) p2.fields.push({ id: 'n' + i, name: 'N' + i, type: 'number', options: [] });
    p2.tasks[0]!.custom = { x0: 'hello', n0: 3.5 };
    const r = build(p2);
    expect(r.leftOut).toEqual(['T30', 'T31', 'N20']);
    expect(r.xml).toContain(
      `<FieldID>${TEXT_FIELDS[0]}</FieldID><FieldName>Text1</FieldName><CFType>7</CFType><ElemType>20</ElemType><Alias>T0</Alias>`,
    );
    expect(r.xml).toContain(`<FieldName>Text30</FieldName>`);
    expect(r.xml).toContain(`<FieldID>${NUMBER_FIELDS[19]}</FieldID><FieldName>Number20</FieldName>`);
    expect(tasksOf(r.xml)[0]).toContain(
      `<ExtendedAttribute><FieldID>${NUMBER_FIELDS[0]}</FieldID><Value>3.5</Value></ExtendedAttribute>`,
    );
  });

  it('drops characters that XML cannot carry', () => {
    const x = build(project([{ id: 'a', name: 'a\u0001b\uFFFEc\uD800d' }])).xml;
    expect(tag(tasksOf(x)[0]!, 'Name')).toBe('abcd');
  });
});

describe('MSPDI import helpers', () => {
  it('reads XML durations in minutes', () => {
    expect(durationMinutes('PT8H0M0S')).toBe(480);
    expect(durationMinutes('PT12H30M0S')).toBe(750);
    expect(durationMinutes('P1DT2H')).toBe(1560);
    expect(durationMinutes('PT0.5H')).toBe(30);
    expect(durationMinutes('-PT1H0M0S')).toBe(-60);
    expect(durationMinutes('8h')).toBeNull();
    expect(durationMinutes('PT')).toBeNull();
    expect(xmlDuration(750)).toBe('PT12H30M0S');
  });

  it('tells XML from JSON', () => {
    expect(looksLikeXml('\uFEFF  <?xml version="1.0"?><Project/>')).toBe(true);
    expect(looksLikeXml('{"format":"gantt-planner"}')).toBe(false);
  });

  it('turns RTF notes into plain text', () => {
    const rtf =
      '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fnil\\fcharset0 Segoe UI;}}{\\colortbl ;\\red0\\green0\\blue0;}\n' +
      "{\\*\\generator Riched20 10.0.19041}\\viewkind4\\uc1 \\pard\\f0\\fs20 Premi\\'e8re ligne\\par\nSecond \\{braces\\} \\u8364?\\par\n}";
    expect(rtfToText(rtf)).toBe('Première ligne\nSecond {braces} €');
  });
});
