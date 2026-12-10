# Gantry: showing plans in other pages

The read-only viewer shows a plan (a `.gantt.json` file saved by the editor) inside another page: a wiki, a documentation site, an intranet page. Readers can scroll, zoom, fold, search, open the details of a task, export a PNG, go full screen and print. Nothing they do changes the file.

Three ways, from the most integrated to the most isolated:

| Method                                | The page needs                            | Use it for                                     |
| ------------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| [Inline](#inline-any-html-page)       | one script tag                            | any HTML page that may load a script           |
| [MkDocs](#mkdocs)                     | two files and three lines of `mkdocs.yml` | MkDocs sites (Material or the built-in themes) |
| [iframe](#iframe-the-standalone-page) | an `<iframe>`                             | wikis that allow iframes but no scripts        |

What ships (`npm run build`, in `dist/`):

- `gantt-viewer.js`: the viewer, one minified classic script (about 100 kB, 35 kB gzipped), its CSS inside. `window.GanttViewer`.
- `gantt-viewer.html`: the standalone page for iframes and for opening a file from disk.
- `gantt-validate.mjs`: a command that checks plan files, for CI (Node 22 or later, no dependency).
- `gantt.schema.json`: the JSON Schema of the file format (format 4, specified in [FORMAT.md](FORMAT.md)).

For MkDocs, `integrations/mkdocs/` adds `gantt-mkdocs.js` (the glue, readable, not bundled) and `overrides/planning.html` (a full-page template).

## Inline (any HTML page)

```html
<div class="gantt-view" data-src="plans/project.gantt.json"></div>

<script src="gantt-viewer.js"></script>
```

On load, the script turns every `<div class="gantt-view">` into a viewer, each in its own shadow root: the page's CSS does not reach it, and its CSS does not leak out. Mounting happens when the document is ready (or at once if it already is); add `data-manual` to the script tag to mount yourself.

A plan can also be written in the page, for sites that cannot serve JSON files:

```html
<div class="gantt-view">
  <script type="application/json">
    { "format": "gantt-planner", "version": 4, "name": "Release", "start": "2026-03-02", "tasks": [ … ] }
  </script>
</div>
```

`<template>` works the same and is needed where the host re-runs the page's scripts (Material for MkDocs' instant navigation does, and runs the JSON as JavaScript):

```html
<div class="gantt-view"><template>{ "format": "gantt-planner", … }</template></div>
```

### What readers see

- **While loading**: a placeholder with the height reserved (no jump when the plan arrives).
- **The plan**: by default as tall as its rows, up to `max-height` (70% of the window), then it scrolls inside. It takes the width of its container and follows it (container queries: a 340 px column gets the narrow layout, whatever the window).
- **The plan's columns**: the viewer shows the columns as the plan was saved (the editor's **Columns** chooser: order, hidden columns, widths), the effort column and the custom columns included. `data-columns` overrides which built-in columns show; they keep the plan's order.
- **Effort and custom columns**: a plan that follows effort shows its column (a group's cell is the sum of its tasks, marked Σ) and the totals in the status bar. The details panel shows the effort and every custom value; the tooltip shows the custom values of 30 characters or fewer.
- **Iterations**: a plan with planning increments (PIs) and sprints shows a PI row and a sprint row under the dates, their boundaries down the chart, and the current ones emphasised; a click on a period zooms the chart to it (from the keyboard: Tab reaches the periods as one toolbar of buttons, the arrows move, Enter zooms). The tooltip gives the full name, the dates and the effort of the tasks that end in it. The computed **PI** and **Sprint** columns (the iteration holding a task's end date) are hidden by default: `data-columns` shows them.
- **Filters**: the **Filters** button by the search box filters by owner, PI, sprint and custom column, as in the editor (the filters in force as chips above the list, "x of y" in the status bar). The viewer starts with the plan's saved filters, or with `data-filter`'s; the reader may change them. Without the toolbar (`data-toolbar="false"`), there is no control and no chips: the filters apply as given.
- **Narrow columns**: below 720 px the toolbar wraps onto more rows, so every action stays on screen down to 320 px. The task-name column is sized to the longest name, up to about a third of the width. The grid takes at most 60% of the width (and leaves the chart 220 px), and the other shown columns give way when they do not fit, in this order: the custom columns (the last first), sprint, PI, effort, duration, number, end, owner, start (a column the plan hides stays hidden at any width). The layout follows a change of width until the reader resizes a column. Printing and the PNG export show the plan's columns, also those a narrow viewer leaves out.
- **Progress**: a plan saved with progress not followed (the editor's project properties) shows no progress: plain bars, no progress in the details or the tooltips.
- **Errors**, in the page's language, in place of the plan: file not found, network error (or another server refusing with CORS), HTTP error, not JSON, not a valid plan (with the loader's reason: a dependency loop, a missing parent…), a plan saved by a newer version, or one that requires features this viewer does not know ("the site's viewer needs to be updated"), an address refused (see [Security](#security)). The same text goes to the console as a warning. Nothing is thrown at the page.
- **A plan from a newer minor revision** of format 4 (saved by a later Gantry) opens, with a notice under the toolbar: "This plan was saved by a newer version of Gantry. What this version does not know is kept, but not shown." It is a status message (screen readers announce it; it does not take the focus), with a button to dismiss it.
- **Full screen**: the button at the right of the toolbar (Fullscreen API; where the browser refuses it, the viewer covers the window instead). Escape leaves it.
- **Printing**: each viewer prints its whole plan, light whatever the theme, as images split by rows to fit the page width, not the part scrolled into view.
- **Keyboard and assistive technology**: the viewer is a region named after the plan; the task list is a table; the chart area is focusable (Tab reaches it after the toolbar): Up and Down select a row, Left and Right fold a group, Enter opens the details, P pins, Escape closes the innermost thing. Keys go to a viewer only while it has the focus: the page's shortcuts (a search on `/` or `s`, Backspace, arrows) work as before. Loading errors are announced. See [ACCESSIBILITY.md](ACCESSIBILITY.md).
- **View memory**: when a reader changes the view (zoom, folded groups, pinned rows, column widths, splitter, scroll position), the viewer keeps it in `sessionStorage` for the browser tab's life, and shows it again when the reader comes back to the page (a reload, or Material's instant navigation).
  - It is kept per embed. The key (`gantt-viewer:view:[…]`) is made of the page's path, the plan's URL, the element's `id` if it has one, and the options that shape the first view: `zoom`, `collapsed`, `grid`, `gridWidth`, `columns`, and `filter` when it is set. Two embeds of one plan with different options never share a view. Two identical embeds on one page share one, unless they have different ids.
  - The remembered view beats the embed's own options: that is its purpose. Changing one of those options makes a new key, so the embed starts afresh from its options.
  - Only the reader writes it. Nothing is stored until the reader presses, wheels, touches or types in that viewer. Mounting, fitting the height, a new width, the system theme and the page's calls (`setTheme()`, `setLanguage()`, `reload()`) store nothing.
  - Nothing else is stored. Where storage is refused, nothing is remembered and nothing fails.

### Options

Each option is a `data-*` attribute and a property of the object given to `mount()`, with the same name (`data-max-height` / `maxHeight`). The object wins over the attributes. An invalid value is ignored with a console warning (`gantt-viewer: #id: ignoring data-zoom="huge" (expected …)`) and the default applies.

| Attribute         | Object      | Values                                                                                                                                   | Default                                          |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `data-src`        | `src`       | URL of the plan, relative to the [base](#paths)                                                                                          | none                                             |
| (inline JSON)     | `project`   | the plan, as an object or JSON text                                                                                                      | none                                             |
| `data-height`     | `height`    | `auto`, or a length: `480px`, `60vh`, `30em`, `50%`                                                                                      | `auto` (the rows' height)                        |
| `data-max-height` | `maxHeight` | a length                                                                                                                                 | `70vh`                                           |
| `data-lang`       | `lang`      | `fr`, `en`                                                                                                                               | the nearest `lang` attribute, else the browser's |
| `data-theme`      | `theme`     | `auto`, `light`, `dark`                                                                                                                  | `auto` (the system's)                            |
| `data-zoom`       | `zoom`      | `day`, `week`, `month`, `quarter`, `fit`                                                                                                 | `week`                                           |
| `data-grid`       | `grid`      | `true`, `false`                                                                                                                          | `true`                                           |
| `data-grid-width` | `gridWidth` | pixels, 100 to 2400                                                                                                                      | sized to the names (see Narrow columns)          |
| `data-columns`    | `columns`   | a list of `no`, `name`, `owner`, `start`, `end`, `duration`, `effort`, `pi`, `sprint` (comma or space separated; an array in the object) | the plan's columns that fit (see Narrow columns) |
| `data-filter`     | `filter`    | `column=value\|value;column=value` (see below)                                                                                           | the plan's saved filters                         |
| `data-collapsed`  | `collapsed` | `file` (as saved), `all`, `none`                                                                                                         | `file`                                           |
| `data-toolbar`    | `toolbar`   | `true`, `false`                                                                                                                          | `true`                                           |
| `data-png`        | `png`       | `true`, `false` (the PNG export button)                                                                                                  | `true`                                           |
| `data-download`   | `download`  | `true`, `false` (a link to the JSON file; needs `src`)                                                                                   | `false`                                          |
| `data-remember`   | `remember`  | `true`, `false` (the view memory above)                                                                                                  | `true`                                           |

Booleans also accept `yes`/`no`, `on`/`off`, `1`/`0`, and an empty attribute for true. `data-columns` always shows the task name, keeps the plan's column order whatever the order given (`data-columns="end, owner"` shows Task, Owner, End when the plan has the default order), shows a column even if the plan hides it, and is ignored with a warning when it names an unknown column.

`data-filter` sets the filters the viewer starts with: `data-filter="owner=Ann|Bob;domain=Back"` keeps the tasks of Ann or Bob whose Domain is Back. Entries are separated by `;`, values by `|`. A column is `owner`, `pi`, `sprint` (when the plan has that level; the values are iteration names: `sprint=1.2|1.3`, `pi=PI 1`), a custom column's name (any case) or `field:<id>` (its id in the file, which a rename does not change). An empty value is "empty": `domain=Back|` keeps Back and the tasks without a domain. A number column compares numbers (`risk=1.5`). An entry naming no column is ignored with a console warning naming it (`gantt-viewer: …: ignoring the filter "sprint=3" …`); the others apply. Within a column, a task matches one of the values; across columns, every column. A group stays when one of its tasks is kept.

### JavaScript API

```js
GanttViewer.configure({ base: '/docs/' }); // see Paths
const h = GanttViewer.mount(el, { src: 'plans/x.gantt.json', zoom: 'fit', toolbar: false });
await h.ready; // 'ready' or 'error', never rejects
h.state; // 'loading' | 'ready' | 'error'
h.setTheme('dark'); // 'auto' | 'light' | 'dark'
h.setLanguage('fr');
await h.reload(); // fetch the file again, same options
h.destroy(); // removes everything it installed
GanttViewer.mountAll(root); // every .gantt-view under root (default: document)
GanttViewer.unmountAll(root); // those under root (default: all)
GanttViewer.unmountDetached(); // those whose element left the page
GanttViewer.handleOf(el); // the handle of a mounted element, or null
GanttViewer.mountedHandles();
GanttViewer.formatVersion; // the newest file format (major version) this viewer reads (4)
GanttViewer.formatMinor; // the minor revision of that format it knows in full (0)
GanttViewer.formatFeatures; // the names a plan's `requires` may list (none in format 4.0), frozen
GanttViewer.version; // this viewer's release version ('1.2.0')
```

Mounting an element twice returns the same handle and adds nothing. After `destroy()` or `unmountAll()`, the element is as it was (its inline plan included) and can be mounted again. `GanttViewer.createViewer(container, options)` is the lower-level chart without loading, states or shadow root (see the README).

Many viewers on a page share one style sheet (`adoptedStyleSheets`) and one set of page-level listeners (print, full screen); each adds only an inert `gantt:activate` listener on `document`. Keys and pointers are listened to on each viewer's own element, and a pan's window listeners exist only while it lasts.

### Paths

A relative `data-src` is resolved against, in order:

1. the `data-base` attribute of the nearest ancestor that has one;
2. `GanttViewer.configure({ base })`;
3. `<meta name="gantt-viewer-base" content="/docs/">`;
4. the page's own URL.

Only `http:` and `https:` URLs are fetched (and `file:` when the page itself is a file). Another origin needs CORS on its side. The request carries cookies only for the page's own origin (`credentials: 'same-origin'`).

### Theming

The viewer follows the `--gantt-*` tokens of [THEMING.md](THEMING.md): set them on `.gantt-view` (or any ancestor) and they cross the shadow root. `data-theme` picks the light or dark defaults; `setTheme()` changes it live, and calling it again with the same mode re-reads the tokens.

```css
.gantt-view {
  --gantt-surface: #fffdf8;
  --gantt-accent: #b4451f;
  --gantt-font-family: Georgia, serif;
}
```

## MkDocs

Tested with MkDocs 1.6.1 and Material for MkDocs 9.8.2 (`integrations/mkdocs/example/requirements.txt`), Python 3.13, and with MkDocs' built-in `mkdocs` theme.

### Install (two files)

1. Copy `dist/gantt-viewer.js` and `integrations/mkdocs/gantt-mkdocs.js` into your `docs/` folder, for example `docs/assets/gantt/`.
2. In `mkdocs.yml`:

   ```yaml
   extra_javascript:
     - assets/gantt/gantt-viewer.js
     - assets/gantt/gantt-mkdocs.js
   ```

3. Put plans under `docs/` (for example `docs/plans/`) and write, in any page:

   ```html
   <div class="gantt-view" data-src="plans/project.gantt.json"></div>
   ```

The path is relative to the `docs/` folder, wherever the page is: the glue sets the base to the site root (from Material's config block, or `base_url` in the built-in themes), so it works with `use_directory_urls` on or off and with a `site_url` that has a path.

For the full-page template, a third file: copy `integrations/mkdocs/overrides/planning.html` into your theme's `custom_dir` (`theme: { custom_dir: overrides }`).

### How the markup survives Markdown

Python-Markdown passes an HTML block through untouched when it starts at the beginning of a line (verified with Markdown 3.11.4, with and without `md_in_html`):

- Write the `<div class="gantt-view" …></div>` on its own line, not indented. Indented by 4 spaces it becomes a code block; inside a list item it is wrapped in a `<p>`.
- An inline plan in a `<template>` (or a `<script type="application/json">`) is kept as is, blank lines, underscores and asterisks included.
- Inside a block that holds Markdown (`<div lang="fr" markdown>…</div>`), enable `md_in_html`; the viewer `<div>` inside it is kept.
- No `markdown` attribute on the viewer `<div>` itself.
- Material: add `data-search-exclude` to a viewer with an inline plan, or the JSON text ends up in the search index. The built-in themes' search has no such switch.

### Full-page plans

```markdown
---
template: planning.html
planning: plans/project.gantt.json
planning_height: 80vh # optional (default: the rows' height, up to 85vh)
planning_options: # optional: any option above, without data-
  zoom: fit
  collapsed: all
  download: true
lang: fr # optional: this page's language
---

# Project plan

Text above the plan.
```

The theme's header, navigation and title stay. With Material the table of contents is hidden on this page and the content takes the full width. The template extends `main.html` and replaces its `content` block, which Material, `mkdocs` and `readthedocs` all have; the same file serves all three.

### What the glue does

- **Instant navigation** (Material's `navigation.instant`): on each new page (Material's `document$`), it removes the viewers whose element left the page and mounts the new ones. Without Material it mounts once on load.
- **Palette**: it maps Material's colours and font to the viewer tokens (`--md-default-bg-color` to `--gantt-surface`, `--md-default-fg-color` to `--gantt-text`, `--md-default-fg-color--light` to `--gantt-muted`, `--md-default-fg-color--lightest` to `--gantt-border`, `--md-primary-fg-color` to `--gantt-accent`, `--md-text-font-family` to `--gantt-font-family`; Bootstrap's `--bs-*` in the built-in `mkdocs` theme), as `var()` references, so a palette switch reaches the viewers through CSS. It watches `data-md-color-scheme` (Material's light/dark/auto toggle; `slate` is dark) and `data-bs-theme` (the `mkdocs` theme), and sets each viewer's theme.
- **Language**: the nearest `lang` attribute: the site's (`theme.language`), or a page section's (`<div lang="fr" markdown>`), or the template's `lang` front matter. `data-lang` forces one.

### Example site

`integrations/mkdocs/example/`: Material with instant navigation and a light/dark/auto toggle; a full-page plan, a page with two viewers and an inline plan between paragraphs, two French pages, an error page; three plans (two saved by the editor, one saved by the original app in format 1).

```sh
python -m venv integrations/mkdocs/.venv
integrations/mkdocs/.venv/Scripts/python -m pip install -r integrations/mkdocs/example/requirements.txt   # bin/python elsewhere
npm run build
node scripts/mkdocs-example.mjs        # copies the viewer and the glue in, builds example/site/
node scripts/serve.mjs 8000 /=integrations/mkdocs/example/site
```

## iframe (the standalone page)

`gantt-viewer.html` shows one plan in the whole window. Serve it next to your plans and embed it:

```html
<iframe
  src="/gantt/gantt-viewer.html?src=/plans/project.gantt.json&amp;lang=en&amp;zoom=fit"
  title="Project plan"
  width="100%"
  height="480"
  style="border:0"
  sandbox="allow-scripts allow-same-origin allow-downloads"
></iframe>
```

- Query parameters: the [options](#options) without `data-` (`src`, `lang`, `theme`, `zoom`, `grid`, `grid-width`, `collapsed`, `toolbar`, `png`, `download`, `remember`). The height is the window's.
- `src` is relative to the page's own URL. It must be the same origin, or a server that allows it with CORS.
- Without `src`, the page offers to open a file or drop one on it: it then works from disk (`file://`), nothing is uploaded.
- The sandbox: `allow-scripts` (the viewer is a script), `allow-same-origin` (to fetch the plan from the same server; without it the frame's origin is opaque and the request is cross-origin), `allow-downloads` (the PNG export).

### Security

`src` is only ever fetched and parsed as JSON. `javascript:`, `data:`, `blob:` and every scheme but `http:`/`https:` are refused with a message, never followed (and `file:` unless the page itself is a file). The plan's text is shown as text: names, notes and owners are escaped. The page sends no referrer (`<meta name="referrer" content="no-referrer">`).

## Authoring workflow

1. Open the plan file in the editor (`gantt.html`, from disk), edit, save over the same file (Ctrl+S). The editor writes format 4 in canonical form: one task per line, stable key order, so a change is a small diff.
2. Check it, and commit:

   ```sh
   node gantt-validate.mjs 'docs/plans/**/*.gantt.json'
   ```

   It uses the viewer's own loader, so it also catches what the schema cannot (dependency loops, unknown tasks, a parent that is a milestone, dates in the wrong order). Each failure names its file and reason; the exit code is 1. It warns about members the format does not define (a typo such as `tasks[3].owenr`; names starting with `x-` are extensions and pass), without failing; a plan from a later minor revision gets a note instead. Options: `--format` rewrites valid files in canonical form (format 1 to 3 files become format 4; the file's `generator` is kept, members it does not know too), `--check` fails when a valid file is not canonical, `--strict` fails on unknown members, `--lang fr`, `--quiet` (failures and warnings only). Globs: `*`, `?`, and `**` across folders (quote them so the shell leaves them).

3. In CI (GitHub Actions; the command is what `tests/e2e/embed.spec.ts` and the repository's own `mkdocs` job run, the workflow itself was not run here):

   ```yaml
   - uses: actions/setup-node@v4
     with:
       node-version: 22
   - name: Check the plans
     run: node tools/gantt-validate.mjs --check 'docs/plans/**/*.gantt.json'
   ```

## Version compatibility

- The viewer reads every older format (format 1, from the original single-file app, is migrated on the fly) and refuses a newer major version with "the site's viewer needs to be updated", naming its own version. `GanttViewer.formatVersion` is the newest it reads.
- **Upgrading to 1.2: the viewer first.** Gantry 1.2 saves format 4, which the 1.0 and 1.1 viewers refuse. Update the site's `gantt-viewer.js` (and `gantt-validate.mjs` in CI) to 1.2 before plans saved by the 1.2 editor are published.
- **This is the last time.** Format 4 is meant to be the last major version ([FORMAT.md](FORMAT.md#versioning-and-compatibility)): later editors add to it in minor revisions. The 1.2 viewer opens plans of any later revision of format 4, shows what it knows, and says so with a notice. Only a plan that uses an addition listed in its `requires` (one an older viewer could not show correctly) is refused, with the names of what is missing; `GanttViewer.formatFeatures` lists what this viewer knows.
- The `data-*` options and the `GanttViewer` API above are what the embed promises; `viewer.debug` is not.

## Content-Security-Policy

The viewer uses no `eval`, `new Function` or inline script. Its styles are constructed style sheets (`adoptedStyleSheets`), which `style-src` does not restrict. The chart positions rows and bars with `style` attributes, so the policy must allow those:

```
script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'
```

(`tests/embed/csp.html`; no violation in Chrome, Edge, Firefox and WebKit.) `img-src data: blob:` is for the PNG export. `connect-src` must include where the plans are. Without `style-src-attr 'unsafe-inline'` (or `style-src 'unsafe-inline'`) the viewer still loads but its rows are drawn on top of each other (`tests/embed/csp-strict.html`).

## Limits

- Read-only: no editing in the page. To change a plan, open its file in the editor.
- One plan per viewer; no cross-plan views.
- Printing a plan of many hundreds of rows makes as many page-wide images (not measured beyond the 22-task samples).
- On a phone (320 px) the toolbar takes four rows and the grid shows the task names only, truncated: the chart has about half the width.
- Text sizes and the row height are in pixels: a larger browser default font size is not followed (page zoom is). See ACCESSIBILITY.md.
- Under a scaling CSS transform the pointer positions are wrong (as for the editor, see ARCHITECTURE.md).
- The standalone page's `src` must be same-origin or CORS-enabled; the viewer does not proxy.
- Material for MkDocs announces its end of life for May 2027 (Zensical is its successor); the glue depends on Material's `document$`, `__config` and `data-md-color-scheme`.
