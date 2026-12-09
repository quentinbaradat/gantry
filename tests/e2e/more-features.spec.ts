// Legacy section "More features".
import { test } from '@playwright/test';
import { fresh, task, undoLen, ppd, zone, ensureVisible, drag, checks } from './helpers';

test('More features', async ({ browser }) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  await ensureVisible(page, 't21'); const p = await ppd(page);
  const undo = async (n: number) => { for (let i = 0; i < n; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(40); };
  const z = await zone(page, 't21', 'move'); await page.mouse.move(z.x - 3, z.y); await page.mouse.move(z.x, z.y); await page.waitForTimeout(420);
  const tip = await page.evaluate(() => { const e = document.querySelector('#tip') as HTMLElement; return e.style.display === 'block' ? e.textContent : null; });
  ok(tip && ['Maquettes UX', 'Début', 'Fin', 'Durée', 'Avancement', 'Responsable'].every((w) => tip.includes(w)), 'tooltip shows name, dates, duration, progress, owner', tip);
  // Moving a group moves its children
  const g0 = await task(page, 'g2'), c0 = await task(page, 't22');
  const gz = await zone(page, 'g2', 'move');
  await drag(page, gz, { x: gz.x + p * 2, y: gz.y });
  eq([(await task(page, 'g2')).start - g0.start, (await task(page, 't22')).start - c0.start], [2, 2], 'dragging a summary bar moves its children');
  await undo(1);
  // Milestone as dependency source
  const n0 = await page.evaluate(() => ganttApp.project.deps.length);
  const mz = await zone(page, 'm1', 'move'); await page.mouse.move(mz.x, mz.y); await page.waitForTimeout(80);
  await drag(page, await zone(page, 'm1', 'dep'), await zone(page, 't23', 'move'));
  eq(await page.evaluate(() => ganttApp.project.deps.length), n0 + 1, 'milestone can be a dependency source');
  await undo(1);
  // Escape on other gestures
  const u0 = await undoLen(page), t21a = await task(page, 't21');
  const zr = await zone(page, 't21', 'r');
  await drag(page, zr, { x: zr.x + p * 3, y: zr.y }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(40);
  eq(await task(page, 't21'), t21a, 'Escape cancels a resize');
  const cnt = await page.evaluate(() => ganttApp.project.tasks.length);
  const fy = await page.evaluate(() => { const r = document.querySelector('#chart')!.getBoundingClientRect(); return r.top + ganttApp.state.rowIndex.get('t23') * 34 + 17; });
  await drag(page, { x: 1250, y: fy }, { x: 1250 + p * 3, y: fy }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(40);
  eq([await page.evaluate(() => ganttApp.project.tasks.length), await undoLen(page)], [cnt, u0], 'Escape cancels a draw');
  // Indent / outdent
  const click = async (id: string) => { const r = await page.evaluate((i) => { const b = [...document.querySelectorAll('#gridRows .row')].find((x) => (x as HTMLElement).dataset.id === i)!.getBoundingClientRect(); return { x: b.left + 260, y: b.top + 17 }; }, id); await page.mouse.click(r.x, r.y); await page.waitForTimeout(30); };
  await click('t22'); await page.click('#bIndent'); await page.waitForTimeout(40);
  eq((await task(page, 't22')).parent, 't21', 'indent makes a subtask');
  await page.click('#bOutdent'); await page.waitForTimeout(40);
  eq((await task(page, 't22')).parent, 'g2', 'outdent restores the level');
  await undo(2);
  // Duplicate / delete with subtree
  await click('t12'); await page.keyboard.press('Control+d'); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt + 3, 'duplicate copies the subtree');
  ok(await page.evaluate(() => ganttApp.project.tasks.some((t: any) => t.name === 'Ateliers métiers (copie)')), 'duplicate is named (copie)');
  await page.keyboard.press('Delete'); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt, 'delete removes the subtree');
  await undo(2);
  // Group colour
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(40);
  await page.evaluate(() => ([...document.querySelectorAll('#gridRows .row')].find((x) => (x as HTMLElement).dataset.id === 'g2')!.querySelector('.cdot') as HTMLElement).click()); await page.waitForTimeout(40);
  await page.click('.pop .sw[data-c="#8A6BBF"]'); await page.waitForTimeout(40);
  eq(await page.evaluate(() => ganttApp.colorOf(ganttApp.project.tasks.find((t: any) => t.id === 't21'))), '#8A6BBF', 'group colour changes and children inherit it');
  await undo(1);
  // Working days
  await page.click('#projName'); await page.waitForTimeout(50);
  await page.click('#panelBody [data-s=workingDays]'); await page.waitForTimeout(50);
  const wd = await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't22'); return [ganttApp.durationOf(t), ganttApp.dates.workdays(t.start, t.end), [...document.querySelectorAll('#gridRows .row')].find((x) => (x as HTMLElement).dataset.id === 't22')!.querySelector('.c-dur')!.textContent] as [number, number, string]; });
  eq([wd[0], wd[2]], [wd[1], wd[1] + ' j'], 'working-days setting changes durations');
  await page.click('#panelBody [data-s=workingDays]'); await page.waitForTimeout(40);
  await page.click('#panelClose'); await page.waitForTimeout(60);
  // Range marker: band edges
  await page.evaluate(() => { const m = ganttApp.project.markers.find((x: any) => x.id === 'mk3'); document.querySelector('#scroller')!.scrollLeft = (m.date - ganttApp.view.start) * ganttApp.state.ppd - 300; }); await page.waitForTimeout(60);
  const m0 = await page.evaluate(() => { const m = ganttApp.project.markers.find((x: any) => x.id === 'mk3'); return [m.date, m.end]; });
  const edge = (part: string) => page.evaluate((q) => { const r = [...document.querySelectorAll('.mk-hit')].find((g) => (g as HTMLElement).dataset.mid === 'mk3' && (g as HTMLElement).dataset.part === q)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: 790 }; }, part);
  let e1 = await edge('r'); await drag(page, e1, { x: e1.x + p * 2, y: 790 });
  e1 = await edge('l'); await drag(page, e1, { x: e1.x - p, y: 790 });
  eq(await page.evaluate(() => { const m = ganttApp.project.markers.find((x: any) => x.id === 'mk3'); return [m.date, m.end]; }), [m0[0] - 1, m0[1] + 2], 'range band edges are draggable');
  await ctx.close();
  // Ctrl+O through the File System Access API
  const f3 = await fresh(browser, { init: `window.showOpenFilePicker=async()=>[{name:'demo.gantt.json',getFile:async()=>new File([window.__doc],'demo.gantt.json')}];` });
  await f3.page.evaluate(() => { const o = JSON.parse(ganttApp.serialize()); o.name = 'Ouvert par Ctrl+O'; window.__doc = JSON.stringify(o); });
  await f3.page.keyboard.press('Control+o'); await f3.page.waitForTimeout(150);
  eq(await f3.page.evaluate(() => ganttApp.project.name), 'Ouvert par Ctrl+O', 'Ctrl+O opens a file');
  await f3.ctx.close();
});
