// Produces the v1 fixtures with the original app (reference/gantt-0.html), so that
// they are real files and a real autosave, not hand-written ones:
//   tests/fixtures/format/v1/sample.gantt.json        sample project, a group collapsed, two rows pinned
//   tests/fixtures/format/v1/working-days.gantt.json  other settings, undated task, notes, range marker
//   tests/fixtures/autosave-v1.json                   the localStorage autosave entry, with unsaved changes
// Files are saved through Ctrl+S with the File System Access API stubbed to capture the write.
// Usage: node scripts/make-v1-fixtures.mjs   (needs the Playwright Chromium or Chrome)

// The page.evaluate callbacks run in the original page, which has these globals.
/* global window, ganttApp, flushAutosave */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'tests', 'fixtures');
const STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({
  locale: 'fr-FR',
  timezoneId: 'Europe/Paris',
  viewport: { width: 1500, height: 860 },
});
const page = await ctx.newPage();
await page.addInitScript(STUB);
await page.goto(pathToFileURL(join(ROOT, 'reference', 'gantt-0.html')).href);
await page.waitForTimeout(300);
const save = async (file) => {
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(200);
  const json = await page.evaluate(() => window.__writes.at(-1));
  writeFileSync(join(OUT, file), json);
};

// 1. the sample project, as saved after collapsing a group and pinning two rows
await page.evaluate(() => {
  const p = ganttApp.project,
    t = (id) => p.tasks.find((x) => x.id === id);
  t('g3').collapsed = true;
  t('t21').pinned = true;
  t('t312').pinned = true;
  ganttApp.reindex();
});
await save('format/v1/sample.gantt.json');

// 2. other settings and the less common fields
await page.evaluate(() => {
  const p = ganttApp.project,
    t = (id) => p.tasks.find((x) => x.id === id);
  p.name = 'Jours ouvrés « test »';
  p.description = 'Ligne 1\nLigne 2';
  p.settings.workingDays = true;
  p.settings.autoPush = false;
  p.settings.showToday = false;
  t('t13').notes = 'Note avec "guillemets", <balises> & accents : éàü';
  t('t13').color = '#AA3355';
  t('t33').start = null;
  t('t33').end = null;
  t('t33').progress = 0;
  t('g3').collapsed = false;
  t('t21').pinned = false;
  t('g1').collapsed = true;
  ganttApp.reindex();
});
await save('format/v1/working-days.gantt.json');

// 3. the autosave entry, with an unsaved change (dirty)
await page.evaluate(() => {
  ganttApp.project.name = 'Modifié sans enregistrer';
  ganttApp.reindex();
  flushAutosave();
});
const autosave = await page.evaluate(() => localStorage.getItem('gantt.autosave.v1'));
writeFileSync(join(OUT, 'autosave-v1.json'), JSON.stringify(JSON.parse(autosave), null, 2) + '\n');

await browser.close();
console.log('v1 fixtures written to tests/fixtures');
