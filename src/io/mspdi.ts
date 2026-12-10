/**
 * Microsoft Project XML (MSPDI, namespace http://schemas.microsoft.com/project): the export
 * document, and the import's text helpers. No DOM: unit-tested in Node. The browser side (the
 * download, reading a file with DOMParser, the report) is mspdi-file.ts. What is carried and
 * what is not: docs/guide.md.
 *
 * The file follows Microsoft's published schema for Project 2007, mspdi_pj12.xsd (element
 * order included), which later versions of Project and the other tools read. Choices:
 * - The base calendar is Monday to Friday with `settings.workingDays`, seven days a week
 *   without, 8:00-12:00 and 13:00-17:00 (480 minutes a day), so that durations in days are ours.
 * - Every dated task that is not a summary gets a "Start No Earlier Than" constraint on its
 *   start. Without one, a tool that schedules (Project, ProjectLibre…) would move each task
 *   to its earliest possible date; with it, a task stays on its date whenever its links allow
 *   it, which they do unless the plan shows a link in red (the successor then moves later).
 *   A "Must Start On" would freeze the dates but also stop the links from pushing anything.
 *   Manual scheduling (Project 2010 and later) is not in the published schema.
 * - Tasks are Fixed Duration, so that assigning a resource does not change a duration.
 * - An undated task is written without start, finish or duration (the tool places it).
 * - Owners: one resource per distinct owner text, one assignment per owned task.
 * - Effort in person-days is the tasks' work; in story points, a Number custom field with
 *   the alias "Story points". Custom fields go to Text1-30 and Number1-20 (with the alias of
 *   the field's name); those that do not fit are left out.
 */
import { iso, type DayNumber } from '../core/dates';
import type { Project, Task } from '../core/model';
import { childrenOf, isSummary, type ProjectIndex } from '../core/project-index';
import { durationOf } from '../core/schedule';

export const MSPDI_NS = 'http://schemas.microsoft.com/project';
/** The alias of the custom field that carries effort in story points (the same in every language). */
export const POINTS_ALIAS = 'Story points';
export const MINUTES_PER_DAY = 480;

/** Task field ids (PjField: pjTaskText1… and pjTaskNumber1…), in field order. */
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
export const TEXT_FIELDS = [
  188743731,
  188743734,
  188743737,
  188743740,
  188743743,
  188743746,
  188743747,
  188743748,
  188743749,
  188743750,
  ...range(188743997, 20),
];
export const NUMBER_FIELDS = [...range(188743767, 5), ...range(188743982, 15)];

/** Text for an XML element: escaped, without the characters XML 1.0 does not allow. */
const xesc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
/** At most n characters (the schema's maxLength counts characters). */
const cut = (s: string, n: number) => {
  const a = [...s];
  return a.length > n ? a.slice(0, n).join('') : s;
};
const el = (name: string, v: string | number | boolean) =>
  `<${name}>${typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : xesc(v)}</${name}>`;
const at = (d: DayNumber, time: string) => `${iso(d)}T${time}`;
/** A number of minutes as an XML duration, as Project writes them: PT8H0M0S. */
export const xmlDuration = (min: number) => `PT${Math.floor(min / 60)}H${min % 60}M0S`;

const WORK_TIMES =
  '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime>' +
  '<WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>';

export interface MspdiExport {
  xml: string;
  /** Custom fields that did not fit in Project's Text1-30 and Number1-20. */
  leftOut: string[];
}

/** The plan as an MSPDI document. `ix` is the plan's index, with the summaries computed. */
export function buildMSPDI(P: Project, ix: ProjectIndex): MspdiExport {
  const wd = P.settings.workingDays;
  // tasks in outline order: UID and ID are the row number
  const rows: { t: Task; level: number }[] = [];
  const walk = (list: Task[], level: number) => {
    for (const t of list) {
      rows.push({ t, level });
      walk(childrenOf(ix, t.id), level + 1);
    }
  };
  walk(childrenOf(ix, null), 1);
  const uid = new Map(rows.map((r, i) => [r.t.id, i + 1]));

  // custom fields: effort in points first, then the plan's fields
  const texts = [...TEXT_FIELDS],
    numbers = [...NUMBER_FIELDS];
  const defs: { pid: number; type: 'text' | 'number'; alias: string; value: (t: Task) => string | null }[] =
    [];
  if (P.settings.effort === 'points')
    defs.push({
      pid: numbers.shift()!,
      type: 'number',
      alias: POINTS_ALIAS,
      value: (t) =>
        t.kind !== 'milestone' && !isSummary(ix, t) && t.effort != null ? String(t.effort) : null,
    });
  const leftOut: string[] = [];
  for (const f of P.fields) {
    const pid = (f.type === 'number' ? numbers : texts).shift();
    if (pid == null) {
      leftOut.push(f.name);
      continue;
    }
    defs.push({
      pid,
      type: f.type === 'number' ? 'number' : 'text',
      alias: f.name,
      value: (t) => (t.custom[f.id] == null ? null : String(t.custom[f.id])),
    });
  }
  const fieldName = (d: (typeof defs)[number]) =>
    (d.type === 'number' ? 'Number' : 'Text') +
    ((d.type === 'number' ? NUMBER_FIELDS : TEXT_FIELDS).indexOf(d.pid) + 1);

  // owners: one resource per distinct text
  const owners = [...new Set(rows.map((r) => r.t.owner.trim()).filter(Boolean))];
  const resUid = new Map(owners.map((o, i) => [o, i + 1]));

  const dated = rows.filter((r) => r.t.start != null);
  const first = dated.reduce((m, r) => Math.min(m, r.t.start!), P.start);
  const last = dated.reduce((m, r) => Math.max(m, r.t.end!), first);
  const workOf = (t: Task) =>
    P.settings.effort === 'days' && t.kind !== 'milestone' && !isSummary(ix, t) && t.effort != null
      ? Math.round(t.effort * MINUTES_PER_DAY)
      : null;

  const out: string[] = [];
  const line = (indent: number, s: string) => out.push('  '.repeat(indent) + s);
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  out.push(`<Project xmlns="${MSPDI_NS}">`);
  line(1, el('SaveVersion', 12));
  line(1, el('Name', cut(P.name, 255)));
  line(1, el('Title', cut(P.name, 512)));
  line(1, el('ScheduleFromStart', true));
  line(1, el('StartDate', at(first, '08:00:00')));
  line(1, el('FinishDate', at(last, '17:00:00')));
  // required by the schema; the plan has no costs
  line(1, el('CurrencyCode', 'USD'));
  line(1, el('CalendarUID', 1));
  line(1, el('DefaultStartTime', '08:00:00'));
  line(1, el('DefaultFinishTime', '17:00:00'));
  line(1, el('MinutesPerDay', MINUTES_PER_DAY));
  line(1, el('MinutesPerWeek', MINUTES_PER_DAY * (wd ? 5 : 7)));
  line(1, el('DaysPerMonth', wd ? 20 : 30));
  line(1, el('DefaultTaskType', 1));
  line(1, el('DurationFormat', 7));
  line(1, el('WorkFormat', 3));
  line(1, el('NewTasksEstimated', false));
  line(1, el('WeekStartDay', 1));
  if (defs.length) {
    line(1, '<ExtendedAttributes>');
    for (const d of defs)
      line(
        2,
        '<ExtendedAttribute>' +
          el('FieldID', String(d.pid)) +
          el('FieldName', fieldName(d)) +
          el('CFType', d.type === 'number' ? 5 : 7) +
          el('ElemType', 20) +
          el('Alias', cut(d.alias, 50)) +
          '</ExtendedAttribute>',
      );
    line(1, '</ExtendedAttributes>');
  }
  line(1, '<Calendars>');
  line(2, '<Calendar>');
  line(3, el('UID', 1) + el('Name', wd ? 'Standard' : '7 days') + el('IsBaseCalendar', true));
  line(3, '<WeekDays>');
  // DayType: 1 = Sunday … 7 = Saturday
  for (let d = 1; d <= 7; d++) {
    const working = !wd || (d !== 1 && d !== 7);
    line(
      4,
      '<WeekDay>' + el('DayType', d) + el('DayWorking', working) + (working ? WORK_TIMES : '') + '</WeekDay>',
    );
  }
  line(3, '</WeekDays>');
  line(2, '</Calendar>');
  line(1, '</Calendars>');

  if (rows.length) {
    line(1, '<Tasks>');
    for (const { t, level } of rows) {
      const sum = isSummary(ix, t),
        ms = t.kind === 'milestone' && !sum,
        u = uid.get(t.id)!,
        wbs = ix.wbs.get(t.id) ?? String(u);
      const x: string[] = [el('UID', u), el('ID', u), el('Name', cut(t.name.replace(/[\r\n]+/g, ' '), 512))];
      x.push(
        el('Type', 1),
        el('IsNull', false),
        el('WBS', wbs),
        el('OutlineNumber', wbs),
        el('OutlineLevel', level),
      );
      if (t.start != null) {
        const days = ms ? 0 : (durationOf(P.settings, t, t.start, t.end) ?? 0);
        x.push(
          el('Start', at(t.start, '08:00:00')),
          el('Finish', ms ? at(t.start, '08:00:00') : at(t.end!, '17:00:00')),
          el('Duration', xmlDuration(days * MINUTES_PER_DAY)),
          el('DurationFormat', 7),
        );
      }
      const work = workOf(t);
      if (work != null) x.push(el('Work', xmlDuration(work)));
      x.push(el('EffortDriven', false), el('Estimated', false), el('Milestone', ms), el('Summary', sum));
      if (P.settings.progress) x.push(el('PercentComplete', t.progress));
      if (t.start != null && !sum)
        x.push(el('ConstraintType', 4), el('ConstraintDate', at(t.start, '08:00:00')));
      else x.push(el('ConstraintType', 0));
      if (t.notes) x.push(el('Notes', t.notes));
      for (const d of ix.pred.get(t.id) || []) {
        const p = uid.get(d.from);
        if (p != null)
          x.push(
            '<PredecessorLink>' +
              el('PredecessorUID', p) +
              el('Type', 1) +
              el('CrossProject', false) +
              el('LinkLag', 0) +
              el('LagFormat', 7) +
              '</PredecessorLink>',
          );
      }
      for (const d of defs) {
        const v = d.value(t);
        if (v != null)
          x.push(
            '<ExtendedAttribute>' + el('FieldID', String(d.pid)) + el('Value', v) + '</ExtendedAttribute>',
          );
      }
      line(2, '<Task>');
      for (const s of x) line(3, s);
      line(2, '</Task>');
    }
    line(1, '</Tasks>');
  }
  if (owners.length) {
    line(1, '<Resources>');
    for (const o of owners)
      line(
        2,
        '<Resource>' +
          el('UID', resUid.get(o)!) +
          el('ID', resUid.get(o)!) +
          el('Name', cut(o, 512)) +
          el('Type', 1) +
          '</Resource>',
      );
    line(1, '</Resources>');
    line(1, '<Assignments>');
    let n = 0;
    for (const { t } of rows) {
      const o = t.owner.trim();
      if (!o) continue;
      const work = workOf(t),
        days =
          t.start != null && t.kind !== 'milestone' ? (durationOf(P.settings, t, t.start, t.end) ?? 0) : 0;
      // with work, the units are what the work takes over the duration
      const units = work != null && days > 0 ? Math.round((work / (days * MINUTES_PER_DAY)) * 100) / 100 : 1;
      line(
        2,
        '<Assignment>' +
          el('UID', ++n) +
          el('TaskUID', uid.get(t.id)!) +
          el('ResourceUID', resUid.get(o)!) +
          el('Units', units) +
          (work != null ? el('Work', xmlDuration(work)) : '') +
          '</Assignment>',
      );
    }
    line(1, '</Assignments>');
  }
  out.push('</Project>');
  return { xml: out.join('\n') + '\n', leftOut };
}

/** Is this text an XML document (rather than JSON)? */
export const looksLikeXml = (text: string): boolean => /^\uFEFF?\s*</.test(text);

/** An XML duration (PT8H0M0S, P1DT2H…) in minutes; null when it is not one. */
export function durationMinutes(s: string | null): number | null {
  const m = s
    ?.trim()
    .match(
      /^(-)?P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/,
    );
  if (!m || s!.trim() === 'P' || s!.trim() === 'PT') return null;
  const v = +(m[2] ?? 0) * 1440 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) + +(m[5] ?? 0) / 60;
  return m[1] ? -v : v;
}

/**
 * Notes in RTF ({\rtf1…}, written by some tools) as plain text: paragraphs become lines,
 * \'hh and \uN characters are decoded, groups such as the font and colour tables are left out.
 */
export function rtfToText(rtf: string): string {
  const SKIP =
    /^(fonttbl|colortbl|stylesheet|info|pict|header|footer|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|themedata|datastore|latentstyles)$/;
  let out = '',
    i = 0,
    uc = 1;
  const skipDepth: number[] = [];
  let depth = 0;
  const skipping = () => skipDepth.length > 0;
  while (i < rtf.length) {
    const ch = rtf[i]!;
    if (ch === '{') {
      depth++;
      i++;
      // a destination to leave out: {\*\… or {\fonttbl…
      const m = rtf.slice(i).match(/^\\(\*|[a-z]+)/);
      if (!skipping() && m && (m[1] === '*' || SKIP.test(m[1]!))) skipDepth.push(depth);
      continue;
    }
    if (ch === '}') {
      if (skipDepth[skipDepth.length - 1] === depth) skipDepth.pop();
      depth--;
      i++;
      continue;
    }
    if (ch === '\\') {
      const next = rtf[i + 1] ?? '';
      if (next === '\\' || next === '{' || next === '}') {
        if (!skipping()) out += next;
        i += 2;
        continue;
      }
      if (next === "'") {
        if (!skipping()) out += String.fromCharCode(parseInt(rtf.slice(i + 2, i + 4), 16) || 63);
        i += 4;
        continue;
      }
      const m = rtf.slice(i).match(/^\\([a-z]+)(-?\d+)? ?/);
      if (!m) {
        i += 2;
        continue;
      }
      i += m[0].length;
      const word = m[1]!,
        n = m[2] != null ? +m[2] : null;
      if (skipping()) continue;
      if (word === 'par' || word === 'line') out += '\n';
      else if (word === 'tab') out += '\t';
      else if (word === 'uc' && n != null) uc = n;
      else if (word === 'u' && n != null) {
        out += String.fromCharCode(n < 0 ? n + 65536 : n);
        // the replacement characters that follow, for readers without Unicode
        for (let k = 0; k < uc && i < rtf.length; k++) i += rtf[i] === '\\' && rtf[i + 1] === "'" ? 4 : 1;
      }
      continue;
    }
    if (ch !== '\r' && ch !== '\n' && !skipping() && depth > 0) out += ch;
    i++;
  }
  return out.replace(/\n+$/, '').trim();
}
