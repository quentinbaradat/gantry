# Architecture

The product is one self-contained page, `dist/gantt.html`: inline CSS and JavaScript, no network request, opened from `file://`. It is built by Vite from `src/`. Most of the code is still the original script (`src/legacy/`), which is being moved piece by piece into typed, tested modules. This document is the handoff for that work; the plan behind it is [PLAN.md](../PLAN.md).

## Layers

```
src/
  core/     No DOM, no Node: the document and its rules. Runs and is unit-tested in Node.
            dates, colors, text, model (types), ids, project (new projects and tasks),
            project-index (hierarchy, dependencies, queries), schedule, history (undo),
            commands (document edits), messages (problem codes, French text),
            format (file reading/writing), gantt.schema.json.
  render/   DOM + SVG, no editing. Today: element lookup ($, $$), text measurement.
  viewer/   (phase 3) read-only shell.
  editor/   (phase 2) everything that changes the plan.
  io/       (phase 2) files, autosave, CSV, XLSX, PNG, print.
  i18n/     (phase 2) UI strings.
  app/      The editor page: index.html, main.ts (creates the instance), debug-api.ts (window.ganttApp).
  legacy/   The rest of the original script, not yet migrated.
```

Import rule (PLAN.md §4.1). The ESLint rule `layers/imports` (`scripts/eslint-layers.mjs`) enforces it for all of `src/`, from this table:

| Layer      | May import                                              |
| ---------- | ------------------------------------------------------- |
| core, i18n | itself only (no packages, no `node:` modules)           |
| render     | core, i18n                                              |
| viewer     | render, core, i18n                                      |
| io         | viewer, render, core, i18n                              |
| editor     | io, viewer, render, core, i18n                          |
| legacy     | every layer except app                                  |
| app        | everything; it is the only layer that may import legacy |

In addition, `src/core/tsconfig.json` has no DOM library and no Node types, so `document`, `HTMLElement` or `process` in core is a type error.

## The legacy scope: one factory, one instance per call

The original script was seven sections sharing one global scope; they call each other in both directions. They now share the scope of one function instead: `createInstance(container, options)` in `src/legacy/scope.js`. Each call builds one independent editor.

- The `//#include 02-model.js` … `//#include 07-boot.js` lines inside the factory are replaced by the section files' text at build time and in the dev server (`scripts/vite/legacy-scope.ts`, with a line source map). Top-level `let`/`const` of the sections are locals of the call: there is no module-level mutable state.
- **DOM ownership.** The factory creates the instance element (`<div class="gantt">`) in the container, fills it with `shell.html` (the former page body) and a `<style>` with `styles.css`, and defines `$`/`$$` as queries scoped to that element. The page shell (`src/app/index.html`) only has an empty `#host`. Theme and custom properties (`--gw`, `--cols`…) are set on the instance element, never on `:root`/`<html>`; drag cursor classes too. Menus, popovers, toasts, the modal and the drag tooltip are children of the instance element (`position: fixed`, so do not give it a `transform`).
- **Shadow roots.** The container may be inside a shadow root: styles are inside the instance element, `activeEl()` reads the root node's `activeElement`, and handlers on `window`/`document` read the real target with `e.composedPath()[0]` (keyboard, outside clicks closing menus).
- **Lifetime.** Listeners on `window`/`document` are added with `listen()` (an AbortController signal); `setTimeout`/`requestAnimationFrame` inside the factory are tracked wrappers; the ResizeObserver is kept. `handle.destroy()` flushes the autosave, aborts, clears timers and frames, disconnects the observer and removes the instance element.
- **Which instance gets the keyboard.** Keyboard shortcuts, file drag and drop and print go to the _active_ instance: the last one that received a pointer down or focus (the newest one until then). Instances tell each other through a `gantt:activate` event on `document`, so there is no shared registry.
- **Options**: `autosaveKey` (default `gantt.autosave.v2`; `null` for none), `title` (whether to write `document.title`; the app page sets it), `project` (a file to open instead of the autosave or the sample).
- **Handle**: `{ element, destroy(), destroyed, active, debug }`. `debug` is the test surface; `src/app/debug-api.ts` turns it into the `window.ganttApp` of the app page. Types: `src/legacy/scope.d.ts`.
- At its top, `scope.js` **imports** what has already moved out of legacy. The legacy `.js` files are not type-checked, linted or formatted. Do not add new code there.
- A name declared in a section must not collide with the factory's own locals (`host`, `listen`, `active`, `opts`…): the bundler reports it as a redeclaration.

## Core and the legacy wrappers

Core functions take what they work on as parameters: the project, its index, the settings, the undo stacks. What is impure is injected: today's date (`today: DayNumber`) and id generation (`newId`, from `createIdGenerator()`). Core never reads a clock, `Math.random`, storage or the DOM.

Legacy still owns the state (`P`, `idx`, `S`, `V`) and keeps its function names as thin wrappers that bind it, for example `const T = id => IX.getTask(idx, id)` or `function moveTasks(ids, tg) { mutate(() => CMD.moveTasks(P, idx, ids, tg)); }`. A command in `core/commands.ts` changes the document only; the wrapper wraps it in `mutate` (snapshot, re-index, summaries, undo record, autosave, render) and does the UI follow-up (selection, scrolling, focus, toasts). Refused edits come back as a `Problem` (`{ code, params }`); legacy shows `messageFr(problem)`.

The index (`ProjectIndex`) is filled in place by `indexProject`: legacy keeps one `idx` object for the whole session, and `pushFrom` re-indexes before it runs, as before.

## The file format

`core/format.ts`: `readProject(textOrObject, { today, newId })` and `writeProject(project)`. Format 2 is current; version 1 files and autosaves are still read.

- **Reading**: parse, version checks, then `MIGRATIONS[v]` step by step up to the current version, then one strict validation of the current version, which builds the project. A newer version is refused with a clear message; unknown fields are ignored. Errors are `FormatError` with `code` and `params`; `message` is the French text (unchanged from the original app for every version 1 error).
- **Writing** is deterministic, for diffs and version control: fixed key order, one task, dependency or marker per line in document order, no volatile field, LF, final newline. Summary rows (groups, tasks with children) are written with null dates and progress 0, since they are derived: moving a task changes one line. Folding and pinning are in a `view` block, not on the tasks.
- **Schema**: `src/core/gantt.schema.json` (JSON Schema 2020-12) describes format 2 and is copied to `dist/` by the build. `tests/unit/core/format.test.ts` checks that schema and loader agree on the corpus in `tests/fixtures/format/`: `valid/` and `v1-to-v2/` (both accept), `invalid/` (both refuse), `invalid-semantic/` (the schema accepts, the loader refuses: unique ids, parents, cycles, date order). `v1/` holds real files saved by the original app (`scripts/make-v1-fixtures.mjs`).
- **Autosave**: key `gantt.autosave.v2`. The original app's key `gantt.autosave.v1` is read only when there is no v2 entry, and never written: the original app cannot read format 2, and both share `localStorage` when opened from `file://`.
- **Changing the format**: bump `FORMAT_VERSION` (`core/project.ts`), add `MIGRATIONS[old]`, update the reader, the writer and the schema, add fixtures (a real file of the old version, and its expected conversion in a `vN-to-vM/` folder).

## Recipe: move code out of legacy

1. **Pick** a binding, or a small cluster, whose dependencies are already outside legacy. Find its uses: `grep -nw name src/legacy/*.js`. Something that reads `P`, `S`, `V` or `idx` cannot move as is: it must take them as parameters (this is how the globals become the explicit context of PLAN.md §4.2).
2. **Move** it to `src/<layer>/<module>.ts`, typed under the strict settings. Keep the behaviour exactly: no fixes in the same change. If you find a bug, pin the current behaviour in a test, say so in a comment, and report it.
3. **Test** it in `tests/unit/<layer>/<module>.test.ts` (Vitest, Node).
4. **Import** it in the header of `src/legacy/scope.js`, under the same name.
5. **Delete** it from the section file.
6. If the browser tests used it, give them access through `window.ganttApp` (`src/app/debug-api.ts`), only if they really need it.
7. **Run** `npm run check`, then `PARITY_STRICT=1 npm run test:e2e` (all four browsers) and `npm run test:perf`. The parity reporter must still print `PARITY OK` with 234 checks in Chromium and 229 in Firefox/WebKit.

Pitfalls:

- An import is read-only. A `let` that legacy reassigns (`P = …`, `seq`, the drag state `D`) cannot simply move: put it in an object, or export a setter, and change the assignments in legacy deliberately.
- Imports: named imports, or a namespace used only for member access (`IX.getTask(…)`): the bundler then resolves the names statically (checked in the milestone 2 bundle: no namespace object). Using a namespace as a value (passing it, `Object.keys(ns)`) makes the bundler build a runtime object.
- A legacy wrapper and its core function often share a name (`moveTasks`, `pushFrom`): import the core module as a namespace (`CMD`, `SCHED`…) rather than renaming the legacy function, which other sections and the tests call.
- Code that runs when a section is evaluated (top-level statements: event listeners, the SVG style injection in 03-rendering.js, the DOM lookups such as `const sc = $('#scroller')`) runs once per instance, in section order, after the shell is built. Moving it out means giving it the instance (its element, `listen`, its state) explicitly.

## Build output

`vite build` (Vite 8, Rolldown) produces one chunk, plus `dist/gantt.schema.json`, copied after the bundle is written (`scripts/vite/ship-file.ts`); `scripts/vite/single-file.ts` inlines it into the page as `<script type="module">` at the end of `<body>`, inlines the CSS as `<style>`, and fails the build if any other file would be emitted, if the CSS contains `</style`, or if the script contains `<!--` or `<script`. It escapes `</script` as `<\/script`.

- **No syntax lowering** (`target: 'esnext'`): the code ships as written, as the original did.
- **Not minified.** The minified page is 149 KB against 218 KB (milestone 2). For a file opened from disk the gain is small. Unminified, the page source and the stack traces in a user's bug report stay readable, and nothing gets renamed while most code still shares one scope. Revisit with the size budgets of phase 2 (the viewer is where size matters).
- Rolldown reprints the code and turns top-level `const`/`let` into `var` (module scope, not global). Correct code behaves the same. One difference: a use before initialisation gives `undefined` in the bundle where the dev server throws.

## Tests

- `tests/unit/` (Vitest, Node): `core/` modules, and the layer lint rule. Quirks of the original behaviour that the tests pin (instead of fixing them) have test names starting with `PINNED QUIRK`.
- `tests/pages/` (built by the e2e global setup into `dist-test/`, never shipped): `two.html` (two editors side by side, different projects, no autosave) and `shadow.html` (one editor in a shadow root). `probe.ts` records the listeners on `window`/`document` and the pending timers, to check `destroy()`. `vite.pages.config.ts` builds one page per run (`GANTT_TEST_PAGE`).
- `tests/e2e/` (Playwright Test, Chrome, Edge, Firefox, WebKit): the 234 original browser checks against `dist/gantt.html` from `file://`, plus tests added since (`instances.spec.ts`: independence of two instances, shadow root, destroy and re-mount; `format-compat.spec.ts`: a format 1 file and a format 1 autosave from the original app). The parity reporter counts the added checks apart ("+ N checks outside the legacy sections"). Specs reach the app only through `window.ganttApp`, the test and debug surface in `src/app/debug-api.ts` (not a public API).
- `reference/gantt-0.html` is the original single file, kept as a baseline. `GANTT_URL=reference/gantt-0.html npx playwright test` runs the same suite against it (a shim in `tests/e2e/helpers.ts` builds the new `ganttApp` members from its globals). Use it when you change a spec, to check that the spec still means what it meant.
