/**
 * The plan as held in memory (dates are day numbers) and as written to a file
 * (dates are ISO strings). These types describe what src/legacy produces today
 * (blankProject, mkTask, deserialize, serialize); the legacy code does not use
 * them yet, new code should.
 */
import type { DayNumber } from './dates';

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
  /** '#rrggbb', or null to inherit (group colour, then palette). */
  color: string | null;
  notes: string;
  collapsed: boolean;
  pinned: boolean;
}

/** Finish-to-start link: `to` starts after `from` ends. The graph has no cycle. */
export interface Dependency {
  id: string;
  from: string;
  to: string;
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
}

export interface ProjectSettings {
  /** Durations count Monday to Friday only. */
  workingDays: boolean;
  /** Moving a task pushes its successors. */
  autoPush: boolean;
  showToday: boolean;
}

export interface Project {
  /** Format version the project was loaded as (always the current one in memory). */
  version: number;
  name: string;
  start: DayNumber;
  description: string;
  settings: ProjectSettings;
  /** In display order; the hierarchy comes from Task.parent. */
  tasks: Task[];
  deps: Dependency[];
  markers: Marker[];
}

/**
 * A `.gantt.json` file, version 1, as serialize() writes it (dates as YYYY-MM-DD).
 * deserialize() also accepts files without `format`, and fills in missing optional fields.
 */
export interface ProjectFileV1 {
  format: 'gantt-planner';
  version: 1;
  name: string;
  start: string;
  description: string;
  settings: ProjectSettings;
  tasks: (Omit<Task, 'start' | 'end'> & { start: string | null; end: string | null })[];
  dependencies: Dependency[];
  markers: (Omit<Marker, 'date' | 'end'> & { date: string; end: string | null })[];
}
