// Not a legacy section (1.1.0, step 3): iterations (PIs and sprints): the header rows and
// their layout at each zoom, a band zooms the chart (pointer and keyboard), the panel and
// its generator, the computed PI and Sprint columns and filters, the exports, the viewer
// (data-columns, data-filter, axe). The reporter counts these checks apart.
import { test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checks, fresh, unzip } from './helpers';

test.skip(!!process.env.GANTT_URL, 'the 1.1.0 features apply to the current build only');

const ROOT = join(import.meta.dirname, '..', '..');
const AXE = join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');
const ORIGIN = 'http://127.0.0.1:8931';
const PLAN = join(ROOT, 'tests', 'embed', 'iterations.gantt.json');

/** axe-core's violations in the page, or in one element (a viewer: not the test page around it). */
async function axe(page: Page, sel?: string): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async (sel) => {
    const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> } }).axe;
    const r = await ax.run(sel ? { include: [[sel]] } : document, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => JSON.stringify(n.target)).slice(0, 3).join(' ')}`);
  }, sel);
}
const toastText = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).pop() ?? '');
const download = async (page: Page, what: 'csv' | 'xlsx', path: string) => {
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(`.menu [data-a=${what}]`)]);
  await d.saveAs(path);
  return readFileSync(path);
};
const openPlan = async (page: Page) => {
  await page.setInputFiles('#fileInput', PLAN);
  await page.waitForTimeout(300);
};
/** The header's geometry: its height, the date tiers, the band rows, the grid header's bottom. */
const geometry = (page: Page) =>
  page.evaluate(() => {
    const hdr = document.querySelector('#hdr')!.getBoundingClientRect(),
      head = document.querySelector('#colHead')!.getBoundingClientRect(),
      body = document.querySelector('#chartWrap')!.getBoundingClientRect(),
      rows = document.querySelector('#gridRows')!.getBoundingClientRect();
    const ys = [...new Set([...document.querySelectorAll('#hIt .it-b')].map((r) => r.getAttribute('y')))];
    return { headH: ganttApp.layout.headH(), hdrBottom: Math.round(hdr.bottom), colHeadBottom: Math.round(head.bottom), chartTop: Math.round(body.top), rowsTop: Math.round(rows.top), bandRows: ys };
  });

test('Iterations: the header rows at each zoom, aligned grid, bands zoom the chart (pointer, keyboard)', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  const plain = await geometry(page);
  await openPlan(page);
  const g = await geometry(page);
  eq(g.headH - plain.headH, 40, 'two iteration rows (PI, sprint) make the header 40 px taller');
  eq(g.bandRows, ['52', '72'], 'the PI row, then the sprint row, under the two date tiers');
  ok(g.colHeadBottom === g.hdrBottom + 1 || g.colHeadBottom === g.hdrBottom, 'the grid header ends with the timeline header', g);
  eq(g.rowsTop, g.chartTop, 'the first row and the chart start at the same height');
  // each zoom: bands for every iteration in range, names that fit (cut or left out), no error
  for (const z of ['day', 'week', 'month', 'quarter']) {
    await page.click(`[data-z="${z}"]`);
    await page.waitForTimeout(120);
    const r = await page.evaluate(() =>
      [...document.querySelectorAll('#hIt .itb')].map((b) => {
        const rect = b.querySelector('rect')!, t = b.querySelector('text');
        return { w: +rect.getAttribute('width')!, tw: t ? (t as SVGTextElement).getComputedTextLength() : 0 };
      }),
    );
    ok(r.length >= 3 && r.every((x) => x.tw <= x.w), `${z} zoom: every label fits its band (or is left out)`, r);
  }
  await page.click('#bFit');
  await page.waitForTimeout(120);
  eq(await page.locator('#hIt .itb').count(), 9, 'fit: the whole cadence is in range (the plan extent includes its iterations)');
  eq(
    await page.evaluate(() => {
      const td = ganttApp.dates.todayN(), its = ganttApp.project.iterations.filter((x: { start: number; end: number }) => x.start <= td && td <= x.end).map((x: { id: string }) => x.id).sort();
      return { now: [...document.querySelectorAll('#hIt .itb.now')].map((b) => (b as SVGGElement).dataset.it).sort(), its };
    }).then((x) => x.now.join() === x.its.join()),
    true,
    'the current PI and sprint (if today is in one) are emphasised',
  );
  ok(await page.evaluate(() => document.querySelector('#hIt .itb[data-it="p1"] title')!.textContent!.includes('16 pts')), 'a band\'s tooltip: name, dates and effort sum (leaf tasks ending in it)');
  ok(await page.evaluate(() => document.querySelectorAll('#lyBg .c-it.sprint, #lyBg .c-it.pi').length === 2), 'boundary lines down the chart, sprints and PIs');
  // a click on a band zooms the chart to it
  await page.evaluate(() => { const it = ganttApp.project.iterations.find((x: { id: string }) => x.id === 's13')!; document.querySelector('#scroller')!.scrollLeft = (it.start - ganttApp.view.start) * ganttApp.state.ppd - 200; });
  await page.waitForTimeout(80);
  await page.locator('#hIt .itb[data-it="s13"]').click();
  await page.waitForTimeout(150);
  const z = await page.evaluate(() => {
    const it = ganttApp.project.iterations.find((x: { id: string }) => x.id === 's13')!, S = ganttApp.state, sc = document.querySelector('#scroller')!;
    const x = (it.start - ganttApp.view.start) * S.ppd - sc.scrollLeft, x2 = (it.end + 1 - ganttApp.view.start) * S.ppd - sc.scrollLeft;
    return { x, x2, vw: ganttApp.layout.vpW() };
  });
  ok(z.x >= 0 && z.x <= 40 && z.x2 <= z.vw && z.x2 > z.vw - 60, 'a click on a band: the sprint fills the chart', z);
  // keyboard: the bands are a toolbar of buttons outside the (hidden) header picture
  const nav = await page.evaluate(() => [...document.querySelectorAll('#itNav button')].map((b) => [b.textContent, b.getAttribute('tabindex')]));
  eq(nav.length, 9, 'a button per iteration');
  eq(nav.filter((x) => x[1] === '0').length, 1, 'one Tab stop (roving focus)');
  ok(/^Sprint 1\.2, du \d\d\/12\/2026 au \d\d\/12\/2026, 5 pts$/.test(nav.find((x) => x[0]!.includes('1.2'))![0]!), 'a band\'s accessible name: "Sprint 1.2, du … au …, 5 pts"', nav);
  ok(nav[0]![0]!.startsWith('PI 1, du'), 'a PI keeps its own name ("PI 1", not "PI PI 1")', nav[0]);
  await page.locator('#itNav button').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const kf = await page.evaluate(() => ({ focus: (document.activeElement as HTMLElement).dataset.it, ring: [...document.querySelectorAll('#hIt .itb.kf')].map((b) => (b as SVGGElement).dataset.it) }));
  eq(kf, { focus: 's12', ring: ['s12'] }, 'arrows move between the bands; the focused one is outlined in the header');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => ({ focus: (document.activeElement as HTMLElement).dataset.it, ppd: Math.round(ganttApp.state.ppd * 10) / 10, want: Math.round(((ganttApp.layout.vpW() - 48) / 14) * 10) / 10 }));
  eq([after.focus, after.ppd], ['s12', after.want], 'Enter zooms to it, the focus stays on its button');
  // pinned rows: their band starts under the taller header
  await page.click('#gridRows .row[data-id="a"] .c-name');
  await page.keyboard.press('p');
  await page.waitForTimeout(120);
  const pin = await page.evaluate(() => ({ pinTop: Math.round(document.querySelector('#pinWrap')!.getBoundingClientRect().top), hdrBottom: Math.round(document.querySelector('#hdr')!.getBoundingClientRect().bottom) }));
  ok(Math.abs(pin.pinTop - pin.hdrBottom) <= 1, 'pinned rows sit right under the header with iterations', pin);
  await ctx.close();
});

test('Iterations: the panel, the generator, overlaps, delete all, shift the plan; document changes', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  await page.evaluate(() => { ganttApp.project.markers.length = 0; ganttApp.reindex(); });
  const u0 = await page.evaluate(() => ganttApp.state.undo.length);
  await page.click('#bIter');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => ({ mode: ganttApp.state.panel.mode, open: (document.querySelector('.it-gen') as HTMLDetailsElement).open, on: document.querySelector('#bIter')!.classList.contains('on') })), { mode: 'iterations', open: true, on: true }, 'the Iterations button opens its panel, the generator open on a plan without iterations');
  await page.fill('[data-g="start"]', '04/01/2027');
  await page.fill('[data-g="pis"]', '2');
  await page.check('[data-g="ip"]');
  await page.waitForTimeout(80);
  eq(await page.locator('#itPreview').innerText(), 'PI 1, 1.1, 1.2, 1.3, 1.4 … · fin le 23/05/2027', 'live preview: the first names and the end date');
  await page.click('#itGen');
  await page.waitForTimeout(150);
  const made = await page.evaluate(() => ({ n: ganttApp.project.iterations.length, names: ganttApp.project.iterations.slice(0, 6).map((x: { name: string }) => x.name), dirty: ganttApp.isDirty(), undo: ganttApp.state.undo.length }));
  eq(made, { n: 12, names: ['PI 1', '1.1', '1.2', '1.3', '1.4', 'IP'], dirty: true, undo: u0 + 1 }, 'Generate: 2 PIs of 5 sprints, the last one IP; one undoable document change');
  ok((await toastText(page)).includes('12'), 'a message says how many were made');
  await page.screenshot({ path: test.info().outputPath('generator.png') });
  eq(await axe(page), [], 'axe: no violation in the editor with the iterations panel and the header rows');
  // again: replace or append, after a confirmation
  await page.fill('[data-g="from"]', '3');
  await page.click('#itGen');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => [...document.querySelectorAll('#modalFoot button')].map((b) => b.textContent)), ['Ajouter à la suite', 'Remplacer', 'Annuler'], 'iterations exist: append, replace or cancel');
  await page.click('#modalFoot button:first-child');
  await page.waitForTimeout(150);
  const app = await page.evaluate(() => ganttApp.project.iterations.filter((x: { level: string }) => x.level === 'pi').map((x: { name: string }) => x.name));
  eq(app, ['PI 1', 'PI 2', 'PI 3', 'PI 4'], 'append: after the last one, numbered on');
  // edit: an overlap is refused, a gap allowed
  const s = await page.evaluate(() => ganttApp.project.iterations.filter((x: { level: string }) => x.level === 'sprint').slice(0, 2).map((x: { id: string; start: number; end: number }) => ({ ...x })));
  const startOf = (id: string) => page.locator(`[data-iid="${id}"] [data-ik="start"]`);
  await startOf(s[1]!.id).fill(await page.evaluate((d) => ganttApp.dates.fr(d), s[0]!.end));
  await startOf(s[1]!.id).press('Enter');
  await page.waitForTimeout(120);
  eq([await toastText(page), await page.evaluate((id) => ganttApp.project.iterations.find((x: { id: string }) => x.id === id)!.start, s[1]!.id)], ['Cette période chevauche une autre itération du même niveau.', s[1]!.start], 'a period that overlaps another of its level is refused');
  await page.locator(`[data-iid="${s[0]!.id}"] [data-ik="end"]`).fill(await page.evaluate((d) => ganttApp.dates.fr(d), s[0]!.end - 3));
  await page.locator(`[data-iid="${s[0]!.id}"] [data-ik="end"]`).press('Enter');
  await page.waitForTimeout(120);
  eq(await page.evaluate((id) => ganttApp.project.iterations.find((x: { id: string }) => x.id === id)!.end, s[0]!.id), s[0]!.end - 3, 'a shorter sprint (a gap before the next) is fine');
  // rename, add one, delete one
  await page.locator(`[data-iid="${s[0]!.id}"] [data-ik="name"]`).fill('Kick-off');
  await page.locator(`[data-iid="${s[0]!.id}"] [data-ik="name"]`).press('Enter');
  await page.waitForTimeout(100);
  await page.click('[data-iadd="sprint"]');
  await page.waitForTimeout(100);
  const add = await page.evaluate(() => { const l = ganttApp.project.iterations.at(-1)!; return { name: l.name, level: l.level, len: l.end - l.start + 1, focus: (document.activeElement as HTMLElement).dataset.ik }; });
  eq(add, { name: 'Sprint 21', level: 'sprint', len: 14, focus: 'name' }, 'Add a sprint: after the last one, as long, its name focused');
  const n1 = await page.evaluate(() => ganttApp.project.iterations.length);
  await page.locator(`[data-iid="${s[0]!.id}"] [data-idel]`).click();
  await page.waitForTimeout(100);
  eq(await page.evaluate((id) => [ganttApp.project.iterations.length, ganttApp.project.iterations.some((x: { id: string }) => x.id === id), (document.activeElement as HTMLElement).matches('[data-idel]')], s[0]!.id), [n1 - 1, false, true], 'delete one: gone, the focus on the next one\'s delete button');
  // delete all, confirmed, undone
  await page.click('#itDelAll');
  await page.waitForTimeout(80);
  ok((await page.locator('#modalBody').innerText()).includes(`${n1 - 1} itérations`), 'delete all asks first, with the count');
  await page.click('#modalFoot .btn.danger');
  await page.waitForTimeout(120);
  eq(await page.evaluate(() => [ganttApp.project.iterations.length, ganttApp.layout.headH()]), [0, await page.evaluate(() => 26 + 24 + 1 + (ganttApp.state.laneCount ? ganttApp.state.laneCount * 19 + 5 : 0))], 'all deleted: the header loses its rows');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => ganttApp.project.iterations.length), n1 - 1, 'undo brings them back');
  // shift the whole plan: the iterations move as the markers do
  const before = await page.evaluate(() => ganttApp.project.iterations.map((x: { start: number }) => x.start));
  await page.click('#projName');
  await page.waitForTimeout(100);
  await page.check('#pShift');
  const ps = await page.evaluate(() => ganttApp.dates.fr(ganttApp.project.start + 7));
  await page.fill('[data-p="start"]', ps);
  await page.press('[data-p="start"]', 'Enter');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => ganttApp.project.iterations.map((x: { start: number }) => x.start)), before.map((d) => d + 7), '"shift the whole plan" moves the iterations too');
  // saved in the file
  const doc = await page.evaluate(() => JSON.parse(ganttApp.serialize()));
  ok(doc.iterations.length === n1 - 1 && doc.iterations[0].start.length === 10, 'the iterations are saved in the file (ISO dates)');
  await ctx.close();
});

test('Iterations: Sprint and PI columns (computed, hidden by default), filters, exports', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  await openPlan(page);
  const out = (f: string) => test.info().outputPath(f);
  await page.click('#bColumns');
  await page.waitForTimeout(100);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#colPop .cc-row')].map((r) => [r.textContent!.trim(), (r.querySelector('input') as HTMLInputElement).checked]));
  eq(rows.slice(-2), [['PI', false], ['Sprint', false]], 'the chooser offers PI and Sprint, hidden by default');
  await page.check('#colPop input[data-k="sprint"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
  const cells = await page.evaluate(() => Object.fromEntries(['e', 'g', 'a', 'b', 'm', 'd'].map((id) => [id, document.querySelector(`#gridRows .row[data-id="${id}"] .c-sprint`)?.textContent ?? null])));
  eq(cells, { e: '', g: '', a: '1.1', b: '1.2', m: 'IP', d: '2.1' }, 'the sprint holding the end date; none for a group or a task outside');
  await page.locator('#gridRows .row[data-id="a"] .c-sprint').dblclick();
  await page.waitForTimeout(80);
  eq(await page.locator('#gridRows input, #gridRows select').count(), 0, 'read-only: no inline editor');
  // the filters: PI and Sprint, with "(aucun)"
  await page.click('#bFilter');
  await page.waitForTimeout(100);
  const legends = await page.evaluate(() => [...document.querySelectorAll('#filterPop legend')].map((l) => l.textContent));
  eq(legends, ['Responsable', 'PI', 'Sprint'], 'the filters offer the PI and the sprint');
  const sprintVals = await page.evaluate(() => [...document.querySelectorAll('#filterPop fieldset:nth-of-type(3) label')].map((l) => l.textContent));
  eq(sprintVals, ['1.11', '1.21', '1.31', 'IP1', '2.11', '(aucun)2'], 'sprint values in date order with their counts, then "(aucun)"');
  await page.check('#filterPop input[data-fk="sprint"][data-fv="\\"1.2\\""]');
  await page.check('#filterPop input[data-fk="sprint"][data-fv="\\"1.3\\""]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => [...document.querySelectorAll('#gridRows .row')].map((r) => (r as HTMLElement).dataset.id)), ['g', 'b', 'c'], 'Sprint 1.2 or 1.3: their tasks and the group above them');
  await page.screenshot({ path: test.info().outputPath('filter-sprint.png') });
  await page.click('#filterBar [data-fclear]');
  await page.waitForTimeout(100);
  // exports
  const svg = await page.evaluate(() => ganttApp.buildExportSVG(ganttApp.state.ppd).svg);
  ok(svg.includes('class="it-b pi"') && svg.includes('>PI 1') && svg.includes('class="c-it sprint"'), 'PNG and print (the export SVG): the iteration rows and lines');
  const csv = (await download(page, 'csv', out('i.csv'))).toString('utf8').split('\r\n');
  const head = csv[0]!.split(';'), at = head.indexOf('Sprint');
  eq([head.indexOf('PI'), at], [head.indexOf('Effort (pts)') + 1, head.indexOf('Effort (pts)') + 2], 'CSV: PI and Sprint after the effort');
  eq(csv.find((l) => l.startsWith('2.2;'))!.split(';')[at], '1.2', 'CSV: a task\'s sprint');
  const z = unzip(await download(page, 'xlsx', out('i.xlsx')));
  const strings = z.get('xl/sharedStrings.xml')?.text ?? '';
  const planning = z.get('xl/worksheets/sheet2.xml')!.text, summary = z.get('xl/worksheets/sheet1.xml')!.text;
  ok((strings + planning).includes('>PI 1<') && (strings + planning).includes('>IP<'), 'XLSX: the iteration names');
  ok(/<mergeCell ref="[A-Z]+4:[A-Z]+4"\/>/.test(planning) && /<mergeCell ref="[A-Z]+5:[A-Z]+5"\/>/.test(planning), 'XLSX planning: a PI row and a sprint row (merged cells) above the dates', planning.match(/<mergeCell [^>]+>/g)?.slice(0, 8));
  ok(/<pane [^>]*topLeftCell="[A-Z]+9"/.test(planning), 'XLSX planning: the frozen header covers the two extra rows', planning.match(/<pane [^>]+>/)?.[0]);
  ok(summary.includes('>Itérations<') && /<c r="F\d+"[^>]*><v>16<\/v>/.test(summary), 'XLSX summary: an Iterations table (PI 1: 16 pts)');
  await ctx.close();
});

test('Iterations in the viewer: rows, data-columns, data-filter, keyboard, axe', async ({ browser }) => {
  const { ok, eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'en-US', timezoneId: 'Europe/Paris', colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors: string[] = [], warnings: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
  await page.goto(`${ORIGIN}/tests/embed/blank.html`);
  await page.evaluate(async (src) => {
    document.getElementById('main')!.innerHTML = `<div class="gantt-view" id="a" data-src="${src}" data-zoom="week"></div><div class="gantt-view" id="b" data-src="${src}" data-columns="name,sprint,pi" data-filter="sprint=1.2|1.3;pi=PI 1;sprint=9.9"></div>`;
    await Promise.all(GanttViewer.mountAll().map((h) => h.ready));
  }, '/tests/embed/iterations.gantt.json');
  const inV = <T>(id: string, fn: string) => page.locator('#' + id).evaluate((el, f) => new Function('root', 'el', `return ${f}`)(el.shadowRoot, el), fn) as Promise<T>;
  eq(await inV<number>('a', `root.querySelectorAll('#hIt .itb').length`), 9, 'the viewer draws the iteration rows');
  eq(await inV<string[]>('a', `[...root.querySelectorAll('#colHead > div')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim()).filter((x) => x === 'Sprint' || x === 'PI')`), [], 'the PI and Sprint columns are hidden by default');
  eq(await inV<string[]>('b', `[...root.querySelectorAll('#colHead > div')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim())`), ['Task', 'PI', 'Sprint'], 'data-columns names them (in the plan\'s order)');
  eq(await inV<string[]>('b', `[...root.querySelectorAll('#gridRows .row')].map((r) => r.dataset.id)`), ['g', 'b', 'c'], 'data-filter="sprint=1.2|1.3;pi=PI 1": their tasks');
  ok(await inV<boolean>('b', `root.querySelector('#filterBar').textContent.includes('Sprint: 1.2, 1.3')`), 'the filter shows as chips');
  ok(warnings.some((w) => w.includes('sprint=9.9')) === false && warnings.length === 0, 'an unknown value is no error (nothing matches it)', warnings);
  // keyboard: the toolbar of bands
  await page.locator('#a').evaluate((el) => (el.shadowRoot!.querySelector('#itNav button') as HTMLElement).focus());
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(await inV<boolean>('a', `root.activeElement && root.activeElement.dataset.it === 's22'`), 'End, Enter: the last sprint, zoomed, its button keeps the focus');
  await page.screenshot({ path: test.info().outputPath('viewer-dark.png') });
  const v = await axe(page, '#a');
  eq(v, [], 'axe: no violation with the iteration toolbar (dark theme)');
  eq(errors, [], 'no page error');
  await ctx.close();
});
