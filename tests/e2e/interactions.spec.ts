// Legacy sections "Load" to "Collapse / filter / zoom": 19 sections that share ONE page
// and build on each other's state (the legacy script ran them in one block). They stay
// one test, each section a step; a failing check is soft, so later sections still run.
import { test } from '@playwright/test';
import { fresh, task, undoLen, ppd, zone, ensureVisible, drag, checks, section, type Fresh } from './helpers';

test('interactions on the sample project (19 legacy sections, one shared page)', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page, url }: Fresh = await fresh(browser);
  // Shared between sections, as in the legacy block.
  let z: any, t0: any, t1: any, t2: any, zr: any, zl: any, p = 0, mk: any;

  await section('Load', async () => {
    eq(await page.evaluate(() => ganttApp.project.tasks.length), 22, 'sample project loaded');
    ok((await page.evaluate(() => document.querySelectorAll('#lyDeps .dep').length)) > 5, 'dependency arrows drawn');
    ok(await page.evaluate(() => [...document.querySelectorAll('.h-bot')].some((e) => /^S\d+/.test(e.textContent!))), 'ISO week labels in header');
    // rows aligned between grid and chart
    const al = await page.evaluate(() => { const id = 't21'; const row = [...document.querySelectorAll('#gridRows .row')].find((r: any) => r.dataset.id === id)!.getBoundingClientRect(); const bar = [...document.querySelectorAll('#lyBars .bar')].find((b: any) => b.dataset.id === id)!.querySelector('[data-z=move]')!.getBoundingClientRect(); return { r: row.top + row.height / 2, b: bar.top + bar.height / 2 }; });
    ok(Math.abs(al.r - al.b) <= 1.01, 'grid row and bar are vertically aligned', al);
  });

  await section('Move', async () => {
    await ensureVisible(page, 't21');
    t0 = await task(page, 't21'); z = await zone(page, 't21', 'move'); p = await ppd(page);
    let midModel: any, ghost: any, flt: any, hi: any, cursorBody: any;
    await drag(page, z, { x: z.x + p * 3, y: z.y }, { mid: async () => {
      midModel = await task(page, 't21');
      [ghost, flt, hi, cursorBody] = await page.evaluate(() => [document.querySelectorAll('.ghost').length, document.querySelector('#float')!.textContent, !!document.querySelector('#hOv rect'), getComputedStyle(document.querySelector('#chart')!).cursor]);
      await page.screenshot({ path: out('e_move.png') });
    } });
    t1 = await task(page, 't21');
    eq(midModel.start, t0.start, 'model untouched during drag');
    ok(ghost >= 1, 'ghost of the original position shown');
    ok(/→/.test(flt) && /\dj|\d j/.test(flt), 'floating label shows start → end and duration', flt);
    ok(hi, 'target column highlighted in header');
    eq(cursorBody, 'grabbing', 'cursor is grabbing during move');
    eq([t1.start - t0.start, t1.end - t0.end], [3, 3], 'bar moved +3 days');
    ok(await page.evaluate(() => document.querySelectorAll('.ghost').length === 0 && (document.querySelector('#float') as HTMLElement).style.display === 'none'), 'feedback cleaned up after drop');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
    eq((await task(page, 't21')).start, t0.start, 'Ctrl+Z restores move');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(30);
    eq((await task(page, 't21')).start, t0.start + 3, 'Ctrl+Y redoes move');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
  });

  await section('Cursors', async () => {
    z = await zone(page, 't21', 'move'); await page.mouse.move(z.x, z.y); await page.waitForTimeout(40);
    eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, [z.x, z.y]), 'grab', 'body cursor grab');
    zr = await zone(page, 't21', 'r');
    eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, [zr.x, zr.y]), 'ew-resize', 'edge cursor ew-resize');
    ok(zr.w >= 10, 'edge hit zone ≥ 10px', zr.w);
  });

  await section('Resize edges', async () => {
    t0 = await task(page, 't21'); zr = await zone(page, 't21', 'r');
    await drag(page, zr, { x: zr.x + p * 2, y: zr.y });
    t1 = await task(page, 't21'); eq([t1.start, t1.end - t0.end], [t0.start, 2], 'right edge +2 days');
    zl = await zone(page, 't21', 'l');
    await drag(page, zl, { x: zl.x - p * 4, y: zl.y });
    t2 = await task(page, 't21'); eq([t2.start - t0.start, t2.end], [-4, t1.end], 'left edge -4 days');
    zr = await zone(page, 't21', 'r');
    await drag(page, zr, { x: 720, y: zr.y }, { steps: 3 });
    t2 = await task(page, 't21'); eq(t2.end, t2.start, 'cannot shrink below 1 day');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
  });

  await section('1-day bar', async () => {
    await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't13'); t.end = t.start; ganttApp.reindex(); });
    await ensureVisible(page, 't13');
    const w = await page.evaluate(() => +([...document.querySelectorAll('#lyBars .bar')].find((b: any) => b.dataset.id === 't13') as HTMLElement).dataset.w!);
    ok(w < 26, 'bar is short at this zoom', w);
    let bz = await zone(page, 't13', 'move'); await page.mouse.move(bz.x, bz.y); await page.waitForTimeout(150);
    await page.screenshot({ path: out('f_short.png'), clip: { x: 640, y: 170, width: 700, height: 300 } });
    zr = await zone(page, 't13', 'r'); zl = await zone(page, 't13', 'l'); bz = await zone(page, 't13', 'move');
    ok(zr.w >= 10 && zl.w >= 10, 'short bar zones are ≥ 10px', [zl.w, zr.w]);
    ok(zr.x - zr.w / 2 >= bz.x + bz.w / 2 - 1 && zl.x + zl.w / 2 <= bz.x - bz.w / 2 + 1, 'short bar zones sit outside the bar', { zl, bz, zr });
    t0 = await task(page, 't13');
    await drag(page, zr, { x: zr.x + p * 2, y: zr.y });
    t1 = await task(page, 't13'); eq([t1.start, t1.end], [t0.start, t0.end + 2], '1-day bar: right handle extends');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    zl = await zone(page, 't13', 'l');
    await drag(page, zl, { x: zl.x - p * 2, y: zl.y });
    t1 = await task(page, 't13'); eq([t1.start, t1.end], [t0.start - 2, t0.end], '1-day bar: left handle extends');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    bz = await zone(page, 't13', 'move');
    await drag(page, bz, { x: bz.x + p, y: bz.y });
    t1 = await task(page, 't13'); eq([t1.start, t1.end], [t0.start + 1, t0.end + 1], '1-day bar: body still moves');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Progress handle', async () => {
    await ensureVisible(page, 't21');
    const zp = await zone(page, 't21', 'prog'); const bw = (await zone(page, 't21', 'move')).w + 14;
    await page.mouse.move(zp.x, zp.y); await page.waitForTimeout(40);
    await drag(page, zp, { x: zp.x + bw * .3, y: zp.y });
    t1 = await task(page, 't21'); ok(t1.progress === 45 || t1.progress === 50 || t1.progress === 40, 'progress handle drags (15 → ~45)', t1.progress);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Keyboard nudge', async () => {
    z = await zone(page, 't21', 'move'); await page.mouse.click(z.x, z.y); await page.waitForTimeout(40);
    t0 = await task(page, 't21');
    await page.keyboard.press('ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [1, 1], '→ moves 1 day');
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [-1, -1], '← moves back');
    await page.keyboard.press('Shift+ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [-1, 0], 'Shift+→ resizes end');
    await page.keyboard.press('Alt+ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [0, 0], 'Alt+→ resizes start');
    // legacy: page.url().endsWith('gantt.html'); compared with the loaded URL so GANTT_URL can name any file
    ok(page.url() === url, 'Alt+arrow did not navigate history');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z');
    eq((await task(page, 't21')).start, t0.start, 'every nudge undoable');
  });

  await section('Escape mid-drag', async () => {
    z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
    const before = await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find((b: any) => b.dataset.id === 't21')!.getAttribute('transform'));
    const u0 = await undoLen(page);
    await drag(page, z, { x: z.x + p * 6, y: z.y }, { noUp: true });
    const movedTf = await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find((b: any) => b.dataset.id === 't21')!.getAttribute('transform'));
    ok(movedTf !== before, 'bar visually moved before Escape');
    await page.keyboard.press('Escape'); await page.waitForTimeout(40);
    await page.mouse.up(); await page.waitForTimeout(40);
    eq(await task(page, 't21'), t0, 'Escape: model unchanged');
    eq(await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find((b: any) => b.dataset.id === 't21')!.getAttribute('transform')), before, 'Escape: bar back at origin');
    eq(await undoLen(page), u0, 'Escape: no undo entry');
    ok(await page.evaluate(() => !document.querySelector('.gantt')!.classList.contains('dragging')), 'Escape: drag state cleared'); // milestone 3: the drag class is on the instance element, no longer on <body>
  });

  await section('Snapping', async () => {
    z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
    let guide = false;
    await page.mouse.move(z.x, z.y); await page.keyboard.down('Alt');
    await drag(page, z, { x: z.x + p * 5, y: z.y }, { mid: async () => { guide = await page.evaluate(() => !!document.querySelector('.guide')); } });
    await page.keyboard.up('Alt');
    t1 = await task(page, 't21');
    eq(await page.evaluate((n) => ganttApp.dates.dow(n), t1.start), 0, 'Alt snaps start on a Monday'); ok(guide, 'guide line shown (week)'); eq(t1.end - t1.start, t0.end - t0.start, 'Alt keeps duration');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    // Shift: snap right edge of t22 on another task edge
    await ensureVisible(page, 't22'); zr = await zone(page, 't22', 'r');
    const tgt = (await task(page, 't21')).end + 1; t0 = await task(page, 't22');
    const dpx = (tgt - (t0.end + 1)) * p + 4;     // 4px off the true edge
    await page.keyboard.down('Shift');
    guide = false;
    await drag(page, zr, { x: zr.x + dpx, y: zr.y }, { mid: async () => { guide = await page.evaluate(() => !!document.querySelector('.guide')); } });
    await page.keyboard.up('Shift');
    t1 = await task(page, 't22'); eq(t1.end + 1, tgt, 'Shift snaps edge to another task edge'); ok(guide, 'guide line shown (magnet)');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Draw', async () => {
    const cnt0 = await page.evaluate(() => ganttApp.project.tasks.length);
    void await page.evaluate(() => { const r = document.querySelector('#chart')!.getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });   // legacy `fillerY`, unused
    await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 9999; }); await page.waitForTimeout(60);
    const y2 = await page.evaluate(() => { const r = document.querySelector('#chart')!.getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });
    let flt2: any = '';
    await drag(page, { x: 1000, y: y2 }, { x: 1000 + p * 5, y: y2 }, { mid: async () => { flt2 = await page.evaluate(() => document.querySelector('#float')!.textContent); await page.screenshot({ path: out('g_draw.png') }); } });
    eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0 + 1, 'draw creates a task');
    ok(await page.evaluate(() => document.activeElement!.classList.contains('cell-input')), 'inline rename opened on the new task');
    await page.keyboard.type('Tâche dessinée'); await page.keyboard.press('Enter'); await page.waitForTimeout(30);
    const nw = await page.evaluate(() => { const t = ganttApp.project.tasks.at(-1); return { name: t.name, d: t.end - t.start + 1, parent: t.parent }; });
    eq(nw.name, 'Tâche dessinée', 'inline rename committed'); ok(nw.d >= 5 && nw.d <= 6, 'drawn duration ~5-6 days', nw); ok(/→/.test(flt2), 'draw shows dates');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    // Set the dates of a task that has none
    await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't43'); t.start = t.end = null; ganttApp.reindex(); });
    const rowT43 = await page.evaluate(() => { const r = document.querySelector('#chart')!.getBoundingClientRect(); return r.top + ganttApp.state.rowIndex.get('t43') * 34 + 17; });
    await drag(page, { x: 900, y: rowT43 }, { x: 900 + p * 3, y: rowT43 });
    const nd = await task(page, 't43'); ok(nd.start != null && nd.end - nd.start >= 3, 'draw sets the dates of an undated task', nd);
    eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0, 'no extra task when dating an undated one');
    // Double-click quick add
    const y3 = await page.evaluate(() => { const r = document.querySelector('#chart')!.getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });
    await page.mouse.dblclick(1100, y3); await page.waitForTimeout(60);
    eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0 + 1, 'double-click adds a task');
    await page.keyboard.press('Escape'); await page.waitForTimeout(30);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
  });

  await section('Dependencies & push', async () => {
    await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(50);
    await ensureVisible(page, 't22');
    const nDeps = await page.evaluate(() => ganttApp.project.deps.length);
    z = await zone(page, 't21', 'move'); await page.mouse.move(z.x, z.y); await page.waitForTimeout(100);
    const dot = await zone(page, 't21', 'dep');
    const tgtZ = await zone(page, 't23', 'move');
    await drag(page, dot, tgtZ, { mid: async () => { await page.screenshot({ path: out('h_dep.png') }); } });
    eq(await page.evaluate(() => ganttApp.project.deps.length), nDeps + 1, 'drag from dot creates a dependency');
    const pushed = await task(page, 't23'), pred = await task(page, 't21');
    ok(pushed.start >= pred.end + 1, 'new link pushes successor past predecessor', { pushed, pred });
    // cycle
    await page.mouse.move(tgtZ.x, tgtZ.y); await page.waitForTimeout(60);
    const t23z = await zone(page, 't23', 'move'); await page.mouse.move(t23z.x, t23z.y); await page.waitForTimeout(100);
    const dot23 = await zone(page, 't23', 'dep'), t21z = await zone(page, 't21', 'move');
    await drag(page, dot23, t21z);
    eq(await page.evaluate(() => ganttApp.project.deps.length), nDeps + 1, 'cycle refused');
    ok(await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => /boucle/.test(t.textContent!))), 'cycle message shown');
    // push when predecessor moves
    const p22 = await zone(page, 't22', 'move'); void await task(page, 't23'); /* legacy `s23`, unused */ const s22 = await task(page, 't22');
    await drag(page, p22, { x: p22.x + p * 4, y: p22.y });
    const a23 = await task(page, 't23'); const a22 = await task(page, 't22');
    eq(a22.start - s22.start, 4, 'predecessor moved');
    ok(a23.start >= a22.end + 1, 'successor pushed by auto-shift', { a22, a23 });
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    // Select & delete an arrow
    const arrow = await page.evaluate(() => { const g = [...document.querySelectorAll('#lyDeps .dep')].find((d: any) => { const dep = ganttApp.project.deps.find((x: any) => x.id === d.dataset.id); return dep.from === 't22' && dep.to === 't23'; }) as SVGGElement; const pth = g.querySelector('.dep-line') as SVGPathElement; const pt = pth.getPointAtLength(pth.getTotalLength() * .35); const m = pth.getScreenCTM()!; return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f, id: g.dataset.id }; });
    await page.mouse.click(arrow.x, arrow.y); await page.waitForTimeout(50);
    eq(await page.evaluate(() => ganttApp.state.selDep), arrow.id, 'click selects an arrow');
    await page.screenshot({ path: out('i_arrow.png') });
    await page.keyboard.press('Delete'); await page.waitForTimeout(40);
    ok(await page.evaluate((id) => !ganttApp.project.deps.some((d: any) => d.id === id), arrow.id), 'Delete removes the arrow');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Milestone', async () => {
    await ensureVisible(page, 'm1');
    void await page.evaluate(() => ganttApp.project.tasks.length);   // legacy `c0`, unused
    await page.evaluate(() => { ganttApp.state.sel.clear(); }); await page.click('#bAddMs'); await page.waitForTimeout(60);
    await page.keyboard.type('Jalon test'); await page.keyboard.press('Enter'); await page.waitForTimeout(40);
    const ms = await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.name === 'Jalon test'); return { id: t.id, kind: t.kind, s: t.start, e: t.end }; });
    eq([ms.kind, ms.s === ms.e], ['milestone', true], 'milestone added with zero duration');
    ok(await page.evaluate((id) => [...document.querySelectorAll('#lyBars .bar.ms')].some((b: any) => b.dataset.id === id), ms.id), 'milestone drawn as diamond');
    await ensureVisible(page, ms.id);
    const mz = await zone(page, ms.id, 'move');
    await drag(page, mz, { x: mz.x + p * 2, y: mz.y });
    const ms2 = await task(page, ms.id); eq([ms2.start - ms.s, ms2.end - ms.e], [2, 2], 'milestone draggable');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
  });

  await section('Markers', async () => {
    await ensureVisible(page, 't21');
    const mk0 = await page.evaluate(() => ganttApp.project.markers.length);
    const hr = await page.evaluate(() => { const r = document.querySelector('#hdr')!.getBoundingClientRect(); return { top: r.top }; });
    await page.mouse.dblclick(1200, hr.top + 12); await page.waitForTimeout(80);
    eq(await page.evaluate(() => ganttApp.project.markers.length), mk0 + 1, 'double-click header adds a marker');
    ok(await page.evaluate(() => ganttApp.state.panel.mode === 'marker'), 'marker editor opened');
    await page.keyboard.type('Livraison'); await page.keyboard.press('Tab'); await page.waitForTimeout(50);
    mk = await page.evaluate(() => { const m = ganttApp.project.markers.at(-1); return { id: m.id, label: m.label, date: m.date }; });
    eq(mk.label, 'Livraison', 'marker label edited');
    await page.screenshot({ path: out('j_marker.png') });
    const pill = await page.evaluate((id) => { const r = [...document.querySelectorAll('#hPills .pill')].find((g: any) => g.dataset.mid === id)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, mk.id);
    await drag(page, pill, { x: pill.x + p * 3, y: pill.y });
    eq(await page.evaluate((id) => ganttApp.project.markers.find((m: any) => m.id === id).date, mk.id), mk.date + 3, 'marker dragged by its pill');
    const line = await page.evaluate((id) => { const r = [...document.querySelectorAll('.mk-hit')].find((g: any) => g.dataset.mid === id)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: 500 }; }, mk.id);
    await drag(page, line, { x: line.x - p * 2, y: 500 });
    eq(await page.evaluate((id) => ganttApp.project.markers.find((m: any) => m.id === id).date, mk.id), mk.date + 1, 'marker dragged by its line');
    // today toggle
    await page.click('#mkBack'); await page.waitForTimeout(40);
    await page.click('#mkToday'); await page.waitForTimeout(40);
    ok(await page.evaluate(() => ![...document.querySelectorAll('#hPills .pill')].some((g: any) => g.dataset.mid === '__today')), "Aujourd'hui can be switched off");
    await page.click('#mkToday'); await page.waitForTimeout(40);
    await page.screenshot({ path: out('k_markers_panel.png') });
    await page.click('#panelClose'); await page.waitForTimeout(40);
  });

  await section('Double-clicks', async () => {
    await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await ensureVisible(page, 't21');
    const nDbl = await page.evaluate(() => ganttApp.project.tasks.length);
    const dz = await zone(page, 't21', 'move'); await page.mouse.dblclick(dz.x, dz.y); await page.waitForTimeout(80);
    eq(await page.evaluate(() => [ganttApp.state.panel.mode, ganttApp.state.panel.id]), ['task', 't21'], 'double-click on a bar opens its details');
    eq(await page.evaluate(() => ganttApp.project.tasks.length), nDbl, 'double-click on a bar adds nothing');
    await page.screenshot({ path: out('k2_panel.png') });
    await page.fill('#panelBody [data-f=name]', 'Maquettes UX v2'); await page.keyboard.press('Tab'); await page.waitForTimeout(50);
    eq(await page.evaluate(() => ganttApp.project.tasks.find((t: any) => t.id === 't21').name), 'Maquettes UX v2', 'panel edits the task');
    ok(await page.evaluate(() => document.activeElement && (document.activeElement as HTMLElement).dataset.f === 'kind'), 'panel keeps focus while tabbing');
    await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    await page.click('#panelClose'); await page.waitForTimeout(40);
    await page.evaluate((id) => { const m = ganttApp.project.markers.find((x: any) => x.id === id); const sc = document.querySelector('#scroller')!; sc.scrollLeft = Math.max(0, (m.date - ganttApp.view.start) * ganttApp.state.ppd - 300); }, mk.id); await page.waitForTimeout(60);
    const ln = await page.evaluate((id) => { const r = [...document.querySelectorAll('.mk-hit')].find((g: any) => g.dataset.mid === id)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: 780 }; }, mk.id);
    await page.mouse.dblclick(ln.x, ln.y); await page.waitForTimeout(80);
    eq(await page.evaluate(() => [ganttApp.state.panel.mode]), ['marker'], 'double-click on a marker line opens its editor');
    await page.click('#panelClose'); await page.waitForTimeout(40);
    const pl = await page.evaluate((id) => { const r = [...document.querySelectorAll('#hPills .pill')].find((g: any) => g.dataset.mid === id)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, mk.id);
    await page.mouse.dblclick(pl.x, pl.y); await page.waitForTimeout(80);
    eq(await page.evaluate((id) => [ganttApp.state.panel.mode, ganttApp.state.panel.id === id], mk.id), ['marker', true], 'double-click on a marker pill opens its editor');
    await page.click('#panelClose'); await page.waitForTimeout(40);
  });

  await section('Multi-selection', async () => {
    await ensureVisible(page, 't21');
    const a = await zone(page, 't21', 'move'), b0 = await zone(page, 't22', 'move');
    await page.mouse.click(1400, a.y + 34 * 8); await page.waitForTimeout(20);   // legacy: 800 - 500 > 0 ? a.y + 34 * 8 : 0
    await page.mouse.click(a.x, a.y); await page.keyboard.down('Control'); await page.mouse.click(b0.x, b0.y); await page.keyboard.up('Control'); await page.waitForTimeout(40);
    eq(await page.evaluate(() => ganttApp.state.sel.size), 2, 'Ctrl+click extends selection');
    const ta = await task(page, 't21'), tb = await task(page, 't22');
    await drag(page, a, { x: a.x + p * 2, y: a.y });
    const ta2 = await task(page, 't21'), tb2 = await task(page, 't22');
    eq([ta2.start - ta.start, tb2.start - tb.start], [2, 2], 'selected bars move together');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    // rubber band
    const a2 = await zone(page, 't21', 'move'), c2 = await zone(page, 't23', 'move');
    await page.keyboard.press('Escape');
    await page.keyboard.down('Shift');
    await drag(page, { x: a2.x - 150, y: a2.y - 12 }, { x: c2.x + 60, y: c2.y + 8 }, { mid: async () => { await page.screenshot({ path: out('l_rubber.png') }); } });
    await page.keyboard.up('Shift');
    const rs = await page.evaluate(() => [...ganttApp.state.sel].sort());
    ok(['t21', 't22', 't23'].every((x) => rs.includes(x)), 'rubber band selects bars', rs);
    await page.keyboard.press('Escape');
  });

  await section('Vertical reorder', async () => {
    const order = () => page.evaluate(() => ganttApp.state.rows.map((r: any) => r.t.id)) as Promise<string[]>;
    await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(50);
    const rowY = (id: string, frac = .5) => page.evaluate(([i, f]) => { const el = [...document.querySelectorAll('#gridRows .row')].find((r: any) => r.dataset.id === i)!; const r = el.getBoundingClientRect(); return { x: r.left + 200, y: r.top + r.height * (f as number) }; }, [id, frac] as const);
    const from = await rowY('t22'), to = await rowY('t21', .15);
    await drag(page, from, to, { mid: async () => { await page.screenshot({ path: out('m_reorder.png') }); } });
    let o = await order(); ok(o.indexOf('t22') < o.indexOf('t21'), 'grid row reordered', o.slice(7, 11));
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    const from2 = await rowY('t22'), g3 = await rowY('g1', .5);
    await drag(page, from2, g3);
    eq((await task(page, 't22')).parent, 'g1', 'row dropped into another group');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    await ensureVisible(page, 't22');
    const bz2 = await zone(page, 't22', 'move'), r21 = await page.evaluate(() => { const el = [...document.querySelectorAll('#gridRows .row')].find((r: any) => r.dataset.id === 't21')!; return el.getBoundingClientRect().top + 4; });
    await page.keyboard.down('Control');
    await drag(page, bz2, { x: bz2.x, y: r21 });
    await page.keyboard.up('Control');
    o = await order(); ok(o.indexOf('t22') < o.indexOf('t21'), 'Ctrl+drag on a bar reorders', o.slice(7, 11));
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
    // a group can't be dropped in its own subtree
    const gF = await rowY('g2'), gT = await rowY('t21', .5);
    await drag(page, gF, gT);
    eq((await task(page, 'g2')).parent, null, 'group cannot be moved into itself');
  });

  await section('Auto-scroll', async () => {
    await ensureVisible(page, 't21');
    z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
    const sl0 = await page.evaluate(() => document.querySelector('#scroller')!.scrollLeft);
    await page.mouse.move(z.x, z.y); await page.mouse.down(); await page.mouse.move(z.x + 40, z.y, { steps: 3 }); await page.mouse.move(1490, z.y, { steps: 6 });
    await page.waitForTimeout(700);
    await page.mouse.up(); await page.waitForTimeout(60);
    const sl1 = await page.evaluate(() => document.querySelector('#scroller')!.scrollLeft);
    ok(sl1 > sl0 + 100, 'timeline auto-scrolls at the right edge', { sl0, sl1 });
    t1 = await task(page, 't21'); ok(t1.start - t0.start > (1490 - z.x) / p, 'bar followed past the initial viewport', t1.start - t0.start);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Grid editing', async () => {
    await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; }); await page.waitForTimeout(40);
    const cell = (f: string) => page.evaluate(([i, ff]) => { const r = [...document.querySelectorAll('#gridRows .row')].find((r: any) => r.dataset.id === i)!.querySelector(`[data-f="${ff}"]`)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ['t21', f]);
    const edit = async (f: string, v: string) => { const c = await cell(f); await page.mouse.dblclick(c.x, c.y); await page.waitForTimeout(40); await page.keyboard.press('Control+a'); await page.keyboard.type(v); await page.keyboard.press('Enter'); await page.waitForTimeout(40); };
    t0 = await task(page, 't21');
    await edit('dur', '10'); t1 = await task(page, 't21'); eq(t1.end - t1.start + 1, 10, 'editing duration moves end');
    await edit('start', await page.evaluate((n) => ganttApp.dates.fr(n), t0.start + 7)); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t1.start + 1], [7, 10], 'editing start keeps duration');
    await edit('end', await page.evaluate((n) => ganttApp.dates.fr(n), t0.start + 8)); t1 = await task(page, 't21'); eq(t1.end - t1.start + 1, 2, 'editing end changes duration');
    await edit('start', '99/99/2026');
    ok(await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => /Date invalide/.test(t.textContent!))), 'bad date refused');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  });

  await section('Collapse / filter / zoom', async () => {
    await page.click('#bCollapse'); await page.waitForTimeout(40);
    eq(await page.evaluate(() => ganttApp.state.rows.length), 4, 'collapse all');
    await page.click('#bExpand'); await page.waitForTimeout(40);
    await page.fill('#search', 'ines'); await page.waitForTimeout(40);
    const f = await page.evaluate(() => ganttApp.state.rows.map((r: any) => r.t.id)) as string[];
    ok(f.includes('t122') && f.includes('t41') && !f.includes('t21'), 'filter by owner, accent-insensitive', f);
    await page.fill('#search', ''); await page.waitForTimeout(40);
    const pp0 = await ppd(page);
    await page.keyboard.down('Control'); await page.mouse.move(1000, 400); await page.mouse.wheel(0, -300); await page.keyboard.up('Control'); await page.waitForTimeout(120);
    ok((await ppd(page)) > pp0, 'Ctrl+wheel zooms in', await ppd(page));
    for (const zz of ['day', 'week', 'month', 'quarter']) { await page.click(`#zoomSeg [data-z=${zz}]`); await page.waitForTimeout(50); eq(await page.evaluate(() => (document.querySelector('#zoomSeg .on') as HTMLElement).dataset.z), zz, 'zoom ' + zz); }
    await page.click('#bFit'); await page.waitForTimeout(60);
    ok(await page.evaluate(() => { const { view: V, state: S } = ganttApp; const e = ganttApp.projectExtent(); const sc = document.querySelector('#scroller')!; const a = (e.min - V.start) * S.ppd, b = (e.max + 1 - V.start) * S.ppd; return a >= sc.scrollLeft && b <= sc.scrollLeft + ganttApp.layout.vpW(); }), 'fit shows the whole project');
    await page.click('#bToday'); await page.waitForTimeout(60);
    ok(await page.evaluate(() => { const { view: V, state: S } = ganttApp; const sc = document.querySelector('#scroller')!; const x = (ganttApp.dates.todayN() - V.start) * S.ppd; return x >= sc.scrollLeft && x <= sc.scrollLeft + ganttApp.layout.vpW(); }), 'today button brings today on screen');
    // splitter
    const gw0 = await page.evaluate(() => ganttApp.state.gw);
    await drag(page, { x: gw0, y: 500 }, { x: gw0 + 120, y: 500 });
    eq(await page.evaluate(() => ganttApp.state.gw), gw0 + 120, 'splitter resizes');
    const hAl = await page.evaluate(() => Math.round(document.querySelector('#hdrWrap')!.getBoundingClientRect().left - document.querySelector('#chartWrap')!.getBoundingClientRect().left));
    eq(hAl, 0, 'header and chart stay aligned after splitter');
  });

  await ctx.close();
});
