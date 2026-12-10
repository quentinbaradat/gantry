# Gantry: accessibility

What the editor and the viewer support for keyboard and assistive-technology users, what they do not, and how it was checked. There is no conformance claim: no audit against WCAG was made, and no screen reader was tried (see "Not checked").

## How it is checked

`tests/e2e/a11y.spec.ts` runs in the four browser projects (Chrome, Edge, Firefox, WebKit) as part of the browser suite:

- **axe-core** (a dev dependency, its WCAG 2.1 A and AA rules and its best practices) finds no violation in:
  - the viewer, light and dark: plain, error state, without the grid, details panel open, full screen;
  - the standalone page (`gantt-viewer.html`): landing screen, a plan, an error;
  - the editor, light and dark: main view, the task, project, markers, marker and iterations panels (with the iteration rows), the export menu, the help dialog, the unsaved-changes dialog.

  One finding is filtered, in the export menu state: axe's `region` best practice ("content outside landmarks") for the menu itself, which is placed over the page.

- **Keyboard**: the viewer and the editor are driven by keyboard only. The checks cover the Tab order, the focus ring, operating each action, Escape and focus return, full screen, menus and panels.
- **Structure**: the roles, names and states listed below. `ariaSnapshot()` of the task table is recorded in the report.
- **Other checks**: live regions, `prefers-reduced-motion`, a 1280 × 800 window at 200% zoom, and the contrast guard for host-page tokens.

`tests/mkdocs/mkdocs.spec.ts` runs axe-core on every viewer of a page of the example MkDocs site. It does this in the light and the dark palettes, and with Material's yellow primary colour. Only the viewers are checked; the findings for the whole page (the theme's own) are recorded, not asserted.

## The viewer

**Structure**

- The viewer is a region named after the plan ("Plan: …").
- The task list is a table named "Tasks": column headers, and one row per task. The task cell is the row header and gives the name, the kind (milestone, group) and the progress ("Scoping note, Progress 100 %").
- The table is drawn in windows as it scrolls. It says how many rows it has in all (`aria-rowcount`), and each drawn row gives its position (`aria-rowindex`).
- The fold buttons say whether they are expanded. The pin buttons say whether they are pressed.
- Hidden from assistive technology, because the table carries the same facts:
  - the chart drawing (the bars, dependencies and timeline header);
  - the pinned-rows band, which repeats rows of the table.
- With `data-grid="false"` the table is clipped out of sight but still read.

**Keyboard**

- Tab goes through the toolbar in the order it is drawn, then the chart, then out of the viewer. There is no trap, also in full screen.
- The "download the plan" button is a link. Browsers that leave links out of the Tab order skip it: Safari by default (unless "Press Tab to highlight each item" is on), and WebKit on Windows. WebKit on Linux and the other browsers reach it. The test checks the order the browser gives.
- In the chart:

  | Key                        | Action                                                                                   |
  | -------------------------- | ---------------------------------------------------------------------------------------- |
  | Up, Down                   | Select a row. With nothing selected, Down selects the first row in view and Up the last. |
  | Left, Right                | Fold or unfold the selected group.                                                       |
  | Enter                      | Show the details panel.                                                                  |
  | P                          | Pin the row.                                                                             |
  | Escape                     | Clear the selection.                                                                     |
  | Arrows, Page Up, Page Down | Scroll, when nothing is selected.                                                        |

- **Iterations** (a plan with PIs or sprints): the periods under the dates are a toolbar of buttons, reached by Tab before the chart (one Tab stop). Left/Right (or Up/Down) move between the periods, Home and End go to the first and the last; the focused one is outlined in the header and scrolled into view. Enter or Space zooms the chart to it. Each button's name gives the period, its dates and its effort ("Sprint 1.2, 14/12/2026 to 27/12/2026, 5 pts"). The header itself is hidden from assistive technology, as before; the toolbar is visually hidden.
- Toolbar buttons keep Enter and Space for themselves.
- **Escape** closes the innermost thing first:
  1. the panel the focus is in (the focus returns to the button or the chart that opened it);
  2. then the selection;
  3. then the panel.

  In full screen, Escape leaves full screen first, as the browser's own full screen does.

- **Focus**: every control shows a focus ring (the accent colour). Text fields show theirs with their border.

**Announcements**

- Toasts are in a polite live region.
- The embed has a live region of its own. It announces a loading error, and the plan's name after a reload or a file opened in the standalone page. A page load does not announce each plan.
- A plan saved by a newer version of Gantry (a later minor revision of the file format) opens with a notice under the toolbar, in the editor and the viewer. It is a status region (`role="status"`), so it is announced without taking the focus; its dismiss button follows the toolbar in the Tab order and has a name ("Dismiss this message"). Dismissed, the focus goes to the chart.

**Motion**: with `prefers-reduced-motion: reduce`, transitions and the loading spinner stop.

**Zoom**

- At 200% page zoom the viewer uses its narrow layout. The toolbar wraps, nothing is clipped, and the page does not scroll sideways.
- Text-only zoom (a larger default font size) is not followed: see "Not supported".

**Colour contrast**

- The built-in light and dark themes meet 4.5:1 for text, as measured by axe. Milestone 6 changed three colours for this:
  - the muted text;
  - the danger red (light theme);
  - the text of active buttons.
- When a host page sets the tokens (docs/THEMING.md) and asks for it with `--gantt-min-contrast: 4.5`, the viewer checks two of them against the backgrounds they are shown on:
  - `--gantt-muted` (secondary text);
  - `--gantt-accent` (also used as text).

  Either one below the ratio is moved toward the text colour until it passes. The MkDocs glue asks for it, so a site palette mapped onto the tokens (such as Material's light primary colours) stays readable. A page that sets its colours without asking keeps them exactly. Only these two tokens are guarded.

## The editor

Everything above, plus the following.

**Menus**

- The export menu is a menu: Enter opens it on its first item. Up, Down, Home and End move through it, Escape closes it, and the focus returns to its button. Tab leaves it and closes it.
- The colour popover takes the focus when it opens.

**Dialogs**: the focus stays inside a dialog (Tab cycles), and Escape closes it and returns the focus. A dialog body that scrolls (the help) takes the focus, so that it can be scrolled.

**Microsoft Project import report**: after an import, a dialog lists what was imported and what was not (a paragraph and a list, in the UI language). The focus goes to its Close button; Escape or Enter closes it. A long report scrolls and takes the focus as the help does. It is checked with axe in French and English (`tests/e2e/mspdi.spec.ts`).

**Panels**

- Every field is named by its label.
- Escape in a field of the panel leaves the field: the focus goes to the panel's close button, and a second Escape closes the panel and returns the focus.
- The markers list opens a marker with a button.

**Keys**

- The editor's own keys are in its help (`?`) and in the user guide.
- The chart's arrows move tasks in the editor, so folding a group is Ctrl+Left and Ctrl+Right.
- When rows are selected, Tab indents them rather than moving the focus. Press Escape first to clear the selection, then Tab moves on.

### Pointer operations and their keyboard equivalents

| Operation by pointer                                     | By keyboard                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| Drag a bar (move)                                        | Left, Right (one day); the dates in the task panel           |
| Drag a bar's start or end                                | Alt+Left/Right, Shift+Left/Right; the panel                  |
| Drag the progress triangle                               | The progress slider in the panel                             |
| Drag from the dot to link two tasks                      | "Predecessors" in the panel                                  |
| Click a link, then delete it                             | The remove button of a predecessor in the panel              |
| Draw a bar on empty space; double-click for a quick task | Insert, or "Add a task", then the dates in the panel         |
| Edit a cell by double-click                              | F2 renames; the other fields in the panel                    |
| Pick a colour from the row's dot                         | The colour field in the panel                                |
| Drag a marker in the header; double-click to add one     | The markers panel (add, dates)                               |
| Click an iteration in the header (zoom to it)            | The iterations toolbar: Tab, arrows, Enter                   |
| Double-click an iteration (open the iterations panel)    | The **Iterations** button                                    |
| Ctrl+wheel zoom                                          | The zoom buttons, "Fit"                                      |
| Drag to scroll                                           | Scroll keys in the chart                                     |
| Shift+drag (lasso), Ctrl/Shift+click (several rows)      | Ctrl+A selects all. **No keyboard range selection.**         |
| Ctrl+drag a bar, or drag the grip (reorder rows)         | **None.** Tab and Shift+Tab change the level, not the order. |
| Drag a column edge; double-click to fit it               | **None** (a view preference)                                 |
| Drag the grid / chart splitter                           | **None** (a view preference)                                 |

**Pointer only in the viewer**:

- a marker's details (click its pill in the header);
- selecting a dependency;
- the hover tooltip on bars (its facts are in the details panel and the table).

## Not supported

- **Text-only zoom**: text sizes and the row height are in pixels, so a larger browser default font size is not followed. `--gantt-font-size` (docs/THEMING.md) changes the base size only. Page zoom works.
- **Assistive technology**: no screen reader was tried (NVDA, JAWS, VoiceOver, Orca). The structure above is what the browsers expose to them, checked through the DOM, axe-core and Playwright's ARIA snapshot. How it reads, and whether the windowed table is comfortable to browse, is unverified.
- **Windows High Contrast / forced colours**: the chart is SVG with author colours. It was not checked.
- **Selection state**: a selected row is shown by its colour only. A table row has no "selected" state that assistive technology reads (a grid or treegrid would, with a different keyboard model).
- **Touch with a screen reader**: not checked.
