// Not a legacy section (1.1.0, step 2): solid summaries without progress, the effort, the
// custom columns and their manager, the filters, and the viewer's data-filter. The reporter
// counts these checks apart.
import { test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checks, fresh, GANTT_URL, startFromSample, unzip } from './helpers';

test.skip(!!process.env.GANTT_URL, 'the 1.1.0 features apply to the current build only');

const ROOT = join(import.meta.dirname, '..', '..');
const AXE = join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');
const ORIGIN = 'http://127.0.0.1:8931';
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;

/** axe-core's violations over the whole page (WCAG 2.1 A and AA, best practices). */
async function axe(page: Page): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> } }).axe;
    const r = await ax.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => JSON.stringify(n.target)).slice(0, 3).join(' ')}`);
  });
}

/** The sample plan in English (the editor's language follows the browser's). */
async function englishSample(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'en-US', acceptDownloads: true });
  const page = await ctx.newPage();
  await page.addInitScript(SAVE_STUB);
  await page.goto(GANTT_URL);
  await page.waitForTimeout(200);
  await startFromSample(page);
  await page.waitForTimeout(100);
  return { ctx, page };
}

const cellText = (page: Page, id: string, sel: string) => page.locator(`#gridRows .row[data-id="${id}"] ${sel}`).innerText();
const toastText = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).pop() ?? '');
const download = async (page: Page, what: 'csv' | 'xlsx', path: string) => {
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(`.menu [data-a=${what}]`)]);
  await d.saveAs(path);
  return readFileSync(path);
};

/** The fills of the summary bars, and of the task bars (their first rect), in some markup. */
const SUMMARY_FILL = /<path d="M2 0H[^"]*" fill="([^"]+)"/g;
const TASK_FILL = /<rect width="[\d.]+" height="20" rx="5" fill="([^"]+)"/g;
const fills = (svg: string) => ({ sums: [...svg.matchAll(SUMMARY_FILL)].map((m) => m[1]), tasks: new Set([...svg.matchAll(TASK_FILL)].map((m) => m[1])) });
const solid = (svg: string) => { const f = fills(svg); return f.sums.length > 0 && f.sums.every((x) => f.tasks.has(x)); };

test('Progress off: the summary bars in their full colour (editor, PNG and print, viewer)', async ({ browser }) => {
  const { ok } = checks();
  const { ctx, page } = await fresh(browser);
  const chart = () => page.evaluate(() => document.querySelector('#chart')!.innerHTML);
  ok(!solid(await chart()), 'with progress: a summary bar is in the light tint (its done part in full colour)');
  await page.evaluate(() => { ganttApp.project.settings.progress = false; ganttApp.reindex(); });
  await page.waitForTimeout(100);
  ok(solid(await chart()), 'without progress: every summary bar has the full colour of its tasks (editor)', fills(await chart()).sums);
  ok(solid(await page.evaluate(() => ganttApp.buildExportSVG(20).svg)), 'and in the exported image (PNG and print draw it)');
  await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 1200, height: 700 }, locale: 'en-US' });
  const p2 = await c2.newPage();
  await p2.goto(`${ORIGIN}/tests/embed/blank.html`);
  const plan = JSON.stringify({ format: 'gantt-planner', version: 3, name: 'P', start: '2026-01-05', settings: { progress: false }, tasks: [{ id: 'g', name: 'G', kind: 'group' }, { id: 'a', name: 'A', parent: 'g', start: '2026-01-05', end: '2026-01-09', progress: 30 }, { id: 'b', name: 'B', parent: 'g', start: '2026-01-12', end: '2026-01-14' }] });
  await p2.evaluate(async (j) => { document.getElementById('main')!.innerHTML = `<div class="gantt-view" id="v"><script type="application/json">${j}</script></div>`; await Promise.all(GanttViewer.mountAll().map((h) => h.ready)); }, plan);
  ok(solid(await p2.locator('#v').evaluate((el) => el.shadowRoot!.querySelector('#chart')!.innerHTML)), 'and in the viewer');
  await c2.close();
});

test('Effort: chosen in the project, summed by groups and the status bar, in the exports', async ({ browser }, info) => {
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  const u0 = await page.evaluate(() => ganttApp.state.undo.length);
  eq(await page.locator('#colHead .hc-effort').count(), 0, 'not followed (the default): no effort column');
  await page.click('#projName');
  await page.waitForTimeout(100);
  const sel = page.locator('#panel select[data-effort]');
  eq([await sel.inputValue(), await sel.evaluate((s) => [...(s as HTMLSelectElement).options].map((o) => o.text))], ['none', ['Non suivi', 'En story points', 'En jours-homme']], 'the project properties: the effort unit, not followed by default');
  ok(!!(await sel.evaluate((s) => (s as HTMLSelectElement).labels?.[0]?.textContent)), 'the unit select is labelled');
  await sel.selectOption('points');
  await page.waitForTimeout(150);
  const on = await page.evaluate(() => ({ unit: ganttApp.project.settings.effort, dirty: ganttApp.isDirty(), undo: ganttApp.state.undo.length, order: ganttApp.state.colOrder.join() }));
  eq(on, { unit: 'points', dirty: true, undo: u0 + 1, order: 'wbs,name,owner,start,end,dur,effort' }, 'story points: a document change; the column comes after the duration');
  eq(await page.locator('#colHead .hc-effort').innerText(), 'Effort (pts)', 'its header names the unit');
  await page.keyboard.press('Escape');
  // inline: the two workshop tasks, then the sums
  for (const [id, v] of [['t121', '2,5'], ['t122', '3']]) {
    await page.dblclick(`#gridRows .row[data-id="${id}"] .c-effort`);
    await page.waitForTimeout(80);
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
  }
  await page.dblclick('#gridRows .row[data-id="t11"] .c-effort');
  await page.keyboard.type('4');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => ['t121', 't122', 't11'].map((id) => ganttApp.project.tasks.find((t: { id: string }) => t.id === id)!.effort)), [2.5, 3, 4], 'typed in the grid, a decimal comma in French');
  eq([await cellText(page, 't121', '.c-effort'), await cellText(page, 't12', '.c-effort'), await cellText(page, 'g1', '.c-effort'), await cellText(page, 'm1', '.c-effort')], ['2,5', 'Σ 5,5', 'Σ 9,5', ''], 'a summary shows the sum of its tasks, marked Σ; a milestone has none');
  ok(!!(await page.locator('#gridRows .row[data-id="t12"] .c-effort .sumv').getAttribute('title')), 'the sum says what it is (title)');
  await page.dblclick('#gridRows .row[data-id="t12"] .c-effort');
  await page.waitForTimeout(100);
  eq([await page.locator('#gridRows .cell-input').count(), await toastText(page)], [0, 'Somme des sous-tâches'], 'a summary\'s effort is read-only: no editor, a message');
  await page.dblclick('#gridRows .row[data-id="t13"] .c-effort');
  await page.keyboard.type('-2');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  eq([await page.evaluate(() => ganttApp.project.tasks.find((t: { id: string }) => t.id === 't13')!.effort), /Effort invalide/.test(await toastText(page))], [null, true], 'a negative effort is refused with a message');
  // the status bar: total, then shown and selected
  const status = () => page.locator('#stCount').innerText();
  ok((await status()).includes('9,5 pts'), 'the status bar shows the total', await status());
  await page.click('#gridRows .row[data-id="t121"] .c-name');
  await page.waitForTimeout(80);
  ok((await status()).includes('2,5 pts sélectionnés'), 'and the selected total', await status());
  await page.fill('#search', 'atelier');
  await page.waitForTimeout(150);
  ok(/3 sur 22 éléments/.test(await status()) && (await status()).includes('5,5 pts affichés'), 'and the total of what the search keeps ("x of y")', await status());
  await page.fill('#search', '');
  await page.waitForTimeout(100);
  // the task panel
  await page.click('#bDetails');
  await page.waitForTimeout(100);
  eq(await page.locator('#panel input[data-f="effort"]').inputValue(), '2,5', 'the task panel has the effort');
  await page.click('#gridRows .row[data-id="t12"] .c-name');
  await page.waitForTimeout(100);
  eq([await page.locator('#panel input[data-f="effort"]').isDisabled(), await page.locator('#panel input[data-f="effort"]').inputValue()], [true, '5,5'], 'a summary\'s: the sum, read-only');
  await page.click('#gridRows .row[data-id="m1"] .c-name');
  await page.waitForTimeout(100);
  eq(await page.locator('#panel [data-f="effort"]').count(), 0, 'a milestone has no effort field');
  await page.keyboard.press('Escape');
  // the exports
  const csv = (await download(page, 'csv', out('e.csv'))).toString('utf8').split('\r\n');
  const heads = csv[0]!.split(';');
  eq(heads.slice(6, 8), ['Durée (j)', 'Effort (pts)'], 'CSV: the effort after the duration');
  eq(csv.find((l) => l.startsWith('1.2.1;'))!.split(';')[7], '2,5', 'CSV: the effort as a number, written as French does');
  eq(csv.find((l) => l.startsWith('1.2;'))!.split(';')[7], '5,5', 'CSV: a summary\'s is its sum');
  const z = unzip(await download(page, 'xlsx', out('e.xlsx')));
  const strings = z.get('xl/sharedStrings.xml')?.text ?? '';
  const sheets = [1, 3].map((i) => z.get(`xl/worksheets/sheet${i}.xml`)!.text).join('');
  ok((strings + sheets).includes('EFFORT (PTS)'), 'XLSX: the total effort among the key figures');
  ok((strings + sheets).includes('Effort (pts)'), 'XLSX: an effort column (task list, owners)');
  ok(/<v>9.5<\/v>/.test(sheets) && /<v>2.5<\/v>/.test(sheets), 'XLSX: the effort as numbers (total 9.5, a task 2.5)');
  // off again: nothing anywhere, the values kept
  await page.click('#projName');
  await page.waitForTimeout(100);
  await page.locator('#panel select[data-effort]').selectOption('none');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  eq([await page.locator('#colHead .hc-effort:visible').count(), await page.locator('#gridRows .c-effort').count(), /pts/.test(await status())], [0, 0, false], 'not followed: no column, no cell, no total');
  const csv2 = (await download(page, 'csv', out('e2.csv'))).toString('utf8');
  ok(!/Effort/.test(csv2.split('\r\n')[0]!), 'not followed: no CSV column');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = JSON.parse((await page.evaluate(() => window.__writes.at(-1))) as string);
  eq([saved.settings.effort, saved.tasks.find((t: { id: string }) => t.id === 't121').effort], ['none', 2.5], 'the file keeps the values');
  await ctx.close();
});

test('Custom columns: the manager, inline and panel editing, undo, exports', async ({ browser }, info) => {
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  const u0 = await page.evaluate(() => ganttApp.state.undo.length);
  await page.click('#bColumns');
  await page.waitForTimeout(100);
  await page.click('#colPop [data-addcol]');
  await page.waitForTimeout(150);
  const added = await page.evaluate(() => ({ fields: ganttApp.project.fields.map((f: { name: string; type: string }) => [f.name, f.type]), mode: ganttApp.state.panel.mode, focus: (document.activeElement as HTMLElement).dataset.fd, dirty: ganttApp.isDirty(), undo: ganttApp.state.undo.length, chooser: !!document.querySelector('#colPop') }));
  eq(added, { fields: [['Nouvelle colonne', 'text']], mode: 'fields', focus: 'name', dirty: true, undo: u0 + 1, chooser: false }, '"Add a column…": a text column, the manager open on its name; a document change');
  // rename, then a list with values
  await page.keyboard.type('Domaine');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  await page.locator('.fd [data-fd="type"]').selectOption('list');
  await page.waitForTimeout(100);
  for (const v of ['Front', 'Back', 'Data', 'Ops']) {
    await page.fill('.fd [data-foadd]', v);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
  }
  const fid = await page.evaluate(() => ganttApp.project.fields[0].id as string);
  eq(await page.evaluate(() => ganttApp.project.fields[0]), { id: fid, name: 'Domaine', type: 'list', options: ['Front', 'Back', 'Data', 'Ops'] }, 'renamed, made a list, four values added (Enter in the new value)');
  eq(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.foadd), '', 'the focus stays in the new value field');
  await page.click('.fd [data-fomv="-1"][data-i="2"]');
  await page.waitForTimeout(80);
  await page.fill('.fd [data-fo="0"]', 'Frontend');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(80);
  await page.click('.fd [data-form="3"]');
  await page.waitForTimeout(80);
  eq(await page.evaluate(() => ganttApp.project.fields[0].options), ['Frontend', 'Data', 'Back'], 'values: moved up, renamed, removed');
  eq(await axe(page), [], 'axe finds nothing in the custom columns\' manager');
  ok(await page.evaluate(() => [...document.querySelectorAll('#panelBody input, #panelBody select, #panelBody button')].every((e) => (e as HTMLElement).getAttribute('aria-label') || (e as HTMLInputElement).labels?.length || (e.textContent ?? '').trim() || e.getAttribute('aria-labelledby'))), 'every control of the manager is labelled');
  // the grid: a header, a select in a cell, groups too
  eq(await page.locator(`#colHead .hc-fld`).innerText(), 'Domaine', 'its column, named after it');
  for (const [id, v] of [['t121', 'Back'], ['g1', 'Frontend']]) {
    await page.dblclick(`#gridRows .row[data-id="${id}"] [data-f="field:${fid}"]`);
    await page.waitForTimeout(80);
    const s = page.locator('#gridRows select.cell-input');
    eq(await s.evaluate((x) => [...(x as HTMLSelectElement).options].map((o) => o.value)), ['', 'Frontend', 'Data', 'Back'], `a list is edited with a select, an empty choice first (${id})`);
    await s.selectOption(v);
    await page.waitForTimeout(80);
  }
  eq(await page.evaluate((f) => ['t121', 'g1'].map((id) => ganttApp.project.tasks.find((t: { id: string }) => t.id === id)!.custom[f]), fid), ['Back', 'Frontend'], 'chosen in the grid, a group too');
  // a number column, typed in the task panel
  await page.click('#fdAdd');
  await page.waitForTimeout(100);
  await page.keyboard.type('Risque');
  await page.keyboard.press('Tab');
  await page.locator('.fd').nth(1).locator('[data-fd="type"]').selectOption('number');
  await page.waitForTimeout(100);
  const rid = await page.evaluate(() => ganttApp.project.fields[1].id as string);
  await page.click('#gridRows .row[data-id="t121"] .c-name');
  await page.click('#bDetails');
  await page.waitForTimeout(100);
  eq(await page.locator(`#panel select[data-f="field:${fid}"]`).inputValue(), 'Back', 'the task panel has the custom columns');
  await page.fill(`#panel input[data-f="field:${rid}"]`, '1,5');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  await page.fill(`#panel input[data-f="field:${rid}"]`, 'élevé');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  eq([await page.evaluate((f) => ganttApp.project.tasks.find((t: { id: string }) => t.id === 't121')!.custom[f], rid), /Nombre invalide/.test(await toastText(page))], [1.5, true], 'a number column takes numbers (1,5), and refuses text with a message');
  eq(await cellText(page, 't121', `[data-f="field:${rid}"]`), '1,5', 'its cell shows the number');
  // the chooser lists them like the built-in columns
  await page.keyboard.press('Escape');
  await page.click('#bColumns');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => [...document.querySelectorAll('#colPop .cc-row')].map((r) => r.textContent!.trim())), ['N°', 'Tâche (toujours affichée)', 'Responsable', 'Début', 'Fin', 'Durée', 'Domaine', 'Risque'], 'the chooser lists the custom columns');
  await page.uncheck(`#colPop input[data-k="field:${rid}"]`);
  await page.waitForTimeout(80);
  eq(await page.locator(`#colHead .hc-fld:visible`).count(), 1, 'one can be hidden');
  await page.keyboard.press('Escape');
  // exports, typed
  const csv = (await download(page, 'csv', out('f.csv'))).toString('utf8').split('\r\n');
  eq(csv[0]!.split(';').slice(-2), ['Domaine', 'Risque'], 'CSV: the custom columns, last');
  eq(csv.find((l) => l.startsWith('1.2.1;'))!.split(';').slice(-2), ['Back', '1,5'], 'CSV: their values');
  const z = unzip(await download(page, 'xlsx', out('f.xlsx')));
  const tasks = z.get('xl/worksheets/sheet3.xml')!.text;
  ok(/<v>1.5<\/v>/.test(tasks), 'XLSX: a number column\'s value is a number');
  ok(((z.get('xl/sharedStrings.xml')?.text ?? '') + tasks).includes('Domaine'), 'XLSX: the custom columns in the task list');
  // delete, with a count; undo brings it back with its values
  await page.click('#projName');
  await page.click('#pFields');
  await page.waitForTimeout(100);
  await page.locator('.fd').first().locator('[data-fddel]').click();
  await page.waitForTimeout(100);
  ok(/Domaine.*2 tâches/.test(await page.locator('#modalBody').innerText()), 'deleting asks first, saying how many tasks have a value', await page.locator('#modalBody').innerText());
  await page.locator('#modalFoot button', { hasText: 'Annuler' }).click();
  await page.waitForTimeout(80);
  eq(await page.evaluate(() => ganttApp.project.fields.length), 2, 'Cancel keeps it');
  await page.locator('.fd').first().locator('[data-fddel]').click();
  await page.waitForTimeout(80);
  await page.locator('#modalFoot button', { hasText: 'Supprimer la colonne' }).click();
  await page.waitForTimeout(100);
  eq(await page.evaluate((f) => [ganttApp.project.fields.map((x: { name: string }) => x.name), ganttApp.project.tasks.some((t: { custom: Record<string, unknown> }) => f in t.custom), document.querySelectorAll('#colHead .hc-fld').length], fid), [['Risque'], false, 1], 'deleted: the column and its values');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  eq(await page.evaluate((f) => [ganttApp.project.fields.map((x: { name: string }) => x.name), ganttApp.project.tasks.find((t: { id: string }) => t.id === 't121')!.custom[f]], fid), [['Domaine', 'Risque'], 'Back'], 'undo brings it back with its values');
  // the file
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = JSON.parse((await page.evaluate(() => window.__writes.at(-1))) as string);
  eq(saved.fields.map((f: { name: string; type: string }) => [f.name, f.type]), [['Domaine', 'list'], ['Risque', 'number']], 'the file has the custom columns');
  await ctx.close();
});

test('Filters: a control by the search, chips, AND and OR, parents kept; view state, saved', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await englishSample(browser);
  // a custom column to filter on
  await page.evaluate(() => {
    const p = ganttApp.project;
    p.fields.push({ id: 'dom', name: 'Domain', type: 'list', options: ['Front', 'Back'] });
    for (const [id, v] of [['t21', 'Front'], ['t32', 'Front'], ['t31', 'Back'], ['t311', 'Back']]) p.tasks.find((t: { id: string }) => t.id === id)!.custom.dom = v;
    ganttApp.reindex();
  });
  await page.keyboard.press('Control+s'); // saved: filtering must not make it unsaved
  await page.waitForTimeout(150);
  const u0 = await page.evaluate(() => ganttApp.state.undo.length);
  const b = page.locator('#bFilter');
  eq([await b.getAttribute('aria-haspopup'), await b.getAttribute('aria-expanded'), (await b.innerText()).trim(), await page.evaluate(() => document.querySelector('#bFilter')!.previousElementSibling!.className)], ['dialog', 'false', 'Filters', 'searchwrap'], 'a Filters button next to the search box, saying it opens a dialog');
  // by keyboard: open, the focus in the first box, Space checks it
  await b.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const pop = await page.evaluate(() => ({ role: document.querySelector('#filterPop')!.getAttribute('role'), label: document.querySelector('#filterPop')!.getAttribute('aria-label'), cols: [...document.querySelectorAll('#filterPop legend')].map((l) => l.textContent), focus: (document.activeElement as HTMLElement).dataset.fk, expanded: document.querySelector('#bFilter')!.getAttribute('aria-expanded') }));
  eq(pop, { role: 'dialog', label: 'Filters', cols: ['Owner', 'Domain'], focus: 'owner', expanded: 'true' }, 'the popover: a labelled dialog, one group per filterable column (owner, custom columns)');
  const values = await page.evaluate(() => [...document.querySelectorAll('#filterPop fieldset')].map((f) => [...f.querySelectorAll('label')].map((l) => l.textContent)));
  eq(values[1], ['Front2', 'Back2', '(empty)18'], 'values with their counts, the list order, "(empty)" last');
  const claire = await page.evaluate(() => ganttApp.project.tasks.filter((t: { owner: string }) => t.owner === 'Claire Morel').map((t: { id: string }) => t.id));
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  const rows = () => page.evaluate(() => ganttApp.state.rows.map((r: { t: { id: string } }) => r.t.id));
  const dimmed = () => page.evaluate(() => [...document.querySelectorAll('#gridRows .row.dim')].map((r) => (r as HTMLElement).dataset.id));
  eq((await rows()).filter((id) => claire.includes(id)), claire, 'one owner: the rows of that owner');
  ok((await page.locator('#stCount').innerText()).startsWith(`${claire.length} of 22 items`), 'the status bar says "x of y"', await page.locator('#stCount').innerText());
  eq(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.fk), 'owner', 'the focus stays on the box');
  // OR within a column, AND across
  await page.check('#filterPop input[data-fk="owner"][data-fv="\\"Paul Girard\\""]');
  await page.waitForTimeout(80);
  const paulOrClaire = await rows();
  ok(paulOrClaire.includes('t31') && paulOrClaire.includes('t11'), 'two owners: either one (OR)', paulOrClaire);
  await page.check('#filterPop input[data-fk="field:dom"][data-fv="\\"Back\\""]');
  await page.waitForTimeout(80);
  eq(await rows(), ['g3', 't31', 't311'].filter((id) => paulOrClaire.includes(id) || id === 'g3'), 'and a domain: both (AND); the parent kept');
  eq(await dimmed(), ['g3'], 'the parent kept for context is dimmed');
  eq(await page.evaluate(() => [...document.querySelectorAll('#filterBar .fchip')].map((c) => c.textContent)), ['Owner: Claire Morel, Paul Girard', 'Domain: Back'], 'the filters in force as chips');
  eq(await axe(page), [], 'axe finds nothing with the filters open');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
  eq(await page.evaluate(() => [!!document.querySelector('#filterPop'), document.activeElement?.id, document.querySelector('#bFilter')!.getAttribute('aria-pressed')]), [false, 'bFilter', 'true'], 'Escape closes it, the focus back on the button, which shows filters are on');
  await b.click();
  await page.waitForTimeout(80);
  await page.mouse.click(1000, 600);
  await page.waitForTimeout(80);
  eq(await page.locator('#filterPop').count(), 0, 'a press elsewhere closes it');
  // with the search: both apply
  await page.fill('#search', 'api');
  await page.waitForTimeout(120);
  eq(await rows(), ['g3', 't31'], 'the search and the filters together');
  await page.fill('#search', 'web');
  await page.waitForTimeout(120);
  eq(await rows(), [], 'a search the filters exclude: nothing');
  await page.fill('#search', '');
  // view state: not an edit, saved, restored
  eq(await page.evaluate(() => [ganttApp.isDirty(), ganttApp.state.undo.length]), [false, u0], 'filtering is no edit: not unsaved, no undo step');
  await page.waitForTimeout(120);
  const svg = await page.evaluate(() => ganttApp.buildExportSVG(20).svg);
  ok(svg.includes('>API<') && !svg.includes('UX mock-ups') && !svg.includes('Web interface'), 'the image (PNG, print) has the filtered rows only');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = JSON.parse((await page.evaluate(() => window.__writes.at(-1))) as string);
  eq(saved.view.filters, { owner: ['Claire Morel', 'Paul Girard'], 'field:dom': ['Back'] }, 'the file keeps the filters (view.filters)');
  await page.evaluate(() => ganttApp.flushAutosave());
  await page.reload();
  await page.waitForTimeout(300);
  eq(await page.evaluate(() => ganttApp.state.colFilters), { owner: ['Claire Morel', 'Paul Girard'], 'field:dom': ['Back'] }, 'the autosave brings them back');
  // a chip removed by keyboard; then clear all
  await page.focus('#filterBar [data-fdel="field:dom"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  eq([await page.evaluate(() => Object.keys(ganttApp.state.colFilters)), await page.evaluate(() => document.activeElement?.closest('#filterBar') != null)], [['owner'], true], 'a chip\'s button removes its filter; the focus stays in the bar');
  await page.click('#filterBar [data-fclear]');
  await page.waitForTimeout(100);
  eq([await page.evaluate(() => ganttApp.state.colFilters), await page.locator('#filterBar').isVisible(), (await rows()).length], [{}, false, 22], '"Clear all": every row back, the bar gone');
  // a saved value no task has any more is ignored on reading
  const doc = await page.evaluate(() => { const j = JSON.parse(ganttApp.serialize()); j.view.filters = { owner: ['Nobody', 'Sarah Vidal'], 'field:gone': ['x'] }; return JSON.stringify(j); });
  eq(await page.evaluate((d) => { const p = ganttApp.deserialize(d); return p.view.filters; }, doc), { owner: ['Nobody', 'Sarah Vidal'] }, 'a filter of an unknown column is dropped when the file is read');
  await ctx.close();
});

test('Viewer: effort and custom columns shown, the filter control, data-filter', async ({ browser }) => {
  const { ok, eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1900, height: 900 }, locale: 'en-US', timezoneId: 'Europe/Paris' });
  const page = await ctx.newPage();
  const errors: string[] = [],
    warnings: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
  await page.goto(`${ORIGIN}/tests/embed/blank.html`);
  await page.evaluate(async (src) => {
    document.getElementById('main')!.innerHTML = `<div class="gantt-view" id="a" data-src="${src}"></div><div class="gantt-view" id="b" data-src="${src}" data-filter="owner=Bob;DOMAIN=Back|;sprint=3"></div><div class="gantt-view" id="c" data-src="${src}" data-toolbar="false" data-filter="field:risk=1.5"></div>`;
    await Promise.all(GanttViewer.mountAll().map((h) => h.ready));
  }, '/tests/embed/fields.gantt.json');
  const inV = <T>(id: string, fn: string) => page.locator('#' + id).evaluate((el, f) => new Function('root', 'el', `return ${f}`)(el.shadowRoot, el), fn) as Promise<T>;
  const rows = (id: string) => inV<string[]>(id, `[...root.querySelectorAll('#gridRows .row')].map((r) => r.dataset.id)`);
  const head = await inV<string[]>('a', `[...root.querySelectorAll('#colHead > div')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim())`);
  eq(head.slice(-4), ['Effort (pts)', 'Domain', 'Risk', 'Ticket'], 'the viewer shows the effort and the custom columns');
  eq(await inV<string[]>('a', `['g', 'a', 'm'].map((id) => root.querySelector('#gridRows .row[data-id="' + id + '"] .c-effort').textContent)`), ['Σ 10.5', '3', ''], 'and the sums');
  eq(await rows('a'), ['g', 'a', 'b', 'c', 'm', 'd'], 'no data-filter: every row');
  eq(await rows('b'), ['g', 'b', 'c'], 'data-filter: owner AND domain (Back or empty), a name in any case; the parent kept');
  ok(warnings.some((w) => w.includes('sprint=3')) && !warnings.some((w) => /owner=Bob|DOMAIN/.test(w)), 'the entry naming no column is ignored with a console warning naming it', warnings);
  eq([await inV<boolean>('b', `!!root.querySelector('#bFilter')`), await inV<string[]>('b', `[...root.querySelectorAll('#filterBar .fchip')].map((c) => c.textContent)`)], [true, ['Owner: Bob', 'Domain: Back, (empty)']], 'the same control and chips in the viewer');
  eq([await rows('c'), await inV<boolean>('c', `getComputedStyle(root.querySelector('#topbar')).display === 'none' && getComputedStyle(root.querySelector('#filterBar')).display === 'none'`)], [['g', 'b'], true], 'data-toolbar="false": no control, the filter still applies (a number column)');
  // the reader changes it; the view memory is per filter
  await page.locator('#b #filterBar [data-fclear]').click();
  await page.waitForTimeout(500);
  eq(await rows('b'), ['g', 'a', 'b', 'c', 'm', 'd'], 'the reader may clear it');
  const keys = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('gantt-viewer:')));
  ok(keys.length === 1 && keys[0]!.includes('owner=Bob;DOMAIN=Back|;sprint=3'), 'the remembered view: data-filter is part of its key', keys);
  // details and tooltip
  await page.locator('#a #gridRows .row[data-id="b"] .c-name').click();
  await page.locator('#a #bDetails').click();
  await page.waitForTimeout(150);
  const panel = await inV<string>('a', `root.querySelector('#panelBody').innerText`);
  ok(/Effort \(story points\)\s*5/.test(panel) && /Domain\s*Back/.test(panel) && /Risk\s*1.5/.test(panel) && panel.includes('A long ticket'), 'the details show the effort and every custom value', panel);
  const bar = await page.locator('#a').evaluate((el) => { const r = el.shadowRoot!.querySelector('#chart .bar[data-id="b"]')!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(bar.x, bar.y);
  await page.waitForTimeout(500);
  const tip = await inV<string>('a', `root.querySelector('#tip').textContent`);
  ok(tip.includes('Back') && tip.includes('1.5') && !tip.includes('A long ticket'), 'the tooltip has the short values only', tip);
  eq(errors, [], 'no page error');
  await ctx.close();
});
