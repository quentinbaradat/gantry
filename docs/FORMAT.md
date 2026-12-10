# The Gantry plan file format, version 4

This document specifies version 4 of the `gantt-planner` file format: the `.gantt.json` files that Gantry 1.2 and later write. Version 4.0 is its first revision. It is normative: a program that reads or writes these files, Gantry or another, follows it. The JSON Schema of the format, [`schema/gantt-planner-4.schema.json`](../schema/gantt-planner-4.schema.json), checks the structure of a file; the rules it cannot express are in [Rules a schema cannot express](#rules-a-schema-cannot-express).

The key words MUST, MUST NOT, SHOULD and MAY are used in the sense of RFC 2119, and only where a program could reasonably do otherwise. A _reader_ is a program that opens a file; a _writer_ one that saves it. Where this document says what Gantry does, it describes its reader (`src/core/format.ts`) as it is.

## Contents

- [The file](#the-file)
- [Identification](#identification)
- [The project](#the-project): [settings](#settings), [fields](#fields), [iterations](#iterations), [tasks](#tasks), [dependencies](#dependencies), [markers](#markers), [view](#view)
- [Rules a schema cannot express](#rules-a-schema-cannot-express)
- [Derived values](#derived-values)
- [Canonical form](#canonical-form)
- [Versioning and compatibility](#versioning-and-compatibility)
- [Unknown members and extensions](#unknown-members-and-extensions)
- [Reserved names](#reserved-names)
- [History](#history)
- [Example](#example)

## The file

- A plan is one JSON text (RFC 8259) whose value is an object. The file name ends in `.gantt.json`. It is encoded in UTF-8; a writer writes no byte order mark, and Gantry's readers ignore one.
- Member names within an object SHOULD be unique. Gantry keeps the last of repeated names, as JavaScript's `JSON.parse` does.
- **Dates** are calendar days written `YYYY-MM-DD` (four-digit year, no time, no time zone), from `0100-01-01` to `9999-12-31`; a date that does not exist (`2027-02-30`) is invalid. Every range in the format includes both ends: a task from `2027-01-04` to `2027-01-04` lasts one day.
- **Colours** are `#rrggbb` (six hexadecimal digits, either case).
- **Ids** are non-empty strings, compared exactly. Gantry makes ids like `t12`, `d3`, `mk2`, but a reader MUST NOT expect a pattern.

## Identification

These members say what the file is and whether a reader can open it. A reader checks `version` first, then `format`, then `requires`.

| Member      | Type                    | Default    | Meaning                                                                                                                                                                      |
| ----------- | ----------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$schema`   | string                  | absent     | The URL of the JSON Schema of the format. A writer SHOULD write it, as the first member. Readers MUST NOT fetch it and MUST NOT refuse a file because of its value.          |
| `format`    | `"gantt-planner"`       | (required) | The format's name.                                                                                                                                                           |
| `version`   | integer                 | (required) | The major version: `4`. See [Versioning](#versioning-and-compatibility).                                                                                                     |
| `minor`     | integer ≥ 0             | `0`        | The minor revision of version 4 the file was written with.                                                                                                                   |
| `requires`  | array of unique strings | `[]`       | The additions a reader must know to open the file. Format 4.0 defines none.                                                                                                  |
| `generator` | object                  | absent     | The program that wrote the file: `name` and `version`, both strings, and possibly other members. For information only; a reader MUST NOT change its behaviour because of it. |

Gantry writes `$schema` as `https://raw.githubusercontent.com/quentinbaradat/gantry/main/schema/gantt-planner-4.schema.json`. The schemas of formats 2 and 3 are in the same folder ([`schema/README.md`](../schema/README.md)).

The editor writes itself as the generator (`{"name": "Gantry", "version": "1.2.0"}`). A tool that only reformats a file (`gantt-validate --format`) keeps the generator the file had, or writes none. The format has no timestamp and no author on purpose: saving the same plan twice gives the same bytes, so that a file under version control changes only when the plan does, and a plan does not carry personal data that nobody typed into it.

## The project

The root object. Only `format`, `version` and `tasks` are required.

| Member         | Type   | Default            | Meaning                                                                                                                                                             |
| -------------- | ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`         | string | `""`               | The project's name. Empty: the plan has none, and a user interface shows a localised "Untitled" (the file stays the same in every language).                        |
| `start`        | date   | the day it is read | A reference day: where new tasks are placed, and the range shown when no task has dates. A writer SHOULD write it: an absent start makes reading depend on the day. |
| `description`  | string | `""`               | Free text.                                                                                                                                                          |
| `settings`     | object | all defaults       | See [settings](#settings).                                                                                                                                          |
| `fields`       | array  | `[]`               | Custom fields, in display order. See [fields](#fields).                                                                                                             |
| `iterations`   | array  | `[]`               | Planning increments and sprints. See [iterations](#iterations).                                                                                                     |
| `tasks`        | array  | (required)         | Tasks, groups and milestones, in display order. See [tasks](#tasks).                                                                                                |
| `dependencies` | array  | `[]`               | Finish-to-start links. See [dependencies](#dependencies).                                                                                                           |
| `markers`      | array  | `[]`               | Dated markers. See [markers](#markers).                                                                                                                             |
| `view`         | object | all defaults       | How the plan was last displayed. See [view](#view).                                                                                                                 |

An absent optional member and its default mean the same. `null` is not "absent": it is a value, and is valid only where this document allows it.

### settings

| Member        | Type                             | Default  | Meaning                                                                                                                                        |
| ------------- | -------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `workingDays` | boolean                          | `false`  | Durations count Monday to Friday only, and a task pushed by a dependency does not start on a Saturday or Sunday. There is no holiday calendar. |
| `autoPush`    | boolean                          | `true`   | When a task moves or grows, the tasks that depend on it move forward as needed, keeping their durations.                                       |
| `showToday`   | boolean                          | `true`   | The chart shows a line on today.                                                                                                               |
| `progress`    | boolean                          | `true`   | Task progress is followed. `false`: it is not shown, edited or exported; the values stay in the file.                                          |
| `effort`      | `"none"`, `"points"` or `"days"` | `"none"` | Whether task effort is followed, and its unit: story points or person-days. `"none"`: effort is not shown; the values stay in the file.        |

### fields

Each item is a custom field: a column whose values the user types per task.

| Member    | Type                             | Default    | Meaning                                                                                                                          |
| --------- | -------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | id                               | (required) | Unique among the fields. Task values and view keys (`field:<id>`) refer to it.                                                   |
| `name`    | string                           | (required) | The column's title. May be empty.                                                                                                |
| `type`    | `"text"`, `"number"` or `"list"` | (required) | The type of its values.                                                                                                          |
| `options` | array of strings                 | `[]`       | For a list: its values, in order. A value of a list field need not be one of them. Ignored for the other types, and not written. |

### iterations

Each item is a named period: a planning increment (`pi`) or a sprint.

| Member  | Type                 | Default    | Meaning                                                 |
| ------- | -------------------- | ---------- | ------------------------------------------------------- |
| `id`    | id                   | (required) | Unique among the iterations.                            |
| `name`  | string               | `""`       | Shown in the timeline and in the PI and Sprint columns. |
| `level` | `"pi"` or `"sprint"` | `"sprint"` | Its level.                                              |
| `start` | date                 | (required) | First day.                                              |
| `end`   | date                 | (required) | Last day, included; not before `start`.                 |

Two iterations of the same level SHOULD NOT share a day (Gantry's editor does not let them). A reader accepts them: where they overlap, the one that starts first (then ends first) holds the day. Sprints may leave gaps, and need not lie within an increment.

### tasks

Each item is a task, a group or a milestone. Their order is the display order: a task's children appear under it in the order of the array, wherever they are in it.

| Member     | Type                                 | Default    | Meaning                                                                                                                                      |
| ---------- | ------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`       | id                                   | (required) | Unique among the tasks.                                                                                                                      |
| `name`     | string                               | (required) | May be empty.                                                                                                                                |
| `kind`     | `"task"`, `"group"` or `"milestone"` | `"task"`   | A group only gathers tasks; a milestone is a point in time.                                                                                  |
| `parent`   | id or `null`                         | `null`     | The id of the task it belongs to (a group or a task, not a milestone); `null` at the top level.                                              |
| `owner`    | string                               | `""`       | Who does it, as free text.                                                                                                                   |
| `start`    | date or `null`                       | `null`     | First day. `start` and `end` are both dates or both `null` (not scheduled yet).                                                              |
| `end`      | date or `null`                       | `null`     | Last day, included; not before `start`. A milestone's end is its start: a reader replaces a later one.                                       |
| `progress` | integer 0 to 100                     | `0`        | Percent done.                                                                                                                                |
| `effort`   | number ≥ 0, or `null`                | `null`     | The work it takes, in the unit of `settings.effort`; decimals allowed. `null`: not estimated.                                                |
| `color`    | colour or `null`                     | `null`     | Its colour. `null`: chosen by the reader (Gantry takes its group's colour, then a palette colour by top-level row).                          |
| `notes`    | string                               | `""`       | Free text.                                                                                                                                   |
| `custom`   | object                               | `{}`       | Custom field values, by field id: a finite number for a `number` field, a string for the others. An absent id, or `null`, is an empty value. |

A **summary** is a group, or a task that has children. Its dates, progress and effort are [derived](#derived-values): a writer writes `null`, `0` and `null` for them, and a reader ignores what the file says.

A value in `custom` for an id that is not a field is dropped by the reader.

### dependencies

Each item is a finish-to-start link: `to` should start after `from` ends.

| Member | Type | Default        | Meaning                                                                                                                   |
| ------ | ---- | -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`   | id   | made by reader | Unique among the dependencies. A reader gives a new id to a dependency without one, or whose id is empty or already used. |
| `from` | id   | (required)     | The predecessor: an existing task.                                                                                        |
| `to`   | id   | (required)     | The successor: an existing task.                                                                                          |

"After" means from the day after the predecessor's end, or the same day when either is a milestone; with `workingDays`, a task (not a milestone) from the next weekday. A successor that starts earlier is not an error: Gantry shows the link in red. The links have no cycle.

### markers

Each item is a day or a range of days, drawn across the chart.

| Member  | Type                                | Default        | Meaning                                                             |
| ------- | ----------------------------------- | -------------- | ------------------------------------------------------------------- |
| `id`    | id                                  | made by reader | As for dependencies: a missing, empty or repeated id is replaced.   |
| `label` | string                              | `""`           | Its text. Empty: the marker is drawn without one.                   |
| `date`  | date                                | (required)     | The day, or the first day of the range.                             |
| `end`   | date or `null`                      | `null`         | The last day of the range; not before `date`. `null`: a single day. |
| `color` | colour                              | `"#4F6BC8"`    | Its colour.                                                         |
| `style` | `"solid"`, `"dashed"` or `"dotted"` | `"solid"`      | Its line.                                                           |

### view

How the plan was last displayed: folding, pins, columns and filters. It is not part of the plan's content: in Gantry, a change of view is no undo step and does not make the plan unsaved. Readers apply it on a best-effort basis: an entry they cannot apply (an unknown id, a column they do not have) is skipped, and writers MAY rewrite the whole block from their own state. A malformed `view` (a member of the wrong type) makes the file invalid, as any other malformed member does.

| Member      | Type             | Default | Meaning                                                                                                                                                                               |
| ----------- | ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collapsed` | array of ids     | `[]`    | Tasks whose children are hidden. Unknown ids are ignored.                                                                                                                             |
| `pinned`    | array of ids     | `[]`    | Tasks pinned at the top of the list. Unknown ids are ignored.                                                                                                                         |
| `columns`   | array of objects | `[]`    | The grid's columns in display order: `{"key", "hidden"?, "width"?}`. Empty: the default layout.                                                                                       |
| `filters`   | object           | `{}`    | Values kept, by column key: `{"owner": ["Ana"], "field:team": ["Web"]}`. A task is shown when, in every listed column, its value is one of the listed ones (`""` keeps empty values). |

A column's `key` is a built-in column (`wbs`, `name`, `owner`, `start`, `end`, `dur`, `effort`, `pi`, `sprint`; a later reader may know more, written in lower camel case) or `field:<id>` for a custom field. `hidden` is a boolean (default `false`; the `name` column is never hidden), `width` a number of CSS pixels greater than 0 (default: the reader's). Columns not listed follow in the reader's default order; `pi` and `sprint` are hidden by default. A repeated key, and the column or filter of a field that does not exist, are dropped. Gantry writes `columns` only when they differ from its default layout, and then every column; it keeps entries with a key it does not know. Gantry's filters apply to `owner`, `pi`, `sprint` and custom fields; a value is matched as text, and filters on a column the plan does not have, or values no task has, are not applied.

## Rules a schema cannot express

A reader MUST refuse a file that breaks one of these rules, with a message that says which. Gantry's messages name the task or the item concerned.

1. `version` is a number. If it is greater than the reader's own major version, the file is refused as _newer_ (the message names both versions); if it is not an integer of at least 1, as invalid. Older versions are migrated (see [History](#history)).
2. Every name in `requires` is one the reader knows. Gantry's message: "This plan uses features this version does not know: _names_. Update Gantry."
3. Task, field and iteration ids are present, non-empty and unique within their array. Dependency and marker ids are not checked this way: a reader replaces a missing, empty or repeated one. An id that is present but not a string is refused.
4. A task's `parent` is the id of a task of the file, and not of a milestone. Following parents never comes back to the same task.
5. A dependency's `from` and `to` are ids of tasks of the file. Following dependencies never comes back to the same task.
6. A task's `start` and `end` are both dates or both `null`, and `end` is not before `start`. An iteration's and a marker's `end` is not before its start (`start`, `date`).
7. A custom value has the type of its field: a finite number for `number`, a string for `text` and `list`.
8. Numbers are finite: `progress` an integer from 0 to 100, `effort` and `width` not negative (`width` greater than 0), `minor` an integer of at least 0.

A reader MAY accept what a writer MUST NOT write. Gantry, for instance, accepts a file whose summaries have dates, and ignores them.

## Derived values

These are computed from the plan, never read from the file.

- **A summary's dates** (a group, or a task with children) run from the earliest start to the latest end of its children that have dates; none if no child has any. Its children's own dates come first, recursively.
- **A summary's progress** is its children's progress weighted by their length in calendar days (milestones and undated children left out), rounded to an integer; 0 when nothing is weighed.
- **A summary's effort** is the sum of the effort of the leaf tasks under it, at any depth (milestones left out); none when no leaf is estimated. Sums are rounded to three decimals.
- **A duration** is the number of days from start to end, both included, or of weekdays with `workingDays`; a milestone's is 0.
- **The iteration a task counts in**, at each level, is the one that holds its end date. A summary, and a task without dates, counts in none. An iteration's effort is the sum of the effort of the tasks that count in it.
- **The increment a sprint belongs to** is the one that holds the sprint's first day.

## Canonical form

A writer SHOULD write the canonical form, which Gantry writes and which `gantt-validate --check` verifies. It makes a file's text depend only on the plan, so that an edit changes few lines of a file under version control:

- Two spaces of indentation, LF line ends, a final newline, no byte order mark.
- The root's members in the order of the tables above: `$schema`, `format`, `version`, `minor`, `requires` (only when not empty), `generator` (when known), `name`, `start`, `description`, `settings`, `fields`, `iterations`, `tasks`, `dependencies`, `markers`, `view`. All of them but `requires` and `generator` are always written, `minor` included.
- `settings` on one line. Each field, iteration, task, dependency and marker on its own line, in the order of its array, with every member in the order of its table (`options` only for a list). `[]` for an empty array.
- `view` with one member per line: `collapsed` and `pinned` in the order of the tasks, `columns` on one line, `filters` on one line with its keys sorted.
- A task's `custom` lists the values that are set, in the order of the fields. A summary is written with `start`, `end` and `effort` `null` and `progress` 0.
- Inside a line, `"name": value` pairs separated by `, `; strings as JSON writes them with the fewest escapes (non-ASCII characters as they are); numbers in their shortest form.
- In every object, members this version does not know come after the known ones, sorted by name (by UTF-16 code unit). Their values are written on one line, the members of their objects sorted by name too.

## Versioning and compatibility

Format 4 is meant to be the last major version. Changes come in three tiers:

1. **`version`**, the major version, changes only for a change that older readers must not open at all. A reader refuses a file whose version is greater than its own, and reads every earlier one.
2. **`minor`**: additions that a reader which does not know them may ignore, because their absence means what the earlier revision meant. A reader MUST NOT refuse a file because of its minor. When a file's minor is greater than the reader's own, the reader opens it and SHOULD tell the user, without blocking or taking the keyboard focus, that the file comes from a newer version whose additions are kept but not shown. Gantry shows this notice in the editor and the viewer, in the user's language, as a status message they can dismiss.
3. **`requires`**: additions that a reader must understand to show the plan correctly; a new value for a known member (a new task kind, a new style) is always one. Each has a name. A writer lists in `requires` the names of those the plan uses; a reader refuses a file that lists a name it does not know, naming it.

A writer writes the smallest minor that covers what the file uses, never less than the minor of the file it read when it keeps members of that file it does not know (members whose name starts with `x-` do not count). Gantry 1.2 knows format 4.0: it writes `"minor": 0`, unless it keeps unknown members of a later revision.

**The promise.** Every revision of version 4 adds; none removes, renames or changes the meaning of a member. Every addition has a default that gives the earlier meaning. An addition that an older reader could not ignore safely is listed in `requires`. So a reader of version 4 opens every later file of version 4 that does not require something new, shows what it knows, and writes back what it does not.

For sites that publish plans with Gantry's viewer: format 4 is the last change for which the viewer must be updated before the editor. Plans saved by Gantry 1.2 are refused by the 1.0 and 1.1 viewers. Later 4.x plans open in the 1.2 viewer, with the notice, unless they require an addition it does not know; it then names that addition.

## Unknown members and extensions

A member that the reader does not know, at any level among the objects of this document (the root, `settings`, a field, an iteration, a task, a dependency, a marker, `view`, an item of `view.columns`), MUST be kept and written back unchanged: its value is opaque JSON, kept whole whatever its depth. It survives edits of its object, undo and redo, duplication (the copy has it too) and autosave. Deleting its object deletes it. Gantry's editor and `gantt-validate --format` keep such members, and `gantt-validate` warns about them, naming each by its path (`tasks[3].owenr`, counted from 0); `--strict` refuses them.

The names inside `custom` and `filters` are data, not members: an id that is not a field is dropped from `custom`, and a key of `filters` must be a column key. Unknown values in known members keep their rules: an unknown `kind` or `style` is refused, a column or filter the reader does not have is skipped (best effort, see [view](#view)).

**Extensions.** A member whose name starts with `x-` is an extension, for other programs: `"x-jira": {"key": "WEB-12"}` on a task. Readers keep extensions and never interpret them; they never cause the newer-revision notice, never raise the minor a writer writes, and `gantt-validate` does not warn about them. A future revision of the format will never define a member whose name starts with `x-`.

## Reserved names

This section is not normative. It lists additions that are expected, so that extensions do not take their names, and shows how the format can grow without a new major version. Each would arrive as a minor revision with a `requires` entry.

| Name                                      | Where      | Expected meaning                                          |
| ----------------------------------------- | ---------- | --------------------------------------------------------- |
| `resources`, `assignments`                | root; task | People or equipment, and the share of each on a task.     |
| `calendar`                                | root       | Working days and holidays beyond Monday to Friday.        |
| `type` (`FS`, `SS`, `FF`, `SF`) and `lag` | dependency | Other kinds of link, and a delay in days.                 |
| `iteration`                               | task       | The sprint a task is planned in, instead of its end date. |
| `capacity`                                | iteration  | The effort a team can take on in it.                      |

Every later addition must stay valid after an older editor, which keeps it without understanding it, has edited, duplicated or deleted the objects around it. In particular, an id stored in a new member may name an object that no longer exists (a task deleted by an older editor): readers MUST tolerate such dangling ids.

## History

A reader reads every earlier version by migrating it, one version at a time, then checks the result as a version 4 file. Gantry reads all of them; it always writes version 4.

- **Format 1** was written by the original single-file app. It had no schema. Folding and pinning were flags on each task; the dates and progress of summaries were stored. Reading it is lenient, as the original app was: `kind` defaults to `task`, `parent` to `null`, `owner` and `notes` are converted to text, `progress` is rounded and clamped to 0 to 100, an invalid task colour becomes `null`, an invalid marker colour the first palette colour and an invalid style `solid`; `settings` flags are converted to booleans.
- **Format 2** (Gantry 1.0) moved folding and pinning to a `view` block of id lists, and writes the dates and progress of summaries as `null` and 0, since they are derived. Schema: [`gantt-planner-2.schema.json`](../schema/gantt-planner-2.schema.json).
- **Format 3** (Gantry 1.1) added `settings.progress` and `settings.effort`, a task's `effort` and `custom` values, `fields`, `iterations`, and the `columns` and `filters` of the view. Every addition was optional. Schema: [`gantt-planner-3.schema.json`](../schema/gantt-planner-3.schema.json).
- **Format 4** (Gantry 1.2) added `$schema`, `minor`, `requires` and `generator`, keeps unknown members, defines `x-` extensions, and made the defaults of the project name and of a marker label empty.

Members of formats 1 to 3 that those formats did not define were never kept, so the migration to format 4 drops them, and keeps `x-` members. A stray `minor`, `requires` or `calendar` in an older file therefore never takes a meaning. In formats 1 to 3, an absent project name meant `"Sans titre"` and an absent marker label `"Repère"` (the original app's French texts); the migration writes these values, so that an older plan opens as before.

## Example

A complete file, as Gantry 1.2 writes it:

<!-- prettier-ignore -->
```json
{
  "$schema": "https://raw.githubusercontent.com/quentinbaradat/gantry/main/schema/gantt-planner-4.schema.json",
  "format": "gantt-planner",
  "version": 4,
  "minor": 0,
  "generator": {"name": "Gantry", "version": "1.2.0"},
  "name": "Website relaunch",
  "start": "2027-01-04",
  "description": "Two sprints and a launch.",
  "settings": {"workingDays": true, "autoPush": true, "showToday": true, "progress": true, "effort": "points"},
  "fields": [
    {"id": "team", "name": "Team", "type": "list", "options": ["Web", "API"]},
    {"id": "ticket", "name": "Ticket", "type": "text"}
  ],
  "iterations": [
    {"id": "s1", "name": "Sprint 1", "level": "sprint", "start": "2027-01-04", "end": "2027-01-15"},
    {"id": "s2", "name": "Sprint 2", "level": "sprint", "start": "2027-01-18", "end": "2027-01-29"}
  ],
  "tasks": [
    {"id": "g1", "name": "Build", "kind": "group", "parent": null, "owner": "", "start": null, "end": null, "progress": 0, "effort": null, "color": "#3E93B8", "notes": "", "custom": {}},
    {"id": "t1", "name": "Sign-in API", "kind": "task", "parent": "g1", "owner": "Ana", "start": "2027-01-04", "end": "2027-01-13", "progress": 60, "effort": 5, "color": null, "notes": "", "custom": {"team": "API", "ticket": "WEB-12"}},
    {"id": "t2", "name": "Sign-in page", "kind": "task", "parent": "g1", "owner": "Ben", "start": "2027-01-14", "end": "2027-01-22", "progress": 0, "effort": 3, "color": null, "notes": "Uses the new API.", "custom": {"team": "Web"}},
    {"id": "m1", "name": "Launch", "kind": "milestone", "parent": null, "owner": "", "start": "2027-01-29", "end": "2027-01-29", "progress": 0, "effort": null, "color": null, "notes": "", "custom": {}}
  ],
  "dependencies": [
    {"id": "d1", "from": "t1", "to": "t2"},
    {"id": "d2", "from": "t2", "to": "m1"}
  ],
  "markers": [
    {"id": "k1", "label": "Code freeze", "date": "2027-01-27", "end": null, "color": "#4F6BC8", "style": "dashed"}
  ],
  "view": {
    "collapsed": [],
    "pinned": ["m1"],
    "columns": [],
    "filters": {}
  }
}
```

"Build" is a group: its dates (4 to 22 January), progress and effort (8 points) are derived. "Sign-in API" counts in Sprint 1 (it ends on the 13th), "Sign-in page" in Sprint 2. With `workingDays`, "Sign-in API" lasts 8 days.
