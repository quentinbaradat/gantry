// Not a legacy section (milestone 2): compatibility of the current build with what the
// original app (format 1), release 1.0 (format 2) and release 1.1 (format 3) left behind,
// files and autosave. The fixtures are real files saved
// by the original app (tests/fixtures/README.md). The reporter counts these checks apart
// from the legacy sections.
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fresh, checks, GANTT_URL } from './helpers';

const FIX = join(import.meta.dirname, '..', 'fixtures');
const fixture = (...p: string[]) => readFileSync(join(FIX, ...p), 'utf8');
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;
const VERSION = (JSON.parse(fixture('..', '..', 'package.json')) as { version: string }).version;
/** The expected format 4 file as the editor saves it: with its generator after `minor`. */
const savedBy = (file: string) =>
  file.replace('\n  "minor": 0,\n', `\n  "minor": 0,\n  "generator": {"name": "Gantry", "version": "${VERSION}"},\n`);
const rowIds = (sel: string) => `[...document.querySelectorAll('${sel} .row')].map((r) => r.dataset.id)`;

test.skip(!!process.env.GANTT_URL, 'format 2 compatibility checks apply to the current build only');

test('Format 1 compatibility', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 1 file saved by the original app opens, and re-saves as format 4
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.setInputFiles('#fileInput', join(FIX, 'format', 'v1', 'sample.gantt.json'));
  await page.waitForTimeout(200);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), 22, 'format 1 file opens');
  eq(await page.evaluate(rowIds('#pinRows')), ['t21', 't312'], 'format 1 pins are restored');
  ok(await page.evaluate(() => !document.querySelector('#gridRows .row[data-id="t31"]') && !!document.querySelector('#gridRows .row[data-id="g3"]')), 'format 1 folding is restored');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'not dirty after opening a format 1 file');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = (await page.evaluate(() => window.__writes.at(-1))) as string;
  eq(JSON.parse(saved).version, 4, 'format 1 file re-saves as format 4');
  eq(saved, savedBy(fixture('format', 'v3-to-v4', 'sample.gantt.json')), 'format 4 output is the expected file, byte for byte (with the editor as generator)');
  await ctx.close();

  // 2. An autosave left by the original app (key gantt.autosave.v1, unsaved changes) is restored
  // the real entry, with a scroll position that differs from the default one (so that restoring it shows)
  const entry = JSON.parse(fixture('autosave-v1.json'));
  entry.ui.sl = 333;
  const v1Autosave = JSON.stringify(entry);
  const ui = entry.ui;
  const ctx2 = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  await ctx2.addInitScript((v) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('gantt.autosave.v1', v); } }, v1Autosave);
  const p2 = await ctx2.newPage();
  await p2.goto(GANTT_URL);
  await p2.waitForTimeout(300);
  eq(await p2.evaluate(() => ganttApp.project.name), 'Modifié sans enregistrer', 'format 1 autosave is restored');
  ok(await p2.evaluate(() => ganttApp.isDirty()), 'restored format 1 autosave keeps its unsaved changes');
  eq(await p2.evaluate(() => ganttApp.state.fileName), 'Refonte du portail client.gantt.json', 'restored format 1 autosave keeps its file name');
  eq(await p2.evaluate(() => [ganttApp.view.start, ganttApp.view.end, document.querySelector('#scroller')!.scrollLeft]), [ui.vs, ui.ve, ui.sl], 'restored format 1 autosave keeps the view');
  eq(await p2.evaluate(rowIds('#pinRows')), ['t312'], 'restored format 1 autosave keeps the pins');
  await p2.evaluate(() => ganttApp.flushAutosave());
  const keys = await p2.evaluate(() => ({ v1: localStorage.getItem('gantt.autosave.v1'), v4: localStorage.getItem('gantt.autosave.v4') }));
  eq(keys.v1, v1Autosave, 'the format 1 autosave is left for the original app');
  eq(keys.v4 && JSON.parse(JSON.parse(keys.v4).doc).version, 4, 'the new autosave is format 4, under its own key');
  await p2.reload();
  await p2.waitForTimeout(300);
  ok(await p2.evaluate(() => ganttApp.project.name === 'Modifié sans enregistrer' && ganttApp.isDirty()), 'format 4 autosave restores after a reload');
  await ctx2.close();
});

test('Format 2 compatibility (release 1.0)', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 2 file saved by release 1.0 opens, and re-saves as format 4
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.setInputFiles('#fileInput', join(FIX, 'format', 'v1-to-v2', 'working-days.gantt.json'));
  await page.waitForTimeout(200);
  eq(await page.evaluate(() => [ganttApp.project.name, ganttApp.project.tasks.length, ganttApp.project.settings.progress]), ['Jours ouvrés « test »', 22, true], 'format 2 file opens, progress followed');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'not dirty after opening a format 2 file');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = (await page.evaluate(() => window.__writes.at(-1))) as string;
  eq(saved, savedBy(fixture('format', 'v3-to-v4', 'working-days.gantt.json')), 'format 4 output is the expected file, byte for byte');
  await ctx.close();

  // 2. A release 1.0 autosave (key gantt.autosave.v2) is restored; it is left as it was, for release 1.0
  const v2doc = fixture('format', 'v1-to-v2', 'sample.gantt.json');
  const v2Autosave = JSON.stringify({ doc: v2doc, dirty: true, fileName: 'portail.gantt.json', ui: {} });
  const ctx2 = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  await ctx2.addInitScript((v) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('gantt.autosave.v2', v); } }, v2Autosave);
  const p2 = await ctx2.newPage();
  await p2.goto(GANTT_URL);
  await p2.waitForTimeout(300);
  eq(await p2.evaluate(() => [ganttApp.startedEmpty, ganttApp.project.tasks.length, ganttApp.state.fileName, ganttApp.isDirty()]), [false, 22, 'portail.gantt.json', true], 'format 2 autosave is restored, with its file name and unsaved state');
  await p2.evaluate(() => ganttApp.flushAutosave());
  const keys = await p2.evaluate(() => ({ v2: localStorage.getItem('gantt.autosave.v2'), v4: localStorage.getItem('gantt.autosave.v4') }));
  eq(keys.v2, v2Autosave, 'the release 1.0 autosave is left as it was');
  eq(keys.v4 && JSON.parse(JSON.parse(keys.v4).doc).version, 4, 'the new autosave is format 4, under its own key');
  await ctx2.close();
});

test('Format 3 compatibility (release 1.1)', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 3 file saved by release 1.1 (custom fields, iterations, columns, filters) re-saves as format 4
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.setInputFiles('#fileInput', join(FIX, 'format', 'v3', 'agile.gantt.json'));
  await page.waitForTimeout(200);
  eq(await page.evaluate(() => [ganttApp.project.name, ganttApp.project.fields.length, ganttApp.project.iterations.length]), ['Agile', 3, 3], 'format 3 file opens');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'not dirty after opening a format 3 file');
  eq(await page.evaluate(() => document.querySelector('#notice')!.textContent), '', 'no newer-revision notice');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = (await page.evaluate(() => window.__writes.at(-1))) as string;
  // the editor writes its own view state (every column once its layout differs from the default, the filters it can apply): compared apart
  const noView = (f: string) => f.replace(/\n {2}"view": \{[\s\S]*?\n {2}\}/, '');
  eq(noView(saved), noView(savedBy(fixture('format', 'v3-to-v4', 'agile.gantt.json'))), 'format 4 output is the expected file, byte for byte, but for the view');
  eq(JSON.parse(saved).view.filters, { 'field:team': ['Web'] }, 'the view: the filters the editor applies');
  await ctx.close();

  // 2. A release 1.1 autosave (key gantt.autosave.v3) is restored, and left as it was for release 1.1
  const v3Autosave = JSON.stringify({ doc: fixture('format', 'v3', 'agile.gantt.json'), dirty: true, fileName: 'agile.gantt.json', ui: {} });
  const ctx2 = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  // an older autosave too: the newest key wins
  await ctx2.addInitScript((v) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('gantt.autosave.v3', v); localStorage.setItem('gantt.autosave.v2', '{"doc":{"format":"gantt-planner","version":2,"name":"Old","tasks":[]}}'); } }, v3Autosave);
  const p2 = await ctx2.newPage();
  await p2.goto(GANTT_URL);
  await p2.waitForTimeout(300);
  eq(await p2.evaluate(() => [ganttApp.startedEmpty, ganttApp.project.name, ganttApp.state.fileName, ganttApp.isDirty()]), [false, 'Agile', 'agile.gantt.json', true], 'format 3 autosave is restored (before the older one), with its file name and unsaved state');
  await p2.evaluate(() => ganttApp.flushAutosave());
  const keys = await p2.evaluate(() => ({ v3: localStorage.getItem('gantt.autosave.v3'), v4: localStorage.getItem('gantt.autosave.v4') }));
  eq(keys.v3, v3Autosave, 'the release 1.1 autosave is left as it was');
  eq(keys.v4 && JSON.parse(JSON.parse(keys.v4).doc).version, 4, 'the new autosave is format 4, under its own key');
  await ctx2.close();
});
