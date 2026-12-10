// The MkDocs integration (integrations/mkdocs) on the example site, built in four variants
// (tests/mkdocs/variants.json, npm run mkdocs:build): Material with instant navigation and
// directory URLs, Material with .html URLs, Material under a sub-path (site_url with a
// path), and MkDocs' built-in "mkdocs" theme. Run with npm run test:mkdocs.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const VARIANTS: Record<string, { port: number; path: string; dirUrls: boolean; config: string }> = JSON.parse(
  readFileSync(join(import.meta.dirname, 'variants.json'), 'utf8'),
);
const built = (name: string) => existsSync(join(ROOT, 'integrations', 'mkdocs', 'build', name, 'index.html'));

/** A page's URL in a variant: 'guide/inline' -> .../guide/inline/ or .../guide/inline.html. */
function url(name: string, page: string): string {
  const v = VARIANTS[name]!;
  const base = `http://127.0.0.1:${v.port}${v.path}`;
  if (!page) return base;
  return base + (v.dirUrls ? `${page}/` : `${page}.html`);
}

/** Counts the listeners added to window and document, by type, minus those removed or aborted. */
const PROBE = `(() => {
  const live = new Map(); window.__listeners = live;
  for (const t of [window, document]) {
    const add = t.addEventListener, rem = t.removeEventListener;
    const key = (type) => (t === window ? 'window:' : 'document:') + type;
    t.addEventListener = function (type, fn, o) {
      const k = key(type); live.set(k, (live.get(k) || 0) + 1);
      if (o && typeof o === 'object' && o.signal) o.signal.addEventListener('abort', () => live.set(k, live.get(k) - 1));
      return add.call(this, type, fn, o);
    };
    t.removeEventListener = function (type, fn, o) { const k = key(type); live.set(k, (live.get(k) || 0) - 1); return rem.call(this, type, fn, o); };
  }
})();`;

interface Opened {
  page: Page;
  errors: string[];
  close(): Promise<void>;
}
async function open(
  browser: Browser,
  target: string,
  o: { width?: number; height?: number; colorScheme?: 'light' | 'dark'; probe?: boolean } = {},
): Promise<Opened> {
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 1400, height: o.height ?? 900 },
    colorScheme: o.colorScheme ?? 'light',
    locale: 'en-US',
  });
  const page = await ctx.newPage();
  if (o.probe) await page.addInitScript(PROBE);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await page.goto(target);
  await settle(page);
  return { page, errors, close: () => ctx.close() };
}

/** Waits until every viewer on the page has settled. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !!window.GanttViewer, null, { timeout: 10_000 });
  await page.waitForTimeout(150);
  await page.evaluate(() => Promise.all(GanttViewer.mountedHandles().map((h) => h.ready)));
}
const viewers = (page: Page) =>
  page.evaluate(() =>
    GanttViewer.mountedHandles().map((h) => ({
      state: h.state,
      src: h.element.getAttribute('data-src'),
      name: h.viewer?.name ?? null,
      lang: h.viewer?.lang ?? null,
      theme: h.viewer?.theme ?? null,
      hosts: h.element.shadowRoot!.querySelectorAll('.gantt').length,
      text: h.viewer ? '' : h.element.shadowRoot!.textContent!.trim(),
    })),
  );

for (const name of Object.keys(VARIANTS)) {
  const material = name.startsWith('material');
  test.describe(name, () => {
    test.skip(
      !built(name),
      `integrations/mkdocs/build/${name} is missing: run npm run build && npm run mkdocs:build (needs Python with mkdocs-material)`,
    );

    test('viewers on the inline, full-page, French and error pages', async ({ browser }) => {
      // inline: two files and an inline plan (a <template>)
      let o = await open(browser, url(name, 'guide/inline'));
      const inline = await viewers(o.page);
      expect
        .soft(
          inline.map((v) => [v.state, v.name, v.lang, v.hosts]),
          'inline page',
        )
        .toEqual([
          ['ready', 'Customer portal redesign', 'en', 1],
          ['ready', 'Refonte du portail client', 'en', 1],
          ['ready', 'Release checklist', 'en', 1],
        ]);
      // data-src is relative to the site root, not to the page (which is in guide/)
      const fetched = await o.page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((r) => r.name)
          .filter((n) => n.endsWith('.gantt.json')),
      );
      expect
        .soft(fetched.sort(), 'plan files fetched from the site root')
        .toEqual(
          [
            `http://127.0.0.1:${VARIANTS[name]!.port}${VARIANTS[name]!.path}plans/customer-portal.gantt.json`,
            `http://127.0.0.1:${VARIANTS[name]!.port}${VARIANTS[name]!.path}plans/original-app-v1.gantt.json`,
          ].sort(),
        );
      expect.soft(o.errors, 'no page error').toEqual([]);
      await o.close();

      // sprints: the iteration rows, the computed Sprint column, a data-filter on sprints
      o = await open(browser, url(name, 'guide/sprints'));
      const sp = await o.page.evaluate(() =>
        GanttViewer.mountedHandles().map((h) => {
          const r = h.element.shadowRoot!;
          return {
            state: h.state,
            bands: r.querySelectorAll('#hIt .itb').length,
            sprint: [...r.querySelectorAll('#gridRows .row .c-sprint')].map((c) => c.textContent),
            rows: [...r.querySelectorAll<HTMLElement>('#gridRows .row')].map((x) => x.dataset.id),
          };
        }),
      );
      expect.soft(sp, 'sprints page: iteration rows, the Sprint column, data-filter').toEqual([
        {
          state: 'ready',
          bands: 9,
          sprint: ['', '', '1.1', '1.2', '1.3', 'IP', '2.1'],
          rows: ['e', 'g', 'a', 'b', 'c', 'm', 'd'],
        },
        { state: 'ready', bands: 9, sprint: [], rows: ['g', 'b', 'c'] },
      ]);
      expect.soft(o.errors, 'no page error (sprints)').toEqual([]);
      await o.close();

      // full page (template planning.html): wide, title and navigation kept
      o = await open(browser, url(name, 'planning'));
      const full = await viewers(o.page);
      expect
        .soft(
          full.map((v) => [v.state, v.name]),
          'planning page',
        )
        .toEqual([['ready', 'Customer portal redesign']]);
      const layout = await o.page.evaluate(() => {
        const v = document.querySelector('.gantt-view')!.getBoundingClientRect();
        return {
          width: Math.round(v.width),
          h1: document.querySelector('h1')?.textContent?.trim(),
          nav: !!document.querySelector('.md-sidebar--primary, .navbar, .wy-nav-side'),
          toc: (() => {
            const t = document.querySelector('.md-sidebar--secondary');
            return t ? getComputedStyle(t).display : null;
          })(),
          download: !!document
            .querySelector('.gantt-view')!
            .shadowRoot!.querySelector('#bJson:not([hidden])'),
        };
      });
      expect.soft(layout.h1, 'the page title stays').toBe('Project plan');
      expect.soft(layout.nav, 'the navigation stays').toBe(true);
      expect
        .soft(layout.width, 'the plan takes the wide content column')
        .toBeGreaterThan(material ? 1000 : 900);
      if (material)
        expect.soft(layout.toc, 'Material: the table of contents is hidden on this page').toBe('none');
      expect
        .soft(layout.download, 'planning_options from the front matter reach the viewer (download: true)')
        .toBe(true);
      await o.close();

      // French: the template's lang front matter, and a page section with lang="fr"
      for (const p of ['fr/planning', 'fr/suivi']) {
        o = await open(browser, url(name, p));
        expect
          .soft(
            (await viewers(o.page)).map((v) => [v.state, v.lang, v.name]),
            `${p}: French viewer`,
          )
          .toEqual([['ready', 'fr', 'Refonte du portail client']]);
        expect
          .soft(
            await o.page.evaluate(() =>
              document
                .querySelector('.gantt-view')!
                .shadowRoot!.querySelector('#bFit')!
                .getAttribute('title'),
            ),
            `${p}: French labels`,
          )
          .toMatch(/Ajuster/);
        await o.close();
      }

      // errors
      o = await open(browser, url(name, 'errors'));
      const errs = await viewers(o.page);
      expect
        .soft(
          errs.map((v) => v.state),
          'errors page: three error states',
        )
        .toEqual(['error', 'error', 'error']);
      expect
        .soft(errs[0]!.text, 'missing file')
        .toMatch(/File not found: .*plans\/does-not-exist\.gantt\.json/);
      expect.soft(errs[1]!.text, 'invalid plan').toMatch(/dependency loop/);
      expect.soft(errs[2]!.text, 'newer format').toMatch(/format 5.*viewer needs to be updated/s);
      expect.soft(o.errors, 'errors page: nothing thrown at the page').toEqual([]);
      await o.close();
    });

    test('theme: the site palette drives the viewer, with its colours', async ({ browser }) => {
      const o = await open(browser, url(name, 'guide/inline'));
      const read = () =>
        o.page.evaluate(() => {
          const h = GanttViewer.mountedHandles()[0]!;
          const g = h.element.shadowRoot!.querySelector('.gantt')!;
          return {
            theme: h.viewer!.theme,
            dark: h.element.hasAttribute('data-gv-dark'),
            bg: getComputedStyle(g).backgroundColor,
            page: getComputedStyle(document.body).backgroundColor,
            font: getComputedStyle(g).fontFamily.split(',')[0]!.replace(/"/g, '').trim(),
            pageFont: getComputedStyle(document.querySelector('article, [role=main], body')!)
              .fontFamily.split(',')[0]!
              .replace(/"/g, '')
              .trim(),
          };
        });
      const light = await read();
      expect.soft([light.theme, light.dark], 'light page: light viewer').toEqual(['light', false]);
      expect.soft(light.bg, 'the viewer surface is the page background').toBe(light.page);
      expect.soft(light.font, "the viewer uses the site's font").toBe(light.pageFont);
      if (material) {
        // Material's palette toggle: auto -> light -> dark (the first is the system's, light here)
        const toggle = async () => {
          await o.page.locator('form[data-md-component=palette] label:visible').first().click();
          await o.page.waitForTimeout(300);
        };
        for (
          let i = 0;
          i < 3 &&
          (await o.page.evaluate(() => document.body.getAttribute('data-md-color-scheme'))) !== 'slate';
          i++
        )
          await toggle();
        const dark = await read();
        expect.soft([dark.theme, dark.dark], 'Material slate: dark viewer').toEqual(['dark', true]);
        expect.soft(dark.bg, 'the viewer surface follows the palette').toBe(dark.page);
        expect.soft(dark.bg, 'and it changed').not.toBe(light.bg);
        await toggle();
        await o.page.waitForTimeout(200);
        const back = await read();
        expect.soft(back.theme === 'light' || back.theme === 'auto', 'back to light').toBe(true);
        expect.soft(back.bg, 'back to the light surface').toBe(back.page);
      } else {
        // the "mkdocs" theme's colour mode is Bootstrap's data-bs-theme on <html>
        await o.page.evaluate(() => document.documentElement.setAttribute('data-bs-theme', 'dark'));
        await o.page.waitForTimeout(300);
        const dark = await read();
        expect.soft([dark.theme, dark.dark], 'data-bs-theme=dark: dark viewer').toEqual(['dark', true]);
        expect.soft(dark.bg, 'the viewer surface follows').toBe(dark.page);
      }
      expect.soft(o.errors, 'no page error').toEqual([]);
      await o.close();
    });

    test('accessibility: axe-core on the viewers, both palettes, and a pale primary colour', async ({
      browser,
    }) => {
      // only the viewers are checked: the theme's own page is not ours (its count is recorded)
      const o = await open(browser, url(name, 'guide/inline'));
      const axe = async (include: string | null) => {
        if (!(await o.page.evaluate(() => 'axe' in window)))
          await o.page.addScriptTag({ path: join(ROOT, 'node_modules', 'axe-core', 'axe.min.js') });
        return o.page.evaluate(async (inc) => {
          const ax = (
            window as unknown as {
              axe: {
                run: (
                  c: unknown,
                  o: unknown,
                ) => Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }>;
              };
            }
          ).axe;
          const r = await ax.run(inc ? { include: [[inc]] } : document, { resultTypes: ['violations'] });
          return r.violations.map(
            (v) =>
              `${v.id}: ${v.nodes
                .slice(0, 3)
                .map((n) => JSON.stringify(n.target))
                .join(' ')}`,
          );
        }, include);
      };
      const each = async (label: string) => {
        const ids = await o.page.evaluate(() =>
          GanttViewer.mountedHandles().map((h, i) => (h.element.id ||= `gv-a11y-${i}`)),
        );
        for (const id of ids) expect.soft(await axe(`#${id}`), `axe: ${label}, viewer #${id}`).toEqual([]);
      };
      await each('light');
      test.info().annotations.push({
        type: 'measure',
        description: `whole page, theme's own findings (light): ${JSON.stringify(await axe(null))}`,
      });
      if (material) {
        for (
          let i = 0;
          i < 3 &&
          (await o.page.evaluate(() => document.body.getAttribute('data-md-color-scheme'))) !== 'slate';
          i++
        ) {
          await o.page.locator('form[data-md-component=palette] label:visible').first().click();
          await o.page.waitForTimeout(300);
        }
        await each('slate');
        // a light primary colour (Material's "yellow") as the accent: the guard darkens it
        await o.page.evaluate(() => {
          document.body.setAttribute('data-md-color-scheme', 'default');
          document.body.setAttribute('data-md-color-primary', 'yellow');
        });
        await o.page.waitForTimeout(300);
        expect
          .soft(
            await o.page.evaluate(() =>
              getComputedStyle(document.body).getPropertyValue('--md-primary-fg-color').trim().toLowerCase(),
            ),
            'Material yellow is in use',
          )
          .toBe('#ffec3d');
        await each('default scheme, yellow primary');
      }
      expect.soft(o.errors, 'no page error').toEqual([]);
      await o.close();
    });

    test('the host page is unaffected: its styles and its keyboard shortcuts', async ({ browser }) => {
      const o = await open(browser, url(name, 'guide/inline'));
      // computed styles of the page's own elements, with the viewers and after removing them
      const snap = () =>
        o.page.evaluate(() => {
          const out: Record<string, string> = {};
          const els = [...document.querySelectorAll('body *')].filter(
            (e) =>
              !e.closest('.gantt-view') &&
              !(e instanceof HTMLScriptElement) &&
              !(e instanceof HTMLStyleElement),
          );
          els.slice(0, 400).forEach((e, i) => {
            const cs = getComputedStyle(e);
            out[i + ':' + e.tagName] = [
              cs.color,
              cs.backgroundColor,
              cs.fontFamily,
              cs.fontSize,
              cs.lineHeight,
              cs.display,
              cs.marginTop,
            ].join('|');
          });
          return out;
        });
      const withViewers = await snap();
      await o.page.evaluate(() => GanttViewer.unmountAll());
      const without = await snap();
      const diff = Object.keys(withViewers).filter((k) => withViewers[k] !== without[k]);
      expect.soft(diff, 'no computed style of the page changes with the viewers').toEqual([]);
      await o.page.evaluate(() => GanttViewer.mountAll());
      await settle(o.page);
      if (material) {
        // Material's search shortcuts (/, s, f) still work while no viewer has the focus
        await o.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await o.page.keyboard.press('/');
        await o.page.waitForTimeout(200);
        expect
          .soft(
            await o.page.evaluate(
              () =>
                document.activeElement?.getAttribute('data-md-component') ??
                document.activeElement?.className,
            ),
            'the search shortcut opens the search',
          )
          .toMatch(/search-query|md-search__input/);
        await o.page.keyboard.press('Escape');
      }
      expect.soft(o.errors, 'no page error').toEqual([]);
      await o.close();
    });

    test('narrow (phone) layout and printing', async ({ browser }) => {
      const o = await open(browser, url(name, 'guide/inline'), { width: 390, height: 844 });
      const narrow = await o.page.evaluate(() => ({
        pageScroll: document.documentElement.scrollWidth > innerWidth + 1,
        widths: GanttViewer.mountedHandles().map((h) => Math.round(h.element.getBoundingClientRect().width)),
        col: Math.round(document.querySelector('.gantt-view')!.parentElement!.getBoundingClientRect().width),
      }));
      expect.soft(narrow.pageScroll, 'the page does not scroll sideways').toBe(false);
      expect
        .soft(
          narrow.widths.every((w) => w <= narrow.col),
          'each viewer fits the text column',
        )
        .toBe(true);
      // printing (Playwright's print media does not fire beforeprint: dispatched as window.print() would)
      await o.page.evaluate(() => dispatchEvent(new Event('beforeprint')));
      await o.page.emulateMedia({ media: 'print' });
      const pr = await o.page.evaluate(() =>
        GanttViewer.mountedHandles().map((h) => ({
          svgs: h.element.shadowRoot!.querySelectorAll('.gv-print svg').length,
          live: getComputedStyle(h.element.shadowRoot!.querySelector('.gv-box')!).display,
        })),
      );
      expect
        .soft(
          pr.every((p) => p.svgs >= 1 && p.live === 'none'),
          'in print each viewer shows its whole plan as images',
        )
        .toBe(true);
      await o.page.emulateMedia({ media: 'screen' });
      await o.page.evaluate(() => dispatchEvent(new Event('afterprint')));
      expect.soft(o.errors, 'no page error').toEqual([]);
      await o.close();
    });

    if (material)
      test('instant navigation: mount, unmount, no duplicates, no leaked listeners', async ({ browser }) => {
        const o = await open(browser, url(name, ''), { probe: true });
        await o.page.evaluate(() => {
          (window as unknown as { marker: number }).marker = 42;
        });
        const counts = () =>
          o.page.evaluate(() =>
            Object.fromEntries([...(window.__listeners as Map<string, number>)].filter(([, v]) => v)),
          );
        const go = async (path: string) => {
          // a link in the navigation sidebar (Material makes them absolute)
          const href = url(name, path);
          await o.page.evaluate((h) => {
            const a = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find((x) => x.href === h);
            if (!a) throw new Error('no link to ' + h);
            a.click();
          }, href);
          await o.page.waitForURL(href);
          await settle(o.page);
        };
        await go('guide/inline');
        expect
          .soft(
            await o.page.evaluate(() => (window as unknown as { marker?: number }).marker),
            'instant navigation (no page load)',
          )
          .toBe(42);
        expect
          .soft(
            (await viewers(o.page)).map((v) => [v.state, v.hosts]),
            'the new page is mounted',
          )
          .toEqual([
            ['ready', 1],
            ['ready', 1],
            ['ready', 1],
          ]);
        const first = await counts();
        await go('fr/suivi');
        expect
          .soft(
            (await viewers(o.page)).map((v) => [v.state, v.lang]),
            'the next page: its viewer only, the old ones unmounted',
          )
          .toEqual([['ready', 'fr']]);
        await go('errors');
        await go('guide/inline');
        await go('planning');
        await go('guide/inline');
        expect
          .soft(
            await o.page.evaluate(() => GanttViewer.mountedHandles().length),
            'after five navigations: three viewers, no duplicate',
          )
          .toBe(3);
        expect.soft(await counts(), 'page-level listeners: the same as after the first visit').toEqual(first);
        // back button
        await o.page.goBack();
        await o.page.waitForURL(url(name, 'planning'));
        await settle(o.page);
        expect
          .soft(
            (await viewers(o.page)).map((v) => v.name),
            'back: the previous page is mounted again',
          )
          .toEqual(['Customer portal redesign']);
        expect.soft(o.errors, 'no page error').toEqual([]);
        await o.close();
      });
  });
}
