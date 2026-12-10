// Shared helpers for the browser suite. Ported from the original test script
// (tests/legacy/test.mjs, removed at milestone 6, in the git history):
// same page setup, same pointer helpers, same check semantics.
//
// Each legacy check is one named soft assertion made through `checks()`: a failing
// check is reported under its original name and the test goes on, as the legacy
// script did. The check-count reporter counts these assertions per section.
import { test, expect, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { inflateRawSync, crc32 } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');

/**
 * Page under test: the built dist/gantt.html (built by global-setup), or GANTT_URL, a URL
 * or a file path relative to the repository root, to run the editor checks against another
 * build of the editor (a release download, a served copy). The checks that need the test
 * pages or the other bundles of the current sources skip themselves then.
 */
export const GANTT_URL = !process.env.GANTT_URL ? pathToFileURL(join(ROOT, 'dist', 'gantt.html')).href
  : /^[a-z][a-z0-9+.-]+:\/\//i.test(process.env.GANTT_URL) ? process.env.GANTT_URL : pathToFileURL(resolve(ROOT, process.env.GANTT_URL)).href;

export const isChromium = (browser: Browser) => browser.browserType().name() === 'chromium';

/**
 * The names a download may get for the name the page gives it. WebKit on Linux (the build
 * Playwright runs in CI) replaces the spaces of the name with underscores: seen in CI as
 * "Customer_portal_redesign.csv" for "Customer portal redesign.csv". Every other browser and
 * platform keeps the name exactly.
 */
export const downloadNames = (name: string): string[] =>
  test.info().project.name === 'webkit' && process.platform === 'linux' ? [name, name.replace(/ /g, '_')] : [name];
/** Skip reasons for the Chromium-only checks (the legacy suite skipped them too). */
export const SKIP_REASON = {
  touch: 'Chromium only: touch input is sent through the Chrome DevTools Protocol (Input.dispatchTouchEvent)',
  pdf: 'Chromium only: page.pdf() exists only in Chromium',
};

export type Box = { x: number; y: number; w?: number; h?: number };
export type Fresh = { ctx: BrowserContext; page: Page; url: string };

/** Console errors and warnings, reported by the check-count reporter (not a failure, as in the legacy suite). */
function collectConsole(page: Page, info: TestInfo) {
  const push = (text: string) => info.annotations.push({ type: 'console', description: text });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) push(m.text()); });
  page.on('pageerror', (e) => push('pageerror: ' + e.message));
}

/**
 * New context and page on the sample project, in week zoom (legacy `fresh`). The colour
 * scheme is pinned light: the editor's default theme is 'auto' (the system setting), and
 * the legacy checks were written against the light theme.
 */
export async function fresh(browser: Browser, opts: { tz?: string; init?: string; touch?: boolean } = {}): Promise<Fresh> {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: opts.tz || 'Europe/Paris', locale: 'fr-FR', acceptDownloads: true, hasTouch: !!opts.touch });
  const page = await ctx.newPage();
  collectConsole(page, test.info());
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(GANTT_URL); await page.waitForTimeout(200);
  await startFromSample(page);
  await page.evaluate(() => { (document.querySelector('#zoomSeg [data-z=week]') as HTMLElement).click(); });
  await page.waitForTimeout(80);
  return { ctx, page, url: page.url() };
}

/**
 * Since 1.1.0 the editor starts on an empty plan; the checks start from the example project,
 * which "Load the example" opens. Loaded only when the editor started empty (an autosave or
 * a given project is kept), and only in builds that have the empty start (GANTT_URL may be
 * an earlier release, which opened the example on its own).
 */
export async function startFromSample(page: Page): Promise<void> {
  await page.evaluate(() => { if (ganttApp.loadSample && ganttApp.startedEmpty) ganttApp.loadSample(); });
}

export const task = (page: Page, id: string) => page.evaluate((i) => { const t = ganttApp.project.tasks.find((x: any) => x.id === i); return t ? { start: t.start, end: t.end, progress: t.progress, parent: t.parent, kind: t.kind } : null; }, id) as Promise<any>;
export const undoLen = (page: Page) => page.evaluate(() => ganttApp.state.undo.length) as Promise<number>;
export const ppd = (page: Page) => page.evaluate(() => ganttApp.state.ppd) as Promise<number>;

/** Client-space box of a sub-zone of a bar. */
export async function zone(page: Page, id: string, z: string): Promise<any> {
  return page.evaluate(([i, zz]) => {
    const g = [...document.querySelectorAll('#lyBars .bar')].find((b) => (b as HTMLElement).dataset.id === i); if (!g) return null;
    const el = g.querySelector(`[data-z="${zz}"]`); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, [id, z]);
}

export async function ensureVisible(page: Page, id: string) {
  await page.evaluate((i) => {
    const app = ganttApp, t = app.project.tasks.find((x: any) => x.id === i);
    const sc = document.querySelector('#scroller') as HTMLElement, r = app.state.rowIndex.get(i);
    sc.scrollTop = Math.max(0, r * 34 - 200);
    sc.scrollLeft = Math.max(0, (t.start - app.view.start) * app.state.ppd - 200);
  }, id);
  await page.waitForTimeout(60);
}

/** Real mouse drag in `steps` moves, with an optional callback before release. */
export async function drag(page: Page, from: Box, to: Box, opts: { steps?: number; mid?: () => Promise<void>; noUp?: boolean } = {}) {
  await page.mouse.move(from.x, from.y); await page.waitForTimeout(20);
  await page.mouse.down();
  const steps = opts.steps || 8;
  for (let i = 1; i <= steps; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await page.waitForTimeout(16); }
  await page.waitForTimeout(30);
  if (opts.mid) await opts.mid();
  if (!opts.noUp) await page.mouse.up();
  await page.waitForTimeout(40);
}

/** Minimal ZIP reader: central directory, CRC check, inflate. Returns part name -> { text, method }. */
export function unzip(buf: Buffer) {
  const out = new Map<string, { text: string; method: number }>();
  let e = buf.length - 22; while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0, n = buf.readUInt16LE(e + 10); i < n; i++) {
    const m = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), lo = buf.readUInt32LE(p + 42), name = buf.subarray(p + 46, p + 46 + nl).toString();
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.subarray(ds, ds + cs), data = m === 8 ? inflateRawSync(raw) : raw;
    if (crc32(data) !== crc) throw new Error('crc ' + name);
    out.set(name, { text: data.toString('utf8'), method: m });
    p += 46 + nl;
  }
  return out;
}

const norm = (v: unknown) => (v === undefined ? '<undefined>' : JSON.parse(JSON.stringify(v)));

/**
 * The two legacy check forms, as soft assertions named after the check.
 * - ok(cond, name, extra?): passes when cond is truthy; `extra` is shown on failure.
 * - eq(got, want, name): deep equality after a JSON round trip (the legacy script compared JSON strings).
 */
export function checks() {
  const ok = (cond: unknown, name: string, extra?: unknown) => {
    if (extra === undefined) expect.soft(!!cond, name).toBe(true);
    // toEqual, not toMatchObject: a failure then prints the detail (the received value)
    else expect.soft({ pass: !!cond, detail: cond ? undefined : norm(extra) }, name).toEqual({ pass: true, detail: undefined });
  };
  const eq = (got: unknown, want: unknown, name: string) => expect.soft(norm(got), name).toEqual(norm(want));
  return { ok, eq };
}

/** One legacy section run as a step of the current test. */
export const section = (name: string, body: () => Promise<void>) => test.step(name, body);

/** Records a measured value next to a check with a stable name. */
export const measure = (name: string, value: unknown) => test.info().annotations.push({ type: 'measure', description: `${name}: ${JSON.stringify(value)}` });
