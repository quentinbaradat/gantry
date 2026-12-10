/** English UI text of the viewer (and core's messages). Same keys as fr.ts (checked by the `ViewStrings` type). */
import { iso } from '../core/dates';
import type { MessageCode, Params } from '../core/messages';
import type { ViewStrings } from './index';

const pl = (n: number, s = 's') => (n === 1 ? '' : s);

const where = (w: unknown): string => {
  const [kind, n] = String(w).split(':');
  if (kind === 'task') return `task ${n}`;
  if (kind === 'marker') return `marker ${n}`;
  if (kind === 'dependency') return `dependency ${n}`;
  if (kind === 'field') return `custom field ${n}`;
  if (kind === 'iteration') return `iteration ${n}`;
  if (kind === 'projectStart') return 'project start';
  if (kind === 'project') return 'project';
  return String(w);
};

const messages: Record<MessageCode, (p: Params) => string> = {
  invalidProgress: () => 'Invalid progress.',
  invalidDate: () => 'Invalid date. Expected format: YYYY-MM-DD.',
  invalidDuration: () => 'Invalid duration.',
  linkOnSummary: () => 'Links connect tasks or milestones, not groups.',
  linkWithoutDates: () => 'This task has no dates yet.',
  linkExists: () => 'This link already exists.',
  linkCycle: () => 'This link would create a dependency loop.',
  notJson: () => 'This file is not valid JSON.',
  notProject: () => 'This file does not contain a Gantt project.',
  wrongFormat: (p) => `This file is not a Gantt project (format "${p.format}").`,
  noVersion: () => 'The "version" field is missing: this file is not a Gantt project.',
  newerVersion: (p) =>
    `This file uses version ${p.version} of the format, newer than the supported one (${p.supported}).`,
  badVersion: (p) => `Invalid format version: ${p.version}.`,
  noTasks: () => 'The "tasks" list is missing.',
  invalidElement: (p) => `Invalid item: ${where(p.where)}.`,
  missingId: (p) => `Missing id: ${where(p.where)}.`,
  duplicateId: (p) => `Duplicate id "${p.id}".`,
  missingName: (p) => `Missing name: ${where(p.where)}.`,
  unknownKind: (p) => `Unknown type "${p.kind}": ${where(p.where)}.`,
  missingDate: (p) => `Missing date: ${where(p.where)}.`,
  invalidDateValue: (p) => `Invalid date "${p.value}": ${where(p.where)}.`,
  datesTogether: (p) => `Start and end must be given together: ${where(p.where)}.`,
  endBeforeStart: (p) => `The end is before the start: ${where(p.where)}.`,
  invalidProgressValue: (p) => `Invalid progress: ${where(p.where)}.`,
  invalidField: (p) => `Invalid value for "${p.field}": ${where(p.where)}.`,
  missingParent: (p) => `Parent not found for task "${p.name}".`,
  milestoneParent: (p) => `A milestone cannot have subtasks ("${p.name}").`,
  circularHierarchy: (p) => `Circular hierarchy around "${p.name}".`,
  invalidDependencies: () => 'The "dependencies" list is invalid.',
  invalidDependency: (p) => `Dependency ${p.n} is invalid: task not found.`,
  dependencyCycle: () => 'The file contains a dependency loop.',
  invalidMarkers: () => 'The "markers" list is invalid.',
  invalidRange: (p) => `Invalid range: ${where(p.where)}.`,
  invalidView: () => 'The "view" block is invalid.',
  invalidFields: () => 'The "fields" list is invalid.',
  invalidIterations: () => 'The "iterations" list is invalid.',
};

export const en: ViewStrings = {
  lang: 'en',
  messages,

  date: (n) => iso(n) ?? '',
  months: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  dayInitials: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  week: (n) => `W${n}`,
  quarter: (n) => `Q${n}`,
  dayMonth: (d, m) => `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  days: (n) => `${n} d`,
  daysLong: (n, working) => `${n} ${working ? 'working day' : 'day'}${pl(n ?? 0)}`,
  percent: (n) => `${n}%`,
  untitled: 'Untitled',
  marker: 'Marker',
  today: 'Today',
  fileBase: 'project',
  windowTitle: (name) => `${name} — Gantry`,

  kindTask: 'Task',
  kindGroup: 'Group',
  kindMilestone: 'Milestone',
  kindSummaryLong: 'Summary task',

  colWbs: 'No.',
  colName: 'Task',
  colOwner: 'Owner',
  colStart: 'Start',
  colEnd: 'End',
  colDur: 'Duration',
  colResize: 'Drag to resize, double-click to fit',
  fieldName: 'Name',
  fieldOwner: 'Owner',
  fieldDate: 'Date',
  fieldStart: 'Start',
  fieldEnd: 'End',
  fieldDuration: 'Duration',
  fieldDurationUnit: (working) => (working ? 'Duration (working days)' : 'Duration (days)'),
  fieldProgress: 'Progress',
  fieldNotes: 'Notes',
  fieldPreds: 'Predecessors (finish → start)',

  searchPlaceholder: 'Name or owner…',
  searchLabel: 'Filter',
  bTheme: 'Light / dark mode',
  bDetails: 'Task details (Enter)',
  bCollapse: 'Collapse all',
  bExpand: 'Expand all',
  zoom: 'Zoom',
  zoomDay: 'Day',
  zoomWeek: 'Week',
  zoomMonth: 'Month',
  zoomQuarter: 'Quarter',
  bFit: 'Fit',
  bFitTitle: 'Fit the project to the screen',
  bToday: 'Today',
  bTodayTitle: 'Go to today',
  bPng: 'PNG image of the plan',
  split: 'Resize',
  close: 'Close',
  emptyViewer: '<strong>This plan is empty</strong>No tasks to show.',
  hintViewer: 'Drag: scroll  ·  Ctrl+wheel: zoom  ·  Double-click a bar: details  ·  P: pin the row',
  toggleRow: 'Collapse / expand',
  pinRow: 'Pin the row',
  unpinRow: 'Unpin the row',
  stItems: (n) => `<b>${n}</b> item${pl(n)}`,
  stShown: (n) => ` · <b>${n}</b> shown`,
  stSelected: (n) => ` · <b>${n}</b> selected`,
  stPinHidden: (n) => ` · <b>${n}</b> pinned row${pl(n)} hidden (window too small)`,
  range: (a, b, weeks) => `${a} to ${b} · ${weeks} week${pl(weeks)}`,

  details: 'Details',
  selectTaskHint: 'Select a task to see its details.',
  selection: 'Selection',
  multiViewer: (n) => `${n} items selected.`,
  pngDone: 'PNG image exported',
  pngFailed: 'Could not create the image.',
  tooManyPins: (n) => `At most ${n} pinned rows at this window size.`,
  tipDate: 'Date',
  regionLabel: (name) => `Plan: ${name}`,
  chartLabel:
    'Gantt chart (up and down: select a task, left and right: fold or unfold, Enter: details, P: pin, Escape: clear)',
  gridLabel: 'Tasks',
  bFullscreen: 'Full screen',
  bExitFullscreen: 'Exit full screen (Esc)',
  bJson: 'Download the plan (JSON)',
};
