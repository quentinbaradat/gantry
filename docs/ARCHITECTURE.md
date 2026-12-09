# Architecture

The product is one self-contained page, `dist/gantt.html`: inline CSS and JavaScript, no network request, opened from `file://`. It is built by Vite from `src/`, all of it strict TypeScript (the original script, once `src/legacy/`, is fully migrated and deleted). A second assembly, the read-only viewer, is built from a subset of the same code. The plan behind this is [PLAN.md](../PLAN.md).

## Layers

```
src/
  core/     No DOM, no Node: the document and its rules. Runs and is unit-tested in Node.
            dates, colors, text, model (types), ids, project (new projects and tasks),
            project-index (hierarchy, dependencies, queries), schedule, history (undo),
            commands (document edits), messages (problem codes, French text),
            format (file reading/writing), gantt.schema.json.
  render/   Markup from state, no events: view state and geometry (view), bars, dependency
            arrows, markers and pills, timeline header and background, grid rows, the
            standalone export SVG, SVG CSS, text measurement.
  viewer/   The navigation base and the read-only viewer: instance building and lifecycle,
            context and hook types, the virtualised drawing, drag controller, pointer and
            keyboard navigation, selection, hover and tooltips, zoom / fold / pin / theme /
            column widths, side panel (read-only details), PNG export, toasts, page CSS.
  io/       Files (open, save, drag and drop), autosave, CSV, XLSX, print.
  editor/   Everything that changes the plan: model operations (mutate, undo), gestures and
            their feedback, inline cell editor, panels, menus and dialogs, toolbar, keys,
            editor CSS, edit-handle markup, and createEditor().
  i18n/     (next milestone) UI strings.
  app/      The editor page: index.html, main.ts (creates the editor), debug-api.ts (window.ganttApp).
```

Import rule (PLAN.md §4.1). The ESLint rule `layers/imports` (`scripts/eslint-layers.mjs`) enforces it for all of `src/`, from this table:

| Layer      | May import                                    |
| ---------- | --------------------------------------------- |
| core, i18n | itself only (no packages, no `node:` modules) |
| render     | core, i18n                                    |
| viewer     | render, core, i18n                            |
| io         | viewer, render, core, i18n                    |
| editor     | io, viewer, render, core, i18n                |
| app        | everything                                    |

In addition, `src/core/tsconfig.json` has no DOM library and no Node types, so `document`, `HTMLElement` or `process` in core is a type error. Since viewer may import neither io nor editor, the read-only assembly cannot pull in editing or file code; `tests/e2e/readonly.spec.ts` checks the built bundle as well.

## Instances: one context, free functions, hooks

`createBase(container, assembly)` (`viewer/instance.ts`) builds one instance in a container (an element or a shadow root) and returns its context `c`, its handle and `observeResize()`. The viewer (`createViewer`, `viewer/viewer.ts`) and the editor (`createEditor`, `editor/editor.ts`) both start there with their own chrome.

- **The context** is the instance's explicit state, the former factory locals. `RenderCtx` (`render/view.ts`: `P`, `idx`, `S`, `V`, `Win`, `edit`) is what markup needs; `Ctx` (`viewer/context.ts`) adds the element and its parts (`host`, `root`, `els`), the drawn-element maps, the running drag `D`, `hooks`, `panelModes`, the lifecycle `life`, `active`, hover state and icons; `IoCtx` (`io/context.ts`) adds the document state (undo stacks, saved state, file handle and name), `newId`, autosave keys and `modal()`; `EditorCtx` (`editor/context.ts`) adds the inline editor and the modal's resolver. Every function takes the context as its first parameter (`renderAll(c)`, `mutate(c, fn)`); modules hold no mutable state.
- **Hooks** (`Hooks` in `viewer/context.ts`) are how the editor extends the navigation base without the viewer importing it. Each is one optional slot: notifications (`docState`, `toolbar`, `viewChanged`, `closePopups`, `beforeRedraw`, `gridDrawn`, `dragEnd`, `beforeDestroy`) and claims that return `true` when handled (`chartPointerDown`, `pinPointerDown`, `gridPointerDown`, `chartDblClick`, `gridAction`, `keyFirst`, `key`). In the viewer every slot is empty: a press on a bar selects and pans, a double-click shows the details, keys only navigate. Where the base has no handler at all (grid and header double-click, header press), the editor adds its own listeners.
- **Panel modes** are a registry, `c.panelModes[mode] = fill`: the viewer registers read-only `task` and `multi`; the editor replaces them and adds `project`, `markers`, `marker`.
- **Edit markup**: render draws bars, arrows, markers and rows; the edit handles around them (resize and progress zones, link dot, marker hit zones, dependency hit stroke, row grip, colour dot, "add a task" row) come from `c.edit` (`EditMarkup`), which only the editor sets (`editor/markup.ts`). So does the editor CSS (`editor/editor.css`, `EDIT_SVG_CSS`), passed to `createBase` with the chrome.
- **DOM ownership.** The instance element (`<div class="gantt">`) holds the styles, the shell and the overlays. Theme and custom properties (`--gw`, `--cols`…) are set on it, never on `:root`; drag cursor classes too. Overlays (tooltip, toasts, menus, popovers, modal, drag label and chip, drop zone) are `position: absolute` children of it, positioned from `host.getBoundingClientRect()` (`hostBox`, `placeAt` in `viewer/ui.ts`), so an offset, transformed or `contain`ed ancestor does not shift them (`overflow: clip` on the element keeps them inside it). Limit: a _scaling_ transform on an ancestor is not supported (pointer maths assume CSS pixels = client pixels).
- **Shadow roots.** Styles are inside the instance element; `activeEl()` reads the root node's `activeElement`; handlers on `window`/`document` read the real target with `e.composedPath()[0]`.
- **Lifetime.** `c.life` wraps `addEventListener` on `window`/`document` (an AbortController signal), `setTimeout` and `requestAnimationFrame`; `destroy()` runs `hooks.beforeDestroy` (the editor writes the autosave), aborts, clears timers and frames, disconnects the ResizeObserver and removes the element.
- **Which instance gets the keyboard.** Keys, file drag and drop and print go to the _active_ instance: the last one that received a pointer down or focus. Instances tell each other through a `gantt:activate` event on `document`.
- **Gestures** run through one drag controller (`viewer/drag.ts`): `pointermove` only stores the position, a frame loop calls the gesture's `update()` (preview on the dragged elements only), and the document changes once, on release. Window listeners and pointer capture keep a gesture going when the pointer leaves the instance; the cursor shape outside the instance is up to the browser.

## The editor

`createEditor(container, { autosaveKey, title, project })`. Options: `autosaveKey` (default `gantt.autosave.v2`; `null` for none), `title` (write `document.title`), `project` (a file, text or object, to open instead of the autosave or the sample). Handle: `{ element, destroy(), destroyed, active, debug }`; `debug` is the test surface that `src/app/debug-api.ts` turns into `window.ganttApp` (not a public API).

Every document change goes through `mutate(c, fn)` (`editor/model.ts`): snapshot, edit, re-index and summaries, undo record when the canonical form changed, autosave, render. The edits themselves are in `core/commands.ts` and return a `Problem` when refused (`messageFr(problem)` is shown). View preferences (zoom, widths, folding, pins, theme) are not document changes: they go through `hooks.viewChanged` (autosave only).

## The read-only viewer

`createViewer(container, { project, title })` (`viewer/viewer.ts`): a plan you can scroll, zoom (buttons, Ctrl+wheel, pinch), fit, pan (touch), fold, filter, hover, select (click, Ctrl/Shift, arrows), inspect (details panel, read-only), pin as a view state, resize grid and columns, switch theme and export as PNG. It writes nothing anywhere: no autosave, no file, and the document it was given stays as it was (checked). It has no editor and no io code. Print and an autosave of the view state are left for the viewer milestone.

## Core

Core functions take what they work on as parameters: the project, its index, the settings, the undo stacks. What is impure is injected: today's date (`today: DayNumber`) and id generation (`newId`, from `createIdGenerator()`). Core never reads a clock, `Math.random`, storage or the DOM. The index (`ProjectIndex`) is filled in place by `indexProject`; an instance keeps one for its lifetime.

## The file format

`core/format.ts`: `readProject(textOrObject, { today, newId })` and `writeProject(project)`. Format 2 is current; version 1 files and autosaves are still read.

- **Reading**: parse, version checks, then `MIGRATIONS[v]` step by step up to the current version, then one strict validation of the current version, which builds the project. A newer version is refused with a clear message; unknown fields are ignored. Errors are `FormatError` with `code` and `params`; `message` is the French text (unchanged from the original app for every version 1 error).
- **Writing** is deterministic, for diffs and version control: fixed key order, one task, dependency or marker per line in document order, no volatile field, LF, final newline. Summary rows (groups, tasks with children) are written with null dates and progress 0, since they are derived: moving a task changes one line. Folding and pinning are in a `view` block, not on the tasks.
- **Schema**: `src/core/gantt.schema.json` (JSON Schema 2020-12) describes format 2 and is copied to `dist/` by the build. `tests/unit/core/format.test.ts` checks that schema and loader agree on the corpus in `tests/fixtures/format/`: `valid/` and `v1-to-v2/` (both accept), `invalid/` (both refuse), `invalid-semantic/` (the schema accepts, the loader refuses: unique ids, parents, cycles, date order). `v1/` holds real files saved by the original app (`scripts/make-v1-fixtures.mjs`).
- **Autosave** (`io/autosave.ts`): key `gantt.autosave.v2`. The original app's key `gantt.autosave.v1` is read only when there is no v2 entry, and never written: the original app cannot read format 2, and both share `localStorage` when opened from `file://`. The unset timeline range is `NaN` in memory and `null` in the autosave, as before.
- **Changing the format**: bump `FORMAT_VERSION` (`core/project.ts`), add `MIGRATIONS[old]`, update the reader, the writer and the schema, add fixtures (a real file of the old version, and its expected conversion in a `vN-to-vM/` folder).

## Changing code

Keep behaviour changes and refactors apart. If you find a bug while moving code, pin the current behaviour in a test, say so in a comment, and report it. Run `npm run check`, then `PARITY_STRICT=1 npm run test:e2e` (all four browsers) and `npm run test:perf`. The parity reporter must still print `PARITY OK` with 234 checks in Chromium and 229 in Firefox/WebKit. The hot paths (drag frame, preview painting, virtualised window drawing) must not gain work per frame.

## Build output

`vite build` (Vite 8, Rolldown) produces one chunk, plus `dist/gantt.schema.json`, copied after the bundle is written (`scripts/vite/ship-file.ts`); `scripts/vite/single-file.ts` inlines it into the page as `<script type="module">` at the end of `<body>`, inlines the CSS as `<style>`, and fails the build if any other file would be emitted, if the CSS contains `</style`, or if the script contains `<!--` or `<script`. It escapes `</script` as `<\/script`. CSS is imported as strings (`?inline`) and injected into the instance element.

- **No syntax lowering** (`target: 'esnext'`): the code ships as written.
- **Not minified.** The page source and the stack traces in a user's bug report stay readable. Revisit with the size budgets (the viewer is where size matters).
- Rolldown reprints the code and turns top-level `const`/`let` into `var` (module scope, not global). Correct code behaves the same. One difference: a use before initialisation gives `undefined` in the bundle where the dev server throws.

## Tests

- `tests/unit/` (Vitest, Node): `core/` modules, and the layer lint rule. Quirks of the original behaviour that the tests pin (instead of fixing them) have test names starting with `PINNED QUIRK`.
- `tests/pages/` (built by the e2e global setup into `dist-test/`, never shipped): `two.html` (two editors side by side, no autosave), `shadow.html` (one editor in a shadow root), `framed.html` (an editor in an offset, transformed, `contain`ed container), `readonly.html` (the viewer; `?framed` puts it in such a container). `probe.ts` records the listeners on `window`/`document` and the pending timers, to check `destroy()`. `vite.pages.config.ts` builds one page per run (`GANTT_TEST_PAGE`).
- `tests/e2e/` (Playwright Test, Chrome, Edge, Firefox, WebKit): the 234 original browser checks against `dist/gantt.html` from `file://`, plus tests added since: `instances.spec.ts` (independence of two instances, shadow root, destroy and re-mount), `format-compat.spec.ts` (format 1 file and autosave), `readonly.spec.ts` (the viewer works and cannot edit; its bundle has no editor or io code, and its size), `editor.spec.ts` (working-days drag move pinned as a calendar shift; overlays and a drag released outside, in a framed container). The parity reporter counts the added checks apart ("+ N checks outside the legacy sections"). Specs reach the app only through `window.ganttApp`.
- `reference/gantt-0.html` is the original single file, kept as a baseline. `GANTT_URL=reference/gantt-0.html npx playwright test` runs the same suite against it (a shim in `tests/e2e/helpers.ts` builds the new `ganttApp` members from its globals). Use it when you change a spec, to check that the spec still means what it meant.
