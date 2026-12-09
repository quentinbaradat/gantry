// Not a legacy section (milestone 3): the read-only viewer (src/viewer/viewer.ts) on its
// test page (tests/pages/readonly.html -> dist-test/readonly.html), and what its bundle
// contains. The reporter counts these checks apart from the legacy sections.
import { test, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checks, downloadNames, drag, measure } from './helpers';

const ROOT = join(import.meta.dirname, '..', '..');
const FILE = join(ROOT, 'dist-test', 'readonly.html');
const URL_RO = pathToFileURL(FILE).href;
const SCRIPT = join(ROOT, 'dist', 'gantt-viewer.js');

test.skip(!!process.env.GANTT_URL, 'viewer checks use the test page built from the current sources');

async function open(browser: import('@playwright/test').Browser, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_RO + query);
  await page.waitForTimeout(250);
  return { ctx, page, errors };
}
const box = (page: Page, sel: string) =>
  page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, l: b.left, t: b.top, r: b.right, b: b.bottom }; }, sel);
/** The document without the view flags (folding, pins), which the viewer may change. */
const doc = (page: Page) => page.evaluate(() => JSON.stringify(window.viewer.debug.project, (k, v) => (k === 'collapsed' || k === 'pinned' ? undefined : v)));
const ev = <T,>(page: Page, expr: string) => page.evaluate(expr) as Promise<T>;
const bar = (id: string) => `#lyBars .bar[data-id="${id}"] [data-z="move"]`;
const row = (id: string) => `#gridRows .row[data-id="${id}"] .c-name`;
/** Scrolls the chart so that the task's bar is 200 px right of the grid. */
const show = async (page: Page, id: string) => {
  await page.evaluate((i) => { const a = window.viewer.debug; const t = a.project.tasks.find((x: { id: string }) => x.id === i) as { start: number }; const s = document.querySelector('#scroller') as HTMLElement; s.scrollLeft = Math.max(0, (t.start - a.view.start) * a.state.ppd - 200); s.scrollTop = 0; }, id);
  await page.waitForTimeout(60);
};

test('Read-only viewer: navigation works, nothing edits', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page, errors } = await open(browser);
  const S = 'window.viewer.debug.state';
  const original = await doc(page);

  // display
  const shown = await ev<{ rows: number; bars: number; name: string; deps: number }>(page, `({ rows: document.querySelectorAll('#gridRows .row[data-id]').length, bars: document.querySelectorAll('#lyBars .bar').length, name: document.querySelector('#projNameText').textContent, deps: document.querySelectorAll('#lyDeps .dep').length })`);
  ok(shown.rows === 22 && shown.bars > 10 && shown.deps > 0 && shown.name === 'Refonte du portail client', 'the plan displays: rows, bars, arrows, name', shown);

  // no edit affordances
  eq(await ev(page, `[...document.querySelectorAll('.z-l,.z-r,.z-prog,.z-dep,.dot-v,.grip,.grip-i,.grip-o,.prog-h,.mk-hit,.dep-hit,.pad,[data-act=add],[data-act=color],.cell-input,#bUndo,#bDel,#bAddTask,#bSave,#bOpen,#bExport,#toolbar,#modalBack,#fileInput')].map((e) => e.id || e.getAttribute('class'))`), [], 'no edit handle, connector dot, grip, inline editor or edit button in the DOM');
  const z = await box(page, bar('t21'));
  eq(await ev(page, `getComputedStyle(document.querySelector('${bar('t21')}')).cursor`), 'auto', 'a bar shows no move or resize cursor');

  // zoom: buttons, Ctrl+wheel
  await page.click('#zoomSeg [data-z=day]'); await page.waitForTimeout(60);
  eq(await ev(page, `${S}.ppd`), 36, 'zoom buttons');
  await page.mouse.move(z!.x, z!.y); await page.keyboard.down('Control'); await page.mouse.wheel(0, 300); await page.keyboard.up('Control'); await page.waitForTimeout(120);
  ok((await ev<number>(page, `${S}.ppd`)) < 36, 'Ctrl+wheel zooms out');
  await page.click('#bFit'); await page.waitForTimeout(60);
  await page.click('#zoomSeg [data-z=week]'); await page.waitForTimeout(60);

  // collapse, expand, filter
  await page.click('#gridRows .row[data-id="g1"] [data-act=toggle]'); await page.waitForTimeout(60);
  const folded = await ev<number>(page, `${S}.rows.length`);
  ok(folded < 22, 'a group folds', folded);
  await page.click('#bExpand'); await page.waitForTimeout(60);
  eq(await ev(page, `${S}.rows.length`), 22, 'expand all');
  await page.click('#bCollapse'); await page.waitForTimeout(60);
  eq(await ev(page, `${S}.rows.length`), 4, 'collapse all');
  await page.click('#bExpand'); await page.waitForTimeout(60);
  await page.fill('#search', 'Atelier'); await page.waitForTimeout(80);
  eq(await ev(page, `${S}.rows.map((r) => r.t.name).filter((n) => n.startsWith('Atelier')).length`), 3, 'the filter keeps the matches');
  ok((await ev<number>(page, `${S}.rows.length`)) < 22, 'and hides the rest');
  await page.fill('#search', ''); await page.waitForTimeout(80);
  await show(page, 't12');

  // select, details
  const r1 = await box(page, row('t11'));
  await page.mouse.click(r1!.x, r1!.y); await page.waitForTimeout(40);
  eq(await ev(page, `[...${S}.sel]`), ['t11'], 'a click on a row selects it');
  const zb = await box(page, bar('t12'));
  await page.mouse.click(zb!.x, zb!.y); await page.waitForTimeout(40);
  eq(await ev(page, `[...${S}.sel]`), ['t12'], 'a click on a bar selects it');
  await page.keyboard.down('Control'); await page.mouse.click(r1!.x, r1!.y); await page.keyboard.up('Control'); await page.waitForTimeout(40);
  eq(await ev(page, `[...${S}.sel].sort()`), ['t11', 't12'], 'Ctrl+click adds to the selection');
  await page.keyboard.press('Escape'); await page.waitForTimeout(30);
  eq(await ev(page, `${S}.sel.size`), 0, 'Escape clears the selection');
  await page.mouse.dblclick(zb!.x, zb!.y); await page.waitForTimeout(80);
  const panel = await ev<{ open: boolean; title: string; text: string; fields: number }>(page, `({ open: document.querySelector('#panel').classList.contains('open'), title: document.querySelector('#panelTitle').textContent, text: document.querySelector('#panelBody').textContent, fields: document.querySelectorAll('#panelBody input,#panelBody select,#panelBody textarea,#panelBody button').length })`);
  ok(panel.open && panel.text.includes(await ev<string>(page, `window.viewer.debug.project.tasks.find((t) => t.id === 't12').name`)) && panel.fields === 0, 'double-click on a bar shows its details, read-only', panel);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60);
  eq(await ev(page, `[[...${S}.sel], ${S}.panel.id]`), [['t121'], 't121'], 'arrow keys move the selection; the details follow');
  await page.click('#panelClose'); await page.waitForTimeout(40);

  // pins are view state
  await page.click('#gridRows .row[data-id="t13"] .pinb', { force: true }); await page.waitForTimeout(60);
  eq(await ev(page, `[...document.querySelectorAll('#pinRows .row')].map((r) => r.dataset.id)`), ['t13'], 'a row can be pinned');
  await page.keyboard.press('p'); await page.waitForTimeout(60);

  // nothing below may change the document
  await page.click('#zoomSeg [data-z=week]'); await page.waitForTimeout(60);
  await show(page, 't21');
  const zm = await box(page, bar('t21'));
  await drag(page, zm!, { x: zm!.x + 80, y: zm!.y });
  await drag(page, { x: zm!.r - 2, y: zm!.y }, { x: zm!.r + 60, y: zm!.y });
  await drag(page, { x: zm!.l + 1, y: zm!.y }, { x: zm!.l - 60, y: zm!.y });
  await drag(page, { x: zm!.x, y: zm!.b + 6 }, { x: zm!.x + 60, y: zm!.b + 6 });
  await drag(page, { x: zm!.r + 12, y: zm!.y }, { x: zm!.r + 12, y: zm!.y + 80 });
  const g = await box(page, row('t22'));
  await drag(page, { x: g!.l + 6, y: g!.y }, { x: g!.l + 6, y: g!.y + 100 });
  const hd = await box(page, '#hdr');
  await drag(page, { x: hd!.x, y: hd!.b - 8 }, { x: hd!.x + 50, y: hd!.b - 8 });
  ok((await ev<boolean>(page, `!document.querySelector('.gantt').classList.contains('dragging')`)), 'gestures end cleanly');
  await page.mouse.click(zm!.x, zm!.y);
  for (const k of ['Delete', 'Backspace', 'ArrowRight', 'Shift+ArrowRight', 'Alt+ArrowLeft', 'Tab', 'Shift+Tab', 'Control+d', 'Control+z', 'Control+y', 'Insert', 'F2', 'x', 'Enter'])
    await page.keyboard.press(k);
  await page.waitForTimeout(60);
  for (const s of [row('t21'), '#gridRows .row[data-id="t21"] .c-start', '#gridRows .row[data-id="t21"] .c-owner', '#gridRows .row[data-id="t21"] .c-dur']) { const b = await box(page, s); await page.mouse.dblclick(b!.x, b!.y); await page.waitForTimeout(40); }
  await page.mouse.dblclick(zm!.x + 300, zm!.y + 140); await page.mouse.dblclick(hd!.x, hd!.b - 8); await page.waitForTimeout(60);
  eq(await ev(page, `[document.querySelectorAll('input:not(#search)').length, window.viewer.debug.project.tasks.length]`), [0, 22], 'double-clicks open no editor and create nothing');
  eq(await doc(page), original, 'drags, keys and double-clicks leave the document unchanged');

  // theme, PNG
  await page.click('#bTheme'); await page.waitForTimeout(40);
  eq(await ev(page, `document.querySelector('.gantt').dataset.theme`), 'dark', 'theme switch');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bPng')]);
  ok(downloadNames('Refonte du portail client.png').includes(dl.suggestedFilename()), 'PNG export', dl.suggestedFilename());

  // destroy
  await page.evaluate(() => window.viewer.destroy()); await page.waitForTimeout(500);
  eq(await ev(page, `[window.probe.liveListeners(), window.probe.pendingTimers(), document.querySelectorAll('.gantt').length]`), [[], 0, 0], 'destroy leaves no listener, timer or DOM');
  eq(errors, [], 'no page errors');
  await ctx.close();
});

test('Read-only bundle: no editor, file, CSV, XLSX or autosave code', async () => {
  const { ok, eq } = checks();
  const html = readFileSync(FILE, 'utf8');
  const app = join(ROOT, 'dist', 'gantt.html');
  // Strings that exist only in the editor (src/editor, legacy editing sections) or in io.
  const absent = {
    'inline editor': 'cell-input',
    'edit handles': 'z-dep',
    'edit styles': 'draw-ghost',
    'drag and drop reorder': 'dropLine',
    'link popover': 'Supprimer le lien',
    'task form': 'Ajouter un prédécesseur',
    'help dialog': 'Aide et raccourcis',
    'undo': 'Annuler (Ctrl+Z)',
    'file open / save': 'showSaveFilePicker',
    'file picker fallback': 'fileInput',
    'autosave': 'localStorage',
    'unsaved-changes guard': 'beforeunload',
    'CSV export': 'text/csv',
    'XLSX export': 'spreadsheetml',
    'ZIP writer': 'CompressionStream',
    'print': 'printRoot',
  };
  // The test page, and the product bundle (dist/gantt-viewer.js, minified: same strings)
  const script = readFileSync(SCRIPT, 'utf8');
  for (const [name, text] of [['test page', html], ['dist/gantt-viewer.js', script]] as const) {
    const found = Object.entries(absent).filter(([, s]) => text.includes(s)).map(([k, s]) => `${k} (${s})`);
    eq(found, [], `${name}: the read-only bundle contains none of these`);
    for (const s of ['gantt:activate', 'Image PNG exportée', 'h-top', 'Détails'])
      ok(text.includes(s), `sanity: ${name} has the viewer (${s})`);
  }
  const ro = statSync(FILE).size, full = statSync(app).size;
  measure('bundle sizes (bytes)', { readonly: ro, app: full, script: statSync(SCRIPT).size });
  ok(ro < full * 0.7, 'the read-only bundle is much smaller than the app', { ro, full });
});

test('Read-only bundle as a host page loads it (classic script, file://)', async ({ browser }) => {
  const { ok, eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 }, colorScheme: 'light', locale: 'en-US' });
  const page = await ctx.newPage();
  const errors: string[] = [], requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => requests.push(r.url().replace(/^.*\//, '')));
  await page.goto(pathToFileURL(join(ROOT, 'tests', 'pages', 'viewer-script.html')).href);
  await page.waitForTimeout(300);
  // Firefox does not report file:// requests to Playwright: the list is then empty
  eq(requests.filter((r) => r !== 'viewer-script.html' && r !== 'gantt-viewer.js'), [], 'no request other than the page and the script');
  if (requests.length) eq(requests, ['viewer-script.html', 'gantt-viewer.js'], 'the page, then the script');
  eq(await ev(page, `[...document.querySelectorAll('.gantt #lyBars .bar')].length`), 3, 'the bars are drawn');
  eq(await ev(page, `[window.viewer.lang, window.viewer.theme, typeof GanttViewer.errorText]`), ['en', 'auto', 'function'], 'API: lang from the page, theme auto, errorText exported');
  ok(await ev(page, `getComputedStyle(document.querySelector('.gantt')).backgroundColor === 'rgb(255, 255, 255)'`), 'its CSS is inside');
  eq(errors, [], 'no page error');
  await ctx.close();
});

test('Viewer in a transformed, offset container', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page, errors } = await open(browser, '?framed');
  const fr = await box(page, '#frame');
  const host = await box(page, '.gantt');
  ok(Math.abs(host!.l - fr!.l) < 3 && Math.abs(host!.t - fr!.t) < 3, 'the instance fills its offset container', { fr, host });
  // tooltip next to the pointer
  await page.click('#zoomSeg [data-z=week]'); await page.waitForTimeout(60);
  await show(page, 't12');
  const z = await box(page, bar('t12'));
  await page.mouse.move(z!.x - 3, z!.y); await page.mouse.move(z!.x, z!.y); await page.waitForTimeout(450);
  const tip = await box(page, '#tip');
  ok(tip && tip.w > 0 && Math.abs(tip.l - (z!.x + 14)) < 4 && Math.abs(tip.t - (z!.y + 18)) < 4, 'the tooltip opens next to the pointer', { z, tip });
  // a pan that leaves the container and ends outside it
  await page.click('#zoomSeg [data-z=day]'); await page.waitForTimeout(60);
  const sl0 = await ev<number>(page, `document.querySelector('#scroller').scrollLeft`);
  const c = await box(page, '#chart');
  const from = { x: fr!.l + 900, y: fr!.t + 400 };
  await drag(page, from, { x: 40, y: 20 }, { mid: async () => {
    ok(await ev<boolean>(page, `document.querySelector('.gantt').classList.contains('dragging')`), 'pointer outside the container: the gesture goes on');
  } });
  const sl1 = await ev<number>(page, `document.querySelector('#scroller').scrollLeft`);
  ok(sl1 > sl0 + 300 && (await ev<boolean>(page, `!document.querySelector('.gantt').classList.contains('dragging') && window.viewer.debug.state.sel.size === 0`)), 'released outside: the pan applies and the gesture ends', { sl0, sl1, c });
  eq(errors, [], 'no page errors');
  await ctx.close();
});
