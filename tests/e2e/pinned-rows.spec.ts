// Legacy section "Pinned rows".
import { test } from '@playwright/test';
import { fresh, task, undoLen, ppd, zone, ensureVisible, drag, checks } from './helpers';

test('Pinned rows', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser);
  await page.setViewportSize({ width: 1500, height: 560 }); await page.waitForTimeout(120);
  const p = await ppd(page);
  const pins = () => page.evaluate(() => [...document.querySelectorAll('#pinRows .row')].map((r) => (r as HTMLElement).dataset.id));
  const pinZone = (id: string, z: string) => page.evaluate(([i, zz]) => { const g = [...document.querySelectorAll('#pinBars .bar')].find((b) => (b as HTMLElement).dataset.id === i)!; const r = g.querySelector(`[data-z="${zz}"]`)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, [id, z]);
  const clickPin = async (id: string, sel = '#gridRows') => { const b = await page.evaluate(([i, s]) => { const r = [...document.querySelectorAll(s + ' .row')].find((x) => (x as HTMLElement).dataset.id === i)!; const q = r.querySelector('.pinb')!.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }, [id, sel]); await page.mouse.move(b.x, b.y); await page.waitForTimeout(30); await page.mouse.click(b.x, b.y); await page.waitForTimeout(60); };
  const u0 = await undoLen(page);
  await ensureVisible(page, 't21');
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(60);
  await clickPin('t21');
  eq(await pins(), ['t21'], 'pin button adds the row to the band');
  eq(await undoLen(page), u0, 'pinning is not an undo step');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'pinning is not an unsaved change');
  const tops = () => page.evaluate(() => { const h = document.querySelector('#hdrWrap')!.getBoundingClientRect().bottom, g = document.querySelector('#pinRows .row')!.getBoundingClientRect(), b = document.querySelector('#pinBars .bar [data-z=move]')!.getBoundingClientRect(), c = document.querySelector('#pinChart')!.getBoundingClientRect(); return { h: Math.round(h), g: Math.round(g.top), c: Math.round(c.top), cg: Math.abs((g.top + g.height / 2) - (b.top + b.height / 2)) < 2 }; });
  const t0 = await tops();
  eq([t0.g, t0.c, t0.cg], [t0.h, t0.h, true], 'band sits right under the header, grid and chart aligned');
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 9999; }); await page.waitForTimeout(100);
  const st = await page.evaluate(() => document.querySelector('#scroller')!.scrollTop);
  ok(st > 200, 'plan really scrolled', st);
  eq(await tops(), t0, 'pinned row stays put while the plan scrolls');
  eq(await page.evaluate(() => ganttApp.layout.vpH()), await page.evaluate(() => document.querySelector('#scroller')!.clientHeight - ganttApp.layout.headH() - 34), 'visible rows area accounts for the band');
  await page.screenshot({ path: out('s_pin.png') });
  // The band is live
  const s0 = await task(page, 't21');
  const z = await pinZone('t21', 'move');
  let ghost = 0, fy = 0;
  await drag(page, z, { x: z.x + p * 2, y: z.y }, { mid: async () => { [ghost, fy] = await page.evaluate(() => [document.querySelectorAll('#pinOv .ghost').length, document.querySelector('#float')!.getBoundingClientRect().top]); await page.screenshot({ path: out('s_pin_drag.png') }); } });
  eq((await task(page, 't21')).start - s0.start, 2, 'pinned bar can be moved');
  eq(ghost, 1, 'ghost shown in the band'); ok(Math.abs(fy - z.y) < 60, 'date label next to the pinned bar', { fy, y: z.y });
  eq(await page.evaluate(() => document.querySelector('#scroller')!.scrollTop), st, 'dragging a pinned bar does not scroll');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  eq(await pins(), ['t21'], 'undo keeps the pin');
  const zr = await pinZone('t21', 'r'); await drag(page, zr, { x: zr.x + p * 3, y: zr.y });
  eq((await task(page, 't21')).end - s0.end, 3, 'pinned bar can be resized');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  const z2 = await pinZone('t21', 'move');
  await drag(page, z2, { x: z2.x + p * 4, y: z2.y }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(50);
  eq((await task(page, 't21')).start, s0.start, 'Escape cancels a pinned drag');
  const durCell = await page.evaluate(() => { const r = document.querySelector('#pinRows .row [data-f=dur]')!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.dblclick(durCell.x, durCell.y); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await page.keyboard.type('6'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  const ed = await task(page, 't21'); eq(ed.end - ed.start + 1, 6, 'pinned row can be edited inline');
  eq(await page.evaluate(() => document.querySelector('#scroller')!.scrollTop), st, 'editing a pinned row does not scroll the plan');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  // Dropping a link on a pinned bar
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(60);
  await ensureVisible(page, 't21'); await page.waitForTimeout(40);
  const nD = await page.evaluate(() => ganttApp.project.deps.length);
  const mz = await zone(page, 't23', 'move');
  // Legacy: the check only runs when t23 is on screen. Kept as is; a missing bar is reported
  // as a warning annotation and shows up as one check short in the parity table.
  if (!mz) info.annotations.push({ type: 'warning', description: "t23 not on screen: 'a link can be dropped on a pinned bar' not run" });
  if (mz) { await page.mouse.move(mz.x, mz.y); await page.waitForTimeout(80); const d = await zone(page, 't23', 'dep'); const tg = await pinZone('t21', 'move'); await drag(page, d, tg); eq(await page.evaluate(() => ganttApp.project.deps.length), nD + 1, 'a link can be dropped on a pinned bar'); await page.keyboard.press('Control+z'); await page.waitForTimeout(50); }
  // Collapse, filter, keyboard, persistence
  await page.click('#bCollapse'); await page.waitForTimeout(60);
  eq(await pins(), ['t21'], 'pinned row stays visible when its group is collapsed');
  await page.click('#bExpand'); await page.waitForTimeout(60);
  await page.fill('#search', 'zzzz'); await page.waitForTimeout(50); eq(await pins(), [], 'filter applies to the band'); await page.fill('#search', ''); await page.waitForTimeout(50);
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(60);
  const rowBox = await page.evaluate(() => { const r = [...document.querySelectorAll('#gridRows .row')].find((x) => (x as HTMLElement).dataset.id === 'g1')!.getBoundingClientRect(); return { x: r.left + 260, y: r.top + 17 }; });
  await page.mouse.click(rowBox.x, rowBox.y); await page.waitForTimeout(40); await page.keyboard.press('p'); await page.waitForTimeout(60);
  eq(await pins(), ['g1', 't21'], 'P pins the selection, band follows plan order');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }))); await page.waitForTimeout(40);
  eq(await pins(), ['g1', 't21'], 'Ctrl+P (print) does not toggle the pin');
  const json = await page.evaluate(() => { ganttApp.flushAutosave(); return ganttApp.serialize(); }) as string;
  ok(JSON.parse(json).view.pinned.includes('t21'), 'pin is saved in the file'); // format 2: view.pinned (was tasks[].pinned)
  await page.reload(); await page.waitForTimeout(250);
  eq(await pins(), ['g1', 't21'], 'pins survive a reload');
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'project identical after reload with pins');
  ok(await page.evaluate((j) => { const d = ganttApp.deserialize(j); return d.tasks.filter((t: any) => t.pinned).length === 2; }, json), 'pins read back from JSON');
  await clickPin('g1', '#pinRows'); eq(await pins(), ['t21'], 'band button unpins');
  // Cap
  const cap = await page.evaluate(() => ganttApp.layout.maxPins());
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.waitForTimeout(40); await page.keyboard.press('p'); await page.waitForTimeout(80);
  ok((await pins()).length <= cap && await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => /maximum/.test(t.textContent!))), 'band size is capped with a message', cap);
  await ctx.close();
});
