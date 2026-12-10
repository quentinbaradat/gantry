// Legacy section "Export & print" (PNG, CSV, XLSX, print CSS, PDF).
import { test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fresh, checks, unzip, isChromium, SKIP_REASON, downloadNames } from './helpers';

test('Export & print', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { ganttApp.exportPNG(); })]);
  const p = out('export.png'); await dl.saveAs(p);
  const buf = readFileSync(p); ok(buf.subarray(1, 4).toString() === 'PNG' && buf.length > 20000, 'PNG exported from file:// (canvas not tainted)', buf.length);
  await page.click('#bExport'); await page.waitForTimeout(40);
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=csv]')]);
  const cp = out('export.csv'); await csvDl.saveAs(cp);
  const csv = readFileSync(cp, 'utf8'); ok(csv.startsWith('﻿N°;Nom;') && csv.split('\r\n').length === 23, 'CSV exported', csv.slice(0, 60));
  ok(/\d\d\/\d\d\/\d{4}/.test(csv), 'CSV dates DD/MM/YYYY');
  // Excel workbook: read the ZIP back (central directory, CRC, inflate) and check the parts
  const xlsx = async (pg: Page, file: string) => { await pg.click('#bExport'); await pg.waitForTimeout(40); const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.menu [data-a=xlsx]')]); const f = out(file); await d.saveAs(f); return { name: d.suggestedFilename(), z: unzip(readFileSync(f)) }; };
  let dlCount = 0; page.on('download', () => dlCount++);
  const x = await xlsx(page, 't_export.xlsx');
  await page.waitForTimeout(400);
  eq(dlCount, 1, 'XLSX: one click gives exactly one download');
  await page.click('#bExport'); await page.waitForTimeout(40);
  eq(await page.evaluate(() => [...document.querySelectorAll('.menu [data-a]')].map((b) => (b as HTMLElement).dataset.a)), ['png', 'xlsx', 'csv', 'mspdi', 'print'], 'export menu lists each entry once');
  await page.keyboard.press('Escape'); await page.mouse.click(900, 500); await page.waitForTimeout(40);
  ok(downloadNames('Refonte du portail client.xlsx').includes(x.name), 'XLSX exported from the menu', x.name);
  eq([...x.z.keys()].filter((n) => n.includes('sheet')).length, 5, 'XLSX has 5 sheets');
  const wbx = x.z.get('xl/workbook.xml')!.text;
  eq([...wbx.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), ['Synthèse', 'Planning', 'Tâches', 'Jalons et repères', 'Dépendances'], 'XLSX sheet names');
  const s2 = x.z.get('xl/worksheets/sheet2.xml')!.text, s3 = x.z.get('xl/worksheets/sheet3.xml')!.text;
  const first = await page.evaluate(() => { const t = ganttApp.project.tasks.find((t: any) => t.kind === 'task'); return { serial: t.start + 25569, n: ganttApp.project.tasks.length, deps: ganttApp.project.deps.length }; });
  ok(s2.includes('<pane xSplit="7" ySplit="6"') && s2.includes('state="frozen"'), 'XLSX planning: frozen header and task columns');
  ok(s2.includes(`<v>${first.serial}</v>`), 'XLSX dates are real Excel dates (serial numbers)');
  eq((s2.match(/>◆</g) || []).length, 2, 'XLSX planning draws the 2 milestones');
  eq((s2.match(/<row /g) || []).length, 6 + first.n, 'XLSX planning: one row per task under 6 header rows');
  ok(/outlineLevel="2"/.test(s2) && s2.includes('summaryBelow="0"'), 'XLSX planning rows are grouped by hierarchy');
  ok(s3.includes('<autoFilter ref="A4:K26"/>') && s3.includes('dataBar'), 'XLSX task list has filters and progress bars');
  eq((x.z.get('xl/worksheets/sheet5.xml')!.text.match(/>→</g) || []).length, first.deps, 'XLSX lists every dependency');
  ok([...x.z.values()].every((f) => f.text.startsWith('<?xml') && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(f.text)), 'XLSX parts are XML without control characters');
  {
    // hostile content, no compression support, multi-year plan, empty plan
    const c2 = await fresh(browser, { init: 'delete window.CompressionStream;' });
    await c2.page.evaluate(() => { const p = ganttApp.project; p.name = 'A&B <x> "q"'; p.tasks[1].name = '=1+1 <b>&amp; \u0001\u0007 ]]> 😀'; p.tasks[1].notes = 'ligne 1\nligne 2'; ganttApp.reindex(); });
    const h = await xlsx(c2.page, 't_export_hostile.xlsx');
    ok([...h.z.values()].every((f) => f.method === 0), 'XLSX without CompressionStream: stored, still a valid archive');
    const hs = h.z.get('xl/worksheets/sheet3.xml')!.text;
    ok(hs.includes('=1+1 &lt;b&gt;&amp;amp;  ]]&gt; 😀') && !/<f>/.test(hs), 'XLSX escapes text and never writes formulas');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.at(-1).start += 900; p.tasks.at(-1).end += 900; ganttApp.reindex(); });
    const w = await xlsx(c2.page, 't_export_weeks.xlsx');
    ok(/>S\d+</.test(w.z.get('xl/worksheets/sheet2.xml')!.text) && w.z.get('xl/worksheets/sheet2.xml')!.text.includes('Planning par semaine'), 'XLSX long plan switches to one column per week');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.at(-1).start += 3000; p.tasks.at(-1).end += 3000; ganttApp.reindex(); });
    const mo = await xlsx(c2.page, 't_export_months.xlsx');
    ok(mo.z.get('xl/worksheets/sheet2.xml')!.text.includes('Planning par mois'), 'XLSX very long plan switches to one column per month');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.length = 0; p.deps.length = 0; p.markers.length = 0; ganttApp.reindex(); });
    const em = await xlsx(c2.page, 't_export_empty.xlsx');
    ok(em.z.get('xl/worksheets/sheet2.xml')!.text.includes('Aucune tâche.'), 'XLSX empty project still exports');
    await c2.ctx.close();
  }
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint'))); await page.waitForTimeout(80);
  await page.screenshot({ path: out('p_print_css.png') });
  await test.step('PDF (Chromium only)', async (step) => {
    step.skip(!isChromium(browser), `2 checks not run. ${SKIP_REASON.pdf}`);
    const pdf = out('print.pdf');
    await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
    const pdfBuf = readFileSync(pdf); const mb = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdfBuf.toString('latin1'));
    ok(mb && +mb[1] > +mb[2], 'PDF is landscape', mb && [mb[1], mb[2]]);
    eq((pdfBuf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, 1, 'sample project prints on one page');
  });
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#app')!).display === 'none'), 'print hides the app chrome');
  await ctx.close();
});
