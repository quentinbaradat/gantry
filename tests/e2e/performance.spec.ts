// Legacy section "Performance with 600 tasks". Tagged @perf: two of its four checks are
// timing budgets, multiplied by PERF_SLACK (default 1; CI sets it, see .github/workflows/ci.yml).
// The legacy check names embedded the measured values; they now have stable names and the
// values are recorded as `measure` annotations (printed by the check-count reporter).
//
// Full render: budget unchanged (40 ms). The legacy check took the MEAN of 20 consecutive
// ganttApp.reindex() calls; in Firefox a few calls hit a GC or JIT pause (3 calls at 135 ms
// in one run gave a mean of 62.8 ms for a median of 29 ms). The check now takes the MEDIAN
// of 20 calls after 2 warm-up calls; the mean and max are still recorded.
// Milestone 4: Firefox's median still moved between runs of the same build (interleaved A/B,
// 5 runs each: 20 to 33.5 ms on both the original file and the milestone 3 build), because one
// slow phase (GC, JIT tier-up) covers several consecutive calls. The 20 calls are now 5
// batches of 4, each after a pause (setTimeout 30 ms) that lets such a phase end, and the
// check takes the median of all 20 calls: one slow phase no longer moves it by much. The
// batches also showed Firefox still warming up after the 2 warm-up calls (batch means 78,
// 52, 43, 22, 24 ms in one full-suite run): the warm-up is now 8 calls, so the check
// measures the steady-state render the budget is about. The budget is unchanged (40 ms).
//
// Drag: the legacy check took the p95 of requestAnimationFrame intervals during a drag
// (< 21 ms). That measures the browser's frame clock as much as the app: headless WebKit
// ticks rAF on a ~16 ms timer with a 1 ms performance.now() resolution, and its idle page
// (no drag, no input) already shows 30 ms intervals at p95 in some runs, so one late tick
// fails the check with no app work at all. The check now measures what the app controls:
// the main-thread work of each frame in which the drag preview changed the DOM, i.e. the
// time inside the page's rAF callbacks plus the style/layout they cause (forced right after
// the callbacks), p95 under 10 ms (the RAIL "produce a frame in 10 ms" budget). Not included:
// paint/composite and pointer event handlers (the app's only store the pointer position).
// The rAF intervals are still recorded, for information.
import { test } from '@playwright/test';
import { fresh, zone, ensureVisible, checks, measure } from './helpers';

// Timing on a shared desktop is noisy (other apps, GC): a budget miss is retried twice and a
// pass after a retry is reported as "flaky", not hidden. A real regression fails all three.
test.describe.configure({ retries: 2 });

const SLACK = Number(process.env.PERF_SLACK || 1);
const BUDGET = { renderMs: 40 * SLACK, dragWorkP95Ms: 10 * SLACK };

test('Performance with 600 tasks', { tag: '@perf' }, async ({ browser }) => {
  // the budgets would measure the other workers' load: they need a run with one worker
  test.skip(test.info().config.workers > 1, 'timing budgets: run with one worker (npm run test:perf)');
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  await page.evaluate(() => {
    const { project: p, mkTask, palette: PALETTE } = ganttApp, { monday, todayN } = ganttApp.dates; p.tasks.length = 0; p.deps.length = 0;
    const b = monday(todayN()) - 30;
    for (let g = 0; g < 30; g++) { const gid = 'g' + g; p.tasks.push(mkTask({ id: gid, name: 'Phase ' + g, kind: 'group', color: PALETTE[g % 10] })); for (let i = 0; i < 19; i++) { const s = b + g * 7 + i * 3; p.tasks.push(mkTask({ id: gid + 't' + i, name: 'Tâche ' + g + '.' + i, parent: gid, owner: 'Personne ' + (i % 5), start: s, end: s + 6, progress: i * 5 })); if (i) p.deps.push({ id: 'd' + gid + i, from: gid + 't' + (i - 1), to: gid + 't' + i }); } }
    ganttApp.reindex();
  });
  const n = await page.evaluate(() => ({ tasks: ganttApp.project.tasks.length, domBars: document.querySelectorAll('#lyBars .bar').length, domRows: document.querySelectorAll('#gridRows .row').length }));
  ok(n.tasks === 600 && n.domBars < 80, 'rows are virtualised', n);
  const render = await page.evaluate(async () => {
    for (let i = 0; i < 8; i++) ganttApp.reindex();   // warm-up (JIT tiers)
    const a: number[] = [], batches: number[] = [];
    for (let b = 0; b < 5; b++) {
      await new Promise((r) => setTimeout(r, 30));
      const t0 = performance.now();
      for (let i = 0; i < 4; i++) { const t = performance.now(); ganttApp.reindex(); a.push(performance.now() - t); }
      batches.push(Math.round((performance.now() - t0) / 4 * 10) / 10);
    }
    a.sort((x, y) => x - y);
    return { median: (a[9] + a[10]) / 2, mean: a.reduce((x, y) => x + y, 0) / a.length, max: a[19], batchMeans: batches };
  });
  measure('full render ms', { ...render, budget: BUDGET.renderMs });
  ok(render.median < BUDGET.renderMs, 'full render of 600 tasks within budget', render);
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 0; });
  await page.waitForTimeout(60);
  const fid = await page.evaluate(() => ([...document.querySelectorAll('#lyBars .bar:not(.sum)')][6] as HTMLElement).dataset.id!);
  await ensureVisible(page, fid);
  const z = await zone(page, fid, 'move');
  await page.evaluate(() => {
    // rAF intervals, as the legacy check measured them (now informational)
    const raf = window.requestAnimationFrame.bind(window);
    window.__t = []; let last = performance.now(); (function f() { const n = performance.now(); window.__t.push(n - last); last = n; window.__raf = raf(f); })();
    // work per frame: time inside the page's rAF callbacks + the style/layout they trigger,
    // for frames whose callbacks changed the DOM
    window.__work = []; const mo = new MutationObserver(() => {}); mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    window.requestAnimationFrame = (cb: FrameRequestCallback) => raf((ts) => { mo.takeRecords(); const t0 = performance.now(); cb(ts); document.body.getBoundingClientRect(); const dt = performance.now() - t0; if (mo.takeRecords().length) window.__work.push(dt); });
  });
  await page.mouse.move(z.x, z.y); await page.mouse.down();
  for (let i = 1; i <= 90; i++) { await page.mouse.move(z.x + Math.sin(i / 8) * 120 + i * .3, z.y); await page.waitForTimeout(8); }
  const stats = await page.evaluate(() => {
    cancelAnimationFrame(window.__raf);
    const pct = (a: number[]) => { const t = [...a].sort((x, y) => x - y); return { n: t.length, p50: t[t.length >> 1], p95: t[Math.floor(t.length * .95)], max: t.at(-1) }; };
    return { intervals: pct(window.__t.slice(5)), work: pct(window.__work) };
  });
  await page.mouse.up();
  measure('drag rAF intervals ms (legacy metric, informational)', stats.intervals);
  measure('drag work per updated frame ms', { ...stats.work, budgetP95: BUDGET.dragWorkP95Ms });
  ok(stats.work.n >= 20 && stats.work.p95 < BUDGET.dragWorkP95Ms, 'drag frame time p95 within budget', stats);
  // scrolling: grid and chart stay aligned, virtual window follows
  await page.evaluate(() => { document.querySelector('#scroller')!.scrollTop = 12000; }); await page.waitForTimeout(100);
  const al = await page.evaluate(() => { const id = [...document.querySelectorAll('#lyBars .bar')].map((b) => (b as HTMLElement).dataset.id).find((v, i, a) => i === Math.floor(a.length / 2)); const row = [...document.querySelectorAll('#gridRows .row')].find((x) => (x as HTMLElement).dataset.id === id)!.getBoundingClientRect(); const y = ganttApp.state.rowIndex.get(id) * 34; return { id, top: Math.round(row.top - document.querySelector('#chart')!.getBoundingClientRect().top), expect: y }; });
  eq(al.top, al.expect, 'rows aligned after a deep scroll');
  await ctx.close();
});
