/**
 * The plan as held in memory (dates are day numbers) and as written to a file
 * (dates are ISO strings). Reading and writing files: format.ts.
 */
import type { DayNumber } from './dates';

/**
 * Members of a file object that this version does not know (format 4 on): kept as read
 * (JSON values, never interpreted) and written back after the known members, sorted by
 * name. Absent when there are none. Names starting with `x-` are extensions.
 */
export type Extra = Record<string, unknown>;

export type TaskKind = 'task' | 'group' | 'milestone';

export interface Task {
  /** Unique within the project. */
  id: string;
  name: string;
  kind: TaskKind;
  /** Id of the parent group or task, null at the top level. A milestone has no children. */
  parent: string | null;
  owner: string;
  /**
   * First day, included. start and end are both null or both set. A group's dates and
   * progress are computed from its children (null when it has none).
   */
  start: DayNumber | null;
  /** Last day, included (end >= start). A milestone has end === start. */
  end: DayNumber | null;
  /** Integer 0-100. */
  progress: number;
  /**
   * Effort (story points or person-days, settings.effort), >= 0, decimals allowed; null:
   * not estimated. A summary's effort is the sum of its leaves (written null).
   */
  effort: number | null;
  /** Custom field values by field id (Project.fields); an absent key is an empty value. */
  custom: Record<string, string | number>;
  /** '#rrggbb', or null to inherit (group colour, then palette). */
  color: string | null;
  notes: string;
  collapsed: boolean;
  pinned: boolean;
  extra?: Extra;
}

/** Finish-to-start link: `to` starts after `from` ends. The graph has no cycle. */
export interface Dependency {
  id: string;
  from: string;
  to: string;
  extra?: Extra;
}

export type MarkerStyle = 'solid' | 'dashed' | 'dotted';

/** A dated line on the timeline, or a band when `end` is set. */
export interface Marker {
  id: string;
  label: string;
  date: DayNumber;
  /** Last day of a band, included, or null for a single line. */
  end: DayNumber | null;
  color: string;
  style: MarkerStyle;
  extra?: Extra;
}

export interface ProjectSettings {
  /** Durations count Monday to Friday only. */
  workingDays: boolean;
  /** Moving a task pushes its successors. */
  autoPush: boolean;
  showToday: boolean;
  /** Task progress is followed (shown, edited, exported). Off: the values stay in the file. */
  progress: boolean;
  /** The unit of Task.effort: not followed, story points, or person-days. */
  effort: EffortUnit;
  extra?: Extra;
}

export type EffortUnit = 'none' | 'points' | 'days';
export const EFFORT_UNITS: readonly EffortUnit[] = ['none', 'points', 'days'];

export type FieldType = 'text' | 'number' | 'list';
export const FIELD_TYPES: readonly FieldType[] = ['text', 'number', 'list'];

/** A custom column: its values are in Task.custom under its id. */
export interface CustomField {
  id: string;
  name: string;
  type: FieldType;
  /** The choices of a 'list' field (empty for the other types). */
  options: string[];
  extra?: Extra;
}

export type IterationLevel = 'pi' | 'sprint';
export const ITERATION_LEVELS: readonly IterationLevel[] = ['pi', 'sprint'];

/** A planning increment or a sprint: a named period, first and last day included. */
export interface Iteration {
  id: string;
  name: string;
  start: DayNumber;
  end: DayNumber;
  level: IterationLevel;
  extra?: Extra;
}

/**
 * One grid column in the saved view: a built-in key ('wbs', 'name', 'owner', 'start',
 * 'end', 'dur'…) or 'field:<id>' for a custom field.
 */
export interface ColumnView {
  key: string;
  hidden?: boolean;
  /** Width in pixels, when it was set. */
  width?: number;
  extra?: Extra;
}

/** View state saved with the plan (not an edit: no undo step, no unsaved change). */
export interface ProjectView {
  /** Grid columns in display order; columns that are not listed follow, in default order. */
  columns: ColumnView[];
  /** Values kept by column key (an empty plan of filters: {}). */
  filters: Record<string, (string | number)[]>;
  extra?: Extra;
}

export interface Project {
  /** Format version the project was loaded as (always the current one in memory). */
  version: number;
  /**
   * The minor revision of the file it was read from (format 4 on; absent: 0). Above this
   * build's own (FORMAT_MINOR), the plan may hold members this build does not know.
   */
  minor?: number;
  /** The `generator` member of the file it was read from (informational, never interpreted). */
  generator?: Extra;
  name: string;
  start: DayNumber;
  description: string;
  settings: ProjectSettings;
  /** In display order; the hierarchy comes from Task.parent. */
  tasks: Task[];
  deps: Dependency[];
  markers: Marker[];
  /** Custom fields, in display order. */
  fields: CustomField[];
  /** Planning increments and sprints. */
  iterations: Iteration[];
  /** Saved view state other than folding and pinning (which are on the tasks). */
  view: ProjectView;
  extra?: Extra;
}

/**
 * A `.gantt.json` file, version 1, as the app wrote it before format 2 (dates as
 * YYYY-MM-DD). Still read (migrated to version 2), no longer written.
 */
export interface ProjectFileV1 {
  format: 'gantt-planner';
  version: 1;
  name: string;
  start: string;
  description: string;
  settings: Pick<ProjectSettings, 'workingDays' | 'autoPush' | 'showToday'>;
  tasks: (Omit<Task, 'start' | 'end' | 'effort' | 'custom'> & { start: string | null; end: string | null })[];
  dependencies: Dependency[];
  markers: (Omit<Marker, 'date' | 'end'> & { date: string; end: string | null })[];
}

/**
 * A `.gantt.json` file, version 2, as format.ts writes it. Summaries are written with
 * null dates and progress 0 (derived); folding and pinning are in `view`.
 * The full rules, with the optional fields and their defaults: schema/gantt-planner-2.schema.json.
 */
export interface ProjectFileV2 {
  format: 'gantt-planner';
  version: 2;
  name: string;
  start: string;
  description: string;
  settings: Pick<ProjectSettings, 'workingDays' | 'autoPush' | 'showToday'>;
  tasks: (Omit<Task, 'start' | 'end' | 'collapsed' | 'pinned' | 'effort' | 'custom'> & {
    start: string | null;
    end: string | null;
  })[];
  dependencies: Dependency[];
  markers: (Omit<Marker, 'date' | 'end'> & { date: string; end: string | null })[];
  view: { collapsed: string[]; pinned: string[] };
}

/**
 * A `.gantt.json` file, version 3, as release 1.1 wrote it: version 2 plus the progress
 * and effort settings, task effort and custom values, custom fields, iterations, and the
 * grid columns and filters in `view`. Format 4 (current) is described in docs/FORMAT.md.
 */
export interface ProjectFileV3 {
  format: 'gantt-planner';
  version: 3;
  name: string;
  start: string;
  description: string;
  settings: ProjectSettings;
  fields: CustomField[];
  iterations: (Omit<Iteration, 'start' | 'end'> & { start: string; end: string })[];
  tasks: (Omit<Task, 'start' | 'end' | 'collapsed' | 'pinned'> & {
    start: string | null;
    end: string | null;
  })[];
  dependencies: Dependency[];
  markers: (Omit<Marker, 'date' | 'end'> & { date: string; end: string | null })[];
  view: { collapsed: string[]; pinned: string[] } & ProjectView;
}
