// Not a legacy section (milestone 4): an instance inside a host page with its own styles
// (tests/pages/host.html), and the theme. The reporter counts these checks apart.
//
// What "isolated" means here:
// - the host page's own elements keep their computed styles when an instance is mounted
//   (the instance's CSS is all under .gantt);
// - in a shadow root, hostile host CSS (type selectors everywhere, a large body font,
//   letter-spacing) changes no computed style of any instance element;
// - in the light DOM, the same hostile CSS moves no rendered element by more than 1px and
//   changes no computed style of a rendered element; only elements without a box (hidden
//   inputs) may differ. Host rules that use the instance's ids or class names with more
//   specificity than `.gantt #x` are not covered: a page that does that is styling the
//   instance on purpose.
import { test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { checks } from './helpers';

test.skip(!!process.env.GANTT_URL, 'host-page checks use the test pages of the current sources');

const ROOT = join(import.meta.dirname, '..', '..');
const URL_HOST = pathToFileURL(join(ROOT, 'dist-test', 'host.html')).href;

async function open(browser: Browser, qs: string, colorScheme: 'light' | 'dark' = 'light') {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, timezoneId: 'Europe/Paris', locale: 'fr-FR', colorScheme, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_HOST + qs);
  await page.waitForTimeout(250);
  return { ctx, page, errors };
}

type Snap = Record<string, { box: number[] | null; css: Record<string, string> }>;
/**
 * The computed properties compared: what a host rule can change in how an element looks or
 * where it is (a full getComputedStyle of 4,000 elements in 4 states is minutes in Firefox).
 * Boxes are compared too, so a layout change through another property still shows.
 */
const PROPS = ['display', 'position', 'box-sizing', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-top-color',
  'border-radius', 'outline-style', 'outline-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
  'letter-spacing', 'word-spacing', 'text-transform', 'text-align', 'text-indent', 'text-decoration-line', 'text-shadow',
  'white-space', 'color', 'background-color', 'background-image', 'box-shadow', 'opacity', 'visibility', 'overflow-x', 'overflow-y',
  'vertical-align', 'cursor', 'fill', 'stroke', 'stroke-width', 'list-style-type', 'flex-direction', 'align-items', 'justify-content',
  'gap', 'grid-template-columns', 'transform', 'z-index', 'appearance'];
/** Every instance element: its box (relative to the instance) and the computed PROPS. */
const snapshot = (page: Page): Promise<Snap> => page.evaluate((PROPS) => {
  const m = document.getElementById('mount')!;
  // focus rings depend on how focus came, not on the host page
  ((m.shadowRoot ?? document).activeElement as HTMLElement | null)?.blur?.();
  const g = (m.shadowRoot ?? document).querySelector('.gantt')!;
  const o = g.getBoundingClientRect();
  const path = (el: Element) => { const parts: string[] = []; for (let e: Element | null = el; e && e !== g; e = e.parentElement) parts.unshift(e.tagName + (e.id ? '#' + e.id : '') + ':' + [...e.parentElement!.children].indexOf(e)); return parts.join('>'); };
  const out: Record<string, { box: number[] | null; css: Record<string, string> }> = {};
  for (const el of [g, ...g.querySelectorAll('*')]) {
    if (el.closest('style, #themeProbe')) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), css: Record<string, string> = {};
    for (const k of PROPS) css[k] = cs.getPropertyValue(k);
    out[path(el)] = { box: r.width || r.height ? [r.left - o.left, r.top - o.top, r.width, r.height] : null, css };
  }
  return out;
}, PROPS);
/** The states a snapshot is taken in: the chart, a task's panel (with its form), a menu, the help. */
async function states(page: Page, editor: boolean): Promise<Snap> {
  const all: Snap = {};
  const add = async (tag: string) => { for (const [k, v] of Object.entries(await snapshot(page))) all[`${tag} ${k}`] = v; };
  await add('chart');
  await page.evaluate(() => {
    const m = document.getElementById('mount')!;
    const g = (m.shadowRoot ?? document).querySelector('.gantt')!;
    (g.querySelector('#gridRows .row[data-id="t12"] .c-name') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await add('panel');
  if (editor) {
    await page.evaluate(() => (document.getElementById('mount')!.shadowRoot ?? document).querySelector<HTMLElement>('.gantt #bExport')!.click());
    await page.waitForTimeout(80);
    await add('menu');
    await page.keyboard.press('Escape');
    await page.evaluate(() => (document.getElementById('mount')!.shadowRoot ?? document).querySelector<HTMLElement>('.gantt #bHelp')!.click());
    await page.waitForTimeout(80);
    await add('help');
  }
  return all;
}
function compare(a: Snap, b: Snap) {
  let moved = 0, styled = 0, styledHidden = 0;
  const ex: string[] = [];
  for (const k of Object.keys(a)) {
    const x = a[k]!, y = b[k];
    if (!y) { moved++; ex.push('missing ' + k); continue; }
    if (!!x.box !== !!y.box || (x.box && x.box.some((v, i) => Math.abs(v - y.box![i]!) > 1))) { moved++; if (ex.length < 6) ex.push(`moved ${k.slice(-80)} ${x.box} -> ${y.box}`); }
    const props = Object.keys(x.css).filter((p) => x.css[p] !== y.css[p]);
    if (props.length) {
      if (x.box) { styled++; if (ex.length < 6) ex.push(`style ${k.slice(-80)} ${props.slice(0, 4).map((p) => `${p}: ${x.css[p]} -> ${y.css[p]}`).join('; ')}`); }
      else styledHidden++;
    }
  }
  return { elements: Object.keys(a).length, moved, styled, styledHidden, ex };
}

test('Host page isolation', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ok, eq } = checks();
  const errors: string[] = [];

  // The host's own elements: same computed styles with and without an instance
  const hostStyles = (page: Page) => page.evaluate(() => Object.fromEntries(['hostBtn', 'hostRow', 'hostSvg', 'hostMenu'].map((id) => {
    const el = id === 'hostSvg' ? document.querySelector('#hostSvg rect')! : document.getElementById(id)!;
    const cs = getComputedStyle(el); const o: Record<string, string> = {};
    for (const k of cs) o[k] = cs.getPropertyValue(k);
    return [id, o];
  })));
  const none = await open(browser, '?none');
  const ref = await hostStyles(none.page);
  await none.ctx.close();
  for (const qs of ['?kind=viewer', '?kind=editor', '?kind=editor&theme=dark', '?kind=viewer&mode=shadow']) {
    const { ctx, page, errors: e } = await open(browser, qs);
    await page.evaluate(() => (document.getElementById('mount')!.shadowRoot ?? document).querySelector<HTMLElement>('.gantt #bTheme')!.click());
    const got = await hostStyles(page);
    const diff = Object.keys(ref).flatMap((id) => Object.keys(ref[id]!).filter((k) => ref[id]![k] !== got[id]![k]).map((k) => `${id} ${k}`));
    eq(diff, [], `host elements keep their styles with an instance mounted (${qs})`);
    errors.push(...e);
    await ctx.close();
  }

  // Hostile host CSS
  for (const kind of ['viewer', 'editor'] as const)
    for (const mode of ['shadow', 'light'] as const) {
      const qs = `?kind=${kind}&mode=${mode}`;
      const a = await open(browser, qs), b = await open(browser, qs + '&hostile');
      const r = compare(await states(a.page, kind === 'editor'), await states(b.page, kind === 'editor'));
      errors.push(...a.errors, ...b.errors);
      await a.ctx.close(); await b.ctx.close();
      ok(r.elements > 500, `${kind}, ${mode}: the snapshot covers the instance`, r.elements);
      ok(r.moved === 0, `${kind}, ${mode}: hostile host CSS moves no element`, r.ex);
      ok(r.styled === 0, `${kind}, ${mode}: hostile host CSS changes no rendered element's style`, r.ex);
      if (mode === 'shadow') ok(r.styledHidden === 0, `${kind}, shadow: not even a hidden element's style`, r.ex);
      // positive control: the hostile rules do reach the editor's hidden file input in the light DOM
      if (kind === 'editor' && mode === 'light') ok(r.styledHidden > 0, 'editor, light: the comparison sees the hostile rules (hidden input)', r);
    }
  eq(errors, [], 'no page error');
});

test('Theme: option, system setting, host tokens, exports', async ({ browser }) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const errors: string[] = [];
  const theme = (page: Page) => page.evaluate(() => {
    const g = (document.getElementById('mount')!.shadowRoot ?? document).querySelector<HTMLElement>('.gantt')!;
    return { mode: g.dataset.theme, bg: getComputedStyle(g).backgroundColor, color: getComputedStyle(g).color, font: getComputedStyle(g).fontFamily, size: getComputedStyle(g).fontSize };
  });

  // auto (default) follows the system setting, live
  let { ctx, page, errors: e } = await open(browser, '?kind=viewer', 'dark');
  errors.push(...e);
  eq((await theme(page)).mode, 'dark', "auto: dark system setting gives the dark theme");
  eq(await page.evaluate(() => window.viewer.theme), 'auto', 'viewer.theme is auto by default');
  await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(100);
  eq((await theme(page)).mode, 'light', 'auto: follows a change of the system setting');
  eq((await theme(page)).bg, 'rgb(255, 255, 255)', 'light background');
  // the host drives it
  await page.evaluate(() => window.viewer.setTheme('dark')); await page.waitForTimeout(50);
  eq([(await theme(page)).mode, (await theme(page)).bg], ['dark', 'rgb(23, 27, 34)'], 'viewer.setTheme("dark")');
  await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(80);
  eq((await theme(page)).mode, 'dark', 'an explicit mode ignores the system setting');
  await ctx.close();

  // the option
  for (const [qs, want] of [['?kind=viewer&theme=dark', 'dark'], ['?kind=viewer&theme=light', 'light'], ['?kind=editor&theme=dark', 'dark']] as const) {
    ({ ctx, page, errors: e } = await open(browser, qs, want === 'dark' ? 'light' : 'dark'));
    errors.push(...e);
    eq((await theme(page)).mode, want, `theme option ${qs}`);
    await ctx.close();
  }

  // host tokens
  ({ ctx, page, errors: e } = await open(browser, '?kind=editor&tokens'));
  errors.push(...e);
  const t = await theme(page);
  eq([t.bg, t.color, t.size], ['rgb(253, 246, 227)', 'rgb(7, 54, 66)', '14px'], 'tokens: surface, text, font size');
  ok(/Georgia/.test(t.font), 'tokens: font family', t.font);
  const colors = await page.evaluate(() => ganttApp.state.colors);
  eq([colors.bg, colors.tx, colors.tx3, colors.acc, colors.today, colors.we], ['#fdf6e3', '#073642', '#657b83', '#cb4b16', '#2aa198', '#f3ead0'], 'tokens resolve to the colours markup uses');
  eq(await page.evaluate(() => getComputedStyle(document.querySelector('.gantt [data-mk="__today"] line')!).stroke), 'rgb(42, 161, 152)', 'today line in the --gantt-today colour');
  // the exported image uses them
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { ganttApp.exportPNG(); })]);
  const png = readFileSync(await dl.path());
  ok(png.subarray(1, 4).toString() === 'PNG', 'PNG exported with tokens');
  const svg = await page.evaluate(() => ganttApp.buildExportSVG(4).svg);
  const bgOf = (x: string) => x.match(/<\/style><rect width="\d+" height="\d+" fill="([^"]+)"/)?.[1];
  ok(bgOf(svg) === '#fdf6e3' && svg.includes('--bg:#fdf6e3;') && svg.includes('--today:#2aa198'), 'exported SVG: background and variables from the tokens', svg.slice(0, 300));
  await ctx.close();
  // dark theme: the export is dark too
  ({ ctx, page, errors: e } = await open(browser, '?kind=editor&theme=dark'));
  errors.push(...e);
  const dark = await page.evaluate(() => ganttApp.buildExportSVG(4).svg);
  ok(bgOf(dark) === '#171b22' && dark.includes('--tx:#e7eaf0;'), 'dark theme: the exported SVG is dark', dark.slice(0, 300));
  await page.evaluate(() => (document.querySelector('.gantt #bTheme') as HTMLElement).click()); await page.waitForTimeout(80);
  eq([await page.evaluate(() => ganttApp.state.dark), bgOf(await page.evaluate(() => ganttApp.buildExportSVG(4).svg))], [false, '#ffffff'], 'theme button: light, and the export follows');
  await ctx.close();
  eq(errors, [], 'no page error');
});
