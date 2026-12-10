# Gantry

Gantry is a Gantt chart editor that is one HTML file. It opens from disk in a browser, with no server, no account and no network access. It saves plans as JSON files that can be kept in version control, and it shows them read-only in other web pages, wikis and MkDocs sites.

![The editor with its example project](docs/images/editor.png)

What it does:

- **Plans**: tasks, groups up to 7 levels deep, milestones, and dependencies that can shift successors automatically.
- **Calendar**: optional working days (Monday to Friday), markers, and the today line.
- **Agile planning**: an effort per task (story points or person-days) with sums, custom columns (text, number, list), and iterations: planning increments and sprints, generated as a cadence, shown under the dates, with computed PI and Sprint columns.
- **View**: pinned rows, columns to show, hide, reorder and resize, zoom from days to quarters, search and filters (owner, iterations, custom columns).
- **Files**:
  - undo and redo;
  - save and open `.gantt.json` files, written directly in Chrome and Edge, downloaded elsewhere;
  - import and export Microsoft Project XML files (MSPDI), for Project, ProjectLibre, GanttProject and other tools;
  - autosave in the browser.
- **Exports**: PNG, Excel (.xlsx), CSV, Microsoft Project (XML), print and PDF.
- **Interface**: French or English, light or dark (following the system by default).
- **Read-only viewer**: one script for other pages. It scrolls, zooms, searches and filters, folds, shows a task's details and exports a PNG. It takes the host page's colours through CSS tokens and adapts to narrow columns.
- **Validation**: a command-line checker for plan files in CI.

![A plan shown read-only in a narrow documentation column](docs/images/viewer.png)

![Planning increments and sprints under the dates, with the Sprint column and the effort per task](docs/images/sprints.png)

## Use it

1. Download `gantt.html` from the latest release.
2. Open it in Chrome, Edge, Firefox or Safari. It starts with an empty plan; **Load the example** opens a demo project.
3. Save your plan with Ctrl+S, and open it again with Ctrl+O.

The [user guide](docs/guide.md) ([en français](docs/guide.fr.md)) covers the features and the keyboard shortcuts.

## Show a plan in another page

Put the plan file next to the page and add:

```html
<div class="gantt-view" data-src="plans/project.gantt.json"></div>
<script src="gantt-viewer.js"></script>
```

The viewer takes its height from the plan, fits narrow columns and follows the system's light or dark setting (in MkDocs, the site's palette). It also works as an iframe (`gantt-viewer.html?src=…`) and in MkDocs (two files, `integrations/mkdocs/`). [docs/EMBEDDING.md](docs/EMBEDDING.md) has the options, the JavaScript API, MkDocs, security and Content-Security-Policy notes. `gantt-validate.mjs` checks plan files in a CI job.

The file names are generic (`gantt-*`, the `GanttViewer` global, the `--gantt-*` CSS tokens), so a page that uses them does not depend on the product name. A release has:

| File                          | What                                                                 |
| ----------------------------- | -------------------------------------------------------------------- |
| `gantt.html`                  | the editor                                                           |
| `gantt-viewer.js`             | the read-only viewer and embed                                       |
| `gantt-viewer.html`           | the viewer as a standalone page                                      |
| `gantt-validate.mjs`          | the plan-file checker (Node 22)                                      |
| `gantt.schema.json`           | the JSON Schema of the file format ([specification](docs/FORMAT.md)) |
| `gantry-mkdocs-<version>.zip` | the MkDocs glue and page template                                    |
| `LICENSE`                     | the licence                                                          |
| `SHA256SUMS.txt`              | checksums                                                            |

## Build and test

Node 22.12 or later:

```sh
npm install
npm run build     # dist/: gantt.html, gantt-viewer.js, gantt-viewer.html, gantt-validate.mjs, gantt.schema.json
npm run check     # type-check, lint, unit tests, build, size budgets
npm run test:e2e  # the browser suite in Chrome, Edge, Firefox and WebKit
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the set-up (browsers, Python for the MkDocs checks), the layer rule, strings and languages, file-format changes, the tests and their run times, and the size budgets. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the code.

## Status

- Version 1.2.0. The built files are on the [releases page](https://github.com/quentinbaradat/gantry/releases). See [CHANGELOG.md](CHANGELOG.md), including what changed from the original single-file app.
- Plans are saved in format 4 since 1.2.0, specified in [docs/FORMAT.md](docs/FORMAT.md) and meant to be the last breaking one: later versions add to it, and keep what they do not know. Files of formats 1 to 3 (1.0, 1.1 and the original app) still open. Versions 1.0 and 1.1 cannot open format 4 files: update a wiki's viewer before publishing plans saved by 1.2.
- Microsoft Project XML: the exported files are valid against Microsoft's published schema (Project 2007, `mspdi_pj12.xsd`), and the import was tried on files written by Microsoft Project and by other tools. No exported file has been opened in Microsoft Project, ProjectLibre or GanttProject yet.
- Tested:
  - in current Chrome, Edge, Firefox and WebKit, on Windows;
  - the MkDocs integration with MkDocs 1.6 and Material 9.8.

  Material announces its end of life for May 2027.

- The CI, release and Pages workflows (`.github/workflows/`) are written to run the same suites on Linux. They have not run from this repository yet.
- Accessibility: keyboard use and the structure exposed to assistive technology are tested, and axe-core finds no violation in the tested states. No screen reader has been tried. See [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).
- The project plan and its decisions are in [PLAN.md](PLAN.md).
- The package is not published to npm (`"private": true`; the npm name `gantry` belongs to another project). Use the release files.

## Documentation

- [User guide](docs/guide.md) / [Guide d'utilisation](docs/guide.fr.md)
- [Embedding](docs/EMBEDDING.md): the viewer in web pages, iframes and MkDocs
- [Theming](docs/THEMING.md): the `--gantt-*` tokens
- [Accessibility](docs/ACCESSIBILITY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## Licence

MIT, see [LICENSE](LICENSE). Each built file starts with a one-line licence notice.
