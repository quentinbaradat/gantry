// Not a legacy section (milestone 2): compatibility of the current build with what the
// original app (format 1) left behind, files and autosave. The fixtures are real files saved
// by the original app (tests/fixtures/README.md). The reporter counts these checks apart
// from the legacy sections.
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fresh, checks, GANTT_URL } from './helpers';

const FIX = join(import.meta.dirname, '..', 'fixtures');
const fixture = (...p: string[]) => readFileSync(join(FIX, ...p), 'utf8');
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;
const rowIds = (sel: string) => `[...document.querySelectorAll('${sel} .row')].map((r) => r.dataset.id)`;

test.skip(!!process.env.GANTT_URL, 'format 2 compatibility checks apply to the current build only');

test('Format 1 compatibility', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 1 file saved by the original app opens, and re-saves as format 3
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
  eq(JSON.parse(saved).version, 3, 'format 1 file re-saves as format 3');
  eq(saved, fixture('format', 'v2-to-v3', 'sample.gantt.json'), 'format 3 output is the expected file, byte for byte');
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
  const keys = await p2.evaluate(() => ({ v1: localStorage.getItem('gantt.autosave.v1'), v3: localStorage.getItem('gantt.autosave.v3') }));
  eq(keys.v1, v1Autosave, 'the format 1 autosave is left for the original app');
  eq(keys.v3 && JSON.parse(JSON.parse(keys.v3).doc).version, 3, 'the new autosave is format 3, under its own key');
  await p2.reload();
  await p2.waitForTimeout(300);
  ok(await p2.evaluate(() => ganttApp.project.name === 'Modifié sans enregistrer' && ganttApp.isDirty()), 'format 3 autosave restores after a reload');
  await ctx2.close();
});

test('Format 2 compatibility (release 1.0)', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 2 file saved by release 1.0 opens, and re-saves as format 3
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.setInputFiles('#fileInput', join(FIX, 'format', 'v1-to-v2', 'working-days.gantt.json'));
  await page.waitForTimeout(200);
  eq(await page.evaluate(() => [ganttApp.project.name, ganttApp.project.tasks.length, ganttApp.project.settings.progress]), ['Jours ouvrés « test »', 22, true], 'format 2 file opens, progress followed');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'not dirty after opening a format 2 file');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const saved = (await page.evaluate(() => window.__writes.at(-1))) as string;
  eq(saved, fixture('format', 'v2-to-v3', 'working-days.gantt.json'), 'format 3 output is the expected file, byte for byte');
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
  const keys = await p2.evaluate(() => ({ v2: localStorage.getItem('gantt.autosave.v2'), v3: localStorage.getItem('gantt.autosave.v3') }));
  eq(keys.v2, v2Autosave, 'the release 1.0 autosave is left as it was');
  eq(keys.v3 && JSON.parse(JSON.parse(keys.v3).doc).version, 3, 'the new autosave is format 3, under its own key');
  await ctx2.close();
});
