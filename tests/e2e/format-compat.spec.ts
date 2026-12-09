// Not a legacy section (milestone 2): compatibility of the current build with what the
// original app (format 1) left behind, files and autosave. The fixtures were produced by
// the original app itself (scripts/make-v1-fixtures.mjs). The reporter counts these
// checks apart from the legacy sections.
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fresh, checks, GANTT_URL } from './helpers';

const FIX = join(import.meta.dirname, '..', 'fixtures');
const fixture = (...p: string[]) => readFileSync(join(FIX, ...p), 'utf8');
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;
const rowIds = (sel: string) => `[...document.querySelectorAll('${sel} .row')].map((r) => r.dataset.id)`;

test.skip(!!process.env.GANTT_URL, 'format 2 compatibility checks apply to the current build only');

test('Format 1 compatibility', async ({ browser }) => {
  const { ok, eq } = checks();

  // 1. A format 1 file saved by the original app opens, and re-saves as format 2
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
  eq(JSON.parse(saved).version, 2, 'format 1 file re-saves as format 2');
  eq(saved, fixture('format', 'v1-to-v2', 'sample.gantt.json'), 'format 2 output is the expected file, byte for byte');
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
  const keys = await p2.evaluate(() => ({ v1: localStorage.getItem('gantt.autosave.v1'), v2: localStorage.getItem('gantt.autosave.v2') }));
  eq(keys.v1, v1Autosave, 'the format 1 autosave is left for the original app');
  eq(keys.v2 && JSON.parse(JSON.parse(keys.v2).doc).version, 2, 'the new autosave is format 2, under its own key');
  await p2.reload();
  await p2.waitForTimeout(300);
  ok(await p2.evaluate(() => ganttApp.project.name === 'Modifié sans enregistrer' && ganttApp.isDirty()), 'format 2 autosave restores after a reload');
  await ctx2.close();

  // 3. Documented limit: the original app refuses format 2 files
  const ctx3 = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', locale: 'fr-FR' });
  const p3 = await ctx3.newPage();
  await p3.goto(pathToFileURL(join(import.meta.dirname, '..', '..', 'reference', 'gantt-0.html')).href);
  await p3.waitForTimeout(200);
  await p3.setInputFiles('#fileInput', join(FIX, 'format', 'v1-to-v2', 'sample.gantt.json'));
  await p3.waitForTimeout(200);
  const msg = await p3.evaluate(() => document.querySelector('#modalBody')!.textContent);
  ok(/version 2 du format, plus récente/.test(msg ?? ''), 'the original app refuses a format 2 file with a clear message', msg);
  await ctx3.close();
});
