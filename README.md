# gantt-planner

A Gantt planning tool delivered as one self-contained HTML file, in French or English (the browser's language by default; a switch in the toolbar). It opens from disk with no server and no network access, edits a plan, saves and opens it as JSON, autosaves in the browser's `localStorage`, and exports PNG, CSV and XLSX or prints.

Project files (`.gantt.json`) are written in format 2, described by `gantt.schema.json` (shipped next to the page in `dist/`). Format 1 files and autosaves from earlier versions still open; the earlier versions cannot open format 2 files. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#the-file-format).

## Build

Requires Node 22.12 or later. Run `npm install` once (build and test tools only; the page has no runtime dependency).

```sh
npm run dev      # dev server on src/ (opens /app/index.html), reloads on change
npm run build    # dist/gantt.html (the editor, one self-contained file), dist/gantt.schema.json,
                 # dist/gantt-viewer.js (the read-only viewer and embed, one minified script),
                 # dist/gantt-viewer.html (the viewer as a standalone page, for iframes),
                 # dist/gantt-validate.mjs (checks plan files, for CI)
```

Plans can be shown read-only in other pages: a `<div class="gantt-view" data-src="plans/x.gantt.json">` and one script tag, an MkDocs site (two files, `integrations/mkdocs/`), or an iframe. See [docs/EMBEDDING.md](docs/EMBEDDING.md).

The code is strict TypeScript in layers (`src/core`, `render`, `viewer`, `embed`, `io`, `editor`, `cli`, `app`). `createEditor(container, options)` (`src/editor/editor.ts`) builds an independent editor inside any element (also inside a shadow root) and returns a handle with `destroy()`; `createViewer(container, { project })` (`src/viewer/viewer.ts`) builds a read-only chart from the same base, without the editing and file code; host pages load it from `dist/gantt-viewer.js` (`GanttViewer.createViewer`). Both take `lang: 'fr' | 'en'` and `theme: 'auto' | 'light' | 'dark'`; host pages can restyle them with `--gantt-*` CSS tokens ([docs/THEMING.md](docs/THEMING.md)). [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the layers, the instance context and its hooks.

`reference/gantt-0.html` is the original single file, kept as a baseline for comparison (see Tests).

## Tests

Unit tests use Vitest in Node (`tests/unit/`); file fixtures are in `tests/fixtures/`. Browser tests use Playwright Test (`tests/e2e/`) against `dist/gantt.html` opened from `file://` (built automatically; set `GANTT_URL` to a URL or a path to test another page, e.g. `GANTT_URL=reference/gantt-0.html`).

```sh
npx playwright install firefox webkit   # once; the chrome and msedge projects use the installed Chrome and Edge
npm run check            # typecheck + lint (ESLint, Prettier) + unit tests + build + size budgets
npm run test:unit        # unit tests only
npm test                 # check + browser tests in Chrome
npm run test:e2e         # all projects: chrome, msedge, firefox, webkit (about 10 minutes)
npm run test:e2e:webkit  # one project (also :chrome, :msedge, :firefox)
npm run test:perf        # only the @perf timing budgets
npm run mkdocs:build     # the MkDocs example in its four test variants (needs Python, see below)
npm run test:mkdocs      # the MkDocs integration, four browsers (skipped if not built)
```

The MkDocs checks need Python 3 with the pinned MkDocs and Material: `python -m venv integrations/mkdocs/.venv`, then `integrations/mkdocs/.venv/Scripts/python -m pip install -r integrations/mkdocs/example/requirements.txt` (`bin/python` outside Windows). `scripts/mkdocs-example.mjs` finds that virtualenv (or `MKDOCS_PYTHON`). CI runs them in the `mkdocs` job.

- The suite is the 234 checks of the original script (229 outside Chromium: touch input and PDF need Chromium and are reported as skipped), plus checks added since (format 1 compatibility; several instances, shadow root and `destroy()`; the read-only viewer and its bundles; the editor in a transformed container; the English UI and the language switch; host page isolation and themes; the embed, the standalone page and the CLI over http (`tests/embed/`, served by `scripts/serve.mjs`); the timeline header of a newly opened file; the dialog focus trap; on test pages built from `tests/pages/` into `dist-test/`). Each check is a named soft assertion; a reporter prints, per project, the checks run per legacy section against `tests/e2e/parity/legacy-checks.json`, the added checks apart, and the console errors.
- Specs reach the page only through `window.ganttApp`, a test and debug surface (`src/app/debug-api.ts`), not a public API.
- It runs on one worker: the drags use real pointer input and two checks are timing budgets.
- `@perf`: 600-task full render (median < 40 ms) and drag work per frame (p95 < 10 ms). `PERF_SLACK` multiplies both (CI uses 2). The test retries twice; a pass after a retry shows as flaky.
- Screenshots, downloads and the report go to `test-results/` and `playwright-report/`.
- `tests/tools/excel/`: local-only checks that need Excel on Windows. `tests/legacy/` holds the original script, superseded by `tests/e2e`.

## Plan

See [PLAN.md](PLAN.md) for goals, target architecture and phases.
