// [legacy port] recovered from the transcript; paths adapted: page URL from GANTT_URL
// Isolated drag-performance measurement, 600 tasks, in WebKit.
import { webkit } from 'playwright-core';
const browser = await webkit.launch();
for (let run = 1; run <= 3; run++) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 } });
  const page = await ctx.newPage();
  await page.goto(process.env.GANTT_URL || 'file:///D:/workspace/planning/gantt.html'); await page.waitForTimeout(300);
  await page.evaluate(() => {
    const p = ganttApp.project; p.tasks.length = 0; p.deps.length = 0;
    const b = monday(todayN()) - 30;
    for (let g = 0; g < 30; g++) { const gid = 'g' + g; p.tasks.push(mkTask({ id: gid, name: 'Phase ' + g, kind: 'group', color: PALETTE[g % 10] })); for (let i = 0; i < 19; i++) { const s = b + g * 7 + i * 3; p.tasks.push(mkTask({ id: gid + 't' + i, name: 'Tâche ' + g + '.' + i, parent: gid, owner: 'P' + (i % 5), start: s, end: s + 6, progress: i * 5 })); if (i) p.deps.push({ id: 'd' + gid + i, from: gid + 't' + (i - 1), to: gid + 't' + i }); } }
    ganttApp.reindex();
    document.querySelector('#zoomSeg [data-z=week]').click();
  });
  await page.waitForTimeout(300);
  const z = await page.evaluate(() => {
    const t = ganttApp.project.tasks[7], sc = document.querySelector('#scroller');
    sc.scrollLeft = Math.max(0, (t.start - V.start) * S.ppd - 200); sc.scrollTop = 0;
    return t.id;
  });
  await page.waitForTimeout(200);
  const box = await page.evaluate(i => { const r = [...document.querySelectorAll('#lyBars .bar')].find(b => b.dataset.id === i).querySelector('[data-z=move]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, z);
  // settle before measuring, so page-load work is not counted
  await page.evaluate(() => new Promise(r => setTimeout(r, 500)));
  await page.evaluate(() => { window.__t = []; window.__w = []; let last = performance.now(); (function f() { const n = performance.now(); window.__t.push(n - last); last = n; window.__raf = requestAnimationFrame(f); })(); });
  await page.mouse.move(box.x, box.y); await page.mouse.down();
  for (let i = 1; i <= 90; i++) { await page.mouse.move(box.x + Math.sin(i / 8) * 120 + i * .3, box.y); await page.waitForTimeout(8); }
  const s = await page.evaluate(() => { cancelAnimationFrame(window.__raf); const t = window.__t.slice(5).sort((a, b) => a - b); return { frames: t.length, p50: t[t.length >> 1], p95: t[Math.floor(t.length * .95)], over20: t.filter(v => v > 20).length, max: t.at(-1) }; });
  await page.mouse.up();
  console.log(`run ${run}:`, JSON.stringify(s));
  await ctx.close();
}
await browser.close();
