// SUPERSEDED by tests/e2e (Playwright Test, same 234 checks); kept only until the first commit, then to be removed.
// End-to-end test of gantt.html from file:// with REAL pointer input.
import { chromium, webkit, firefox } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
// [legacy port] page URL from GANTT_URL, default: the file:// URL of the project's gantt.html
const URL_ = process.env.GANTT_URL || 'file:///D:/workspace/planning/gantt.html';
const here = new URL('.', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const OUT = here + 'shots/'; mkdirSync(OUT, { recursive: true });
const engine = process.argv[2] || 'chrome';
const isChromium = engine === 'chrome' || engine === 'msedge';
const browser = engine === 'webkit' ? await webkit.launch() : engine === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: engine, headless: true });
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, extra) => { if (c) { pass++; console.log('  ok  ' + name); } else { fail++; failures.push(name); console.log('FAIL  ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b });
const errs = [];

async function fresh(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, timezoneId: opts.tz || 'Europe/Paris', locale: 'fr-FR', acceptDownloads: true, hasTouch: !!opts.touch });
  const page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(URL_); await page.waitForTimeout(200);
  await page.evaluate(() => { document.querySelector('#zoomSeg [data-z=week]').click(); });
  await page.waitForTimeout(80);
  return { ctx, page };
}
const task = (page, id) => page.evaluate(i => { const t = ganttApp.project.tasks.find(x => x.id === i); return t ? { start: t.start, end: t.end, progress: t.progress, parent: t.parent, kind: t.kind } : null; }, id);
const undoLen = page => page.evaluate(() => ganttApp.state.undo.length);
const ppd = page => page.evaluate(() => ganttApp.state.ppd);
/** client-space box of a sub-zone of a bar */
async function zone(page, id, z) {
  return page.evaluate(([i, zz]) => {
    const g = [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === i); if (!g) return null;
    const el = g.querySelector(`[data-z="${zz}"]`); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, [id, z]);
}
async function ensureVisible(page, id) {
  await page.evaluate(i => {
    const app = ganttApp, t = app.project.tasks.find(x => x.id === i);
    const sc = document.querySelector('#scroller'), r = app.state.rowIndex.get(i);
    sc.scrollTop = Math.max(0, r * 34 - 200);
    sc.scrollLeft = Math.max(0, (t.start - V.start) * app.state.ppd - 200);
  }, id);
  await page.waitForTimeout(60);
}
async function drag(page, from, to, opts = {}) {
  await page.mouse.move(from.x, from.y); await page.waitForTimeout(20);
  await page.mouse.down();
  const steps = opts.steps || 8;
  for (let i = 1; i <= steps; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await page.waitForTimeout(16); }
  await page.waitForTimeout(30);
  if (opts.mid) await opts.mid();
  if (!opts.noUp) await page.mouse.up();
  await page.waitForTimeout(40);
}
const section = s => console.log('\n— ' + s);

/* ---------------------------------------------------------------- */
section('Load');
{
  const { ctx, page } = await fresh();
  eq(await page.evaluate(() => ganttApp.project.tasks.length), 22, 'sample project loaded');
  ok((await page.evaluate(() => document.querySelectorAll('#lyDeps .dep').length)) > 5, 'dependency arrows drawn');
  ok(await page.evaluate(() => [...document.querySelectorAll('.h-bot')].some(e => /^S\d+/.test(e.textContent))), 'ISO week labels in header');
  // rows aligned between grid and chart
  const al = await page.evaluate(() => { const id = 't21'; const row = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === id).getBoundingClientRect(); const bar = [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === id).querySelector('[data-z=move]').getBoundingClientRect(); return { r: row.top + row.height / 2, b: bar.top + bar.height / 2 }; });
  ok(Math.abs(al.r - al.b) <= 1.01, 'grid row and bar are vertically aligned', al);

  section('Move');
  await ensureVisible(page, 't21');
  let t0 = await task(page, 't21'); let z = await zone(page, 't21', 'move'); const p = await ppd(page);
  let midModel, ghost, flt, hi, cursorBody;
  await drag(page, z, { x: z.x + p * 3, y: z.y }, { mid: async () => {
    midModel = await task(page, 't21');
    [ghost, flt, hi, cursorBody] = await page.evaluate(() => [document.querySelectorAll('.ghost').length, document.querySelector('#float').textContent, !!document.querySelector('#hOv rect'), getComputedStyle(document.querySelector('#chart')).cursor]);
    await page.screenshot({ path: OUT + 'e_move.png' });
  } });
  let t1 = await task(page, 't21');
  eq(midModel.start, t0.start, 'model untouched during drag');
  ok(ghost >= 1, 'ghost of the original position shown');
  ok(/→/.test(flt) && /\dj|\d j/.test(flt), 'floating label shows start → end and duration', flt);
  ok(hi, 'target column highlighted in header');
  eq(cursorBody, 'grabbing', 'cursor is grabbing during move');
  eq([t1.start - t0.start, t1.end - t0.end], [3, 3], 'bar moved +3 days');
  ok(await page.evaluate(() => document.querySelectorAll('.ghost').length === 0 && document.querySelector('#float').style.display === 'none'), 'feedback cleaned up after drop');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(30);
  eq((await task(page, 't21')).start, t0.start, 'Ctrl+Z restores move');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(30);
  eq((await task(page, 't21')).start, t0.start + 3, 'Ctrl+Y redoes move');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(30);

  section('Cursors');
  z = await zone(page, 't21', 'move'); await page.mouse.move(z.x, z.y); await page.waitForTimeout(40);
  eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [z.x, z.y]), 'grab', 'body cursor grab');
  let zr = await zone(page, 't21', 'r');
  eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [zr.x, zr.y]), 'ew-resize', 'edge cursor ew-resize');
  ok(zr.w >= 10, 'edge hit zone ≥ 10px', zr.w);

  section('Resize edges');
  t0 = await task(page, 't21'); zr = await zone(page, 't21', 'r');
  await drag(page, zr, { x: zr.x + p * 2, y: zr.y });
  t1 = await task(page, 't21'); eq([t1.start, t1.end - t0.end], [t0.start, 2], 'right edge +2 days');
  let zl = await zone(page, 't21', 'l');
  await drag(page, zl, { x: zl.x - p * 4, y: zl.y });
  let t2 = await task(page, 't21'); eq([t2.start - t0.start, t2.end], [-4, t1.end], 'left edge -4 days');
  zr = await zone(page, 't21', 'r');
  await drag(page, zr, { x: 720, y: zr.y }, { steps: 3 });
  t2 = await task(page, 't21'); eq(t2.end, t2.start, 'cannot shrink below 1 day');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(30);

  section('1-day bar');
  await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't13'); t.end = t.start; ganttApp.reindex(); });
  await ensureVisible(page, 't13');
  const w = await page.evaluate(() => +[...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === 't13').dataset.w);
  ok(w < 26, 'bar is short at this zoom', w);
  let bz = await zone(page, 't13', 'move'); await page.mouse.move(bz.x, bz.y); await page.waitForTimeout(150);
  await page.screenshot({ path: OUT + 'f_short.png', clip: { x: 640, y: 170, width: 700, height: 300 } });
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

  section('Progress handle');
  await ensureVisible(page, 't21');
  let zp = await zone(page, 't21', 'prog'); const bw = (await zone(page, 't21', 'move')).w + 14;
  await page.mouse.move(zp.x, zp.y); await page.waitForTimeout(40);
  await drag(page, zp, { x: zp.x + bw * .3, y: zp.y });
  t1 = await task(page, 't21'); ok(t1.progress === 45 || t1.progress === 50 || t1.progress === 40, 'progress handle drags (15 → ~45)', t1.progress);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);

  section('Keyboard nudge');
  z = await zone(page, 't21', 'move'); await page.mouse.click(z.x, z.y); await page.waitForTimeout(40);
  t0 = await task(page, 't21');
  await page.keyboard.press('ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [1, 1], '→ moves 1 day');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [-1, -1], '← moves back');
  await page.keyboard.press('Shift+ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [-1, 0], 'Shift+→ resizes end');
  await page.keyboard.press('Alt+ArrowRight'); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t0.end], [0, 0], 'Alt+→ resizes start');
  ok(page.url().endsWith('gantt.html'), 'Alt+arrow did not navigate history');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z');
  eq((await task(page, 't21')).start, t0.start, 'every nudge undoable');

  section('Escape mid-drag');
  z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
  const before = await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === 't21').getAttribute('transform'));
  const u0 = await undoLen(page);
  await drag(page, z, { x: z.x + p * 6, y: z.y }, { noUp: true });
  const movedTf = await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === 't21').getAttribute('transform'));
  ok(movedTf !== before, 'bar visually moved before Escape');
  await page.keyboard.press('Escape'); await page.waitForTimeout(40);
  await page.mouse.up(); await page.waitForTimeout(40);
  eq(await task(page, 't21'), t0, 'Escape: model unchanged');
  eq(await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === 't21').getAttribute('transform')), before, 'Escape: bar back at origin');
  eq(await undoLen(page), u0, 'Escape: no undo entry');
  ok(await page.evaluate(() => !document.body.classList.contains('dragging')), 'Escape: drag state cleared');

  section('Snapping');
  z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
  let guide = false;
  await page.mouse.move(z.x, z.y); await page.keyboard.down('Alt');
  await drag(page, z, { x: z.x + p * 5, y: z.y }, { mid: async () => { guide = await page.evaluate(() => !!document.querySelector('.guide')); } });
  await page.keyboard.up('Alt');
  t1 = await task(page, 't21');
  eq(await page.evaluate(n => dow(n), t1.start), 0, 'Alt snaps start on a Monday'); ok(guide, 'guide line shown (week)'); eq(t1.end - t1.start, t0.end - t0.start, 'Alt keeps duration');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  // Shift: snap right edge of t22 on the start of the "Revue client" marker region: target = another task edge
  await ensureVisible(page, 't22'); zr = await zone(page, 't22', 'r');
  const tgt = (await task(page, 't21')).end + 1; t0 = await task(page, 't22');
  const dpx = (tgt - (t0.end + 1)) * p + 4;     // 4px off the true edge
  await page.keyboard.down('Shift');
  guide = false;
  await drag(page, zr, { x: zr.x + dpx, y: zr.y }, { mid: async () => { guide = await page.evaluate(() => !!document.querySelector('.guide')); } });
  await page.keyboard.up('Shift');
  t1 = await task(page, 't22'); eq(t1.end + 1, tgt, 'Shift snaps edge to another task edge'); ok(guide, 'guide line shown (magnet)');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);

  section('Draw');
  const cnt0 = await page.evaluate(() => ganttApp.project.tasks.length);
  const fillerY = await page.evaluate(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 9999; }); await page.waitForTimeout(60);
  const y2 = await page.evaluate(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });
  let flt2 = '';
  await drag(page, { x: 1000, y: y2 }, { x: 1000 + p * 5, y: y2 }, { mid: async () => { flt2 = await page.evaluate(() => document.querySelector('#float').textContent); await page.screenshot({ path: OUT + 'g_draw.png' }); } });
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0 + 1, 'draw creates a task');
  ok(await page.evaluate(() => document.activeElement.classList.contains('cell-input')), 'inline rename opened on the new task');
  await page.keyboard.type('Tâche dessinée'); await page.keyboard.press('Enter'); await page.waitForTimeout(30);
  const nw = await page.evaluate(() => { const t = ganttApp.project.tasks.at(-1); return { name: t.name, d: t.end - t.start + 1, parent: t.parent }; });
  eq(nw.name, 'Tâche dessinée', 'inline rename committed'); ok(nw.d >= 5 && nw.d <= 6, 'drawn duration ~5-6 days', nw); ok(/→/.test(flt2), 'draw shows dates');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  // Set the dates of a task that has none
  await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't43'); t.start = t.end = null; ganttApp.reindex(); });
  const rowT43 = await page.evaluate(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return r.top + ganttApp.state.rowIndex.get('t43') * 34 + 17; });
  await drag(page, { x: 900, y: rowT43 }, { x: 900 + p * 3, y: rowT43 });
  const nd = await task(page, 't43'); ok(nd.start != null && nd.end - nd.start >= 3, 'draw sets the dates of an undated task', nd);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0, 'no extra task when dating an undated one');
  // Double-click quick add
  const y3 = await page.evaluate(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return r.top + (ganttApp.state.rows.length + 1) * 34 + 17; });
  await page.mouse.dblclick(1100, y3); await page.waitForTimeout(60);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt0 + 1, 'double-click adds a task');
  await page.keyboard.press('Escape'); await page.waitForTimeout(30);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(30);

  section('Dependencies & push');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(50);
  await ensureVisible(page, 't22');
  const nDeps = await page.evaluate(() => ganttApp.project.deps.length);
  z = await zone(page, 't21', 'move'); await page.mouse.move(z.x, z.y); await page.waitForTimeout(100);
  const dot = await zone(page, 't21', 'dep');
  const tgtZ = await zone(page, 't23', 'move');
  await drag(page, dot, tgtZ, { mid: async () => { await page.screenshot({ path: OUT + 'h_dep.png' }); } });
  eq(await page.evaluate(() => ganttApp.project.deps.length), nDeps + 1, 'drag from dot creates a dependency');
  const pushed = await task(page, 't23'), pred = await task(page, 't21');
  ok(pushed.start >= pred.end + 1, 'new link pushes successor past predecessor', { pushed, pred });
  // cycle
  await page.mouse.move(tgtZ.x, tgtZ.y); await page.waitForTimeout(60);
  const t23z = await zone(page, 't23', 'move'); await page.mouse.move(t23z.x, t23z.y); await page.waitForTimeout(100);
  const dot23 = await zone(page, 't23', 'dep'), t21z = await zone(page, 't21', 'move');
  await drag(page, dot23, t21z);
  eq(await page.evaluate(() => ganttApp.project.deps.length), nDeps + 1, 'cycle refused');
  ok(await page.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /boucle/.test(t.textContent))), 'cycle message shown');
  // push when predecessor moves
  const p22 = await zone(page, 't22', 'move'); const s23 = await task(page, 't23'); const s22 = await task(page, 't22');
  await drag(page, p22, { x: p22.x + p * 4, y: p22.y });
  const a23 = await task(page, 't23'); const a22 = await task(page, 't22');
  eq(a22.start - s22.start, 4, 'predecessor moved');
  ok(a23.start >= a22.end + 1, 'successor pushed by auto-shift', { a22, a23 });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  // Select & delete an arrow
  const arrow = await page.evaluate(() => { const g = [...document.querySelectorAll('#lyDeps .dep')].find(d => { const dep = ganttApp.project.deps.find(x => x.id === d.dataset.id); return dep.from === 't22' && dep.to === 't23'; }); const p = g.querySelector('.dep-line'); const pt = p.getPointAtLength(p.getTotalLength() * .35); const m = p.getScreenCTM(); return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f, id: g.dataset.id }; });
  await page.mouse.click(arrow.x, arrow.y); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.state.selDep), arrow.id, 'click selects an arrow');
  await page.screenshot({ path: OUT + 'i_arrow.png' });
  await page.keyboard.press('Delete'); await page.waitForTimeout(40);
  ok(await page.evaluate(id => !ganttApp.project.deps.some(d => d.id === id), arrow.id), 'Delete removes the arrow');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);

  section('Milestone');
  await ensureVisible(page, 'm1');
  const c0 = await page.evaluate(() => ganttApp.project.tasks.length);
  await page.evaluate(() => { ganttApp.state.sel.clear(); }); await page.click('#bAddMs'); await page.waitForTimeout(60);
  await page.keyboard.type('Jalon test'); await page.keyboard.press('Enter'); await page.waitForTimeout(40);
  const ms = await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.name === 'Jalon test'); return { id: t.id, kind: t.kind, s: t.start, e: t.end }; });
  eq([ms.kind, ms.s === ms.e], ['milestone', true], 'milestone added with zero duration');
  ok(await page.evaluate(id => [...document.querySelectorAll('#lyBars .bar.ms')].some(b => b.dataset.id === id), ms.id), 'milestone drawn as diamond');
  await ensureVisible(page, ms.id);
  const mz = await zone(page, ms.id, 'move');
  await drag(page, mz, { x: mz.x + p * 2, y: mz.y });
  const ms2 = await task(page, ms.id); eq([ms2.start - ms.s, ms2.end - ms.e], [2, 2], 'milestone draggable');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(30);

  section('Markers');
  await ensureVisible(page, 't21');
  const mk0 = await page.evaluate(() => ganttApp.project.markers.length);
  const hr = await page.evaluate(() => { const r = document.querySelector('#hdr').getBoundingClientRect(); return { top: r.top }; });
  await page.mouse.dblclick(1200, hr.top + 12); await page.waitForTimeout(80);
  eq(await page.evaluate(() => ganttApp.project.markers.length), mk0 + 1, 'double-click header adds a marker');
  ok(await page.evaluate(() => ganttApp.state.panel.mode === 'marker'), 'marker editor opened');
  await page.keyboard.type('Livraison'); await page.keyboard.press('Tab'); await page.waitForTimeout(50);
  const mk = await page.evaluate(() => { const m = ganttApp.project.markers.at(-1); return { id: m.id, label: m.label, date: m.date }; });
  eq(mk.label, 'Livraison', 'marker label edited');
  await page.screenshot({ path: OUT + 'j_marker.png' });
  const pill = await page.evaluate(id => { const r = [...document.querySelectorAll('#hPills .pill')].find(g => g.dataset.mid === id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, mk.id);
  await drag(page, pill, { x: pill.x + p * 3, y: pill.y });
  eq(await page.evaluate(id => ganttApp.project.markers.find(m => m.id === id).date, mk.id), mk.date + 3, 'marker dragged by its pill');
  const line = await page.evaluate(id => { const r = [...document.querySelectorAll('.mk-hit')].find(g => g.dataset.mid === id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: 500 }; }, mk.id);
  await drag(page, line, { x: line.x - p * 2, y: 500 });
  eq(await page.evaluate(id => ganttApp.project.markers.find(m => m.id === id).date, mk.id), mk.date + 1, 'marker dragged by its line');
  // today toggle
  await page.click('#mkBack'); await page.waitForTimeout(40);
  await page.click('#mkToday'); await page.waitForTimeout(40);
  ok(await page.evaluate(() => ![...document.querySelectorAll('#hPills .pill')].some(g => g.dataset.mid === '__today')), "Aujourd'hui can be switched off");
  await page.click('#mkToday'); await page.waitForTimeout(40);
  await page.screenshot({ path: OUT + 'k_markers_panel.png' });
  await page.click('#panelClose'); await page.waitForTimeout(40);

  section('Double-clicks');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await ensureVisible(page, 't21');
  const nDbl = await page.evaluate(() => ganttApp.project.tasks.length);
  const dz = await zone(page, 't21', 'move'); await page.mouse.dblclick(dz.x, dz.y); await page.waitForTimeout(80);
  eq(await page.evaluate(() => [ganttApp.state.panel.mode, ganttApp.state.panel.id]), ['task', 't21'], 'double-click on a bar opens its details');
  eq(await page.evaluate(() => ganttApp.project.tasks.length), nDbl, 'double-click on a bar adds nothing');
  await page.screenshot({ path: OUT + 'k2_panel.png' });
  await page.fill('#panelBody [data-f=name]', 'Maquettes UX v2'); await page.keyboard.press('Tab'); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.project.tasks.find(t => t.id === 't21').name), 'Maquettes UX v2', 'panel edits the task');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.f === 'kind'), 'panel keeps focus while tabbing');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  await page.click('#panelClose'); await page.waitForTimeout(40);
  await page.evaluate(id => { const m = ganttApp.project.markers.find(x => x.id === id); const sc = document.querySelector('#scroller'); sc.scrollLeft = Math.max(0, (m.date - V.start) * ganttApp.state.ppd - 300); }, mk.id); await page.waitForTimeout(60);
  const ln = await page.evaluate(id => { const r = [...document.querySelectorAll('.mk-hit')].find(g => g.dataset.mid === id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: 780 }; }, mk.id);
  await page.mouse.dblclick(ln.x, ln.y); await page.waitForTimeout(80);
  eq(await page.evaluate(() => [ganttApp.state.panel.mode]), ['marker'], 'double-click on a marker line opens its editor');
  await page.click('#panelClose'); await page.waitForTimeout(40);
  const pl = await page.evaluate(id => { const r = [...document.querySelectorAll('#hPills .pill')].find(g => g.dataset.mid === id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, mk.id);
  await page.mouse.dblclick(pl.x, pl.y); await page.waitForTimeout(80);
  eq(await page.evaluate(id => [ganttApp.state.panel.mode, ganttApp.state.panel.id === id], mk.id), ['marker', true], 'double-click on a marker pill opens its editor');
  await page.click('#panelClose'); await page.waitForTimeout(40);

  section('Multi-selection');
  await ensureVisible(page, 't21');
  const a = await zone(page, 't21', 'move'), b0 = await zone(page, 't22', 'move');
  await page.mouse.click(1400, 800 - 500 > 0 ? a.y + 34 * 8 : 0); await page.waitForTimeout(20);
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
  await drag(page, { x: a2.x - 150, y: a2.y - 12 }, { x: c2.x + 60, y: c2.y + 8 }, { mid: async () => { await page.screenshot({ path: OUT + 'l_rubber.png' }); } });
  await page.keyboard.up('Shift');
  const rs = await page.evaluate(() => [...ganttApp.state.sel].sort());
  ok(['t21', 't22', 't23'].every(x => rs.includes(x)), 'rubber band selects bars', rs);
  await page.keyboard.press('Escape');

  section('Vertical reorder');
  const order = () => page.evaluate(() => ganttApp.state.rows.map(r => r.t.id));
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(50);
  const rowY = (id, frac = .5) => page.evaluate(([i, f]) => { const el = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === i); const r = el.getBoundingClientRect(); return { x: r.left + 200, y: r.top + r.height * f }; }, [id, frac]);
  const from = await rowY('t22'), to = await rowY('t21', .15);
  await drag(page, from, to, { mid: async () => { await page.screenshot({ path: OUT + 'm_reorder.png' }); } });
  let o = await order(); ok(o.indexOf('t22') < o.indexOf('t21'), 'grid row reordered', o.slice(7, 11));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  const from2 = await rowY('t22'), g3 = await rowY('g1', .5);
  await drag(page, from2, g3);
  eq((await task(page, 't22')).parent, 'g1', 'row dropped into another group');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  await ensureVisible(page, 't22');
  const bz2 = await zone(page, 't22', 'move'), r21 = await page.evaluate(() => { const el = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === 't21'); return el.getBoundingClientRect().top + 4; });
  await page.keyboard.down('Control');
  await drag(page, bz2, { x: bz2.x, y: r21 });
  await page.keyboard.up('Control');
  o = await order(); ok(o.indexOf('t22') < o.indexOf('t21'), 'Ctrl+drag on a bar reorders', o.slice(7, 11));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);
  // a group can't be dropped in its own subtree
  const gF = await rowY('g2'), gT = await rowY('t21', .5);
  await drag(page, gF, gT);
  eq((await task(page, 'g2')).parent, null, 'group cannot be moved into itself');

  section('Auto-scroll');
  await ensureVisible(page, 't21');
  z = await zone(page, 't21', 'move'); t0 = await task(page, 't21');
  const sl0 = await page.evaluate(() => document.querySelector('#scroller').scrollLeft);
  await page.mouse.move(z.x, z.y); await page.mouse.down(); await page.mouse.move(z.x + 40, z.y, { steps: 3 }); await page.mouse.move(1490, z.y, { steps: 6 });
  await page.waitForTimeout(700);
  await page.mouse.up(); await page.waitForTimeout(60);
  const sl1 = await page.evaluate(() => document.querySelector('#scroller').scrollLeft);
  ok(sl1 > sl0 + 100, 'timeline auto-scrolls at the right edge', { sl0, sl1 });
  t1 = await task(page, 't21'); ok(t1.start - t0.start > (1490 - z.x) / p, 'bar followed past the initial viewport', t1.start - t0.start);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(40);

  section('Grid editing');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(40);
  const cell = f => page.evaluate(([i, ff]) => { const r = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === i).querySelector(`[data-f="${ff}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ['t21', f]);
  const edit = async (f, v) => { const c = await cell(f); await page.mouse.dblclick(c.x, c.y); await page.waitForTimeout(40); await page.keyboard.press('Control+a'); await page.keyboard.type(v); await page.keyboard.press('Enter'); await page.waitForTimeout(40); };
  t0 = await task(page, 't21');
  await edit('dur', '10'); t1 = await task(page, 't21'); eq(t1.end - t1.start + 1, 10, 'editing duration moves end');
  await edit('start', await page.evaluate(n => fr(n), t0.start + 7)); t1 = await task(page, 't21'); eq([t1.start - t0.start, t1.end - t1.start + 1], [7, 10], 'editing start keeps duration');
  await edit('end', await page.evaluate(n => fr(n), t0.start + 8)); t1 = await task(page, 't21'); eq(t1.end - t1.start + 1, 2, 'editing end changes duration');
  await edit('start', '99/99/2026');
  ok(await page.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /Date invalide/.test(t.textContent))), 'bad date refused');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(40);

  section('Collapse / filter / zoom');
  await page.click('#bCollapse'); await page.waitForTimeout(40);
  eq(await page.evaluate(() => ganttApp.state.rows.length), 4, 'collapse all');
  await page.click('#bExpand'); await page.waitForTimeout(40);
  await page.fill('#search', 'ines'); await page.waitForTimeout(40);
  const f = await page.evaluate(() => ganttApp.state.rows.map(r => r.t.id));
  ok(f.includes('t122') && f.includes('t41') && !f.includes('t21'), 'filter by owner, accent-insensitive', f);
  await page.fill('#search', ''); await page.waitForTimeout(40);
  const pp0 = await ppd(page);
  await page.keyboard.down('Control'); await page.mouse.move(1000, 400); await page.mouse.wheel(0, -300); await page.keyboard.up('Control'); await page.waitForTimeout(120);
  ok((await ppd(page)) > pp0, 'Ctrl+wheel zooms in', await ppd(page));
  for (const z of ['day', 'week', 'month', 'quarter']) { await page.click(`#zoomSeg [data-z=${z}]`); await page.waitForTimeout(50); eq(await page.evaluate(() => document.querySelector('#zoomSeg .on').dataset.z), z, 'zoom ' + z); }
  await page.click('#bFit'); await page.waitForTimeout(60);
  ok(await page.evaluate(() => { const e = projectExtent(); const sc = document.querySelector('#scroller'); const a = (e.min - V.start) * S.ppd, b = (e.max + 1 - V.start) * S.ppd; return a >= sc.scrollLeft && b <= sc.scrollLeft + vpW(); }), 'fit shows the whole project');
  await page.click('#bToday'); await page.waitForTimeout(60);
  ok(await page.evaluate(() => { const sc = document.querySelector('#scroller'); const x = (todayN() - V.start) * S.ppd; return x >= sc.scrollLeft && x <= sc.scrollLeft + vpW(); }), 'today button brings today on screen');
  // splitter
  const gw0 = await page.evaluate(() => ganttApp.state.gw);
  await drag(page, { x: gw0, y: 500 }, { x: gw0 + 120, y: 500 });
  eq(await page.evaluate(() => ganttApp.state.gw), gw0 + 120, 'splitter resizes');
  const hAl = await page.evaluate(() => Math.round(document.querySelector('#hdrWrap').getBoundingClientRect().left - document.querySelector('#chartWrap').getBoundingClientRect().left));
  eq(hAl, 0, 'header and chart stay aligned after splitter');
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('Save / reload / open round-trip');
{
  const saved = [];
  const { ctx, page } = await fresh({ init: `window.__writes=[];window.__pickers=0;window.showSaveFilePicker=async o=>{window.__pickers++;window.__sugg=o.suggestedName;return{name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})}};` });
  // make some changes of every kind first
  await page.evaluate(() => { ganttApp.state.sel.clear(); });
  await page.click('#bAddMs'); await page.waitForTimeout(40); await page.keyboard.type('Jalon <b>x</b> & "y"'); await page.keyboard.press('Enter'); await page.waitForTimeout(40);
  ok(await page.evaluate(() => document.querySelector('#dirtyDot').classList.contains('on')), 'dirty indicator on after edit');
  await page.keyboard.press('Control+s'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => !document.querySelector('#dirtyDot').classList.contains('on')), 'dirty indicator off after save');
  eq(await page.evaluate(() => window.__pickers), 1, 'file picker used on first save');
  ok((await page.evaluate(() => window.__sugg)).endsWith('.gantt.json'), 'file name is <project>.gantt.json');
  await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't21'); }); await page.keyboard.press('Control+s'); await page.waitForTimeout(100);
  eq(await page.evaluate(() => [window.__pickers, window.__writes.length]), [1, 2], 'second save overwrites without a picker');
  const json = await page.evaluate(() => window.__writes.at(-1));
  writeFileSync(OUT + 'saved.gantt.json', json);
  const doc = JSON.parse(json); eq(doc.version, 1, 'schema version in file');
  ok(/^\d{4}-\d{2}-\d{2}$/.test(doc.tasks[1].start), 'file dates are ISO');
  // Reload: autosave restores
  await page.reload(); await page.waitForTimeout(250);
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'autosave restores identical project after reload');
  ok(await page.evaluate(() => !isDirty()), 'not dirty after restoring a saved project');
  // Clear, then open the JSON through the input
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(250);
  await page.setInputFiles('#fileInput', OUT + 'saved.gantt.json'); await page.waitForTimeout(200);
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'opening the JSON gives an identical project');
  ok(await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.name.includes('<b>')); return !!t; }) && await page.evaluate(() => !document.querySelector('#gridRows b')), 'user text is escaped in the grid');
  // Undo stack reset & edit after open
  eq(await undoLen(page), 0, 'undo history reset on open');
  // Invalid files
  const bad = [['{"nope":1}', /version/], ['not json', /JSON/], ['{"version":99,"tasks":[]}', /plus récente/], ['{"version":1,"tasks":[{"id":"a","name":"x","start":"2026-13-45","end":"2026-13-46"}]}', /invalide/], ['{"version":1,"tasks":[{"id":"a","name":"a","start":"2026-01-01","end":"2026-01-02"},{"id":"b","name":"b","start":"2026-01-01","end":"2026-01-02"}],"dependencies":[{"from":"a","to":"b"},{"from":"b","to":"a"}]}', /boucle/]];
  for (const [c, re] of bad) {
    writeFileSync(OUT + 'bad.json', c);
    await page.setInputFiles('#fileInput', OUT + 'bad.json'); await page.waitForTimeout(120);
    const msg = await page.evaluate(() => { const v = document.querySelector('#modalBack').style.display === 'flex' ? document.querySelector('#modalBody').textContent : null; return v; });
    ok(msg && re.test(msg), 'invalid file refused: ' + c.slice(0, 26), msg);
    await page.evaluate(() => document.querySelector('#modalFoot button').click()); await page.waitForTimeout(30);
    eq(await page.evaluate(() => ganttApp.serialize()), json, 'project kept after invalid file');
  }
  // XSS through a file
  const evil = { version: 1, name: '<img src=x onerror=window.__x=1>', start: '2026-01-05', tasks: [{ id: 'a"><img src=x onerror=window.__x=2>', name: '<img src=x onerror=window.__x=3>', owner: '<svg onload=window.__x=4>', start: '2026-01-05', end: '2026-01-09', color: 'red"><script>window.__x=5</script>', notes: '<b>' }], markers: [{ id: 'mk', label: '<img src=x onerror=window.__x=6>', date: '2026-01-06', color: '"><img src=x onerror=window.__x=7>', style: '"><img>' }] };
  writeFileSync(OUT + 'evil.json', JSON.stringify(evil));
  await page.setInputFiles('#fileInput', OUT + 'evil.json'); await page.waitForTimeout(250);
  const z = await page.evaluate(() => { document.querySelector('#bFit').click(); return true; }); await page.waitForTimeout(150);
  await page.evaluate(() => { ganttApp.state.sel.add(ganttApp.project.tasks[0].id); document.querySelector('#bDetails').click(); }); await page.waitForTimeout(100);
  eq(await page.evaluate(() => [window.__x ?? null, document.querySelectorAll('#gridRows img, #hPills img, #lyBars img, #panelBody img, #gridRows svg[onload]').length]), [null, 0], 'no HTML injection from a crafted file');
  await ctx.close();

  // Download fallback
  const f2 = await fresh({ init: `delete window.showSaveFilePicker; window.showSaveFilePicker=undefined;` });
  const [dl] = await Promise.all([f2.page.waitForEvent('download'), f2.page.keyboard.press('Control+s')]);
  ok(dl.suggestedFilename() === 'Refonte du portail client.gantt.json', 'fallback download used without File System Access', dl.suggestedFilename());
  const dlPath = OUT + 'dl.gantt.json'; await dl.saveAs(dlPath);
  eq(readFileSync(dlPath, 'utf8'), await f2.page.evaluate(() => ganttApp.serialize()), 'downloaded content matches');
  // drag & drop open
  const dropped = await f2.page.evaluate(async txt => { const dt = new DataTransfer(); dt.items.add(new File([txt], 'x.gantt.json', { type: 'application/json' })); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); const shown = document.querySelector('#dropZone').style.display; window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 200)); return { shown, name: ganttApp.project.name, n: ganttApp.project.tasks.length }; }, json);
  eq(dropped.shown, 'flex', 'drop zone appears'); eq(dropped.n, 23, 'drag & drop opens the JSON');
  // unsaved-changes guard on New
  await f2.page.evaluate(() => { document.querySelector('#bAddTask').click(); }); await f2.page.waitForTimeout(60); await f2.page.keyboard.press('Escape'); await f2.page.waitForTimeout(40);
  await f2.page.click('#bNew'); await f2.page.waitForTimeout(80);
  ok(await f2.page.evaluate(() => /non enregistrées/.test(document.querySelector('#modalTitle').textContent) && document.querySelector('#modalBack').style.display === 'flex'), 'warns before discarding changes');
  await f2.page.screenshot({ path: OUT + 'n_guard.png' });
  await f2.page.evaluate(() => [...document.querySelectorAll('#modalFoot button')].find(b => /Ne pas/.test(b.textContent)).click()); await f2.page.waitForTimeout(120);
  eq(await f2.page.evaluate(() => ganttApp.project.tasks.length), 0, 'new project is empty');
  await f2.page.screenshot({ path: OUT + 'o_empty.png' });
  // beforeunload
  await f2.page.evaluate(() => { document.querySelector('#bAddTask').click(); }); await f2.page.waitForTimeout(40); await f2.page.keyboard.press('Enter'); await f2.page.waitForTimeout(40);
  const prevented = await f2.page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  ok(prevented, 'beforeunload guard active when dirty');
  await f2.ctx.close();
}

/* ---------------------------------------------------------------- */
section('Export & print');
{
  const { ctx, page } = await fresh();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { ganttApp.exportPNG(); })]);
  const p = here + 'shots/export.png'; await dl.saveAs(p);
  const buf = readFileSync(p); ok(buf.slice(1, 4).toString() === 'PNG' && buf.length > 20000, 'PNG exported from file:// (canvas not tainted)', buf.length);
  await page.click('#bExport'); await page.waitForTimeout(40);
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=csv]')]);
  const cp = here + 'shots/export.csv'; await csvDl.saveAs(cp);
  const csv = readFileSync(cp, 'utf8'); ok(csv.startsWith('\ufeffN°;Nom;') && csv.split('\r\n').length === 23, 'CSV exported', csv.slice(0, 60));
  ok(/\d\d\/\d\d\/\d{4}/.test(csv), 'CSV dates DD/MM/YYYY');
  // Excel workbook: read the ZIP back (central directory, CRC, inflate) and check the parts
  const { inflateRawSync, crc32: zcrc } = await import('node:zlib');
  const unzip = buf => { const out = new Map(); let e = buf.length - 22; while (buf.readUInt32LE(e) !== 0x06054b50) e--; let p = buf.readUInt32LE(e + 16); for (let i = 0, n = buf.readUInt16LE(e + 10); i < n; i++) { const m = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), lo = buf.readUInt32LE(p + 42), name = buf.slice(p + 46, p + 46 + nl).toString(); const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(ds, ds + cs), data = m === 8 ? inflateRawSync(raw) : raw; if (zcrc(data) !== crc) throw new Error('crc ' + name); out.set(name, { text: data.toString('utf8'), method: m }); p += 46 + nl; } return out; };
  const xlsx = async (pg, file) => { await pg.click('#bExport'); await pg.waitForTimeout(40); const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.menu [data-a=xlsx]')]); const f = here + 'shots/' + file; await d.saveAs(f); return { name: d.suggestedFilename(), z: unzip(readFileSync(f)) }; };
  let dlCount = 0; page.on('download', () => dlCount++);
  const x = await xlsx(page, 't_export.xlsx');
  await page.waitForTimeout(400);
  eq(dlCount, 1, 'XLSX: one click gives exactly one download');
  await page.click('#bExport'); await page.waitForTimeout(40);
  eq(await page.evaluate(() => [...document.querySelectorAll('.menu [data-a]')].map(b => b.dataset.a)), ['png', 'xlsx', 'csv', 'print'], 'export menu lists each entry once');
  await page.keyboard.press('Escape'); await page.mouse.click(900, 500); await page.waitForTimeout(40);
  ok(x.name === 'Refonte du portail client.xlsx', 'XLSX exported from the menu', x.name);
  eq([...x.z.keys()].filter(n => n.includes('sheet')).length, 5, 'XLSX has 5 sheets');
  const wbx = x.z.get('xl/workbook.xml').text;
  eq([...wbx.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]), ['Synthèse', 'Planning', 'Tâches', 'Jalons et repères', 'Dépendances'], 'XLSX sheet names');
  const s2 = x.z.get('xl/worksheets/sheet2.xml').text, s3 = x.z.get('xl/worksheets/sheet3.xml').text;
  const first = await page.evaluate(() => { const t = ganttApp.project.tasks.find(t => t.kind === 'task'); return { serial: t.start + 25569, n: ganttApp.project.tasks.length, deps: ganttApp.project.deps.length }; });
  ok(s2.includes('<pane xSplit="7" ySplit="6"') && s2.includes('state="frozen"'), 'XLSX planning: frozen header and task columns');
  ok(s2.includes(`<v>${first.serial}</v>`), 'XLSX dates are real Excel dates (serial numbers)');
  eq((s2.match(/>◆</g) || []).length, 2, 'XLSX planning draws the 2 milestones');
  eq((s2.match(/<row /g) || []).length, 6 + first.n, 'XLSX planning: one row per task under 6 header rows');
  ok(/outlineLevel="2"/.test(s2) && s2.includes('summaryBelow="0"'), 'XLSX planning rows are grouped by hierarchy');
  ok(s3.includes('<autoFilter ref="A4:K26"/>') && s3.includes('dataBar'), 'XLSX task list has filters and progress bars');
  eq((x.z.get('xl/worksheets/sheet5.xml').text.match(/>→</g) || []).length, first.deps, 'XLSX lists every dependency');
  ok([...x.z.values()].every(f => f.text.startsWith('<?xml') && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(f.text)), 'XLSX parts are XML without control characters');
  {
    // hostile content, no compression support, multi-year plan, empty plan
    const c2 = await fresh({ init: 'delete window.CompressionStream;' });
    await c2.page.evaluate(() => { const p = ganttApp.project; p.name = 'A&B <x> "q"'; p.tasks[1].name = '=1+1 <b>&amp; \u0001\u0007 ]]> 😀'; p.tasks[1].notes = 'ligne 1\nligne 2'; ganttApp.reindex(); });
    const h = await xlsx(c2.page, 't_export_hostile.xlsx');
    ok([...h.z.values()].every(f => f.method === 0), 'XLSX without CompressionStream: stored, still a valid archive');
    const hs = h.z.get('xl/worksheets/sheet3.xml').text;
    ok(hs.includes('=1+1 &lt;b&gt;&amp;amp;  ]]&gt; 😀') && !/<f>/.test(hs), 'XLSX escapes text and never writes formulas');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.at(-1).start += 900; p.tasks.at(-1).end += 900; ganttApp.reindex(); });
    const w = await xlsx(c2.page, 't_export_weeks.xlsx');
    ok(/>S\d+</.test(w.z.get('xl/worksheets/sheet2.xml').text) && w.z.get('xl/worksheets/sheet2.xml').text.includes('Planning par semaine'), 'XLSX long plan switches to one column per week');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.at(-1).start += 3000; p.tasks.at(-1).end += 3000; ganttApp.reindex(); });
    const mo = await xlsx(c2.page, 't_export_months.xlsx');
    ok(mo.z.get('xl/worksheets/sheet2.xml').text.includes('Planning par mois'), 'XLSX very long plan switches to one column per month');
    await c2.page.evaluate(() => { const p = ganttApp.project; p.tasks.length = 0; p.deps.length = 0; p.markers.length = 0; ganttApp.reindex(); });
    const em = await xlsx(c2.page, 't_export_empty.xlsx');
    ok(em.z.get('xl/worksheets/sheet2.xml').text.includes('Aucune tâche.'), 'XLSX empty project still exports');
    await c2.ctx.close();
  }
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint'))); await page.waitForTimeout(80);
  await page.screenshot({ path: OUT + 'p_print_css.png' });
  if (isChromium) {
  const pdf = here + 'shots/print.pdf';
  await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
  const pdfBuf = readFileSync(pdf); const mb = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdfBuf.toString('latin1'));
  ok(mb && +mb[1] > +mb[2], 'PDF is landscape', mb && [mb[1], mb[2]]);
  eq((pdfBuf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, 1, 'sample project prints on one page');
  }
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#app')).display === 'none'), 'print hides the app chrome');
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('Dates / DST');
for (const tz of ['Europe/Paris', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata']) {
  const { ctx, page } = await fresh({ tz });
  const r = await page.evaluate(() => {
    const out = { bad: [] };
    for (let n = ymd2n(2024, 1, 1); n < ymd2n(2028, 1, 1); n++) {
      const s = iso(n); if (parseIso(s) !== n) out.bad.push('iso ' + s);
      if (parseDateInput(fr(n)) !== n) out.bad.push('fr ' + fr(n));
      if ((n2ymd(n)[2] === 1) && dow(n) !== ((new Date(Date.UTC(...n2ymd(n).map((v, i) => i === 1 ? v - 1 : v))).getUTCDay() + 6) % 7)) out.bad.push('dow ' + s);
    }
    out.weeks = [isoWeek(ymd2n(2026, 1, 1)), isoWeek(ymd2n(2026, 12, 31)), isoWeek(ymd2n(2027, 1, 3)), isoWeek(ymd2n(2024, 12, 30)), isoWeek(ymd2n(2020, 12, 31))];
    out.span = ymd2n(2026, 3, 30) - ymd2n(2026, 3, 28);  // across EU DST
    out.spanUS = ymd2n(2026, 11, 2) - ymd2n(2026, 10, 31);
    out.work = [workdays(ymd2n(2026, 11, 9), ymd2n(2026, 11, 22)), addWorkdays(ymd2n(2026, 11, 9), 6) - ymd2n(2026, 11, 9)];
    return out;
  });
  eq(r.bad.length, 0, tz + ': 4 years of date round-trips'); eq(r.weeks, [1, 53, 53, 1, 53], tz + ': ISO weeks'); eq([r.span, r.spanUS], [2, 2], tz + ': day spans across DST');
  eq(r.work, [10, 7], tz + ': working-day maths');
  // bar across DST keeps integer pixels and a day-accurate drag
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('Performance with 600 tasks');
{
  const { ctx, page } = await fresh();
  await page.evaluate(() => {
    const p = ganttApp.project; p.tasks.length = 0; p.deps.length = 0;
    const b = monday(todayN()) - 30;
    for (let g = 0; g < 30; g++) { const gid = 'g' + g; p.tasks.push(mkTask({ id: gid, name: 'Phase ' + g, kind: 'group', color: PALETTE[g % 10] })); for (let i = 0; i < 19; i++) { const s = b + g * 7 + i * 3; p.tasks.push(mkTask({ id: gid + 't' + i, name: 'Tâche ' + g + '.' + i, parent: gid, owner: 'Personne ' + (i % 5), start: s, end: s + 6, progress: i * 5 })); if (i) p.deps.push({ id: 'd' + gid + i, from: gid + 't' + (i - 1), to: gid + 't' + i }); } }
    ganttApp.reindex();
  });
  const n = await page.evaluate(() => ({ tasks: ganttApp.project.tasks.length, domBars: document.querySelectorAll('#lyBars .bar').length, domRows: document.querySelectorAll('#gridRows .row').length }));
  ok(n.tasks === 600 && n.domBars < 80, 'rows are virtualised', n);
  const render = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) ganttApp.reindex(); return (performance.now() - t) / 20; });
  ok(render < 40, `full render ${render.toFixed(1)} ms`, render);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; });
  await page.waitForTimeout(60);
  const fid = await page.evaluate(() => [...document.querySelectorAll('#lyBars .bar:not(.sum)')][6].dataset.id);
  await ensureVisible(page, fid);
  const z = await zone(page, fid, 'move');
  await page.evaluate(() => { window.__t = []; let last = performance.now(); (function f() { const n = performance.now(); window.__t.push(n - last); last = n; window.__raf = requestAnimationFrame(f); })(); });
  await page.mouse.move(z.x, z.y); await page.mouse.down();
  for (let i = 1; i <= 90; i++) { await page.mouse.move(z.x + Math.sin(i / 8) * 120 + i * .3, z.y); await page.waitForTimeout(8); }
  const stats = await page.evaluate(() => { cancelAnimationFrame(window.__raf); const t = window.__t.slice(5); t.sort((a, b) => a - b); return { frames: t.length, p50: t[t.length >> 1], p95: t[Math.floor(t.length * .95)], max: t.at(-1) }; });
  await page.mouse.up();
  ok(stats.p95 < 21, `drag frame times p50 ${stats.p50.toFixed(1)} / p95 ${stats.p95.toFixed(1)} ms`, stats);
  // scrolling: grid and chart stay aligned, virtual window follows
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 12000; }); await page.waitForTimeout(100);
  const al = await page.evaluate(() => { const r = ganttApp.state.rows; const id = [...document.querySelectorAll('#lyBars .bar')].map(b => b.dataset.id).find((v, i, a) => i === Math.floor(a.length / 2)); const row = [...document.querySelectorAll('#gridRows .row')].find(x => x.dataset.id === id).getBoundingClientRect(); const bar = [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === id).getBoundingClientRect(); const y = ganttApp.state.rowIndex.get(id) * 34; return { id, top: Math.round(row.top - document.querySelector('#chart').getBoundingClientRect().top), expect: y }; });
  eq(al.top, al.expect, 'rows aligned after a deep scroll');
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('More features');
{
  const { ctx, page } = await fresh();
  await ensureVisible(page, 't21'); const p = await ppd(page);
  const undo = async n => { for (let i = 0; i < n; i++) await page.keyboard.press('Control+z'); await page.waitForTimeout(40); };
  let z = await zone(page, 't21', 'move'); await page.mouse.move(z.x - 3, z.y); await page.mouse.move(z.x, z.y); await page.waitForTimeout(420);
  const tip = await page.evaluate(() => { const e = document.querySelector('#tip'); return e.style.display === 'block' ? e.textContent : null; });
  ok(tip && ['Maquettes UX', 'Début', 'Fin', 'Durée', 'Avancement', 'Responsable'].every(w => tip.includes(w)), 'tooltip shows name, dates, duration, progress, owner', tip);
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
  const fy = await page.evaluate(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return r.top + ganttApp.state.rowIndex.get('t23') * 34 + 17; });
  await drag(page, { x: 1250, y: fy }, { x: 1250 + p * 3, y: fy }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(40);
  eq([await page.evaluate(() => ganttApp.project.tasks.length), await undoLen(page)], [cnt, u0], 'Escape cancels a draw');
  // Indent / outdent
  const click = async id => { const r = await page.evaluate(i => { const b = [...document.querySelectorAll('#gridRows .row')].find(x => x.dataset.id === i).getBoundingClientRect(); return { x: b.left + 260, y: b.top + 17 }; }, id); await page.mouse.click(r.x, r.y); await page.waitForTimeout(30); };
  await click('t22'); await page.click('#bIndent'); await page.waitForTimeout(40);
  eq((await task(page, 't22')).parent, 't21', 'indent makes a subtask');
  await page.click('#bOutdent'); await page.waitForTimeout(40);
  eq((await task(page, 't22')).parent, 'g2', 'outdent restores the level');
  await undo(2);
  // Duplicate / delete with subtree
  await click('t12'); await page.keyboard.press('Control+d'); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt + 3, 'duplicate copies the subtree');
  ok(await page.evaluate(() => ganttApp.project.tasks.some(t => t.name === 'Ateliers métiers (copie)')), 'duplicate is named (copie)');
  await page.keyboard.press('Delete'); await page.waitForTimeout(50);
  eq(await page.evaluate(() => ganttApp.project.tasks.length), cnt, 'delete removes the subtree');
  await undo(2);
  // Group colour
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(40);
  await page.evaluate(() => [...document.querySelectorAll('#gridRows .row')].find(x => x.dataset.id === 'g2').querySelector('.cdot').click()); await page.waitForTimeout(40);
  await page.click('.pop .sw[data-c="#8A6BBF"]'); await page.waitForTimeout(40);
  eq(await page.evaluate(() => colorOf(ganttApp.project.tasks.find(t => t.id === 't21'))), '#8A6BBF', 'group colour changes and children inherit it');
  await undo(1);
  // Working days
  await page.click('#projName'); await page.waitForTimeout(50);
  await page.click('#panelBody [data-s=workingDays]'); await page.waitForTimeout(50);
  const wd = await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't22'); return [durationOf(t), workdays(t.start, t.end), [...document.querySelectorAll('#gridRows .row')].find(x => x.dataset.id === 't22').querySelector('.c-dur').textContent]; });
  eq([wd[0], wd[2]], [wd[1], wd[1] + ' j'], 'working-days setting changes durations');
  await page.click('#panelBody [data-s=workingDays]'); await page.waitForTimeout(40);
  await page.click('#panelClose'); await page.waitForTimeout(60);
  // Range marker: band edges
  await page.evaluate(() => { const m = ganttApp.project.markers.find(x => x.id === 'mk3'); document.querySelector('#scroller').scrollLeft = (m.date - V.start) * ganttApp.state.ppd - 300; }); await page.waitForTimeout(60);
  const m0 = await page.evaluate(() => { const m = ganttApp.project.markers.find(x => x.id === 'mk3'); return [m.date, m.end]; });
  const edge = part => page.evaluate(q => { const r = [...document.querySelectorAll('.mk-hit')].find(g => g.dataset.mid === 'mk3' && g.dataset.part === q).getBoundingClientRect(); return { x: r.left + r.width / 2, y: 790 }; }, part);
  let e1 = await edge('r'); await drag(page, e1, { x: e1.x + p * 2, y: 790 });
  e1 = await edge('l'); await drag(page, e1, { x: e1.x - p, y: 790 });
  eq(await page.evaluate(() => { const m = ganttApp.project.markers.find(x => x.id === 'mk3'); return [m.date, m.end]; }), [m0[0] - 1, m0[1] + 2], 'range band edges are draggable');
  await ctx.close();
  // Ctrl+O through the File System Access API
  const f3 = await fresh({ init: `window.showOpenFilePicker=async()=>[{name:'demo.gantt.json',getFile:async()=>new File([window.__doc],'demo.gantt.json')}];` });
  await f3.page.evaluate(() => { const o = JSON.parse(ganttApp.serialize()); o.name = 'Ouvert par Ctrl+O'; window.__doc = JSON.stringify(o); });
  await f3.page.keyboard.press('Control+o'); await f3.page.waitForTimeout(150);
  eq(await f3.page.evaluate(() => ganttApp.project.name), 'Ouvert par Ctrl+O', 'Ctrl+O opens a file');
  await f3.ctx.close();
}

/* ---------------------------------------------------------------- */
section('Pinned rows');
{
  const { ctx, page } = await fresh();
  await page.setViewportSize({ width: 1500, height: 560 }); await page.waitForTimeout(120);
  const p = await ppd(page);
  const pins = () => page.evaluate(() => [...document.querySelectorAll('#pinRows .row')].map(r => r.dataset.id));
  const pinZone = (id, z) => page.evaluate(([i, zz]) => { const g = [...document.querySelectorAll('#pinBars .bar')].find(b => b.dataset.id === i); const r = g.querySelector(`[data-z="${zz}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, [id, z]);
  const clickPin = async (id, sel = '#gridRows') => { const b = await page.evaluate(([i, s]) => { const r = [...document.querySelectorAll(s + ' .row')].find(x => x.dataset.id === i); const q = r.querySelector('.pinb').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }, [id, sel]); await page.mouse.move(b.x, b.y); await page.waitForTimeout(30); await page.mouse.click(b.x, b.y); await page.waitForTimeout(60); };
  const u0 = await undoLen(page);
  await ensureVisible(page, 't21');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(60);
  await clickPin('t21');
  eq(await pins(), ['t21'], 'pin button adds the row to the band');
  eq(await undoLen(page), u0, 'pinning is not an undo step');
  ok(await page.evaluate(() => !isDirty()), 'pinning is not an unsaved change');
  const tops = () => page.evaluate(() => { const h = document.querySelector('#hdrWrap').getBoundingClientRect().bottom, g = document.querySelector('#pinRows .row').getBoundingClientRect(), b = document.querySelector('#pinBars .bar [data-z=move]').getBoundingClientRect(), c = document.querySelector('#pinChart').getBoundingClientRect(); return { h: Math.round(h), g: Math.round(g.top), c: Math.round(c.top), cg: Math.abs((g.top + g.height / 2) - (b.top + b.height / 2)) < 2 }; });
  const t0 = await tops();
  eq([t0.g, t0.c, t0.cg], [t0.h, t0.h, true], 'band sits right under the header, grid and chart aligned');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 9999; }); await page.waitForTimeout(100);
  const st = await page.evaluate(() => document.querySelector('#scroller').scrollTop);
  ok(st > 200, 'plan really scrolled', st);
  eq(await tops(), t0, 'pinned row stays put while the plan scrolls');
  eq(await page.evaluate(() => vpH()), await page.evaluate(() => document.querySelector('#scroller').clientHeight - headH() - 34), 'visible rows area accounts for the band');
  await page.screenshot({ path: OUT + 's_pin.png' });
  // The band is live
  const s0 = await task(page, 't21');
  const z = await pinZone('t21', 'move');
  let ghost = 0, fy = 0;
  await drag(page, z, { x: z.x + p * 2, y: z.y }, { mid: async () => { [ghost, fy] = await page.evaluate(() => [document.querySelectorAll('#pinOv .ghost').length, document.querySelector('#float').getBoundingClientRect().top]); await page.screenshot({ path: OUT + 's_pin_drag.png' }); } });
  eq((await task(page, 't21')).start - s0.start, 2, 'pinned bar can be moved');
  eq(ghost, 1, 'ghost shown in the band'); ok(Math.abs(fy - z.y) < 60, 'date label next to the pinned bar', { fy, y: z.y });
  eq(await page.evaluate(() => document.querySelector('#scroller').scrollTop), st, 'dragging a pinned bar does not scroll');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  eq(await pins(), ['t21'], 'undo keeps the pin');
  const zr = await pinZone('t21', 'r'); await drag(page, zr, { x: zr.x + p * 3, y: zr.y });
  eq((await task(page, 't21')).end - s0.end, 3, 'pinned bar can be resized');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  const z2 = await pinZone('t21', 'move');
  await drag(page, z2, { x: z2.x + p * 4, y: z2.y }, { noUp: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(50);
  eq((await task(page, 't21')).start, s0.start, 'Escape cancels a pinned drag');
  const durCell = await page.evaluate(() => { const r = document.querySelector('#pinRows .row [data-f=dur]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.dblclick(durCell.x, durCell.y); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await page.keyboard.type('6'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  const ed = await task(page, 't21'); eq(ed.end - ed.start + 1, 6, 'pinned row can be edited inline');
  eq(await page.evaluate(() => document.querySelector('#scroller').scrollTop), st, 'editing a pinned row does not scroll the plan');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  // Dropping a link on a pinned bar
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(60);
  await ensureVisible(page, 't21'); await page.waitForTimeout(40);
  const nD = await page.evaluate(() => ganttApp.project.deps.length);
  const mz = await zone(page, 't23', 'move');
  if (mz) { await page.mouse.move(mz.x, mz.y); await page.waitForTimeout(80); const d = await zone(page, 't23', 'dep'); const tg = await pinZone('t21', 'move'); await drag(page, d, tg); eq(await page.evaluate(() => ganttApp.project.deps.length), nD + 1, 'a link can be dropped on a pinned bar'); await page.keyboard.press('Control+z'); await page.waitForTimeout(50); }
  // Collapse, filter, keyboard, persistence
  await page.click('#bCollapse'); await page.waitForTimeout(60);
  eq(await pins(), ['t21'], 'pinned row stays visible when its group is collapsed');
  await page.click('#bExpand'); await page.waitForTimeout(60);
  await page.fill('#search', 'zzzz'); await page.waitForTimeout(50); eq(await pins(), [], 'filter applies to the band'); await page.fill('#search', ''); await page.waitForTimeout(50);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; }); await page.waitForTimeout(60);
  const rowBox = await page.evaluate(() => { const r = [...document.querySelectorAll('#gridRows .row')].find(x => x.dataset.id === 'g1').getBoundingClientRect(); return { x: r.left + 260, y: r.top + 17 }; });
  await page.mouse.click(rowBox.x, rowBox.y); await page.waitForTimeout(40); await page.keyboard.press('p'); await page.waitForTimeout(60);
  eq(await pins(), ['g1', 't21'], 'P pins the selection, band follows plan order');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }))); await page.waitForTimeout(40);
  eq(await pins(), ['g1', 't21'], 'Ctrl+P (print) does not toggle the pin');
  const json = await page.evaluate(() => { flushAutosave(); return ganttApp.serialize(); });
  ok(JSON.parse(json).tasks.find(t => t.id === 't21').pinned === true, 'pin is saved in the file');
  await page.reload(); await page.waitForTimeout(250);
  eq(await pins(), ['g1', 't21'], 'pins survive a reload');
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'project identical after reload with pins');
  ok(await page.evaluate(j => { const d = deserialize(j); return d.tasks.filter(t => t.pinned).length === 2; }, json), 'pins read back from JSON');
  await clickPin('g1', '#pinRows'); eq(await pins(), ['t21'], 'band button unpins');
  // Cap
  const cap = await page.evaluate(() => maxPins());
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.waitForTimeout(40); await page.keyboard.press('p'); await page.waitForTimeout(80);
  ok((await pins()).length <= cap && await page.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /maximum/.test(t.textContent))), 'band size is capped with a message', cap);
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('Column resizing');
{
  const { ctx, page } = await fresh();
  const u0 = await undoLen(page);
  const handle = k => page.evaluate(q => { const r = document.querySelector(`.col-rs[data-col="${q}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, k);
  const widths = () => page.evaluate(() => { const row = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === 't21'); return { hdr: [...document.querySelector('#corner .cols').children].map(c => Math.round(c.getBoundingClientRect().width)), row: [...row.children].map(c => Math.round(c.getBoundingClientRect().width)), gw: ganttApp.state.gw, chartLeft: Math.round(document.querySelector('#chart').getBoundingClientRect().left + document.querySelector('#scroller').scrollLeft) }; });
  const a = await widths();
  eq(a.hdr, a.row, 'header and rows share the same column widths');
  let h = await handle('name');
  ok(h.w >= 10, 'column handle is at least 10px wide', h.w);
  await page.mouse.move(h.x, h.y); await page.waitForTimeout(40);
  eq(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [h.x, h.y]), 'col-resize', 'column border shows a resize cursor');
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
  eq([await undoLen(page), await page.evaluate(() => isDirty())], [u0, false], 'column width is not an undo step nor an unsaved change');
  // Auto-fit shows long names in full, at any depth
  await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't122'); t.name = 'Atelier logistique avec les équipes des entrepôts régionaux et les transporteurs partenaires'; ganttApp.reindex(); });
  const cut = () => page.evaluate(() => { const l = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === 't122').querySelector('.lbl'); return l.scrollWidth > l.clientWidth; });
  ok(await cut(), 'long name is truncated before fitting');
  h = await handle('name'); await page.mouse.dblclick(h.x, h.y); await page.waitForTimeout(80);
  ok(!(await cut()), 'double-click on the border shows the name in full');
  await page.screenshot({ path: OUT + 't_col_fit.png' });
  const aligned = await page.evaluate(() => { const row = [...document.querySelectorAll('#gridRows .row')].find(r => r.dataset.id === 't21'); return [...row.children].map(c => Math.round(c.getBoundingClientRect().left)).join() === [...document.querySelector('#corner .cols').children].map(c => Math.round(c.getBoundingClientRect().left)).join(); });
  ok(aligned, 'header stays aligned with the cells after fitting');
  // A pinned row uses the same columns
  await page.keyboard.press('Escape');
  await page.evaluate(() => { ganttApp.project.tasks.find(x => x.id === 't21').pinned = true; ganttApp.reindex(); }); await page.waitForTimeout(50);
  eq(await page.evaluate(() => [...document.querySelector('#pinRows .row').children].map(c => Math.round(c.getBoundingClientRect().width)).join()), await page.evaluate(() => [...document.querySelector('#corner .cols').children].map(c => Math.round(c.getBoundingClientRect().width)).join()), 'pinned rows follow the column widths');
  // Persistence
  const before = await widths();
  await page.evaluate(() => flushAutosave()); await page.reload(); await page.waitForTimeout(250);
  eq((await widths()).hdr, before.hdr, 'column widths survive a reload');
  // A huge name cannot push the chart off screen
  await page.evaluate(() => { const t = ganttApp.project.tasks.find(x => x.id === 't122'); t.name = 'x'.repeat(900); ganttApp.reindex(); });
  h = await handle('name'); await page.mouse.dblclick(h.x, h.y); await page.waitForTimeout(80);
  const g = await page.evaluate(() => ({ gw: ganttApp.state.gw, max: document.querySelector('#scroller').clientWidth - 160 }));
  ok(g.gw <= g.max, 'auto-fit always leaves room for the chart', g);
  await ctx.close();
  // Narrow window: right-hand columns are already cut off by the grid
  const f = await fresh();
  await f.page.setViewportSize({ width: 1024, height: 640 }); await f.page.waitForTimeout(150);
  await f.page.evaluate(() => { ganttApp.state.gw = 430; ganttApp.reindex(); }); await f.page.waitForTimeout(80);
  ok(await f.page.evaluate(() => { const c = document.querySelector('.h-dur').getBoundingClientRect(); return c.right > ganttApp.state.gw; }), 'narrow grid really cuts off the right-hand columns');
  const n0 = await f.page.evaluate(() => { const c = [...document.querySelector('#corner .cols').children][1].getBoundingClientRect(); return { w: c.width, gw: ganttApp.state.gw }; });
  const hh = await f.page.evaluate(() => { const r = document.querySelector('.col-rs[data-col="name"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await drag(f.page, hh, { x: hh.x + 60, y: hh.y });
  const n1 = await f.page.evaluate(() => ({ w: [...document.querySelector('#corner .cols').children][1].getBoundingClientRect().width, gw: ganttApp.state.gw }));
  eq(n1.w - n0.w, 60, 'narrow grid: the column still follows the pointer');
  await f.ctx.close();
}

/* ---------------------------------------------------------------- */
section('Undo depth');
{
  const { ctx, page } = await fresh();
  await ensureVisible(page, 't21');
  const z = await zone(page, 't21', 'move'); await page.mouse.click(z.x, z.y);
  const t0 = await task(page, 't21');
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 60; i++) await page.keyboard.press('Control+z');
  eq((await task(page, 't21')).start, t0.start, '60 undo steps');
  await ctx.close();
}

/* ---------------------------------------------------------------- */
section('Touch');
if (isChromium) {
  const { ctx, page } = await fresh({ touch: true });
  const cdp = await ctx.newCDPSession(page);
  const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await ensureVisible(page, 't21');
  const p = await ppd(page);
  const z = await zone(page, 't21', 'move'), t0 = await task(page, 't21');
  await touch('touchStart', [{ x: z.x, y: z.y }]); await page.waitForTimeout(30);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: z.x + p * 2 * i / 6 * 1.01, y: z.y }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  const t1 = await task(page, 't21'); eq(t1.start - t0.start, 2, 'touch drag moves a bar');
  const sc0 = await page.evaluate(() => document.querySelector('#scroller').scrollLeft);
  await touch('touchStart', [{ x: 1200, y: 760 }]); await page.waitForTimeout(30);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: 1200 - i * 30, y: 760 }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  ok((await page.evaluate(() => document.querySelector('#scroller').scrollLeft)) > sc0 + 100, 'one finger on empty area pans');
  const n0 = await page.evaluate(() => ganttApp.project.tasks.length);
  const lx = await page.evaluate(() => { for (let x = 800; x < 1400; x += 7) { let free = true; for (let dx = 0; dx <= 90; dx += 10) { const e = document.elementFromPoint(x + dx, 760); if (e.closest('.mk-hit,.bar,.dep')) { free = false; break; } } if (free) return x; } return null; });
  await touch('touchStart', [{ x: lx, y: 760 }]); await page.waitForTimeout(500);
  for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: lx + i * 16, y: 760 }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  ok((await page.evaluate(() => ganttApp.project.tasks.length)) === n0 + 1, 'long-press then drag draws a bar');
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) console.log('Failures:\n - ' + failures.join('\n - '));
console.log('console errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
