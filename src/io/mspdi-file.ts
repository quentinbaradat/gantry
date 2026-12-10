/**
 * Microsoft Project XML (MSPDI) in the browser: the export's download, and the import. The
 * export document itself is built in mspdi.ts. The imported file is recognised by its root element and
 * namespace, parsed with the browser's DOMParser (a file that declares a DOCTYPE is refused:
 * MSPDI has none), and mapped to a new plan, which goes through the plan loader like any
 * file. Nothing of the file is ever put into the page as markup.
 *
 * Choices (what is carried and what is not: docs/guide.md):
 * - Tasks in file order, the hierarchy from the outline levels; the project summary task
 *   (UID 0, outline level 0) and null rows are skipped. A task with subtasks becomes a group.
 * - Dates are the day part of start and finish, read as written (no time zone). A finish at
 *   midnight, or at or before the project's default start time (8:00 unless it says
 *   otherwise), ends the day before: no work was done on that day. A milestone is placed on
 *   its start day.
 * - A link is kept only when it is finish-to-start, without lead, between two dated tasks
 *   that are not summaries, and when the imported dates already satisfy it by the plan's
 *   rule: importing never moves a task, then or at the next edit with auto-push.
 * - Owners are the assigned resources' names. Work becomes effort in person-days (the file's
 *   minutes per day), on leaf tasks; a Number field with the alias "Story points", effort in
 *   points. Text and number custom fields that have values become custom fields.
 * - The weekend of the base calendar gives `workingDays`; its exceptions (holidays) are not
 *   imported.
 */
import { earliestStart } from '../core/schedule';
import { iso, validYmd, type DayNumber } from '../core/dates';
import type { EffortUnit, TaskKind } from '../core/model';
import { esc } from '../core/text';
import type { Strings } from '../i18n';
import { download, fileBaseName, toast } from '../viewer/ui';
import type { IoCtx } from './context';
import {
  buildMSPDI,
  durationMinutes,
  MSPDI_NS,
  NUMBER_FIELDS,
  POINTS_ALIAS,
  rtfToText,
  TEXT_FIELDS,
} from './mspdi';

/** Why an import was refused (the UI says it in its language). */
export class MspdiError extends Error {
  constructor(readonly code: 'notXml' | 'doctype' | 'notProject') {
    super(code);
    this.name = 'MspdiError';
  }
}

/** What an import carried, and what it left out, for the report. */
export interface MspdiReport {
  tasks: number;
  groups: number;
  milestones: number;
  links: number;
  owners: number;
  fields: number;
  effort: EffortUnit;
  /** Links dropped, by reason. */
  linkType: number;
  linkLead: number;
  linkSummary: number;
  linkUndated: number;
  linkDates: number;
  linkCycle: number;
  linkOther: number;
  /** Links kept without their lag (positive). */
  lagIgnored: number;
  /** Exceptions of the base calendar (holidays, other working times). */
  holidays: number;
  /** The base calendar's working week is neither Monday to Friday nor every day. */
  otherWeek: boolean;
  /** Tasks with a date constraint (other than as soon as possible). */
  constraints: number;
  milestonesWithDuration: number;
  /** Custom fields with values of another type than text and number. */
  fieldsOther: number;
  rtfNotes: number;
}

/** The plan, as a format 4 object for the loader, and the report. */
export interface MspdiImport {
  doc: Record<string, unknown>;
  report: MspdiReport;
}

const kids = (e: Element | null | undefined, name: string): Element[] =>
  e ? [...e.children].filter((c) => c.localName === name && c.namespaceURI === MSPDI_NS) : [];
const kid = (e: Element | null | undefined, name: string): Element | null => kids(e, name)[0] ?? null;
const txt = (e: Element | null | undefined, name: string): string | null => {
  const k = kid(e, name);
  return k ? (k.textContent ?? '') : null;
};
const int = (e: Element | null | undefined, name: string): number | null => {
  const s = txt(e, name);
  if (s == null || !/^\s*-?\d+\s*$/.test(s)) return null;
  return parseInt(s, 10);
};
const bool = (e: Element | null | undefined, name: string): boolean => {
  const s = txt(e, name)?.trim();
  return s === '1' || s === 'true';
};

/** A dateTime as written: its day and its time in minutes. No time zone is applied. */
function dateTime(s: string | null): { day: DayNumber; minutes: number } | null {
  const m = s?.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const day = validYmd(+m[1]!, +m[2]!, +m[3]!);
  const minutes = +(m[4] ?? 0) * 60 + +(m[5] ?? 0) + +(m[6] ?? 0) / 60;
  return day === undefined ? null : { day, minutes };
}

interface Row {
  uid: number;
  level: number;
  name: string;
  start: DayNumber | null;
  end: DayNumber | null;
  milestone: boolean;
  summaryFlag: boolean;
  progress: number;
  notes: string;
  workMin: number | null;
  el: Element;
  id: string;
  parent: Row | null;
  hasKids: boolean;
}

/**
 * Reads an MSPDI document into a format 4 plan object (for the loader) and a report.
 * Throws MspdiError when the text is not one. `newId` makes the plan's ids; `fileName`
 * names the plan when the file has no title.
 */
export function readMSPDI(text: string, newId: (p: string) => string, fileName = ''): MspdiImport {
  const src = text.replace(/^\uFEFF/, '');
  // MSPDI has no DOCTYPE; refusing one closes entity expansion and external entities
  if (/<!DOCTYPE|<!ENTITY/i.test(src)) throw new MspdiError('doctype');
  const xml = new DOMParser().parseFromString(src, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length || !xml.documentElement) throw new MspdiError('notXml');
  if (xml.doctype) throw new MspdiError('doctype');
  const root = xml.documentElement;
  if (root.localName !== 'Project' || root.namespaceURI !== MSPDI_NS) throw new MspdiError('notProject');

  const report: MspdiReport = {
    tasks: 0,
    groups: 0,
    milestones: 0,
    links: 0,
    owners: 0,
    fields: 0,
    effort: 'none',
    linkType: 0,
    linkLead: 0,
    linkSummary: 0,
    linkUndated: 0,
    linkDates: 0,
    linkCycle: 0,
    linkOther: 0,
    lagIgnored: 0,
    holidays: 0,
    otherWeek: false,
    constraints: 0,
    milestonesWithDuration: 0,
    fieldsOther: 0,
    rtfNotes: 0,
  };
  // the time a working day starts: a finish at or before it ends the day before
  const ds = txt(root, 'DefaultStartTime')
    ?.trim()
    .match(/^(\d{2}):(\d{2})/);
  const dayStart = ds ? +ds[1]! * 60 + +ds[2]! : 480;
  const minutesPerDay = (int(root, 'MinutesPerDay') ?? 0) > 0 ? int(root, 'MinutesPerDay')! : 480;

  // the base calendar's week: DayType 1 = Sunday … 7 = Saturday; a calendar may inherit from another
  const cals = new Map(kids(kid(root, 'Calendars'), 'Calendar').map((c) => [int(c, 'UID'), c]));
  const working = (day: number): boolean => {
    let c = cals.get(int(root, 'CalendarUID')) ?? null;
    for (let hops = 0; c && hops < 10; hops++) {
      const wd = kids(kid(c, 'WeekDays'), 'WeekDay').find((w) => int(w, 'DayType') === day);
      if (wd && txt(wd, 'DayWorking') != null) return bool(wd, 'DayWorking');
      c = cals.get(int(c, 'BaseCalendarUID')) ?? null;
    }
    // Project's default week
    return day !== 1 && day !== 7;
  };
  const week = [1, 2, 3, 4, 5, 6, 7].map(working);
  const monFri = week.slice(1, 6).every(Boolean);
  const workingDays = !week[0] && !week[6];
  report.otherWeek = !(monFri && (workingDays || (week[0] && week[6])));
  const base = cals.get(int(root, 'CalendarUID'));
  report.holidays =
    kids(kid(base, 'Exceptions'), 'Exception').length +
    kids(kid(base, 'WeekDays'), 'WeekDay').filter((w) => int(w, 'DayType') === 0).length;

  // tasks
  const rows: Row[] = [];
  const stack: Row[] = [];
  for (const t of kids(kid(root, 'Tasks'), 'Task')) {
    const uid = int(t, 'UID');
    const level = int(t, 'OutlineLevel') ?? 1;
    if (uid == null || bool(t, 'IsNull') || uid === 0 || level < 1) continue;
    const s = dateTime(txt(t, 'Start')),
      f = dateTime(txt(t, 'Finish'));
    const start: DayNumber | null = s?.day ?? null;
    let end: DayNumber | null = null;
    if (s) {
      end = f ? f.day : s.day;
      // a finish before any work in its day ends the day before (but not before the start)
      if (f && f.minutes <= dayStart && f.day > s.day) end = f.day - 1;
      if (end < start!) end = start;
    }
    const milestone = bool(t, 'Milestone');
    let notes = txt(t, 'Notes') ?? '';
    if (/^\s*\{\\rtf/.test(notes)) {
      notes = rtfToText(notes);
      report.rtfNotes++;
    }
    const ct = int(t, 'ConstraintType');
    if (ct != null && ct !== 0) report.constraints++;
    while (stack.length && stack[stack.length - 1]!.level >= level) stack.pop();
    const parent = stack[stack.length - 1] ?? null;
    const row: Row = {
      uid,
      level,
      name: (txt(t, 'Name') ?? '').replace(/[\r\n]+/g, ' '),
      start,
      end,
      milestone,
      summaryFlag: bool(t, 'Summary'),
      progress: Math.max(0, Math.min(100, Math.round(parseFloat(txt(t, 'PercentComplete') ?? '') || 0))),
      notes: notes.replace(/\r\n?/g, '\n'),
      workMin: durationMinutes(txt(t, 'Work')),
      el: t,
      id: newId('t'),
      parent,
      hasKids: false,
    };
    if (parent) parent.hasKids = true;
    rows.push(row);
    stack.push(row);
  }
  const byUid = new Map(rows.map((r) => [r.uid, r]));
  const kindOf = (r: Row): TaskKind =>
    r.hasKids || (r.summaryFlag && !r.milestone) ? 'group' : r.milestone ? 'milestone' : 'task';
  const isSum = (r: Row) => kindOf(r) === 'group';

  // owners: the assigned resources' names
  const resName = new Map(
    kids(kid(root, 'Resources'), 'Resource').map((r) => [int(r, 'UID'), (txt(r, 'Name') ?? '').trim()]),
  );
  const owners = new Map<number, string[]>();
  for (const a of kids(kid(root, 'Assignments'), 'Assignment')) {
    const tu = int(a, 'TaskUID'),
      name = resName.get(int(a, 'ResourceUID'));
    if (tu == null || !name || !byUid.has(tu)) continue;
    const list = owners.get(tu) ?? owners.set(tu, []).get(tu)!;
    if (!list.includes(name)) list.push(name);
  }
  report.owners = new Set([...owners.values()].flat()).size;

  // custom fields: definitions, then the values on the imported tasks
  type Def = { name: string; type: 'text' | 'number' | 'other' };
  const defs = new Map<string, Def>();
  for (const d of kids(kid(root, 'ExtendedAttributes'), 'ExtendedAttribute')) {
    const pid = (txt(d, 'FieldID') ?? '').trim();
    if (!pid) continue;
    const cf = int(d, 'CFType'),
      n = +pid;
    const type: Def['type'] =
      cf === 5 || (cf == null && NUMBER_FIELDS.includes(n))
        ? 'number'
        : cf === 7 || (cf == null && TEXT_FIELDS.includes(n))
          ? 'text'
          : 'other';
    const name = (txt(d, 'Alias') ?? '').trim() || (txt(d, 'FieldName') ?? '').trim() || pid;
    defs.set(pid, { name, type });
  }
  const values = new Map<string, Map<Row, string>>();
  for (const r of rows)
    for (const e of kids(r.el, 'ExtendedAttribute')) {
      const pid = (txt(e, 'FieldID') ?? '').trim(),
        v = txt(e, 'Value');
      if (!pid || v == null || v.trim() === '') continue;
      // a value whose field the file does not define: named after Project's field
      if (!defs.has(pid)) {
        const t = TEXT_FIELDS.indexOf(+pid),
          n = NUMBER_FIELDS.indexOf(+pid);
        defs.set(
          pid,
          t >= 0
            ? { name: `Text${t + 1}`, type: 'text' }
            : n >= 0
              ? { name: `Number${n + 1}`, type: 'number' }
              : { name: pid, type: 'other' },
        );
      }
      (values.get(pid) ?? values.set(pid, new Map()).get(pid)!).set(r, v);
    }
  const leaf = (r: Row) => !isSum(r) && !r.milestone;
  // effort: work in person-days or, without work, a Number field aliased "Story points"
  const work = rows.some((r) => leaf(r) && (r.workMin ?? 0) > 0);
  let points: Map<Row, number> | null = null;
  const fields: Record<string, unknown>[] = [];
  const custom = new Map<Row, Record<string, string | number>>();
  for (const [pid, vals] of values) {
    const d = defs.get(pid)!;
    if (d.type === 'other') {
      report.fieldsOther++;
      continue;
    }
    if (!work && !points && d.type === 'number' && d.name.toLowerCase() === POINTS_ALIAS.toLowerCase()) {
      points = new Map();
      for (const [r, v] of vals) if (leaf(r) && Number.isFinite(parseFloat(v))) points.set(r, parseFloat(v));
      continue;
    }
    const id = newId('f');
    fields.push({ id, name: d.name, type: d.type });
    for (const [r, v] of vals) {
      const x = d.type === 'number' ? parseFloat(v) : v;
      if (typeof x === 'number' && !Number.isFinite(x)) continue;
      (custom.get(r) ?? custom.set(r, {}).get(r)!)[id] = x;
    }
  }
  report.fields = fields.length;

  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  const effort: EffortUnit = work ? 'days' : points ? 'points' : 'none';
  report.effort = effort;
  const effortOf = (r: Row): number | null => {
    if (!leaf(r)) return null;
    if (effort === 'days') return (r.workMin ?? 0) > 0 ? round3(r.workMin! / minutesPerDay) : null;
    if (effort === 'points') return points!.get(r) ?? null;
    return null;
  };

  // progress is followed unless no task has a percent complete (Gantry writes none when it is off)
  const progress = !rows.length || rows.some((r) => txt(r.el, 'PercentComplete') != null);
  const settings = { workingDays, autoPush: true, showToday: true, progress, effort };

  // links: kept only when the dates already satisfy them (importing never moves a task)
  const deps: { id: string; from: string; to: string }[] = [];
  const succ = new Map<Row, Row[]>();
  const reaches = (a: Row, b: Row): boolean => {
    const seen = new Set<Row>(),
      st = [a];
    while (st.length) {
      const x = st.pop()!;
      if (x === b) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      st.push(...(succ.get(x) ?? []));
    }
    return false;
  };
  for (const b of rows)
    for (const l of kids(b.el, 'PredecessorLink')) {
      const a = byUid.get(int(l, 'PredecessorUID') ?? NaN);
      const type = int(l, 'Type') ?? 1,
        lag = int(l, 'LinkLag') ?? 0;
      if (!a || bool(l, 'CrossProject') || a === b) report.linkOther++;
      else if (type !== 1) report.linkType++;
      else if (lag < 0) report.linkLead++;
      else if (isSum(a) || isSum(b)) report.linkSummary++;
      else if (a.start == null || b.start == null) report.linkUndated++;
      else if (deps.some((d) => d.from === a.id && d.to === b.id)) continue;
      else if (
        b.start <
        earliestStart(
          settings,
          { kind: kindOf(a), end: kindOf(a) === 'milestone' ? a.start : a.end },
          { kind: kindOf(b) },
        )
      )
        report.linkDates++;
      else if (reaches(b, a)) report.linkCycle++;
      else {
        deps.push({ id: newId('d'), from: a.id, to: b.id });
        (succ.get(a) ?? succ.set(a, []).get(a)!).push(b);
        if (lag > 0) report.lagIgnored++;
      }
    }
  report.links = deps.length;

  const tasks = rows.map((r) => {
    const kind = kindOf(r);
    if (kind === 'group') report.groups++;
    else if (kind === 'milestone') {
      report.milestones++;
      if (r.start != null && r.end! > r.start) report.milestonesWithDuration++;
    } else report.tasks++;
    const sum = kind === 'group';
    return {
      id: r.id,
      name: r.name,
      kind,
      parent: r.parent?.id ?? null,
      owner: (owners.get(r.uid) ?? []).join(', '),
      start: sum || r.start == null ? null : iso(r.start),
      end: sum || r.start == null ? null : iso(kind === 'milestone' ? r.start : r.end!),
      progress: sum ? 0 : r.progress,
      effort: effortOf(r),
      notes: r.notes,
      custom: custom.get(r) ?? {},
    };
  });

  const title = (txt(root, 'Title') ?? '').trim();
  const summaryName = txt(
    kids(kid(root, 'Tasks'), 'Task').find((t) => int(t, 'UID') === 0),
    'Name',
  )?.trim();
  const name =
    title ||
    summaryName ||
    (txt(root, 'Name') ?? '').trim().replace(/\.(xml|mpp)$/i, '') ||
    fileName.replace(/\.xml$/i, '');
  const firstDay = rows.reduce((m, r) => (r.start != null && r.start < m ? r.start : m), Infinity);
  const pStart = dateTime(txt(root, 'StartDate'))?.day ?? (Number.isFinite(firstDay) ? firstDay : null);

  return {
    doc: {
      format: 'gantt-planner',
      version: 4,
      name,
      ...(pStart != null ? { start: iso(pStart) } : {}),
      settings,
      fields,
      tasks,
      dependencies: deps,
    },
    report,
  };
}

/** The import report, as the dialog's body (every text escaped). */
export function reportHTML(t: Strings, r: MspdiReport): string {
  const counts = (['tasks', 'groups', 'milestones', 'links', 'owners', 'fields'] as const)
    .map((k) => t.mspCount[k](r[k]))
    .join(', ');
  const effort = r.effort === 'days' ? t.mspEffortDays : r.effort === 'points' ? t.mspEffortPoints : '';
  const D = t.mspDropped;
  const counted = (
    [
      'linkType',
      'linkLead',
      'linkSummary',
      'linkUndated',
      'linkDates',
      'linkCycle',
      'linkOther',
      'lagIgnored',
      'holidays',
      'constraints',
      'milestonesWithDuration',
      'fieldsOther',
      'rtfNotes',
    ] as const
  )
    .filter((k) => r[k] > 0)
    .map((k) => D[k](r[k]));
  const items = [...counted, ...(r.otherWeek ? [D.otherWeek] : []), t.mspAlways];
  return (
    `<div class="report"><p>${esc(t.mspImported)} ${esc(counts)}.${effort ? ' ' + esc(effort) : ''}</p>` +
    `<p>${esc(t.mspNotImported)}</p><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` +
    `<p>${esc(t.mspUnsaved)}</p></div>`
  );
}

/** Export menu: the plan as a Microsoft Project XML file. */
export function exportMSPDI(c: IoCtx): void {
  const { xml, leftOut } = buildMSPDI(c.P, c.idx);
  download(c, new Blob([xml], { type: 'application/xml' }), fileBaseName(c) + '.xml');
  toast(c, leftOut.length ? c.t.mspExportedLeftOut(leftOut.length) : c.t.mspExported);
}
