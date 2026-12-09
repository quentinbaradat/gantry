// Legacy section "Column resizing".
import { test } from '@playwright/test';
import { fresh, undoLen, drag, checks } from './helpers';

test('Column resizing', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser);
  const u0 = await undoLen(page);
  const handle = (k: string) => page.evaluate((q) => { const r = document.querySelector(`.col-rs[data-col="${q}"]`)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, k);
  const widths = () => page.evaluate(() => { const row = [...document.querySelectorAll('#gridRows .row')].find((r) => (r as HTMLElement).dataset.id === 't21')!; return { hdr: [...document.querySelector('#corner .cols')!.children].map((c) => Math.round(c.getBoundingClientRect().width)), row: [...row.children].map((c) => Math.round(c.getBoundingClientRect().width)), gw: ganttApp.state.gw as number, chartLeft: Math.round(document.querySelector('#chart')!.getBoundingClientRect().left + document.querySelector('#scroller')!.scrollLeft) }; });
  const a = await widths();
  eq(a.hdr, a.row, 'header and rows share the same column widths');
  let h = await handle('name');
  ok(h.w >= 10, 'column handle is at least 10px wide', h.w);
  await page.mouse.move(h.x, h.y); await page.waitForTimeout(40);
  eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, [h.x, h.y]), 'col-resize', 'column border shows a resize cursor');
  await drag(page, h, { x: h.x + 120, y: h.y });
  const b = await widths();
  eq([b.hdr[1] - a.hdr[1], b.row[1] - a.row[1]], [120, 120], 'dragging widens the Tâche column');
  eq([b.hdr[2], b.hdr[3], b.hdr[4], b.hdr[5]], [a.hdr[2], a.hdr[3], a.hdr[4], a.hdr[5]], 'other columns keep their width');
  eq([b.gw - a.gw, b.chartLeft - a.chartLeft], [120, 120], 'grid grows and chart moves with it');
  h = await handle('owner');
  await drag(page, h, { x: h.x - 30, y: h.y });
  const c = await widths();
  eq([c.hdr[2] - b.hdr[2], c.hdr[1], c.gw - b.gw], [-30, b.hdr[1], -30], 'another column resizes independently');
  h = await handle('name');
  await drag(page, h, { x: h.x + 60, y: h.y }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(40);
  eq(await widths(), c, 'Escape cancels a column resize');
  h = await handle('name');
  await drag(page, h, { x: 100, y: h.y });
  ok((await widths()).hdr[1] >= 80, 'column has a minimum width', (await widths()).hdr[1]);
  eq([await undoLen(page), await page.evaluate(() => ganttApp.isDirty())], [u0, false], 'column width is not an undo step nor an unsaved change');
  // Auto-fit shows long names in full, at any depth
  await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't122'); t.name = 'Atelier logistique avec les équipes des entrepôts régionaux et les transporteurs partenaires'; ganttApp.reindex(); });
  const cut = () => page.evaluate(() => { const l = [...document.querySelectorAll('#gridRows .row')].find((r) => (r as HTMLElement).dataset.id === 't122')!.querySelector('.lbl')!; return l.scrollWidth > l.clientWidth; });
  ok(await cut(), 'long name is truncated before fitting');
  h = await handle('name'); await page.mouse.dblclick(h.x, h.y); await page.waitForTimeout(80);
  ok(!(await cut()), 'double-click on the border shows the name in full');
  await page.screenshot({ path: out('t_col_fit.png') });
  const aligned = await page.evaluate(() => { const row = [...document.querySelectorAll('#gridRows .row')].find((r) => (r as HTMLElement).dataset.id === 't21')!; return [...row.children].map((c) => Math.round(c.getBoundingClientRect().left)).join() === [...document.querySelector('#corner .cols')!.children].map((c) => Math.round(c.getBoundingClientRect().left)).join(); });
  ok(aligned, 'header stays aligned with the cells after fitting');
  // A pinned row uses the same columns
  await page.keyboard.press('Escape');
  await page.evaluate(() => { ganttApp.project.tasks.find((x: any) => x.id === 't21').pinned = true; ganttApp.reindex(); }); await page.waitForTimeout(50);
  eq(await page.evaluate(() => [...document.querySelector('#pinRows .row')!.children].map((c) => Math.round(c.getBoundingClientRect().width)).join()), await page.evaluate(() => [...document.querySelector('#corner .cols')!.children].map((c) => Math.round(c.getBoundingClientRect().width)).join()), 'pinned rows follow the column widths');
  // Persistence
  const before = await widths();
  await page.evaluate(() => ganttApp.flushAutosave()); await page.reload(); await page.waitForTimeout(250);
  eq((await widths()).hdr, before.hdr, 'column widths survive a reload');
  // A huge name cannot push the chart off screen
  await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't122'); t.name = 'x'.repeat(900); ganttApp.reindex(); });
  h = await handle('name'); await page.mouse.dblclick(h.x, h.y); await page.waitForTimeout(80);
  const g = await page.evaluate(() => ({ gw: ganttApp.state.gw, max: document.querySelector('#scroller')!.clientWidth - 160 }));
  ok(g.gw <= g.max, 'auto-fit always leaves room for the chart', g);
  await ctx.close();
  // Narrow window: right-hand columns are already cut off by the grid
  const f = await fresh(browser);
  await f.page.setViewportSize({ width: 1024, height: 640 }); await f.page.waitForTimeout(150);
  await f.page.evaluate(() => { ganttApp.state.gw = 430; ganttApp.reindex(); }); await f.page.waitForTimeout(80);
  ok(await f.page.evaluate(() => { const c = document.querySelector('.h-dur')!.getBoundingClientRect(); return c.right > ganttApp.state.gw; }), 'narrow grid really cuts off the right-hand columns');
  const n0 = await f.page.evaluate(() => { const c = [...document.querySelector('#corner .cols')!.children][1].getBoundingClientRect(); return { w: c.width, gw: ganttApp.state.gw }; });
  const hh = await f.page.evaluate(() => { const r = document.querySelector('.col-rs[data-col="name"]')!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await drag(f.page, hh, { x: hh.x + 60, y: hh.y });
  const n1 = await f.page.evaluate(() => ({ w: [...document.querySelector('#corner .cols')!.children][1].getBoundingClientRect().width, gw: ganttApp.state.gw }));
  eq(n1.w - n0.w, 60, 'narrow grid: the column still follows the pointer');
  await f.ctx.close();
});
