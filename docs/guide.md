# Gantry user guide

How to use the Gantry editor, `gantt.html`. It is one file that opens in a browser from disk: no server, no account, no network. The guide also exists [in French](guide.fr.md).

## Start

- Open `gantt.html` in Chrome, Edge, Firefox or Safari. The first time, the plan is empty. Under the empty chart: **Add a first task**, **Open a file** (or drop one on the page), and **Load the example**, a demo project to try things on. The example is also in the help (?): it asks before replacing a plan that is not empty.
- **New project** (toolbar) starts an empty one. **Project properties** (click the project name) sets its name, start date and description.
- The interface follows the browser's language (French or English). The language list in the toolbar changes it.
- The theme follows the system's light or dark setting. The moon button switches it, and the choice is kept.

## Tasks, groups and milestones

- **Add a task**:
  - the **Task** button or the Insert key;
  - the "Add a task" row at the bottom of the list;
  - drag on an empty part of the timeline to draw a bar, or double-click there for a quick task.
- **Rename**: double-click the name, or select the row and press F2. The other cells are edited the same way.
- **Details**: double-click a bar, or select it and press Enter. The panel on the right has every field:
  - name, type, owner, dates, duration, progress, colour, notes;
  - predecessors.
- **Progress**: each task has a progress (0 to 100 %), shown in its bar. If you do not follow it, turn off **Follow task progress** in the project properties: progress then shows nowhere (bars, panel, tooltips, exports), and the values stay in the file for when you turn it back on.
- **Effort**: to estimate the work, choose a unit in the project properties, **Task effort**: story points or person-days (not tracked by default). An **Effort** column then comes after the duration (type a number, 1.5 for example), and the task panel has the field. A group shows the sum of its tasks, marked Σ, read-only; a milestone has none. The status bar shows the plan's total, and the total of what the search and the filters keep, and of the selection. Turned off again, the effort shows nowhere, and the values stay in the file.
- **Groups**:
  - the **Group** button adds one;
  - Tab indents the selected rows under the row above, Shift+Tab outdents them;
  - a group's dates and progress are computed from its subtasks;
  - the arrow in front of a group folds it, and "Collapse all" and "Expand all" are in the toolbar;
  - the outline has at most 7 levels: an indent beyond that is refused, with a message.
- **Milestones**: the **Milestone** button, or "Type" in the panel. A milestone is one day, drawn as a diamond.
- **Move and resize** with the mouse:
  - drag a bar to move it, and drag its edges to change the start or the end;
  - drag the triangle to set the progress.

  With the keyboard: Left and Right move the selection by one day. Shift changes the end, Alt the start.

- **Several rows**: Ctrl+click or Shift+click, or Shift+drag on empty space (lasso), or Ctrl+A. They move together.
- **Reorder**: drag the grip at the left of a row, or Ctrl+drag a bar up or down.
- **Duplicate** (Ctrl+D) copies the selection with its subtasks. **Delete** (Del) removes it.

## Dependencies and automatic shifting

- **Link two tasks**: drag from the dot at the end of a bar onto the next task. Or add a predecessor in the task panel.
- **Remove a link**: click it, then "Delete the link". Or use the remove button beside the predecessor in the panel.
- **Auto-shift** (toolbar, or in the project properties): when a task moves later, the tasks that depend on it move too, keeping their durations. A link that cannot be kept (a successor starting too early) is drawn in red.
- A link that would make a loop is refused.

## Working days

- Turn on **Durations in working days (Monday to Friday)** in the project properties.
- Durations then count weekdays only, and a task does not start on a weekend.
- A task shifted by a dependency keeps its number of working days.

## Markers and the today line

- **Markers** (toolbar) lists the vertical markers: a date, or a range with an end date, with a label, a colour and a style.
- Double-click the timeline header to add a marker on that date. Drag a marker to move it.
- "Show the “Today” line" is in the same panel.

## Iterations: PIs and sprints

- **Iterations** (top bar) lists the planning increments (PIs) and the sprints, each with a name, a first and a last day. Edit them in place, add one after the last (**Add a PI**, **Add a sprint**), delete one with its cross, or **Delete all** (after a confirmation). Two PIs, or two sprints, may not share a day; sprints may leave gaps between them. A sprint belongs to the PI that holds its first day. These are edits of the plan: Ctrl+Z undoes them.
- **Generate a cadence**: the first day, the sprint length in weeks (2), the sprints per PI (5) and the number of PIs (4), or **Sprints only**. Names follow a pattern: `PI {n}` and `{pi}.{n}` by default (PI 1, then 1.1, 1.2…); **Last sprint of each PI: IP** names it "IP". The line under the form shows the first names and the end date. When the plan already has iterations, Gantry asks whether to replace them or to add the new cadence after them (it then starts the day after the last one, numbered on).
- The timeline shows a PI row and a sprint row under the dates (only the rows the plan has). Narrow periods shorten or hide their names; hover one for its full name, its dates and, when the plan follows effort, the effort of the tasks that end in it (also shown in the row when it fits). Light lines mark their boundaries down the chart; the current PI and sprint stand out. **Click a period to zoom the chart to it.** From the keyboard, Tab reaches the periods as one group of buttons: the arrows move between them, Enter zooms.
- A task belongs to the sprint, and the PI, that holds its **end date**. The **PI** and **Sprint** columns show it (computed, read-only; none for a group or a task outside every iteration). They are hidden until you check them in the Columns popover, and they are among the **Filters**, with "(none)".
- "Shift the whole plan" (project properties, with the start date) moves the iterations with the tasks and the markers.

## Pinning, columns and zoom

- **Pin a row** (P, or the pin button in the row): it stays in a band at the top while the list scrolls.
- **Columns**:
  - the **Columns** button in the task name's header (or a right click on the header) shows or hides each column but the task name, and changes their order: drag a row, or use its up and down buttons (Alt+Up and Alt+Down on its checkbox). **Reset** shows every column in the default order;
  - drag a column's edge to resize it, or double-click the edge to fit the content;
  - drag the line between the list and the timeline to share the width.

  The columns are saved with the plan (in the file and the autosave), as the folding is: they are not an edit to undo. A hidden column hides nothing in the data: CSV and Excel exports keep every column, and print and PNG show the columns the list shows.

- **Custom columns**: **Add a column…** in the Columns popover, or **Custom columns…** in the project properties, opens their manager:
  - add a column, rename it, choose its type: text, number, or a list of values;
  - a list's values: add (type it, then Enter), rename, reorder, remove (the tasks that had a removed value lose it);
  - delete a column: it asks first, saying how many tasks have a value.

  These are edits of the plan (Ctrl+Z undoes them). A custom column is shown, hidden and moved like the others; its cells are edited in the list (a list's with a choice of its values, or none) or in the task panel. Groups may have values too. CSV and Excel exports have the custom columns, numbers as numbers.

- **Zoom**:
  - Day, Week, Month and Quarter;
  - **Fit** shows the whole project, and **Today** scrolls to today;
  - Ctrl+wheel zooms around the pointer.
- **Search** (the box in the toolbar) filters the rows by name or owner.
- **Filters** (the button by the search box) lists the owners, the PIs and sprints (when the plan has them) and each custom column's values, with how many tasks have each, and "(empty)". Check values to keep only the tasks that have them: one of the checked values in a column, and every column with checked values (with the search too). A group stays, dimmed, when one of its tasks is kept, and the status bar says how many tasks are kept ("4 of 22 items"). The filters in force show as chips above the list: the cross removes one, **Clear all** every one. Filters are saved with the plan, like the columns, and are no edit to undo. Print and PNG show the filtered rows; CSV and Excel exports always have every task, as with the search.

## Undo, files and autosave

- **Undo and redo**: Ctrl+Z and Ctrl+Y, or the toolbar arrows. The last 200 changes.
- **Autosave**: every change is kept in the browser (its local storage) and comes back when the page is opened again. It is not a file; save to keep or share the plan. A dot beside the name shows unsaved changes.
- **Save** (Ctrl+S) and **Save as** (Ctrl+Shift+S):
  - in Chrome and Edge, the file is written where you choose;
  - in the other browsers, it is downloaded.

  Plans are `.gantt.json` files (format 4, specified in [FORMAT.md](FORMAT.md) and described by `gantt.schema.json`).

- **Open** (Ctrl+O), or drop a `.json` file on the page.
- Files from earlier versions (formats 1 to 3) open and are saved in format 4. Earlier versions of the app cannot open format 4 files: they say the file is newer than they support.
- A plan saved by a later version of Gantry opens. If it holds things this version does not know, a notice under the toolbar says so: they are kept when you save, but not shown. A plan that needs something this version cannot show is refused, and the message says to update Gantry.
- A plan without a name is shown as "Untitled"; the file keeps no name, so it reads the same in every language.

## Exports and printing

**Export** (toolbar):

- **PNG image of the plan**;
- **Excel workbook** (summary, schedule, tasks, milestones, dependencies; with iterations, the summary has an Iterations table and the schedule a PI row and a sprint row above the dates);
- **Task list (CSV)**;
- **Print / PDF**. Printing always uses the light theme.

Saved and exported files are named after the plan. WebKit on Linux replaces the spaces in a downloaded file's name with underscores (seen in the test browser; GNOME Web is likely to do the same).

## Read-only copies

To show a plan read-only on a web page, a wiki or an MkDocs site, see [EMBEDDING.md](EMBEDDING.md). For keyboard use and assistive technology, see [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Keyboard shortcuts

The same list as the editor's help (`?`), generated from it:

<!-- shortcuts:start (generated from src/i18n/en-edit.ts helpRows: npm run docs:shortcuts) -->
<!-- prettier-ignore-start -->
| Keys or gesture | Action |
| --- | --- |
| Drag a bar | Move (edges: start / end, triangle: progress, dot: link) |
| Drag on empty space | Draw a bar · double-click: quick task |
| <kbd>Alt</kbd> while dragging | Snap to weeks |
| <kbd>Shift</kbd> while dragging | Snap to task and marker edges |
| <kbd>Ctrl</kbd> / <kbd>Shift</kbd> + click | Multiple selection |
| <kbd>Shift</kbd> + drag (empty space) | Lasso selection |
| <kbd>Ctrl</kbd> + drag a bar | Reorder vertically |
| <kbd>←</kbd> <kbd>→</kbd> | Shift by 1 day |
| <kbd>Shift</kbd>+<kbd>←</kbd> <kbd>Shift</kbd>+<kbd>→</kbd> | Change the end |
| <kbd>Alt</kbd>+<kbd>←</kbd> <kbd>Alt</kbd>+<kbd>→</kbd> | Change the start |
| <kbd>↑</kbd> <kbd>↓</kbd> | Select the row above / below (from the chart: the first row in view) |
| <kbd>Ctrl</kbd>+<kbd>←</kbd> <kbd>Ctrl</kbd>+<kbd>→</kbd> | Fold / unfold the selected group |
| <kbd>Ctrl</kbd>+<kbd>A</kbd> | Select all the rows |
| <kbd>Esc</kbd> | Cancel the current drag, else close the panel, menu or dialog, else clear the selection |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / redo |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> <kbd>Ctrl</kbd>+<kbd>O</kbd> | Save / open |
| <kbd>Del</kbd> | Delete the selection |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Duplicate |
| <kbd>Insert</kbd> | Add a task |
| <kbd>Tab</kbd> <kbd>Shift</kbd>+<kbd>Tab</kbd> | Indent / outdent |
| <kbd>F2</kbd> <kbd>Enter</kbd> | Rename / details |
| <kbd>P</kbd> | Pin / unpin the row |
| Column edge | Drag: resize · double-click: fit to content |
| <kbd>Ctrl</kbd> + wheel | Zoom the timeline |
| <kbd>?</kbd> | This help |
<!-- prettier-ignore-end -->
<!-- shortcuts:end -->
