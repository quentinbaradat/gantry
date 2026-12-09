// Vite plugin: turns the HTML build into one self-contained file. The emitted CSS
// is inlined in a <style> where its <link> was, and the emitted JavaScript in one
// <script type="module"> at the end of <body>, where the original classic script
// was. Any other emitted file is an error: the page must not load anything. A banner, when
// given, is written as an HTML comment after the doctype.
import { posix } from 'node:path';
import type { Plugin } from 'vite';

export function singleFile(outName: string, banner?: string): Plugin {
  return {
    name: 'gantt:single-file',
    enforce: 'post',
    apply: 'build',
    generateBundle(_options, bundle) {
      const pages = Object.values(bundle).filter((f) => f.type === 'asset' && f.fileName.endsWith('.html'));
      if (pages.length !== 1) this.error(`expected one HTML page, got ${pages.length}`);
      const page = pages[0]!;
      const dir = posix.dirname(page.fileName);
      // take an emitted file out of the bundle and return its text
      const take = (href: string): string => {
        const name = posix.normalize(posix.join(dir, href));
        const f = bundle[name];
        if (!f) this.error(`${page.fileName} refers to ${href}, which is not in the bundle`);
        delete bundle[name];
        return 'code' in f ? f.code : String(f.source);
      };
      let html = 'source' in page ? String(page.source) : '';
      html = html.replace(/[ \t]*<link\b[^>]*\brel="stylesheet"[^>]*>/g, (tag) => {
        const css = take(/\bhref="([^"]+)"/.exec(tag)![1]!);
        if (/<\/style/i.test(css))
          this.error('the CSS contains "</style", which would end the inline <style>');
        return `<style>\n${css.endsWith('\n') ? css : css + '\n'}</style>`;
      });
      let js = '';
      html = html.replace(/[ \t]*<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>\n?/g, (_tag, href: string) => {
        js += take(href);
        return '';
      });
      if (!js) this.error('no script found in the page');
      // Inside a <script> element the HTML parser only looks for "</script" and "<!--":
      // "<\/" means the same in a string, template or regular expression literal.
      js = js.replace(/<\/script/gi, '<\\/script');
      if (/<!--|<script/i.test(js))
        this.error(
          'the script contains "<!--" or "<script": the inline <script> would not parse as intended',
        );
      const end = html.lastIndexOf('</body>');
      if (end < 0) this.error('no </body> in the page');
      html =
        html.slice(0, end) +
        `<script type="module">\n${js.endsWith('\n') ? js : js + '\n'}</script>\n` +
        html.slice(end);
      if (banner) {
        if (banner.includes('--')) this.error('the banner contains "--", which an HTML comment cannot hold');
        const doctype = /^<!doctype html>\n?/i.exec(html);
        if (!doctype) this.error(`${page.fileName} does not start with <!doctype html>`);
        html = `${doctype[0].trimEnd()}\n<!-- ${banner} -->\n${html.slice(doctype[0].length)}`;
      }
      delete bundle[page.fileName];
      const rest = Object.keys(bundle);
      if (rest.length)
        this.error(`unexpected output files (the page must be self-contained): ${rest.join(', ')}`);
      this.emitFile({ type: 'asset', fileName: outName, source: html });
    },
  };
}
