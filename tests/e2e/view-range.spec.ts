// Not a legacy section (milestone 5, from the A/B comparison with the original): the
// timeline header after a document is installed by Open…, by a dropped file, at boot, and in
// the read-only viewer (load and reload). The marker pills were laid out from an unset view
// range (NaN), so each pill took a lane of its own: the header grew, one fewer pinned row
// fitted, until the next full render. The reporter counts these checks apart.
import { test, type Page } from '@playwright/test';
import { checks, fresh, GANTT_URL } from './helpers';

const AUTOSAVE_KEY = 'gantt.autosave.v2';

/** A plan around today, with two markers 30 days apart (no overlap) and the today line. */
function planText(): string {
  const day = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const tasks = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, name: `Task ${i}`, start: day(i), end: day(i + 3) }));
  return JSON.stringify({
    format: 'gantt-planner',
    version: 2,
    name: 'Markers',
    start: day(0),
    settings: { showToday: true },
    tasks,
    view: { pinned: tasks.map((t) => t.id) },
    markers: [
      { id: 'm1', label: 'Kick-off', date: day(10) },
      { id: 'm2', label: 'Review', date: day(40) },
    ],
  });
}

const layout = (page: Page) =>
  page.evaluate(() => ({
    lanes: ganttApp.state.laneCount,
    headH: ganttApp.layout.headH(),
    pins: ganttApp.state.pinRows.length,
    start: ganttApp.view.start,
  }));
/** The same, after a full render (what the header must already be). */
const rendered = async (page: Page) => {
  await page.evaluate(() => ganttApp.reindex()); // reindex() is a full render
  return layout(page);
};

test('View range: Open… and a dropped file lay out the header from the plan', async ({ browser }) => {
  const { ok, eq } = checks();
  const doc = planText();
  for (const how of ['open', 'drop'] as const) {
    const { ctx, page } = await fresh(browser, { init: `window.__doc = ${JSON.stringify(doc)}; window.showOpenFilePicker = async () => [{ name: 'markers.gantt.json', getFile: async () => new File([window.__doc], 'markers.gantt.json') }];` });
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(150);
    if (how === 'open') {
      await page.keyboard.press('Control+o');
    } else {
      await page.evaluate((txt) => {
        const dt = new DataTransfer();
        dt.items.add(new File([txt], 'markers.gantt.json', { type: 'application/json' }));
        window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, doc);
    }
    await page.waitForTimeout(300);
    eq(await page.evaluate(() => ganttApp.project.name), 'Markers', `${how}: the file is open`);
    const got = await layout(page);
    ok(Number.isFinite(got.start), `${how}: the view range is set`, got);
    eq(got.lanes, 1, `${how}: two markers 30 days apart share one lane`);
    eq(got, await rendered(page), `${how}: header height, lanes and pinned rows are what a full render gives`);
    await ctx.close();
  }
});

test('View range: the first paint at boot (autosave without a view range)', async ({ browser }) => {
  const { eq } = checks();
  // An autosave without vs/ve (a format-1 autosave has none): boot installs the plan from
  // scratch. ResizeObserver is held back so that what is checked is the boot render itself,
  // not the re-render the first resize triggers.
  const doc = planText();
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  const page = await ctx.newPage();
  await page.addInitScript(
    `localStorage.setItem(${JSON.stringify(AUTOSAVE_KEY)}, JSON.stringify({ doc: ${JSON.stringify(doc)}, dirty: false, ui: {} }));
     window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };`,
  );
  await page.goto(GANTT_URL);
  await page.waitForTimeout(200);
  eq(await page.evaluate(() => ganttApp.project.name), 'Markers', 'boot: the autosaved plan');
  const got = await layout(page);
  eq(got.lanes, 1, 'boot: one lane');
  eq(got, await rendered(page), 'boot: what a full render gives');
  await ctx.close();
});

test('View range: the read-only viewer, on load and on reload', async ({ browser }) => {
  test.skip(!!process.env.GANTT_URL, 'uses the embed test page');
  const { eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 }, colorScheme: 'light', locale: 'en-US' });
  const page = await ctx.newPage();
  // the viewer's ResizeObserver render held back, as above
  await page.addInitScript('window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };');
  await page.goto('http://127.0.0.1:8931/tests/embed/blank.html');
  const doc = planText();
  const read = () =>
    page.evaluate(() => {
      const v = GanttViewer.mountedHandles()[0]!.viewer!;
      return { lanes: v.debug.state.laneCount, pins: v.debug.state.pinRows.length, start: v.debug.view.start };
    });
  await page.evaluate(async (d) => {
    const el = document.createElement('div');
    el.style.height = '600px';
    document.getElementById('main')!.append(el);
    await GanttViewer.mount(el, { project: d, height: '600px' }).ready;
  }, doc);
  const loaded = await read();
  eq(loaded.lanes, 1, 'viewer load: one lane');
  await page.evaluate(() => GanttViewer.mountedHandles()[0]!.reload());
  eq((await read()).lanes, 1, 'viewer reload: one lane');
  await ctx.close();
});
