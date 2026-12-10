/**
 * Problems reported by core (invalid input, refused edits, invalid files) are a code
 * plus parameters. Core has no language: the text is produced at the edge, from the UI
 * language's table (src/i18n, `message(t, problem)`).
 */

export type Params = Record<string, string | number>;

export const MESSAGE_CODES = [
  // edits (commands.ts)
  'invalidProgress',
  'invalidDate',
  'invalidDuration',
  'invalidEffort',
  'invalidNumber',
  'linkOnSummary',
  'linkWithoutDates',
  'linkExists',
  'linkCycle',
  // files (format.ts)
  'notJson',
  'notProject',
  'wrongFormat',
  'noVersion',
  'newerVersion',
  'badVersion',
  'noTasks',
  'invalidElement',
  'missingId',
  'duplicateId',
  'missingName',
  'unknownKind',
  'missingDate',
  'invalidDateValue',
  'datesTogether',
  'endBeforeStart',
  'invalidProgressValue',
  'invalidField',
  'missingParent',
  'milestoneParent',
  'circularHierarchy',
  'invalidDependencies',
  'invalidDependency',
  'dependencyCycle',
  'invalidMarkers',
  'invalidRange',
  'invalidView',
  'invalidFields',
  'invalidIterations',
  'unknownFeatures',
] as const;

export type MessageCode = (typeof MESSAGE_CODES)[number];

export interface Problem {
  code: MessageCode;
  params?: Params;
}

/**
 * Where in a file, as a `where` parameter: "task:3", "marker:1", "dependency:2", "field:1",
 * "iteration:2" (1-based), "projectStart", "project".
 */
export const where = {
  task: (i: number) => `task:${i + 1}`,
  field: (i: number) => `field:${i + 1}`,
  iteration: (i: number) => `iteration:${i + 1}`,
  marker: (i: number) => `marker:${i + 1}`,
  dependency: (i: number) => `dependency:${i + 1}`,
  projectStart: 'projectStart',
  project: 'project',
};
