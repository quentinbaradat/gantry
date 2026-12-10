# Contributing to Gantry

## Set-up

- **Node 22.12 or later**, then `npm install`. It installs the build and test tools only; the shipped files have no runtime dependency.
- **Browsers for the browser tests**:
  - `npx playwright install firefox webkit` once;
  - the `chrome` and `msedge` projects use the Google Chrome and Microsoft Edge installed on the machine.
- **For the MkDocs checks only**, Python 3 with the pinned MkDocs and Material:
  1. `python -m venv integrations/mkdocs/.venv`;
  2. `integrations/mkdocs/.venv/Scripts/python -m pip install -r integrations/mkdocs/example/requirements.txt` (`bin/python` outside Windows).

  `scripts/mkdocs-example.mjs` finds that virtualenv, or the interpreter named by `MKDOCS_PYTHON`.

- `npm run dev` serves `src/` with reload. `npm run build` writes `dist/`.

## The code

`docs/ARCHITECTURE.md` describes the layers, the instance context and its hooks, the file format and the build.

### The layer rule

Each folder under `src/` is a layer. A layer imports only from the layers below it:

| Layer    | May import                                                   |
| -------- | ------------------------------------------------------------ |
| `core`   | itself only, and no package; no DOM types (its own tsconfig) |
| `i18n`   | `core`                                                       |
| `render` | `core`, `i18n`                                               |
| `viewer` | `render`, `core`, `i18n`                                     |
| `embed`  | `viewer`, `render`, `core`, `i18n`                           |
| `cli`    | `core`, `i18n` (Node)                                        |
| `io`     | `viewer`, `render`, `core`, `i18n`                           |
| `editor` | `io`, `viewer`, `render`, `core`, `i18n`                     |
| `app`    | all of the above                                             |

- ESLint enforces it (`scripts/eslint-layers.mjs`, rule `layers/imports`), and `tests/unit/lint-layers.test.ts` tests the rule itself.
- The read-only bundle must not contain editor or io code. `tests/e2e/readonly.spec.ts` checks the built file.

### Adding or changing a string

- All user-visible text is in `src/i18n/`. `tests/unit/i18n.test.ts` fails on French text found elsewhere.
- The tables:

  | Table                      | Holds                                                  |
  | -------------------------- | ------------------------------------------------------ |
  | `fr.ts`, `en.ts`           | what the viewer can show, and the file-format messages |
  | `fr-edit.ts`, `en-edit.ts` | the editor, files, exports                             |
  | `embed.ts`                 | the embed's loading and error states                   |
  | `viewer-page.ts`           | the standalone viewer page                             |
  | `sample.ts`                | the demo project                                       |

- The French table is the reference: its shape is the type. A key missing in another language is a compile error, and the unit tests check that no value is empty.
- The editor's help (`helpRows`) is also the shortcut table of the user guides:
  1. after changing it, run `npm run docs:shortcuts`;
  2. `tests/unit/docs.test.ts` fails while the guides differ from the help.

### Adding a language

1. Copy `en.ts` and `en-edit.ts` to `xx.ts` and `xx-edit.ts`, and translate them.
2. Add an `xx` entry to `EMBED_TEXT` (`embed.ts`), `PAGE_TEXT` (`viewer-page.ts`) and `SAMPLE` (`sample.ts`).
3. In `src/i18n/index.ts`, add the language to `LANGS`, `LANG_NAMES`, `TABLES` and `langFromTag`, and in `edit.ts` to `EDIT`.
4. Exports use the language's own CSV separator and column titles (`csvSeparator`, `csvHeaders`, `xlsx`).
5. Add the language to the language tests in `tests/e2e/i18n.spec.ts`.

### Changing the file format

The format is a public contract: files are kept in repositories, and the viewer on a site may be older than the editor that saved a file.

1. In `src/core/format.ts`, raise `FORMAT_VERSION` (`src/core/project.ts`) and add a migration step from the previous version. Reading migrates step by step; writing always writes the current version.
2. Update the JSON Schema, `src/core/gantt.schema.json` (shipped as `dist/gantt.schema.json`).
3. Add fixtures under `tests/fixtures/format/`:
   - valid and invalid files of the new version;
   - a file of the previous version with its expected migration;

   and cover them in `tests/unit/core/format.test.ts`.

4. Say in `CHANGELOG.md` which versions can open the new files. An older viewer refuses a newer file with a message that names its format and the viewer's version.

## Tests

| Command                    | What                                                                                      | Time (this machine, Windows, 8 cores)     |
| -------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npm run check`            | type-check, ESLint and Prettier, unit tests, build, size budgets                          | 25 to 35 seconds                          |
| `npm run test:unit`        | unit tests (Vitest, Node)                                                                 | 3 seconds                                 |
| `npm run test:e2e:chrome`  | the browser suite in one browser (also `:msedge`, `:firefox`, `:webkit`)                  | about 3 minutes (1.8 with `PW_WORKERS=2`) |
| `npm run test:quick`       | `check`, then the browser suite in Chrome without the `@perf` budgets: the inner loop     | about 3.5 minutes, 2 with `PW_WORKERS=2`  |
| `npm run test:e2e`         | the browser suite in the four browsers                                                    | about 12 minutes                          |
| `npm run mkdocs:build`     | the MkDocs example site, four variants (needs Python)                                     | 5 seconds                                 |
| `npm run test:mkdocs`      | the MkDocs checks, four browsers                                                          | about 4 minutes                           |
| `npm run docs:shortcuts`   | rewrites the guides' shortcut tables from the help                                        | seconds                                   |
| `npm run docs:screenshots` | the README's screenshots, from `dist/` (`SHOTS_CHANNEL=chrome` uses the installed Chrome) | seconds                                   |

- The times were measured for release 1.0.0 (`test:quick` and `PW_WORKERS=2` for 1.1.0) on a loaded desktop; CI runners (Linux, 2 to 4 cores) are slower.
- The browser suite runs on one worker by default (memory is short on some machines), two in CI (`CI` set). `PW_WORKERS=2` (or a share of the cores, `PW_WORKERS=50%`) runs the spec files in parallel, one file per worker: they are independent. The `@perf` test runs after the others, alone, in each browser's `-perf` project (`chrome-perf`…, which `--project=chrome` includes), since its timing budgets would otherwise measure the other workers' load; the parity reporter counts it with its browser. Playwright runs that project whatever file or `--grep` filter is given (about 4 seconds); add `--no-deps` to leave it out, as `test:quick` does (a run without it is reported as partial). With several workers, run one browser per invocation (CI does, with 2 workers per browser job). `npm run test:perf` runs the budgets only.
- Set `PARITY_STRICT=1` to fail when a check of the original suite is missing. CI does.
- The suite started as the original app's 234 checks (229 outside Chromium). The parity reporter counts those per section, and the checks added since apart.
- The original test script (`tests/legacy/test.mjs`) was removed at milestone 6; it is in the git history. Its check list is kept in `tests/e2e/parity/legacy-checks.json` for the parity reporter.

## Size budgets

`npm run size` (part of `npm run check`) fails when a file in `dist/` grows past its budget in `scripts/check-size.mjs`.

- A budget is the size measured when it was set, plus about 3%.
- If the growth is intended, raise the budget and write down why in the comment above the budgets. Otherwise find what grew.
- `dist/gantt.html` is not minified (it is meant to be readable); `dist/gantt-viewer.js` is.

## Commits and releases

- CI (`.github/workflows/ci.yml`) runs the checks, the browser suite in four browsers and the MkDocs checks on every push.
- A release is a tag `v<version>` matching `package.json`. `.github/workflows/release.yml` runs the same checks, builds, and attaches the files to a GitHub release (see `README.md`).
