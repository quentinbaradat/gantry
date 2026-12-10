# Gantry: architecture

The product, Gantry, is one self-contained page, `dist/gantt.html`: inline CSS and JavaScript, no network request, opened from `file://`. It is built by Vite from `src/`, all of it strict TypeScript (the original script, once `src/legacy/`, is fully migrated and deleted). A second assembly, the read-only viewer, is built from a subset of the same code into `dist/gantt-viewer.js`, one classic script for host pages, which mounts viewers on `<div class="gantt-view">` elements (the embed); `dist/gantt-viewer.html` is the same viewer as a standalone page, and `dist/gantt-validate.mjs` a Node command that checks plan files. Embedding, the MkDocs integration and the CLI are described in [EMBEDDING.md](EMBEDDING.md). The UI is in French and English (`src/i18n`); theming and embedding in a host page are described in [THEMING.md](THEMING.md). The plan behind this is [PLAN.md](../PLAN.md).

## Layers

```
src/
  core/     No DOM, no Node: the document and its rules. Runs and is unit-tested in Node.
            dates, colors, text, model (types), ids, project (new projects and tasks),
            project-index (hierarchy, dependencies, queries), schedule, history (undo),
            commands (document edits), messages (problem codes and their parameters, no
            text), fields (effort sums, custom fields and their values, column filters
            and the data-filter syntax), iterations (PIs and sprints: which holds a date or
            a task, effort, overlaps, the cadence generator), format (file reading/writing),
            gantt.schema.json.
  render/   Markup from state, no events: view state and geometry (view), bars, dependency
            arrows, markers and pills, timeline header and background, iteration rows and
            lines (iterations), grid rows and the plan's columns (columns: built-in, effort,
            PI and sprint, custom), the standalone export SVG, SVG CSS, text measurement.
  viewer/   The navigation base and the read-only viewer: instance building and lifecycle,
            context and hook types, the virtualised drawing, drag controller, pointer and
            keyboard navigation, selection, hover and tooltips, zoom / fold / pin / theme /
            column widths, grid columns as saved (columns), the filter control and chips
            (filter), the iteration bands' zoom and keyboard toolbar (iterations), theme (modes, resolved colours), side panel (read-only details),
            PNG export, toasts, page CSS.
  embed/    The embed product: mount / mountAll / unmountAll on .gantt-view elements, each
            in a shadow root; options (data-* attributes and objects), loading and error
            states, auto height, full screen, print, view memory (sessionStorage), path
            resolution; bundle.ts, the entry of dist/gantt-viewer.js.
  cli/      Node: gantt-validate (dist/gantt-validate.mjs), the real loader over files and
            globs. Its own tsconfig (Node types, no DOM).
  io/       Files (open, save, drag and drop), autosave, CSV, XLSX, print.
  editor/   Everything that changes the plan: model operations (mutate, undo), gestures and
            their feedback, inline cell editor, panels, menus and dialogs, toolbar, keys,
            editor CSS, edit-handle markup, and createEditor().
  i18n/     UI text, one typed table per language and part: fr.ts / en.ts (what the viewer
            shows), fr-edit.ts / en-edit.ts (the editor's and io's text), sample.ts (the
            sample project's text), embed.ts (the embed's loading and error texts),
            viewer-page.ts (the standalone page's texts), index.ts (types, resolution,
            problem messages), edit.ts (the merged tables and the default names for new rows).
  app/      The pages: index.html, main.ts (creates the editor), debug-api.ts (window.ganttApp);
            viewer.html, viewer-page.ts (the standalone viewer page, dist/gantt-viewer.html).
```

Import rule (PLAN.md §4.1). The ESLint rule `layers/imports` (`scripts/eslint-layers.mjs`) enforces it for all of `src/`, from this table:

| Layer  | May import                                    |
| ------ | --------------------------------------------- |
| core   | itself only (no packages, no `node:` modules) |
| i18n   | core (types: problem codes, sample text)      |
| render | core, i18n                                    |
| viewer | render, core, i18n                            |
| embed  | viewer, render, core, i18n                    |
| cli    | core, i18n                                    |
| io     | viewer, render, core, i18n                    |
| editor | io, viewer, render, core, i18n                |
| app    | everything                                    |

i18n imports core and not the other way round: core is language-free. It returns problem codes with parameters (`Problem`, `core/messages.ts`) and takes the texts it writes into the document as parameters (default names of new rows, the copy suffix, the sample project's text). The two defaults of the file format, an untitled project's name and a marker's label (`DEFAULT_NAME`, `DEFAULT_MARKER_LABEL`), are file-format constants, the same in every language, so that a file reads the same whatever the UI language.

In addition, `src/core/tsconfig.json` has no DOM library and no Node types, so `document`, `HTMLElement` or `process` in core is a type error. Since viewer may import neither io nor editor, the read-only assembly cannot pull in editing or file code; `tests/e2e/readonly.spec.ts` checks the built bundle as well.

## Instances: one context, free functions, hooks

`createBase(container, assembly)` (`viewer/instance.ts`) builds one instance in a container (an element or a shadow root) and returns its context `c`, its handle and `observeResize()`. The viewer (`createViewer`, `viewer/viewer.ts`) and the editor (`createEditor`, `editor/editor.ts`) both start there with their own chrome.

- **The context** is the instance's explicit state, the former factory locals. `RenderCtx` (`render/view.ts`: `P`, `idx`, `S`, `V`, `Win`, `edit`) is what markup needs; `Ctx` (`viewer/context.ts`) adds the element and its parts (`host`, `root`, `els`), the drawn-element maps, the running drag `D`, `hooks`, `panelModes`, the lifecycle `life`, `active`, hover state and icons; `IoCtx` (`io/context.ts`) adds the document state (undo stacks, saved state, file handle and name), `newId`, autosave keys and `modal()`; `EditorCtx` (`editor/context.ts`) adds the inline editor and the modal's resolver. Every function takes the context as its first parameter (`renderAll(c)`, `mutate(c, fn)`); modules hold no mutable state.
- **Hooks** (`Hooks` in `viewer/context.ts`) are how the editor extends the navigation base without the viewer importing it. Each is one optional slot: notifications (`docState`, `toolbar`, `viewChanged`, `closePopups`, `beforeRedraw`, `gridDrawn`, `dragEnd`, `beforeDestroy`) and claims that return `true` when handled (`chartPointerDown`, `pinPointerDown`, `gridPointerDown`, `chartDblClick`, `gridAction`, `keyFirst`, `key`). In the viewer every slot is empty: a press on a bar selects and pans, a double-click shows the details, keys only navigate. Where the base has no handler at all (grid and header double-click, header press), the editor adds its own listeners.
- **Panel modes** are a registry, `c.panelModes[mode] = fill`: the viewer registers read-only `task` and `multi`; the editor replaces them and adds `project`, `markers`, `marker`.
- **Edit markup**: render draws bars, arrows, markers and rows; the edit handles around them (resize and progress zones, link dot, marker hit zones, dependency hit stroke, row grip, colour dot, "add a task" row) come from `c.edit` (`EditMarkup`), which only the editor sets (`editor/markup.ts`). So does the editor CSS (`editor/editor.css`, `EDIT_SVG_CSS`), passed to `createBase` with the chrome.
- **DOM ownership.** The instance element (`<div class="gantt">`) holds the styles, the shell and the overlays. Theme and custom properties (`--gw`, `--cols`…) are set on it, never on `:root`; drag cursor classes too. Overlays (tooltip, toasts, menus, popovers, modal, drag label and chip, drop zone) are `position: absolute` children of it, positioned from `host.getBoundingClientRect()` (`hostBox`, `placeAt` in `viewer/ui.ts`), so an offset, transformed or `contain`ed ancestor does not shift them (`overflow: clip` on the element keeps them inside it). Limit: a _scaling_ transform on an ancestor is not supported (pointer maths assume CSS pixels = client pixels).
- **CSS scope.** Every selector of the instance's CSS starts with `.gantt` (the SVG CSS is scoped when injected, `scopeCSS`), checked by `tests/unit/css-scope.test.ts`; the root element resets the inherited text properties. The page-level print rules are the host page's (`src/app/index.html`). See [THEMING.md](THEMING.md#isolation-from-the-host-page).
- **Shadow roots.** Styles are inside the instance element; `activeEl()` reads the root node's `activeElement`; handlers on `window`/`document` read the real target with `e.composedPath()[0]`.
- **Lifetime.** `c.life` wraps `addEventListener` on `window`/`document` (an AbortController signal, also `c.life.signal`), `setTimeout` and `requestAnimationFrame`; `destroy()` runs `hooks.beforeDestroy` (the editor writes the autosave), aborts, clears timers and frames, disconnects the ResizeObserver and removes the element.
- **Which instance gets the keyboard.** Keys, file drag and drop and print go to the _active_ instance: the last one that received a pointer down or focus. Instances tell each other through a `gantt:activate` event on `document`. A guest of a host page (`keysNeedFocus`, the viewer) listens for keys and pointer types on its own element and reacts to keys only while it has the focus, so the page's own shortcuts are untouched; the editor, which owns its page, listens on `document`.
- **Gestures** run through one drag controller (`viewer/drag.ts`): `pointermove` only stores the position, a frame loop calls the gesture's `update()` (preview on the dragged elements only), and the document changes once, on release. Window listeners (installed when a drag starts, removed when it ends) and pointer capture keep a gesture going when the pointer leaves the instance; the cursor shape outside the instance is up to the browser.
- **The timeline range** `V` is always set: a new document gets `projectView(P)` (`render/view.ts`, through `resetView(c)`) before its first render, which lays out the marker pills from it; renders only grow it. Until milestone 5 it was `NaN` until the first render, and the pills of a newly opened file were laid out from `NaN` (each in its own lane, the header too tall) until the next render; `tests/e2e/view-range.spec.ts`.

## UI language

The tables are plain typed objects, no runtime library. `fr.ts` is the reference: `ViewStrings` is its type with every string widened, and `en.ts` must have the same keys and function signatures (a compile error otherwise). The editor part is typed the same way (`EditStrings` from `fr-edit.ts`). They are split so that the viewer bundle carries only the viewer's text, and the embed's loading and error texts (`embed.ts`) and the standalone page's (`viewer-page.ts`) are apart so that the editor does not carry them. `tests/unit/i18n.test.ts` checks key parity at run time too, that no value is empty, that every problem code has a text, the XLSX sheet names (31 characters, no `[]:*?/\`), and scans `src/` outside `i18n/` for French text (accents or words found only in the French tables), with an allow-list.

- **Text is rendered at the edge.** Render reads `r.t` (the instance's table); the chrome markup has `data-i18n*` attributes that `applyStrings` fills (text, `title`, `aria-label`, placeholder). Core problems become text with `message(t, problem)`, format errors with `errorText(t, err)`.
- **Resolution.** Editor: the `lang` option, then the language chosen with the switch (saved with the autosave's UI preferences), then the browser's first preferred language (`fr*` gives French, anything else English). Viewer: the `lang` option, then the nearest `lang` attribute of the container (the shadow host's for a shadow root), then the browser.
- **Switching** (`setLanguage(c, lang)`, `viewer/instance.ts`) replaces the table, refills the chrome and redraws in place: document, selection, scroll and undo stay; the language is not in the file, not an undo step and does not make the document dirty.
- **Formats per language** are in the tables: dates (`JJ/MM/AAAA` / ISO `YYYY-MM-DD`; date input accepts both in either language), week (`S46` / `W46`) and quarter labels, durations, percentages, the CSV separator (`;` / `,`, with a BOM in both), the XLSX sheet names, headers, statuses and date format.
- **Adding a language**: copy `en.ts` and `en-edit.ts`, translate, and add the language to `LANGS`, `LANG_NAMES`, `langFromTag` and `TABLES` (`i18n/index.ts`), the editor table map (`i18n/edit.ts`), `SAMPLE` (`i18n/sample.ts`), `EMBED_TEXT` (`i18n/embed.ts`) and `PAGE_TEXT` (`i18n/viewer-page.ts`). The compiler lists what is missing. The editor's help rows are also the shortcut tables of the user guides (`docs/guide*.md`, `npm run docs:shortcuts`; `tests/unit/docs.test.ts` fails when they differ).

## The editor

`createEditor(container, { autosaveKey, title, project, lang, theme })`. Options: `autosaveKey` (default `gantt.autosave.v3`; `null` for none), `title` (write `document.title`), `project` (a file, text or object, to open instead of the autosave; with neither, the editor opens an empty plan, and `editor/start.ts` offers the example), `lang` (`'fr'` or `'en'`), `theme` (`'auto'`, `'light'`, `'dark'`). Handle: `{ element, destroy(), destroyed, active, lang, setLanguage(), theme, setTheme(), debug }`; `debug` is the test surface that `src/app/debug-api.ts` turns into `window.ganttApp` (not a public API).

Every document change goes through `mutate(c, fn)` (`editor/model.ts`): snapshot, edit, re-index and summaries, undo record when the canonical form changed, autosave, render. The edits themselves are in `core/commands.ts` and return a `Problem` when refused (`message(c.t, problem)` is shown). View preferences (zoom, widths, folding, pins, theme, language) are not document changes: they go through `hooks.viewChanged` (autosave only). The grid columns (order, hidden, widths: `viewer/columns.ts`) are view state too, held in `S.colOrder`, `S.hiddenCols` and `S.colW`, applied from `Project.view.columns` when a document opens and written back into it when the file is written; the column chooser (`editor/columns-pop.ts`) changes them without an undo step. The column keys are the built-in ones (`'effort'` only when the plan follows effort) and `'field:<id>'` for a custom field (`render/columns.ts`); before each render `syncColumns` makes the view state follow the plan's columns (a new custom field's column at the end, the effort after the duration). The column filters are view state as well (`S.colFilters`, saved in `Project.view.filters`; `viewer/filter.ts`, shared with the viewer). The custom fields themselves are document content: the manager (`editor/fields-panel.ts`, a side-panel mode) changes them through `mutate`, so they are undoable and make the plan unsaved. So are the iterations (`Project.iterations`; the panel and its generator: `editor/iterations-panel.ts`). The header grows by one row (`ITER_ROW`) per iteration level the plan has (`headH`, `render/view.ts`), between the date tiers and the marker pills; the PI and Sprint columns are computed (`iterationOfTask`, `core/iterations.ts`), hidden by default (`HIDDEN_BY_DEFAULT`) and drawn only while shown, like the custom fields. The header SVG is a picture for assistive technology (aria-hidden, inside the grid's table), so the bands are reached from the keyboard through a visually hidden toolbar of buttons outside it (`#itNav`, `viewer/iterations.ts`) whose focus outlines the band.

## The read-only viewer

`createViewer(container, { project, title, lang, theme, toolbar, png, grid, gridWidth, columns, filter, onWarning, zoom, collapsed, downloadUrl, view, onViewChange, onFullscreen })` (`viewer/viewer.ts`): a plan you can scroll, zoom (buttons, Ctrl+wheel, pinch), fit, pan (touch), fold, filter, hover, select (click, Ctrl/Shift, arrows), inspect (details panel, read-only), pin as a view state, resize grid and columns, switch theme and export as PNG. It writes nothing anywhere itself: no autosave, no file, and the document it was given stays as it was (checked). It has no editor and no io code. It reports its view preferences (`viewPrefs()`, `onViewChange`) and draws its print pages (`printPages()`, always light); the embed (`src/embed`) stores the first in `sessionStorage` and shows the second when the page prints. Its chart keeps one empty row below the rows (the editor keeps five, to draw new tasks), so the embed's auto height fits the rows. Host pages load it as `dist/gantt-viewer.js`: `GanttViewer.mount()` and the other embed functions ([EMBEDDING.md](EMBEDDING.md)), and the lower-level `GanttViewer.createViewer`, `message`, `errorText`.

## Core

Core functions take what they work on as parameters: the project, its index, the settings, the undo stacks. What is impure is injected: today's date (`today: DayNumber`) and id generation (`newId`, from `createIdGenerator()`). Core never reads a clock, `Math.random`, storage or the DOM. The index (`ProjectIndex`) is filled in place by `indexProject`; an instance keeps one for its lifetime.

## The file format

`core/format.ts`: `readProject(textOrObject, { today, newId })` and `writeProject(project)`. Format 3 is current; version 1 and 2 files and autosaves are still read.

Format 3 adds to format 2, every field optional with a default that gives the format 2 plan (`MIGRATIONS[2]` only removes what a format 2 reader ignored under these names):

- `settings.progress` (boolean, default true: progress is followed; false hides it everywhere and keeps the values) and `settings.effort` (`none`, `points` or `days`, default `none`);
- per task, `effort` (a number >= 0 or null: not estimated; written null for summaries, whose effort is the sum of their leaves) and `custom` (values by custom field id: a number for a number field, a string otherwise; values of unknown fields are dropped);
- `fields`: custom fields `{id, name, type: text | number | list, options}` (options for lists only);
- `iterations`: `{id, name, level: pi | sprint, start, end}`, dates included; a sprint belongs to the increment that contains its start. Unknown properties (a later `capacity`) are ignored;
- in `view`: `columns` (`[{key, hidden?, width?}]` in display order, a built-in key or `field:<id>`; columns not listed follow in default order; a repeated key and the columns of unknown fields are dropped) and `filters` (`{columnKey: values[]}`). Like folding and pinning, they are view state: not in the canonical form, not undone.

An example, as the editor writes it:

<!-- prettier-ignore -->
```json
{
  "format": "gantt-planner",
  "version": 3,
  "name": "Agile",
  "start": "2026-01-05",
  "description": "",
  "settings": {"workingDays": false, "autoPush": true, "showToday": true, "progress": false, "effort": "points"},
  "fields": [
    {"id": "team", "name": "Team", "type": "list", "options": ["Web", "API"]}
  ],
  "iterations": [
    {"id": "pi1", "name": "PI 1", "level": "pi", "start": "2026-01-05", "end": "2026-03-27"},
    {"id": "s1", "name": "Sprint 1", "level": "sprint", "start": "2026-01-05", "end": "2026-01-16"}
  ],
  "tasks": [
    {"id": "a", "name": "Story A", "kind": "task", "parent": null, "owner": "", "start": "2026-01-05", "end": "2026-01-09", "progress": 0, "effort": 3, "color": null, "notes": "", "custom": {"team": "Web"}}
  ],
  "dependencies": [],
  "markers": [],
  "view": {
    "collapsed": [],
    "pinned": [],
    "columns": [{"key": "owner", "hidden": true}, {"key": "field:team", "width": 120}],
    "filters": {"field:team": ["Web"]}
  }
}
```

- **Reading**: parse, version checks, then `MIGRATIONS[v]` step by step up to the current version, then one strict validation of the current version, which builds the project. A newer version is refused with a clear message; unknown fields are ignored. Errors are `FormatError` with `code` and `params` (its `message` is for developers: the code and the parameters); `errorText(t, err)` gives the UI text, in French unchanged from the original app for every version 1 error.
- **Writing** is deterministic, for diffs and version control: fixed key order, one task, dependency, marker, custom field or iteration per line in document order, custom values in the order of the fields, filters by key, no volatile field, LF, final newline. Summary rows (groups, tasks with children) are written with null dates and effort and progress 0, since they are derived: moving a task changes one line. Folding, pinning, columns and filters are in a `view` block, not on the tasks. Columns are written only when they differ from the default (order, hidden, width).
- **Schema**: `src/core/gantt.schema.json` (JSON Schema 2020-12) describes format 3 and is copied to `dist/` by the build. `tests/unit/core/format.test.ts` checks that schema and loader agree on the corpus in `tests/fixtures/format/`: `valid/` and `v2-to-v3/` (both accept), `invalid/` (both refuse), `invalid-semantic/` (the schema accepts, the loader refuses: unique ids, parents, cycles, date order, custom value types). `v1/` holds real files saved by the original app, `v1-to-v2/` what release 1.0.0 saved for them (real format 2 files), `v2-to-v3/` what this version saves for both (see `tests/fixtures/README.md`).
- **Autosave** (`io/autosave.ts`): key `gantt.autosave.v3`. The keys of earlier releases, `gantt.autosave.v2` (1.0.x, format 2) then `gantt.autosave.v1` (the original app), are read only when there is no v3 entry, and never written: those releases cannot read format 3, and they share `localStorage` when opened from `file://`; each finds its own autosave as it left it. The timeline range is saved with the view (`ui.vs`, `ui.ve`); an autosave without it (format 1) gets the plan's range.
- **Changing the format**: bump `FORMAT_VERSION` (`core/project.ts`), add `MIGRATIONS[old]`, update the reader, the writer and the schema, add fixtures (a real file of the old version, and its expected conversion in a `vN-to-vM/` folder).

## Changing code

Keep behaviour changes and refactors apart. If you find a bug while moving code, pin the current behaviour in a test, say so in a comment, and report it. Run `npm run check`, then `PARITY_STRICT=1 npm run test:e2e` (all four browsers) and `npm run test:perf`. The parity reporter must still print `PARITY OK` with 234 checks in Chromium and 229 in Firefox/WebKit. The hot paths (drag frame, preview painting, virtualised window drawing) must not gain work per frame.

## Build output

`npm run build` runs four Vite builds: `vite build` (the editor page), `vite.viewer.config.ts` (`gantt-viewer.js`), `vite.viewer-page.config.ts` (`gantt-viewer.html`, single file, minified) and `vite.cli.config.ts` (`gantt-validate.mjs`, an SSR build for Node, not minified). `vite build` (Vite 8, Rolldown) produces one chunk, plus `dist/gantt.schema.json`, copied after the bundle is written (`scripts/vite/ship-file.ts`); `scripts/vite/single-file.ts` inlines it into the page as `<script type="module">` at the end of `<body>`, inlines the CSS as `<style>`, and fails the build if any other file would be emitted, if the CSS contains `</style`, or if the script contains `<!--` or `<script`. It escapes `</script` as `<\/script`. CSS is imported as strings (`?inline`) and injected into the instance element.

- **No syntax lowering** (`target: 'esnext'`): the code ships as written.
- **`dist/gantt.html` is not minified.** The page is opened from disk: its size costs no transfer, and parsing 300 kB takes a few milliseconds. Minified it would be 192 kB (gzip 64 kB instead of 89 kB). Unminified, the page source and the stack traces in a user's bug report stay readable.
- **`dist/gantt-viewer.js` is minified** (`vite.viewer.config.ts`, a library build as one IIFE, `window.GanttViewer`): host pages serve it over the network, on every page with a chart. 108 kB minified (gzip 37 kB) since milestone 6 (accessibility, column layout); 101 kB at milestone 5 (the embed); 82 kB at milestone 4. It is a classic script, not a module, because browsers refuse module scripts from `file://`. Its CSS is inside it.
- **Size budgets**: `npm run size` (`scripts/check-size.mjs`, part of `npm run check` after the build) fails when a shipped file is over its budget, the size measured when the budget was set plus a margin. The message says how to adjust it.
- **Name**: the product name, Gantry, is user-facing text only: the README and documents, page and window titles, the editor's help, the CLI's banner and `--version`, release names. Code identifiers and public names stay generic (`gantt-*` files, `GanttViewer`, `.gantt-view`, `--gantt-*` tokens, the format id `gantt-planner`), so that pages using them never depend on the name.
- **Licence banner**: each shipped file starts with a one-line notice (file, Gantry version, the copyright line of `LICENSE`, MIT), because it is used away from the repository: an HTML comment after the doctype (`singleFile(name, banner)`), a `/*! */` comment added after minification (`output.postBanner`) in `gantt-viewer.js`, a `//` line after the shebang in `gantt-validate.mjs`. `licenseLine()` in `scripts/vite/version.ts` writes it; the size budgets count it.
- **Version**: `package.json` is the one source. Every Vite config and the Vitest config define `__GANTT_VERSION__` from it (`scripts/vite/version.ts`); `src/core/version.ts` exports it as `VERSION`, shown in the editor's help, exposed as `GanttViewer.version`, printed by `gantt-validate --version`, and named in the viewer's "newer format" message.
- **Release**: `.github/workflows/release.yml`, on a tag `v<version>` matching `package.json`, runs the CI jobs (`ci.yml` is callable), builds, and attaches the files, `LICENSE`, a zip of the MkDocs glue and template (`gantry-mkdocs-<version>.zip`), and `SHA256SUMS.txt` to a GitHub release. `.github/workflows/pages.yml` (manual trigger only) publishes the editor and the example MkDocs site to GitHub Pages.
- Rolldown reprints the code and turns top-level `const`/`let` into `var` (module scope, not global). Correct code behaves the same. One difference: a use before initialisation gives `undefined` in the bundle where the dev server throws.

## Tests

- `tests/unit/` (Vitest, Node): `core/` modules, the layer lint rule, the language tables and the French-text scan (`i18n.test.ts`), the CSS scope (`css-scope.test.ts`), the user guides' shortcut tables against the help (`docs.test.ts`). Quirks of the original behaviour that the tests pin (instead of fixing them) have test names starting with `PINNED QUIRK`.
- `tests/pages/` (built by the e2e global setup into `dist-test/`, never shipped): `two.html` (two editors side by side, no autosave), `shadow.html` (one editor in a shadow root), `framed.html` (an editor in an offset, transformed, `contain`ed container), `readonly.html` (the viewer; `?framed` puts it in such a container, `?lang=`, `?hostlang=`, `?nolang` set its language), `host.html` (a viewer or an editor, in the light DOM or a shadow root, on a host page with its own styles; `?hostile`, `?theme=`, `?tokens`). `viewer-script.html` is not built: it loads `dist/gantt-viewer.js` with a classic script, as a host page does. `probe.ts` records the listeners on `window`/`document` and the pending timers, to check `destroy()`. `vite.pages.config.ts` builds one page per run (`GANTT_TEST_PAGE`).
- `tests/embed/` (not built, served over http by `scripts/serve.mjs`, the `webServer` of `playwright.config.ts`): `blank.html` (loads `dist/gantt-viewer.js` with `data-manual`), `csp.html` and `csp-strict.html`, `iframe.html`, and the plan files of the embed checks (`plans/`, some broken on purpose).
- `tests/mkdocs/` (`npm run test:mkdocs`, `playwright.mkdocs.config.ts`): the MkDocs example built in four variants (`tests/mkdocs/variants.json`, `npm run mkdocs:build`), each served on its own port; skipped with a message when the sites are not built.
- `tests/e2e/` (Playwright Test, Chrome, Edge, Firefox, WebKit): the 234 original browser checks against `dist/gantt.html` from `file://`, plus tests added since: `instances.spec.ts` (independence of two instances, shadow root, destroy and re-mount), `format-compat.spec.ts` (format 1 file and autosave), `readonly.spec.ts` (the viewer works and cannot edit; its bundle has no editor or io code, and its size), `editor.spec.ts` (working-days drag move pinned as a calendar shift; overlays and a drag released outside, in a framed container), `i18n.spec.ts` (the English UI, exports and files, the language switch, the viewer's language), `host-isolation.spec.ts` (host page styles, both ways; theme option, system setting, tokens and exports), `embed.spec.ts` (mounting, options, states, sizing, full screen, many viewers and their listeners, view memory, print, CSP, path resolution, the standalone page and iframe, `file://` requests, the CLI), `view-range.spec.ts` (the header after Open, drop, boot and in the viewer), `dialogs.spec.ts` (the dialog's focus trap, the indent depth message), `a11y.spec.ts` (axe-core over the viewer, the standalone page and the editor; both by keyboard only; the structure assistive technology reads; live regions, reduced motion, 200% zoom, the token contrast guard; see [ACCESSIBILITY.md](ACCESSIBILITY.md)). The parity reporter counts the added checks apart ("+ N checks outside the legacy sections"). Specs reach the app only through `window.ganttApp`.
- `GANTT_URL=<file or URL> npx playwright test` runs the editor checks against another build of the editor (a release download, a served copy); the checks that need the test pages or the other bundles skip themselves. The original single-file app is in the git history (first commit).
