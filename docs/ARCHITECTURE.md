# Architecture

The product is one self-contained page, `dist/gantt.html`: inline CSS and JavaScript, no network request, opened from `file://`. It is built by Vite from `src/`. Most of the code is still the original script (`src/legacy/`), which is being moved piece by piece into typed, tested modules. This document is the handoff for that work; the plan behind it is [PLAN.md](../PLAN.md).

## Layers

```
src/
  core/     No DOM, no Node: dates, colours, text, model types. Runs and is unit-tested in Node.
  render/   DOM + SVG, no editing. Today: element lookup ($, $$), text measurement.
  viewer/   (phase 3) read-only shell.
  editor/   (phase 2) everything that changes the plan.
  io/       (phase 2) files, autosave, CSV, XLSX, PNG, print.
  i18n/     (phase 2) UI strings.
  app/      The editor page: index.html, main.ts (entry), debug-api.ts (window.ganttApp).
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

## The legacy scope

The original script was seven sections sharing one global scope. The sections call each other in both directions (the model calls rendering and panels, rendering reads drag state from interactions, panels call boot), and several register event listeners when they load. Turning each file into an ES module would create import cycles and change the evaluation order. Instead, they stay one scope inside one module:

- `src/legacy/scope.js` is the module. Its `//#include 02-model.js` … `//#include 07-boot.js` lines are replaced, in that order, by the section files' text at build time and in the dev server (`scripts/vite/legacy-scope.ts`, which also emits a line source map so the debugger shows the section files).
- At its top, `scope.js` **imports** what has already moved out of legacy (section 1 is gone: its code is in `core/` and `render/`). The section code uses those names unchanged.
- At its end, `scope.js` **exports** what the typed code needs (`boot`, `P`, `S`, `V`, `serialize`…). Their types are written by hand in `src/legacy/scope.d.ts`. Only `src/app` imports them.
- The legacy `.js` files are not type-checked, linted or formatted. Do not add new code there.

Load order: the moved modules (they have no side effects), then the sections in order (they register their listeners), then `app/main.ts` calls `boot()` and installs `window.ganttApp`.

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
- Named imports only (`import { x }`): a namespace import (`import * as m`) costs a runtime object in the bundle.
- Code that runs when a section loads (top-level statements: event listeners, the SVG style injection in 03-rendering.js, the DOM lookups such as `const sc = $('#scroller')`) depends on the section order and on the DOM being parsed. Keep it in legacy until its section is split.

## Build output

`vite build` (Vite 8, Rolldown) produces one chunk; `scripts/vite/single-file.ts` inlines it into the page as `<script type="module">` at the end of `<body>`, inlines the CSS as `<style>`, and fails the build if any other file would be emitted, if the CSS contains `</style`, or if the script contains `<!--` or `<script`. It escapes `</script` as `<\/script`.

- **No syntax lowering** (`target: 'esnext'`): the code ships as written, as the original did.
- **Not minified.** The minified page is 143 KB against 200 KB. For a file opened from disk the gain is small. Unminified, the page source and the stack traces in a user's bug report stay readable, and nothing gets renamed while most code still shares one scope. Revisit with the size budgets of phase 2 (the viewer is where size matters).
- Rolldown reprints the code and turns top-level `const`/`let` into `var` (module scope, not global). Correct code behaves the same. One difference: a use before initialisation gives `undefined` in the bundle where the dev server throws.

## Tests

- `tests/unit/` (Vitest, Node): `core/` modules, and the layer lint rule.
- `tests/e2e/` (Playwright Test, Chrome, Edge, Firefox, WebKit): the 234 original browser checks against `dist/gantt.html` from `file://`. Specs reach the app only through `window.ganttApp`, the test and debug surface in `src/app/debug-api.ts` (not a public API).
- `reference/gantt-0.html` is the original single file, kept as a baseline. `GANTT_URL=reference/gantt-0.html npx playwright test` runs the same suite against it (a shim in `tests/e2e/helpers.ts` builds the new `ganttApp` members from its globals). Use it when you change a spec, to check that the spec still means what it meant.
