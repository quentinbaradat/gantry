# Gantt planner — project plan

Status: phases 0 to 4 done (2026-12-10), except what needs GitHub: the repository is not pushed, the CI and release workflows have never run, and no release is tagged. Name: Gantry. Licence: MIT. Sections 1 to 6 are the original proposal; where the implementation ended up different, a line starting with **As built** says so. The current description of the code is `docs/ARCHITECTURE.md`; the embedding guide is `docs/EMBEDDING.md`.

## 1. Where we start from

- One deliverable, `gantt.html` (2,723 lines, ~198 KB): editor, exports (PNG, CSV, XLSX, print), autosave, French UI. No dependency, opens from `file://`.
- The code is one script with seven sections (utilities, model, rendering, interactions, panels, persistence, boot). All state lives in four globals (`P`, `S`, `V`, `idx`), referenced about 600 times.
- **The split sources and the 234-check browser test suite no longer exist on disk.** They lived in a temporary folder that Windows has since cleaned. `gantt.html` is intact and is the only source of truth. The test suite can be rebuilt from the session transcript, which still exists; that is the first job of phase 0.
- The folder is not a git repository.

## 2. Goals

1. Keep the product promise: **one `.html` file**, no server, no network, no runtime dependency.
2. Make the code maintainable: several source files, typed, tested, built into that single file.
3. Add a **read-only viewer** that displays a saved `.gantt.json` inside a wiki page (MkDocs first), browsable: scroll, zoom, collapse, filter, task details.
4. Make the JSON file a stable, documented, versioned format, since it will now live in a docs repository and be read by two programs.

Not goals for 1.0: multi-user editing, a server, accounts, resource levelling, MS Project import. See the backlog in section 9.

## 3. What gets shipped

| Artifact | What it is | Used by |
|---|---|---|
| `gantt.html` | The editor, single file, as today | Anyone planning; opened from disk |
| `gantt-viewer.js` | Read-only viewer, one script with its CSS inside | Wiki pages (MkDocs, any static site) |
| `gantt-viewer.html` | The viewer as a standalone page, `?src=plan.gantt.json` | `<iframe>` in wikis that forbid scripts |
| `gantt.schema.json` | JSON Schema of the file format | Validation in CI, editor tooling |
| `gantt-validate.mjs` | Command-line validator and canonical formatter for plan files (added during the work) | CI of a docs repository |
| `integrations/mkdocs/` | Glue script, template override, working example site | Wiki maintainers |

All built from one codebase by one command.

## 4. Architecture

### 4.1 Layers

```
src/
  core/      No DOM. Runs in Node. Dates, model types, indexes, scheduling rules,
             commands (add, move, indent…), undo history, file format, statistics.
  render/    DOM + SVG, no editing. Timeline scale, grid, bars, arrows, markers,
             pinned rows, virtualisation, theme, SVG export.
  viewer/    Read-only shell: mount(element, { src | data, options }).
  editor/    Everything that changes the plan: drag controller, keyboard,
             inline editing, panels, column resizing.
  io/        Files, autosave, CSV, XLSX (zip + workbook), PNG, print.
  i18n/      UI strings (French today), one file per language.
  app/       Boot code of the standalone editor.
```

Dependency rule, enforced by lint: `core` imports nothing; `render` imports `core`; `viewer` imports `render` + `core`; `editor` and `io` may import all of those; nothing imports `editor` except `app`. This is what keeps the viewer small: it never pulls in editing code.

### 4.2 The one hard refactoring

Globals must become an **instance**. Today there is one plan per page; a wiki page can show several viewers, so each needs its own state. Every function that reads `P`, `S`, `V` or `idx` has to receive a context object instead. This is mechanical but touches most of the code, and it is the main risk of the project (section 8).

### 4.3 Choices

- **TypeScript, strict.** The model has enough invariants (dates as day numbers, nullable group dates, dependency graph) that types pay for themselves.
- **No UI framework.** The rendering is hand-virtualised and the drag path is tuned to stay within a frame on 600 tasks. A framework would add size and put that at risk for little gain.
- **Zero runtime dependencies**, as today. Build-time dependencies only.
- **Vite** for the dev server and builds (single-file plugin for `gantt.html`, library mode for the viewer), **Vitest** for unit tests, **Playwright Test** for browser tests, ESLint + Prettier.

## 5. File format

- Keep `format: "gantt-planner"`, `version: 1` and today's strict loader (French error messages, cycle checks, colour and id sanitising).
- Add a **migration chain**: each format version has a function that upgrades the previous one. The loader accepts older files, refuses newer major versions with a clear message, and ignores unknown fields.
- **Deterministic output**: fixed key order, one task per line, stable ids. The file will be committed to git next to the wiki, so a one-day change should produce a one-line diff.
- Publish `gantt.schema.json` and test that the schema and the loader agree on a corpus of valid and invalid files.
- Decide what view state belongs in the file. Today `pinned` is saved and `collapsed` is not treated as a change. For the wiki, both are useful as the default view; they should be kept but written in a separate `view` block so they do not clutter task diffs.

## 6. Read-only viewer and MkDocs

### 6.1 Behaviour

- Same rendering as the editor: grid, bars, arrows, markers, today line, pinned rows, zoom levels, fit, filter, collapse and expand, light and dark.
- Clicking a task opens a read-only details panel (dates, owner, progress, notes, predecessors).
- Nothing is editable, nothing is written to `localStorage` except view preferences.
- Optional buttons, off by default: download the JSON, export PNG. XLSX export stays in the editor unless you want it in the wiki (it adds weight).
- **As built:** PNG export is on by default (decision 4), JSON download off. View preferences are remembered per plan URL in `sessionStorage`, not `localStorage`.
- Rendered in a **shadow root**, so wiki CSS cannot break the chart and the chart cannot leak styles into the wiki.
- Height: fits its rows up to a maximum, then scrolls inside; a full-screen button for large plans.
- Load failures (missing file, invalid JSON, newer format) show a readable message in place of the chart.

### 6.2 Three ways to embed

**A. Block inside any Markdown page** (the default):

```yaml
# mkdocs.yml
extra_javascript:
  - assets/gantt-viewer.js
```

```html
<div class="gantt-view" data-src="plans/portail.gantt.json" data-height="480"></div>
```

**B. Full-page planning, through a template override** (what you described):

```yaml
# mkdocs.yml
theme:
  custom_dir: overrides
```

```markdown
---
template: planning.html
planning: plans/portail.gantt.json
---
```

`overrides/planning.html` extends the theme's `main.html`, replaces the content block with the viewer at full width, and resolves the path with MkDocs' own `url` filter.

**As built:** `extra_javascript` lists two files, `gantt-viewer.js` and the glue `gantt-mkdocs.js`. `data-height` takes a CSS length (`480px`). The `planning` path is resolved by the glue against the site root, which it reads from the theme; no base-template edit is needed. One template serves Material and the built-in themes.

**C. `<iframe src="gantt-viewer.html?src=…">`** for wikis that do not allow scripts.

### 6.3 Points to get right, each covered by a test on the example site

- **Paths.** Raw HTML attributes are not rewritten by MkDocs, and pages move one level down with directory URLs. Rule: `data-src` is written relative to `docs/`; the site root is passed to the viewer once from the base template. To be validated with `use_directory_urls` on and off, and with the site hosted under a sub-path.
- **Material instant navigation.** Pages change without a reload, so the viewer must mount on each navigation and dispose of the previous instances.
- **Theme.** Follow the wiki's light/dark switch (Material's colour scheme attribute, `prefers-color-scheme` elsewhere).
- **`mkdocs serve` and production** both serve over HTTP, so `fetch` works. A page opened from disk cannot fetch; for that case the JSON can be inlined in a `<script type="application/json">`.
- **Search and no-JavaScript.** The chart is invisible to the wiki search. Optional later step: a small MkDocs hook that also writes a plain task table into the page.
- **Version skew.** The wiki's viewer may be older than the editor that saved the file; section 5's version rules cover it.

**As built:** the theme follows Material's colour scheme (or Bootstrap's in the built-in themes) and maps the site's colours and font onto the viewer. Inline JSON must be in a `<template>` under Material instant navigation, which re-runs inline `<script>` elements; add `data-search-exclude` to keep it out of the search index. Material 9.8 announces its end of life for May 2027 (successor: Zensical); the glue script is the only Material-specific part.

### 6.4 Authoring workflow

Open `docs/plans/x.gantt.json` in `gantt.html`, edit, save back to the same file, commit. The wiki rebuild shows the new plan. CI validates every `*.gantt.json` with `gantt-validate.mjs`, which runs the real loader (it also catches cycles, which the schema cannot).

## 7. Phases

Each phase ends with a working `gantt.html` and green tests. No phase changes behaviour unless it says so.

### Phase 0 — Safety net
- `git init`; move everything into the project folder (nothing of value outside it again).
- Split `gantt.html` back into source files along its seven sections; a build that reproduces the current file byte for byte.
- Rebuild the browser test suite from the session transcript and port it to Playwright Test (Chrome, Edge, Firefox, WebKit).
- CI: build + tests on every push.
- **Done when:** the built file is identical to today's and the suite passes in CI.

### Phase 1 — Core
- Convert to TypeScript. Extract `core/` (dates, model, indexes, scheduling, commands, history, format, statistics) with unit tests in Node.
- Replace the globals with an instance passed explicitly.
- Format work from section 5: migrations, deterministic output, schema.
- **Done when:** `core` has no DOM reference, two plans can be loaded in the same page in a test, browser suite still green.

### Phase 2 — Renderer / editor split
- Separate `render/` (read-only capable) from `editor/` and `io/`.
- Extract UI strings into `i18n/fr.ts`. Move colours and sizes to theme tokens.
- Size budgets checked in CI.
- **Done when:** the renderer can display a plan with the editor code absent from the bundle.

### Phase 3 — Viewer and MkDocs
- `viewer/` with the behaviour of 6.1, the three embeddings of 6.2, the example site and its tests (6.3).
- Integration guide.
- **Done when:** the example MkDocs site builds in CI and browser tests pass on it, with and without Material.

### Phase 4 — Release 1.0
- Keyboard and screen-reader pass on the viewer; performance budget test (600 tasks) kept as a gate.
- User documentation, changelog, versioned release with the built artifacts attached.
- **Done when:** a tagged release exists and a wiki can adopt it by copying two files (as built: two for inline viewers in MkDocs, three with the full-page template, one for any other HTML page).

Phases 1 and 2 are the bulk of the work. Phase 3 is small if 1 and 2 are done properly, and painful if they are not.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Regressions while removing the globals | Phase 0 first; refactor in small steps, suite green after each |
| Drag performance lost in the restructuring | Keep the 600-task timing test as a CI gate from phase 0 |
| The test suite cannot be fully rebuilt from the transcript | Rewrite the missing parts against `gantt.html` before any refactoring |
| XLSX output breaks silently (CI has no Excel) | Validate in CI with LibreOffice headless; keep the real-Excel check as a local script |
| MkDocs theme differences | Test plain MkDocs and Material; keep theme-specific code in the template, not in the viewer |
| WebKit timing check is already intermittent | Investigate in phase 0 rather than carry a flaky gate |

## 9. Backlog after 1.0

Roadmap view (lanes by quarter), baselines and slippage, critical path, dependency types and lag, holidays calendar, English UI, static SVG rendering at wiki build time, MkDocs plugin with a Markdown fence, import from CSV.

## 10. Decisions (taken 2026-12-09)

1. **TypeScript**, strict.
2. **MkDocs theme: Material.** Plain MkDocs must keep working.
3. **GitHub, open source.** CI on GitHub Actions. Name: **Gantry**. Licence: **MIT** (decided 2026-12-10).
4. **Viewer exports: PNG only.**
5. **French and English** from 1.0. Strings are extracted in phase 2 and both languages ship; the language follows the browser, with a manual switch, and the wiki can force it per embed.

Until the name is chosen, code identifiers stay generic (`gantt`), and the product name appears only in `package.json`, the README and the page title, so renaming is a three-line change. The file format id stays `gantt-planner` whatever the name.
