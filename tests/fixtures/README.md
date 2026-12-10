# Test fixtures

- `format/v1/` and `autosave-v1.json`: real files saved by the original single-file app (format 1), not hand-written. `format/v1/sample.gantt.json` is the sample project with a group folded and two rows pinned. `format/v1/working-days.gantt.json` has other settings, an undated task, notes and a range marker. `autosave-v1.json` is its `localStorage` autosave entry, with unsaved changes. They are kept byte for byte (`.gitattributes`, `.prettierignore`).
- `format/v1-to-v2/`: the format 2 output for each `v1/` file, as release 1.0.0 wrote it: real format 2 files.
- `format/v2-to-v3/`: the expected format 3 output for each `v1-to-v2/` file, and for the `v1/` file it came from (what the loader and writer must produce).
- `format/valid/`, `format/invalid/`, `format/invalid-semantic/`: the corpus on which the JSON Schema and the loader must agree (`tests/unit/core/format.test.ts`).

The format 1 files were produced by `scripts/make-v1-fixtures.mjs`. That script drove the original app (`reference/gantt-0.html`) in Chrome, saving through Ctrl+S with the File System Access API stubbed. Both were removed before release 1.0.0. To regenerate the fixtures, check out the original app from the first commit (`d47cd8b`) and the script from commit `c1dc1d7`; neither should ever need to change.
