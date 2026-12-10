// Not a legacy section (1.1.0, step 1): the empty start and the example, a project without
// progress, the column chooser, and how the viewer shows a plan's columns. The reporter
// counts these checks apart.
import { test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checks, fresh, GANTT_URL, unzip } from './helpers';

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

/** The editor as a first start: no autosave, no project. */
async function firstStart(browser: Browser, locale: 'fr-FR' | 'en-US') {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(GANTT_URL);
  await page.waitForTimeout(250);
  return { ctx, page, errors };
}

/** The visible grid columns, header and one row, in screen order. */
const columns = (page: Page, row = 't21') =>
  page.evaluate((id) => {
    const shown = (els: Element[], prefix: string) =>
      els
        .filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0)
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        .map((e) => [...e.classList].find((k) => k.startsWith(prefix))!.slice(prefix.length));
    const r = document.querySelector(`#gridRows .row[data-id="${id}"]`)!;
    return { head: shown([...document.querySelector('#colHead')!.children], 'hc-'), row: shown([...r.querySelectorAll('.c')].filter((e) => [...e.classList].some((k) => /^c-(wbs|name|owner|start|end|dur)$/.test(k))), 'c-') };
  }, row);

test('Empty start: an empty plan, its hint, and the example on request', async ({ browser }) => {
  const { ok, eq } = checks();
  for (const locale of ['fr-FR', 'en-US'] as const) {
    const fr = locale === 'fr-FR';
    const { ctx, page, errors } = await firstStart(browser, locale);
    const st = await page.evaluate(() => ({
      empty: ganttApp.startedEmpty,
      name: ganttApp.project.name,
      tasks: ganttApp.project.tasks.length,
      start: ganttApp.project.start,
      today: ganttApp.dates.todayN(),
      dirty: ganttApp.isDirty(),
      title: document.title,
      hint: getComputedStyle(document.querySelector('#empty')!).display !== 'none',
      buttons: [...document.querySelectorAll('#empty [data-start]')].map((b) => [(b as HTMLElement).dataset.start, b.textContent!.trim()]),
      drop: document.querySelector('#empty .empty-drop')!.textContent,
      autosave: localStorage.getItem('gantt.autosave.v4'),
    }));
    eq([st.empty, st.name, st.tasks, st.start === st.today, st.dirty], [true, '', 0, true, false], `${locale}: a first start is an empty plan, no name, starting today, nothing unsaved`);
    eq(st.title, fr ? 'Sans titre — Gantry' : 'Untitled — Gantry', `${locale}: the window title says untitled`);
    ok(st.hint, `${locale}: the empty-plan hint shows`);
    eq(st.buttons, fr ? [['add', 'Ajouter une première tâche'], ['open', 'Ouvrir un fichier'], ['example', "Charger l'exemple"]] : [['add', 'Add a first task'], ['open', 'Open a file'], ['example', 'Load the example']], `${locale}: the hint's three actions`);
    eq(st.drop, fr ? 'ou déposez-le ici' : 'or drop one here', `${locale}: the hint says a file can be dropped`);
    eq(st.autosave, null, `${locale}: nothing autosaved by a first start`);
    eq(await axe(page), [], `${locale}: axe finds nothing on the empty start`);

    // the hint's "open" goes through the usual open (a file chooser where there is no picker)
    const opened = await page.evaluate(() => {
      const w = window as unknown as { showOpenFilePicker?: unknown };
      let asked = false;
      if (w.showOpenFilePicker) w.showOpenFilePicker = async () => { asked = true; throw new DOMException('cancel', 'AbortError'); };
      else (document.querySelector('#fileInput') as HTMLInputElement).click = () => { asked = true; };
      (document.querySelector('#empty [data-start="open"]') as HTMLElement).click();
      return new Promise<boolean>((res) => setTimeout(() => res(asked), 100));
    });
    ok(opened, `${locale}: "open a file" asks for a file`);

    if (fr) {
      // add a first task: the hint goes, the plan is a plan
      await page.click('#empty [data-start="add"]');
      await page.waitForTimeout(150);
      eq(await page.evaluate(() => [ganttApp.project.tasks.length, getComputedStyle(document.querySelector('#empty')!).display]), [1, 'none'], 'fr: "add a first task" adds one and the hint goes');
      await page.keyboard.press('Escape');
      await page.evaluate(() => ganttApp.flushAutosave());
      await page.reload();
      await page.waitForTimeout(250);
      eq(await page.evaluate(() => [ganttApp.startedEmpty, ganttApp.project.tasks.length]), [false, 1], 'fr: after an edit, the autosave comes back (no empty start)');
      // the example from the help: a plan that is not empty asks first
      await page.click('#bHelp');
      await page.waitForTimeout(100);
      const helpBtn = page.locator('#modal button', { hasText: "Charger l'exemple" });
      eq(await helpBtn.count(), 1, 'fr: the help has "load the example"');
      await helpBtn.click();
      await page.waitForTimeout(100);
      const ask = await page.evaluate(() => ({ text: document.querySelector('#modal')?.textContent ?? '', buttons: [...document.querySelectorAll('#modal button')].map((b) => b.textContent!.trim()).filter(Boolean) }));
      ok(/exemple/i.test(ask.text) && ask.buttons.includes('Annuler') && ask.buttons.includes('Remplacer'), 'fr: replacing a plan with the example asks first', ask);
      eq(await axe(page), [], 'fr: axe finds nothing in the confirmation');
      await page.locator('#modal button', { hasText: 'Annuler' }).click();
      await page.waitForTimeout(100);
      eq(await page.evaluate(() => ganttApp.project.tasks.length), 1, 'fr: cancel keeps the plan');
      await page.click('#bHelp');
      await page.waitForTimeout(100);
      await page.locator('#modal button', { hasText: "Charger l'exemple" }).click();
      await page.waitForTimeout(100);
      await page.locator('#modal button', { hasText: 'Remplacer' }).click();
      await page.waitForTimeout(200);
      eq(await page.evaluate(() => [ganttApp.project.tasks.length, ganttApp.project.name, ganttApp.isDirty()]), [22, 'Refonte du portail client', false], 'fr: replace opens the example, nothing unsaved');
    } else {
      // the hint's example: nothing to lose, no question
      await page.click('#empty [data-start="example"]');
      await page.waitForTimeout(200);
      eq(await page.evaluate(() => [getComputedStyle(document.querySelector('#modalBack')!).display, ganttApp.project.tasks.length, ganttApp.project.name]), ['none', 22, 'Customer portal redesign'], 'en: the example from the hint opens at once, in English');
    }
    eq(errors, [], `${locale}: no page error`);
    await ctx.close();
  }
});

test('Progress turned off: shown nowhere, kept in the file', async ({ browser }, info) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  const before = await page.evaluate(() => ({ u: ganttApp.state.undo.length, handles: document.querySelectorAll('#chart .prog-h').length, p: ganttApp.project.tasks.find((t: { id: string }) => t.id === 't21')!.progress }));
  ok(before.handles > 0 && before.p > 0, 'with progress: the bars have progress handles', before);
  await page.click('#projName');
  await page.waitForTimeout(100);
  const box = page.locator('[data-s="progress"]');
  eq(await box.isChecked(), true, 'the project properties: "follow progress" is on by default');
  await box.uncheck();
  await page.waitForTimeout(150);
  const off = await page.evaluate(() => ({
    setting: ganttApp.project.settings.progress,
    dirty: ganttApp.isDirty(),
    undo: ganttApp.state.undo.length,
    handles: document.querySelectorAll('#chart .prog-h, #chart .z-prog').length,
    a11y: [...document.querySelectorAll('#gridRows .row')].some((r) => /Avancement \d/.test(r.getAttribute('aria-label') ?? r.textContent ?? '')),
  }));
  eq([off.setting, off.dirty, off.undo, off.handles, off.a11y], [false, true, before.u + 1, 0, false], 'off: a document change (dirty, one undo step); no progress handle; rows do not mention it');
  await page.keyboard.press('Escape');
  // the details panel and the tooltip
  await page.click('#gridRows .row[data-id="t21"] .c-name');
  await page.click('#bDetails');
  await page.waitForTimeout(150);
  eq(await page.locator('#panel [data-f="progress"]').count(), 0, 'off: the task panel has no progress field');
  await page.keyboard.press('Escape');
  await page.locator('#chart .bar[data-id="t21"] .z-move').hover();
  await page.waitForTimeout(500);
  const tip = await page.evaluate(() => document.querySelector('#tip')?.textContent ?? '');
  ok(tip.includes('Requirements') || tip.length > 0, 'the tooltip shows', tip);
  ok(!/Avancement/.test(tip), 'off: the tooltip has no progress', tip);
  // the help's first row does not name the progress triangle
  await page.click('#bHelp');
  await page.waitForTimeout(100);
  ok(!/triangle/i.test(await page.locator('#modal').textContent() ?? ''), 'off: the help does not mention the progress triangle');
  await page.keyboard.press('Escape');
  // exports
  const out = (f: string) => info.outputPath(f);
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=csv]')]);
  await csvDl.saveAs(out('off.csv'));
  const head = readFileSync(out('off.csv'), 'utf8').split('\r\n')[0];
  ok(!/Avancement/.test(head) && /Responsable/.test(head), 'off: the CSV has no progress column, and keeps the others', head);
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [xDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=xlsx]')]);
  await xDl.saveAs(out('off.xlsx'));
  const all = [...unzip(readFileSync(out('off.xlsx'))).entries()].filter(([n]) => n.startsWith('xl/')).map(([, v]) => v.text).join('\n');
  ok(!/Avancement|En retard|dataBar/.test(all), 'off: the workbook has no progress (columns, figures, data bars)', all.match(/.{40}(Avancement|En retard|dataBar).{40}/)?.[0]);
  // the file keeps the values
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = JSON.parse((await page.evaluate(() => window.__writes.at(-1))) as string);
  eq([saved.settings.progress, saved.tasks.find((t: { id: string }) => t.id === 't21').progress], [false, before.p], 'the file: progress off, the values kept');
  // undo turns it back on
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => [ganttApp.project.settings.progress, document.querySelectorAll('#chart .prog-h').length > 0]), [true, true], 'undo turns progress back on');
  await ctx.close();
});

test('Column chooser: hide, reorder, reset; saved with the plan, not an edit', async ({ browser }, info) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  const u0 = await page.evaluate(() => ganttApp.state.undo.length);
  eq(await columns(page), { head: ['wbs', 'name', 'owner', 'start', 'end', 'dur'], row: ['wbs', 'name', 'owner', 'start', 'end', 'dur'] }, 'default columns');
  const button = page.locator('#bColumns');
  eq([await button.getAttribute('aria-haspopup'), !!(await button.getAttribute('aria-label'))], ['dialog', true], 'the Columns button is labelled and says it opens a dialog');
  await button.click();
  await page.waitForTimeout(100);
  const pop = await page.evaluate(() => {
    const p = document.querySelector('#colPop')!;
    return { role: p.getAttribute('role'), label: p.getAttribute('aria-label'), rows: [...p.querySelectorAll('.cc-row')].map((r) => (r as HTMLElement).dataset.k), nameDisabled: (p.querySelector('input[data-k="name"]') as HTMLInputElement).disabled, focus: (document.activeElement as HTMLElement).dataset.k, expanded: document.querySelector('#bColumns')!.getAttribute('aria-expanded') };
  });
  eq(pop, { role: 'dialog', label: 'Choisir et ordonner les colonnes', rows: ['wbs', 'name', 'owner', 'start', 'end', 'dur'], nameDisabled: true, focus: 'wbs', expanded: 'true' }, 'the chooser: a labelled dialog, one row per column, the name always shown, focus on the first control');
  eq(await axe(page), [], 'axe finds nothing with the chooser open');
  // hide the owner, by keyboard (Space on its checkbox)
  await page.focus('#colPop input[data-k="owner"]');
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  eq(await columns(page), { head: ['wbs', 'name', 'start', 'end', 'dur'], row: ['wbs', 'name', 'start', 'end', 'dur'] }, 'hiding the owner: header and rows lose it');
  // move the duration up twice with Alt+Up, then the end down with its button
  await page.focus('#colPop input[data-k="dur"]');
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.k), 'dur', 'Alt+Up keeps the focus on the moved row');
  // the hidden owner counts as a place: wbs, name, owner, dur, start, end
  eq(await columns(page), { head: ['wbs', 'name', 'dur', 'start', 'end'], row: ['wbs', 'name', 'dur', 'start', 'end'] }, 'Alt+Up moves a column: header and rows follow');
  // drag the number row to the end
  const from = await page.locator('#colPop .cc-row[data-k="wbs"] .cc-grip').boundingBox();
  const to = await page.locator('#colPop .cc-row[data-k="end"]').boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from!.x + from!.width / 2, from!.y + ((to!.y + to!.height * 0.8 - from!.y) * i) / 8);
  await page.mouse.up();
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => ({ order: ganttApp.state.colOrder.join(), dirty: ganttApp.isDirty(), undo: ganttApp.state.undo.length, view: JSON.parse(ganttApp.serialize()).view.columns }));
  eq([after.order, after.dirty, after.undo], ['name,owner,dur,start,end,wbs', false, u0], 'dragging a row moves the column; not dirty, no undo step');
  eq(after.view, [{ key: 'name' }, { key: 'owner', hidden: true }, { key: 'dur' }, { key: 'start' }, { key: 'end' }, { key: 'wbs' }], 'the file carries the columns (view.columns)');
  eq(await columns(page), { head: ['name', 'dur', 'start', 'end', 'wbs'], row: ['name', 'dur', 'start', 'end', 'wbs'] }, 'header and rows in the new order');
  // Escape closes and gives the focus back
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => [!!document.querySelector('#colPop'), document.activeElement?.id, document.querySelector('#bColumns')!.getAttribute('aria-expanded')]), [false, 'bColumns', 'false'], 'Escape closes the chooser and the focus goes back to its button');
  // the exports: CSV keeps every column
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=csv]')]);
  await csvDl.saveAs(info.outputPath('cols.csv'));
  ok(/^﻿N°;Nom;.*Responsable/.test(readFileSync(info.outputPath('cols.csv'), 'utf8').split('\r\n')[0]), 'CSV keeps every data column, in the data order');
  // the autosave and the file
  await page.evaluate(() => ganttApp.flushAutosave());
  const auto = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('gantt.autosave.v4')!).doc).view.columns);
  eq(auto, after.view, 'the autosave carries the columns');
  await page.reload();
  await page.waitForTimeout(250);
  eq(await page.evaluate(() => [ganttApp.state.colOrder.join(), [...ganttApp.state.hiddenCols].join()]), ['name,owner,dur,start,end,wbs', 'owner'], 'a reload brings the columns back');
  // the header's context menu opens the chooser; Reset restores the default
  await page.locator('#colHead .hc-start').click({ button: 'right' });
  await page.waitForTimeout(100);
  ok(await page.locator('#colPop').isVisible(), 'a right click on the header opens the chooser');
  await page.click('#colPop [data-reset]');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => [ganttApp.state.colOrder.join(), ganttApp.state.hiddenCols.size, JSON.parse(ganttApp.serialize()).view.columns]), ['wbs,name,owner,start,end,dur', 0, []], 'Reset: default order, nothing hidden, nothing written');
  eq((await page.locator('#colPop input[data-k="owner"]').isChecked()), true, 'Reset refreshes the chooser');
  await page.keyboard.press('Escape');
  await ctx.close();
});

test('Viewer: the plan\'s columns, data-columns over them, and a plan without progress', async ({ browser }) => {
  const { eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, locale: 'en-US', timezoneId: 'Europe/Paris' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${ORIGIN}/tests/embed/blank.html`);
  const plan = (columns: unknown, progress = true) =>
    JSON.stringify({ format: 'gantt-planner', version: 3, name: 'Columns', start: '2026-01-05', settings: { progress }, tasks: [{ id: 'a', name: 'Design', owner: 'Ann', start: '2026-01-05', end: '2026-01-09', progress: 40 }], view: { columns } });
  const cols = [{ key: 'name' }, { key: 'owner', hidden: true }, { key: 'end', width: 120 }, { key: 'start' }];
  await page.evaluate(async ([a, b, c]) => {
    document.getElementById('main')!.innerHTML = `<div class="gantt-view" id="a"><script type="application/json">${a}</script></div><div class="gantt-view" id="b" data-columns="owner, start"><script type="application/json">${b}</script></div><div class="gantt-view" id="c"><script type="application/json">${c}</script></div>`;
    await Promise.all(GanttViewer.mountAll().map((h) => h.ready));
  }, [plan(cols), plan(cols), plan([], false)] as const);
  const shown = (id: string) =>
    page.evaluate((i) => {
      const root = document.getElementById(i)!.shadowRoot!;
      const els = [...root.querySelector('#colHead')!.children].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0);
      return els.sort((x, y) => x.getBoundingClientRect().left - y.getBoundingClientRect().left).map((e) => [[...e.classList].find((k) => k.startsWith('hc-'))!.slice(3), Math.round(e.getBoundingClientRect().width)]);
    }, id);
  const a = await shown('a');
  eq(a.map(([k]) => k), ['name', 'end', 'start', 'wbs', 'dur'], 'the viewer shows the plan\'s order and leaves out what it hides');
  eq(a.find(([k]) => k === 'end')![1], 120, 'and its widths');
  eq((await shown('b')).map(([k]) => k), ['name', 'owner', 'start'], 'data-columns chooses which show, in the plan\'s order, even a hidden one');
  await page.locator('#c').evaluate((el) => (el.shadowRoot!.querySelector('#gridBody .row') as HTMLElement).click());
  await page.locator('#c').evaluate((el) => (el.shadowRoot!.querySelector('#bDetails') as HTMLElement).click());
  await page.waitForTimeout(150);
  const c = await page.locator('#c').evaluate((el) => ({ panel: el.shadowRoot!.querySelector('#panel')?.textContent ?? '', fill: el.shadowRoot!.querySelectorAll('#chart .bar path').length }));
  eq([/Progress|40 %/.test(c.panel), c.fill], [false, 0], 'a plan without progress: no progress in the details, no progress fill');
  eq(errors, [], 'no page error');
  await ctx.close();
});
