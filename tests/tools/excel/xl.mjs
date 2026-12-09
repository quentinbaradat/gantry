// Exports the workbook through the real menu, in Chrome, and saves it to workbooks/<name>.xlsx.
// Page: GANTT_URL, or dist/gantt.html (run `npm run build` first).
// usage: node xl.mjs [sample|big|long|empty]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
mkdirSync(here + 'workbooks', { recursive: true });
const kind = process.argv[2] || 'sample';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, timezoneId: 'Europe/Paris', locale: 'fr-FR', acceptDownloads: true });
const page = await ctx.newPage(); const errs = [];
page.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
page.on('pageerror', e => errs.push('pageerror: ' + e.message));
await page.goto(process.env.GANTT_URL || pathToFileURL(here + '../../../dist/gantt.html').href); await page.waitForTimeout(300);
await page.evaluate(k => {
  const p = ganttApp.project, b = monday(todayN());
  if (k === 'empty') { p.tasks.length = 0; p.deps.length = 0; p.markers.length = 0; }
  if (k === 'sample') {            // make some tasks late / done so every state shows
    const ls = p.tasks.filter(t => t.kind === 'task' && t.start != null && t.end < todayN());
    ls.forEach((t, i) => { t.progress = i % 3 === 0 ? 60 : 100; });
    p.description = 'Déploiement du nouvel outil logistique.\nPilotage hebdomadaire & comité mensuel <test> "guillemets".';
  }
  if (k === 'long' || k === 'big') {
    p.tasks.length = 0; p.deps.length = 0;
    const G = k === 'big' ? 30 : 8, N = k === 'big' ? 19 : 6, step = k === 'big' ? 3 : 45, len = k === 'big' ? 6 : 60;
    for (let g = 0; g < G; g++) { const gid = 'g' + g; p.tasks.push(mkTask({ id: gid, name: 'Phase ' + g, kind: 'group', color: PALETTE[g % 10] })); for (let i = 0; i < N; i++) { const s = b - 60 + g * (k === 'big' ? 7 : 200) + i * step; p.tasks.push(mkTask({ id: gid + 't' + i, name: 'Tâche ' + g + '.' + i, parent: gid, owner: 'P' + (i % 5), start: s, end: s + len, progress: i * 5 })); if (i) p.deps.push({ id: 'd' + gid + i, from: gid + 't' + (i - 1), to: gid + 't' + i }); } }
  }
  ganttApp.reindex();
}, kind);
await page.click('#bExport'); await page.waitForTimeout(60);
await page.screenshot({ path: here + 'workbooks/xl_menu.png' });
const t0 = Date.now();
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=xlsx]')]);
await dl.saveAs(here + `workbooks/${kind}.xlsx`);
console.log(kind, dl.suggestedFilename(), Date.now() - t0 + ' ms', 'errors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
