# Gantry changelog

All notable changes, from the user's point of view. Versions follow [Semantic Versioning](https://semver.org/); the version is in `package.json`.

## 1.2.0 (2026-12-11)

A stable file format: format 4, specified, and meant to be the last one that older versions refuse.

**Before you upgrade a shared plan**: files saved by 1.2 are in format 4. Versions 1.0 and 1.1 of the editor, the viewer and `gantt-validate` cannot open them (they say the file is newer). Plans published on a wiki or documentation site need the 1.2 viewer (`gantt-viewer.js`) first and, if you check plans in CI, the 1.2 `gantt-validate`. Files of formats 1 to 3 open in 1.2. This should be the last time the viewer must be updated before the editor: later versions add to format 4, and the 1.2 viewer opens their plans.

### Files

- **Plans are saved in format 4**, specified in [docs/FORMAT.md](docs/FORMAT.md): every member, its default and meaning, the rules the reader checks, the derived values, the canonical form, and how the format may change.
- **Later versions add, older ones keep.** A file states its `minor` revision of format 4; a plan saved by a later version opens, with a notice that what this version does not know is kept but not shown (editor and viewer, in French and English). Members a version does not know are kept, at every level, through edits, undo, duplication, autosave and save. A plan that needs something a version cannot show lists it in `requires`, and that version refuses the file, naming it: "This plan uses features this version does not know: … Update Gantry."
- **Extensions**: members whose names start with `x-` are for other tools; Gantry keeps them and never reads them.
- Files start with `$schema` (the address of the format's JSON Schema, for editors that complete and check JSON) and name the program that wrote them (`generator`, its name and version; no date or author, so that saving the same plan gives the same file).
- **A plan without a name is no longer called "Sans titre" in the file**: the name is empty, and shown as "Untitled" or "Sans titre" in the UI language (title, exports, file names). The same goes for a marker without a label, which is drawn without one. Plans of earlier formats keep the name and labels they had.
- Members that formats 1 to 3 did not define are dropped when such a file is opened, except `x-` ones.
- The JSON Schemas of formats 2, 3 and 4 are published in `schema/`; `gantt.schema.json` in a release is format 4's.
- The autosave moved to a new key, so that versions 1.0 and 1.1, opened in the same browser, find their own autosave as they left it.

### Microsoft Project (XML)

- **Export to Microsoft Project XML** (MSPDI), from the Export menu: `<plan name>.xml`, for Microsoft Project, ProjectLibre, GanttProject and the other tools that read it. It carries the rows and their hierarchy, dates and durations, milestones, progress, notes, dependencies, owners (as resources and assignments), effort (person-days as work, story points as a custom field) and custom columns (Project's 30 Text and 20 Number fields; the export says when columns are left out). Each dated task gets "Start no earlier than" its start, so that a tool that schedules keeps the dates. Markers, iterations, colours and the view are not exported.
- **Import of Microsoft Project XML files**: Open, the file picker and a drop accept `.xml` files, recognised by their content. The file becomes a new plan, not saved yet (Save writes a `.gantt.json`; the XML file is never changed), and a report lists what was imported and what was not, and why. Tasks, hierarchy, days, milestones, percent complete, notes (rich text as plain text), assigned resources as owners, work as effort in person-days, Text and Number custom fields, and the working week come across. A link is kept only when it is finish-to-start and the dates already satisfy it, so importing never moves a task; other link types, leads, holidays, constraints, costs and baselines are not imported. Another XML file, or one that declares a DOCTYPE, is refused with a message.
- The user guide has a section on what is and is not carried each way.

### Embedding and the command line

- `GanttViewer.formatMinor` and `GanttViewer.formatFeatures`, next to `formatVersion`: the revision of format 4 the viewer knows, and the additions a plan may require of it.
- A plan that requires something the viewer does not know shows "the site's viewer needs to be updated", naming what is missing.
- `gantt-validate` warns about members the format does not define, with their path (`tasks[3].owenr`), without failing; `--strict` makes them errors. A plan of a later minor revision gets a note instead. `--format` keeps the file's `generator` and its unknown members.

### Fixes

- Duplicating a task no longer shares its custom values with the original: editing the copy's value changed the original's too (since 1.1.0).

## 1.1.0 (2026-12-10)

Agile planning: effort, custom columns, filters, and iterations (planning increments and sprints).

**Before you upgrade a shared plan**: files saved by 1.1 are in format 3. Version 1.0 of the editor, the viewer and `gantt-validate` cannot open them (they say the file is newer). Plans published on a wiki or documentation site need the 1.1 viewer (`gantt-viewer.js`) and, if you check plans in CI, the 1.1 `gantt-validate`. Files saved by 1.0 (format 2) and by the original app (format 1) open in 1.1.

### Files

- **Plans are saved in format 3.** It adds, for this release and the next ones: whether progress is followed, an effort per task (story points or person-days), custom fields, planning increments and sprints, and the grid's columns and filters. Every addition is optional: a format 2 plan reads as before.
- Files and autosaves of earlier versions (formats 1 and 2) open, and are saved in format 3 from then on. **Version 1.0 cannot open format 3 files**: it says the file is newer than it supports. The autosave moved to a new key, so that version 1.0, opened in the same browser, finds its own autosave as it left it.
- `gantt-validate` and `gantt.schema.json` follow format 3.

### Editor

- **No more demo plan on first start**: the editor opens an empty plan (no name yet, starting today). Under the empty chart: add a first task, open a file (or drop one), or load the example. "Load the example" is also in the help, and asks before replacing a plan that is not empty.
- **Progress can be turned off** for a project ("Follow task progress" in the project properties). Progress then shows nowhere: bars (one solid colour), the progress handle, the details panel, tooltips, the help, print, PNG, CSV and Excel (columns, figures, data bars; "late" needs progress, so a past task is "past"). The values stay in the file.
- **Columns**: the **Columns** button in the task name's header (or a right click on the header) shows or hides any column but the task name and reorders them (drag, or the up and down buttons, also by keyboard). The choice is saved with the plan, like the folding, and is not an undo step. CSV and Excel keep every column; print and PNG show the columns the list shows.
- **Effort**: a project may follow an effort per task, in story points or person-days (project properties, **Task effort**; not tracked by default). It has a column after the duration, edited in the list or the task panel; a group shows the sum of its tasks (Σ, read-only), a milestone has none. The status bar shows the total, and the totals of what is kept by the search and filters and of the selection. CSV and Excel have an effort column; the Excel summary has the total among its key figures and an effort per owner.
- **Custom columns**: text, number or a list of values, managed from **Add a column…** in the Columns popover or **Custom columns…** in the project properties (add, rename, type, the list's values, delete after a confirmation that counts the values). They are edits of the plan (undoable). Their cells are edited in the list (a list's with a choice) and in the task panel, groups included. CSV and Excel include them, numbers as numbers.
- **Filters**: a **Filters** button by the search box filters by owner and by custom column (values with their counts, and "(empty)"); one of the values within a column, every column across, with the search. A group stays, dimmed, when one of its tasks is kept; the status bar says "x of y". The filters in force show as chips (remove one, or clear all). They are saved with the plan, as the columns are, and are no undo step. Print and PNG show the filtered rows; CSV and Excel always export every task, as with the search.
- **Iterations**: an **Iterations** button opens a panel of planning increments (PIs) and sprints: name, first and last day, add, edit, delete, delete all (after a confirmation). A generator makes a cadence from a first day, a sprint length (2 weeks by default), sprints per PI (5) and a number of PIs (4), with names ("PI 1", "1.1", "1.2"…, or your own pattern), an optional IP sprint closing each PI, or sprints only; it shows the first names and the end date as you type, and replaces or follows the existing iterations after asking. Two iterations of the same level may not overlap; sprints may leave gaps. They are edits of the plan (undoable). "Shift the whole plan" moves them with the tasks and markers.
- **The timeline shows them** as a PI row and a sprint row under the dates (only the levels the plan has), at every zoom: names shorten or hide when the period is narrow, the tooltip gives the full name, the dates and the effort of the tasks that end in it. Their boundaries run down the chart, lighter than the markers; the current PI and sprint stand out. A click on a period zooms the chart to it. From the keyboard, the periods are a toolbar of buttons (one Tab stop; the arrows move, Enter zooms).
- **PI and Sprint columns**, computed (the iteration that holds a task's end date; none for a group), hidden until shown from the Columns popover; also among the filters (with "(none)"), in CSV and in Excel. When the plan follows effort, each period shows the effort of the tasks that end in it.
- Excel: the Planning sheet has a PI row and a sprint row (merged cells) above the dates; the summary has an Iterations table (dates, tasks, effort).
- Without progress, a group's summary bar is in its full colour, as its tasks are (it was in the light tint).

### Viewer and embed

- The viewer shows a plan's columns as saved (order, hidden columns, widths); `data-columns` still overrides which show, and a narrow viewer gives up columns among those shown.
- A plan saved with progress turned off shows no progress.
- The viewer shows the effort (column, sums, status bar totals) and the custom columns (grid, details; the tooltip has the short values), and has the same **Filters** control, unless `data-toolbar="false"`. A narrow viewer gives up the custom columns and the effort first.
- **`data-filter`** (`filter`) sets the filters a viewer starts with: `column=value|value;column=value`, the column being `owner`, a custom column's name or `field:<id>`. An entry naming no column is ignored with a console warning; the reader may change the filters. It is part of the view memory's key when set.
- The viewer shows the iteration rows and lines (also in PNG and print), zooms to a period on a click or from the keyboard, and has the PI and Sprint columns and filters. `data-columns` accepts `effort`, `pi` and `sprint`; `data-filter` accepts `pi=` and `sprint=` (iteration names).

### Development

- The browser suite runs its spec files in parallel with `PW_WORKERS` (default 1 locally, 2 in CI); the timing budgets (`@perf`) run alone after each browser's other tests and count with that browser. `npm run test:quick` (check, then Chrome without the budgets) is the inner loop.

## 1.0.0 (2026-12-10)

The first release built from sources, and the first under the name Gantry and the MIT licence. It follows the original single-file app, which had no name, version number or licence (it is in the git history, at the first commit). The files keep generic names (`gantt.html`, `gantt-viewer.js`, `gantt-viewer.html`, `gantt-validate.mjs`), and the file format keeps its id `gantt-planner`.

- The editor's help shows the version and the licence; the window title ends with "Gantry".
- Each shipped file starts with a one-line licence notice, since it is used away from the repository.

### Files

- **Plans are saved in format 2** (`.gantt.json`, described by `gantt.schema.json`).
- Files and autosaves from the original app (format 1) still open, and are saved in format 2 from then on.
- **The original app cannot open format 2 files.** Keep a copy of a file before saving it with this version if it must still open in the original.
- A file from a newer version is refused with a message that names its format, instead of opening wrongly.

### Editor

- **English** interface, besides French. It follows the browser's language, and the language list in the toolbar switches it. Exports (CSV, Excel) and new projects use the interface language.
- **Theme "auto"**:
  - the theme follows the system's light or dark setting until you choose one with the theme button;
  - printing always uses the light theme.
- **Working days**: with "Durations in working days" on, a task shifted by a dependency now keeps its number of working days. It used to be shifted by calendar days, so that 3 working days could become 5.
- **Indent limit**: the outline has at most 7 levels, now counting the tasks under the one indented. An indent beyond that is refused with a message. It used to be refused silently, and only the indented task was counted, so its subtasks could end up deeper.
- **Keyboard**:
  - Up and Down select rows, also from the chart with nothing selected;
  - Ctrl+Left and Ctrl+Right fold and unfold a group;
  - the export menu works with the arrow keys;
  - Escape closes the innermost panel, menu or dialog and returns the focus to what opened it;
  - the help lists Ctrl+A, Insert and `?`, and shows the version.
- **Dialogs** keep the keyboard focus inside while they are open.
- **Accessibility**:
  - text contrast meets 4.5:1 in both themes (the secondary text and the red are darker);
  - every field of the side panel is named by its label;
  - the task list is exposed as a table to assistive technology;
  - transitions stop when the system asks for reduced motion.

  See [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) for what is and is not supported.

### Read-only viewer (new)

- `gantt-viewer.js` shows plans read-only in any web page: `<div class="gantt-view" data-src="plan.gantt.json">` and one script tag. Or use an iframe of `gantt-viewer.html`, or the MkDocs integration (`integrations/mkdocs/`).
- In the viewer you can scroll, zoom, filter, fold, pin rows, see a task's details, export a PNG and go full screen. Nothing can be edited.
- Its toolbar wraps in a narrow column instead of cutting off. Its task-name column is sized to the names, and lower-priority columns (duration, number, end, owner) give way first when space runs out. `data-columns` chooses the columns.
- It follows the host page's light or dark theme and its colours (`--gantt-*` tokens). In MkDocs, site colours that would be too faint to read are corrected (other pages can ask for it with `--gantt-min-contrast`).
- It remembers the reader's zoom, folding and scroll for the browser session, separately for each embed, and only after the reader has changed something (`data-remember="false"` turns it off).
- See [docs/EMBEDDING.md](docs/EMBEDDING.md).

### Validation (new)

- `gantt-validate.mjs` checks plan files in a repository or a CI job, with the same rules as the editor. `--format` rewrites them in canonical form, and `--version` prints the version.
