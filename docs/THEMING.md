# Gantry: theming and embedding

An instance (editor or viewer) is one element, `<div class="gantt">`, inside the container given to `createEditor` or `createViewer`. Everything it draws, and all of its CSS, is inside that element.

## Light, dark or the system setting

Both `createEditor` and `createViewer` take `theme: 'auto' | 'light' | 'dark'`.

- `'auto'` follows the system setting (`prefers-color-scheme`), and changes with it while the page is open. It is the default for the viewer.
- For the editor, the default is the theme last chosen with its theme button (saved with the autosave's UI preferences, never in the file), else `'auto'`. An explicit `theme` option wins over that choice.
- The theme button switches to the opposite of what is shown. In the viewer this lasts until the page is reloaded.
- A host page with its own light/dark switch drives the instance: `instance.setTheme('dark')`, and `instance.theme` reads the mode in use. Calling `setTheme` with the mode already in use re-reads the tokens below: do that after changing them.

The instance element carries `data-theme="light"` or `data-theme="dark"`.

## Tokens

The host page sets these CSS custom properties on the instance's container or any ancestor (they inherit, also into a shadow root). Every token is optional. An unset token keeps the theme's own value, so setting none changes nothing.

| Token                  | Used for                                                                                                                  | Light                                                  | Dark                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------- |
| `--gantt-surface`      | background of the chart, grid, panels and menus                                                                           | `#ffffff`                                              | `#171b22`                   |
| `--gantt-text`         | main text                                                                                                                 | `#1f2733`                                              | `#e7eaf0`                   |
| `--gantt-muted`        | secondary text: dates, durations, hints, header labels                                                                    | `#636e7d`                                              | `#8e98a7`                   |
| `--gantt-border`       | borders and separators                                                                                                    | `#e4e7ed`                                              | `#2c333f`                   |
| `--gantt-accent`       | buttons in their active state, focus, selection outline, links                                                            | `#4661e6`                                              | `#7b90f5`                   |
| `--gantt-today`        | the "today" line and pill                                                                                                 | `#d6455d`                                              | `#ef6f84`                   |
| `--gantt-weekend`      | weekend columns                                                                                                           | `#f5f6f9`                                              | `#1c2129`                   |
| `--gantt-selection`    | the band across the chart behind selected rows (grid cells use a soft accent)                                             | `rgba(70, 97, 230, 0.1)`                               | `rgba(123, 144, 245, 0.14)` |
| `--gantt-min-contrast` | asks for the contrast guard (see Contrast): a ratio such as `4.5`                                                         | unset (no guard)                                       | same                        |
| `--gantt-font-family`  | all text                                                                                                                  | `-apple-system, 'Segoe UI', Inter, Roboto, sans-serif` | same                        |
| `--gantt-font-size`    | the base size, for the text that does not set its own size (many chrome elements do: panel titles, menus, the status bar) | `13px`                                                 | same                        |

A token applies to both themes. To give the dark theme other values, set them under your own dark selector, for example `.dark-docs .chart { --gantt-surface: #0d1117 }`.

The other colours are derived from the tokens with `color-mix()`: the toolbar and header background, the grid lines, the summary rows, the secondary text, the hover and soft accent fills. They only change when the token they derive from is set. `color-mix()` needs Chrome/Edge 111, Firefox 113 or Safari 16.2. Without any token, no `color-mix()` is used. In an older browser, setting `--gantt-surface`, `--gantt-text`, `--gantt-border` or `--gantt-accent` leaves the colours derived from it unset (transparent backgrounds, inherited text colour).

Not tokens:

- **Task and marker colours** are in the document (each task's colour, the palette).
- **The danger colour** (refusals, invalid dates, a dependency in conflict) stays red, so it keeps its meaning.
- **Row height** (34 px) is not a token. The row height is a constant of the drawing code (bar geometry, hit zones, virtualisation, the PNG export), not only a CSS value. Making it themable means making it a view-state value used by all of them. That is left for later.
- **Chart text sizes** (bar labels 12 px, header 11 px) are fixed, because pill widths are measured in that size.

Example:

```html
<div id="plan" style="height: 480px; --gantt-accent: #cb4b16; --gantt-font-family: Georgia, serif"></div>
<script src="gantt-viewer.js"></script>
<script>
  const v = GanttViewer.createViewer(document.getElementById('plan'), { project: text, theme: 'auto' });
</script>
```

## Contrast

The built-in themes give text at least 4.5:1 against its background (checked with axe-core, docs/ACCESSIBILITY.md). Tokens set by the host page can lower that: a site palette mapped onto them may give a light accent (Material's yellow primary colour) or pale secondary text. A page that sets `--gantt-min-contrast` (a ratio, such as `4.5`, WCAG AA for normal text) has two tokens guarded:

- `--gantt-muted`, against the surface, the header background and the summary rows;
- `--gantt-accent`, against the surface (it is also a text colour: the active zoom button, links).

When one of them, as resolved, is below that ratio, it is mixed toward `--gantt-text` in steps of 10% until it passes, and the corrected value is set on the instance element (so the colours derived from it follow). The guard runs each time the colours are read again: at start, on a theme change, and on `setTheme()` with the same mode (what the MkDocs glue calls on a palette switch). Only a token the page set is corrected. Without `--gantt-min-contrast`, the tokens are used exactly as given. The MkDocs glue sets it to 4.5, since it maps a site palette it does not choose. The other tokens are not checked: a page that sets `--gantt-text` and `--gantt-surface` is responsible for their contrast.

## Exports

The PNG export and `buildExportSVG` draw with the colours the instance shows: the theme in use, with the tokens resolved to values. A dark instance exports a dark image. Printing is always light (paper): the editor's print view and the embed's print pages use the light colours whatever the theme (`buildExportSVG(c, ppd, { light: true })`). Translucent token values (Material for MkDocs uses `hsla()` colours) are laid over the surface colour when resolved. The exported SVG is standalone. Its CSS is unscoped, and its colours are written in as values (`--bg:#…` on the `svg`), so it renders the same anywhere. The chart text in an export uses the built-in font stack, not `--gantt-font-family`, because pill widths are measured with it.

## Isolation from the host page

**The instance's CSS reaches nothing outside it.** Every selector starts with `.gantt`: the page CSS (`src/viewer/styles.css`, `src/editor/editor.css`) and the SVG CSS, which is scoped when injected (`scopeCSS`, `src/render/svg-css.ts`). `tests/unit/css-scope.test.ts` fails on any selector that does not. The page-level print rules (`@page`, `html, body`) belong to the host page. The app's own page sets them in `src/app/index.html`.

**The host page's CSS and the instance.** `tests/e2e/host-isolation.spec.ts` mounts the viewer and the editor on a host page (`tests/pages/host.html`). That page styles its own elements with the class names the instance uses (`.btn`, `.row`, `.bar`, `.menu`). Its `?hostile` variant adds rules a page may have:

```css
* {
  box-sizing: content-box;
}
button {
  padding: 20px;
}
svg {
  display: block;
}
body {
  font-size: 22px;
  line-height: 2;
  color: rgb(120, 0, 0);
  font-family: Georgia, serif;
  letter-spacing: 1px;
}
input,
select {
  padding: 10px;
  border: 4px solid red;
}
div {
  margin: 0;
  padding: 0;
}
```

| Mount                           | Result, measured in the four browsers                                                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In a shadow root (recommended)  | No computed style of any instance element changes, in any state tested (chart, task panel, export menu, help).                                                        |
| In the light DOM ("acceptable") | No rendered element moves by more than 1 px, and no rendered element's computed style changes. Only elements without a box (hidden inputs) may take the host's rules. |
| Either, host elements           | The host's own elements keep exactly their computed styles with an instance mounted, in both themes.                                                                  |

How the instance resists:

- Its rules are `.gantt …`, so they outrank type selectors such as `button` or `svg`.
- It sets box-sizing on itself and every descendant.
- It resets the inherited text properties on its root: font, line height, colour, letter and word spacing, text transform, indent, alignment and shadow, white space, visibility and cursor. These inherit into a shadow root too.

Limits of the light DOM:

- A host rule more specific than `.gantt #id` reaches the instance, for example `#plan button`, or `!important`. A page that writes such a rule is styling the instance on purpose.
- A host rule on one of the instance's ids (`#chart`, `#app`, …) outranks the instance's rules that only use classes. The ids are unique within an instance, not within a page.
- A host rule on a property the instance leaves unset also reaches it. The test page covers the common ones. Use a shadow root to rule all of this out.

The narrow layouts are container queries on the instance (`container: gantt / inline-size`), so they follow the instance's width, not the window's: an instance in a narrow column of a wide page gets the narrow layout.
