/*
 * gantt-mkdocs.js: shows plans in an MkDocs site with the read-only viewer.
 * Load it after gantt-viewer.js (mkdocs.yml):
 *
 *   extra_javascript:
 *     - assets/gantt/gantt-viewer.js
 *     - assets/gantt/gantt-mkdocs.js
 *
 * Then write, in any page (the path is relative to the docs/ folder):
 *
 *   <div class="gantt-view" data-src="plans/project.gantt.json"></div>
 *
 * What it does:
 * - data-src paths are relative to the site root, wherever the page is (MkDocs does not
 *   rewrite raw HTML, and with use_directory_urls a page moves one folder down);
 * - with Material's instant navigation, it mounts the viewers of each new page and
 *   removes those of the page left; without it (other themes), it mounts once;
 * - the viewer takes the site's colours and font, and follows Material's light / dark
 *   palette switch (and Bootstrap's colour mode in the plain "mkdocs" theme);
 * - the language is the page's: the nearest lang attribute (data-lang to force one).
 * Gantry, MIT licence. Guide: docs/EMBEDDING.md in the Gantry repository.
 */
(function () {
  'use strict';
  var GV = window.GanttViewer;
  if (!GV) {
    console.warn('gantt-mkdocs: load gantt-viewer.js before gantt-mkdocs.js');
    return;
  }

  // --- The site root, from the theme's relative base URL as rendered for the first page ---
  function siteRoot() {
    var cfg = document.getElementById('__config'); // Material
    if (cfg) {
      try {
        return new URL(JSON.parse(cfg.textContent).base || '.', location.href).href;
      } catch {
        /* not JSON: fall through */
      }
    }
    if (typeof window.base_url === 'string') return new URL(window.base_url || '.', location.href).href; // mkdocs, readthedocs
    return null; // the viewer then resolves against the page URL
  }
  var root = siteRoot();
  if (root) {
    GV.configure({ base: root.replace(/\/?$/, '/') });
    // viewers mounted before the base was set (a deferred gantt-viewer.js) load again
    GV.mountedHandles().forEach(function (h) {
      h.reload();
    });
  }

  // --- Colours and font: the theme's CSS variables, as the viewer's tokens ---
  // var() references, so that a palette switch reaches the viewers through CSS alone.
  var TOKENS = {
    material: {
      probe: '--md-default-bg-color',
      map: {
        '--gantt-surface': 'var(--md-default-bg-color)',
        '--gantt-text': 'var(--md-default-fg-color)',
        '--gantt-muted': 'var(--md-default-fg-color--light)',
        '--gantt-border': 'var(--md-default-fg-color--lightest)',
        '--gantt-accent': 'var(--md-primary-fg-color)',
        '--gantt-font-family': 'var(--md-text-font-family)',
      },
    },
    bootstrap: {
      probe: '--bs-body-bg',
      map: {
        '--gantt-surface': 'var(--bs-body-bg)',
        '--gantt-text': 'var(--bs-body-color)',
        '--gantt-muted': 'var(--bs-secondary-color)',
        '--gantt-border': 'var(--bs-border-color)',
        '--gantt-accent': 'var(--bs-primary)',
        '--gantt-font-family': 'var(--bs-body-font-family)',
      },
    },
  };
  function installTokens() {
    if (document.getElementById('gantt-mkdocs-tokens')) return;
    var cs = getComputedStyle(document.body);
    for (var name in TOKENS) {
      var t = TOKENS[name];
      if (!cs.getPropertyValue(t.probe).trim()) continue;
      // the site's palette may give the secondary text or the accent too little contrast (a
      // light primary colour): the viewer corrects them up to WCAG AA (docs/THEMING.md)
      var css = '.gantt-view{--gantt-min-contrast:4.5;';
      for (var k in t.map) css += k + ':' + t.map[k] + ';';
      var st = document.createElement('style');
      st.id = 'gantt-mkdocs-tokens';
      st.textContent = css + '}';
      document.head.appendChild(st);
      return;
    }
  }

  // --- Light or dark: what the page shows, read from its background ---
  function isDark() {
    var scheme = document.body.getAttribute('data-md-color-scheme'); // Material
    if (scheme === 'slate') return true;
    if (scheme === 'default') return false;
    var bs = document.documentElement.getAttribute('data-bs-theme'); // mkdocs theme
    if (bs) return bs === 'dark';
    var m = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
    if (!m || (m[3] !== undefined && +m[3] === 0)) return null; // transparent: unknown
    return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] < 128;
  }
  function applyTheme() {
    var dark = isDark();
    var mode = dark === null ? 'auto' : dark ? 'dark' : 'light';
    GV.mountedHandles().forEach(function (h) {
      h.setTheme(mode); // the same mode again re-reads the tokens
    });
  }

  function refresh() {
    installTokens();
    GV.unmountDetached(); // the viewers of the page left (instant navigation replaced it)
    GV.mountAll();
    applyTheme();
  }

  // The palette switch (Material: body attributes; mkdocs: html data-bs-theme)
  var obs = new MutationObserver(applyTheme);
  obs.observe(document.body, {
    attributes: true,
    attributeFilter: ['data-md-color-scheme', 'data-md-color-primary', 'data-md-color-accent'],
  });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bs-theme'] });

  if (window.document$ && typeof window.document$.subscribe === 'function') {
    // Material: emits on the first load and after each instant navigation
    window.document$.subscribe(refresh);
  } else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
})();
