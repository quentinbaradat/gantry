/** Styles of the SVG markup: shared by the live chart and the exported image. */
export const SVG_CSS = `
.h-top{font-size:11.5px;font-weight:600;fill:var(--tx2)}
.h-bot{font-size:11px;fill:var(--tx3);text-anchor:middle}
.h-bot.t{fill:var(--acc);font-weight:700}
.h-line{stroke:var(--grid2);stroke-width:1}
.h-we{fill:var(--we)}
.c-v{stroke:var(--grid);stroke-width:1;fill:none}
.c-v2{stroke:var(--grid2);stroke-width:1;fill:none}
.c-h{stroke:var(--grid);stroke-width:1;fill:none}
.c-we{fill:var(--we)}
.c-g{fill:var(--rowg)}
.b-label{font-size:12px;fill:var(--tx);pointer-events:none;paint-order:stroke;stroke:var(--bg);stroke-width:3px;stroke-opacity:.9;stroke-linejoin:round}
.sum .b-label{font-weight:600}
.dep-line{fill:none;stroke:#8d97a8;stroke-width:1.3}
.dep-head{fill:#8d97a8;stroke:none}
.dep.bad .dep-line{stroke:#d6455d}.dep.bad .dep-head{fill:#d6455d}
.pill-t{font-size:11px;font-weight:600}
.it-b{fill:var(--acc);fill-opacity:.07;stroke:var(--acc);stroke-opacity:.3;stroke-width:1}
.it-b.pi{fill-opacity:.13}
.itb.now .it-b{fill-opacity:.22;stroke-opacity:.85}
.it-t{font-size:11px;font-weight:600;fill:var(--tx2)}
.itb.now .it-t{fill:var(--acc);font-weight:700}
.c-it{stroke:var(--acc);stroke-opacity:.25;stroke-width:1;fill:none;stroke-dasharray:4 3}
.c-it.pi{stroke-opacity:.45;stroke-dasharray:none}
`;

/** The live chart, read-only part: hit zones, selection. */
export const SVG_CSS_VIEW = `
.bar .z,.pad{fill:transparent;stroke:none}
.b-ring{fill:none;stroke:none;pointer-events:none}
.bar.sel .b-ring{stroke:var(--acc);stroke-width:1.6}
.bar.drop .b-ring{stroke:var(--acc);stroke-width:3}
.mk-line{pointer-events:none}.mk-band{pointer-events:none}
.mk.sel .mk-line{stroke-width:2.5}
.pill.sel rect{stroke:var(--tx);stroke-width:1.4}
.itb{cursor:zoom-in;outline:none}.itb:hover .it-b{fill-opacity:.2}
.itb.kf .it-b{stroke:var(--acc);stroke-width:2;stroke-opacity:1}
`;

/**
 * The rules of a flat style sheet (no at-rules) with every selector put under the instance:
 * `.bar .z` becomes `.gantt .bar .z`; selectors already on the instance (`.gantt…`) are
 * kept. The live chart's SVG styles are injected scoped; the exported SVG keeps them as is.
 */
export const scopeCSS = (css: string, scope = '.gantt'): string =>
  css.replace(/(^|\})([^{}]+)\{/g, (_m, end: string, sels: string) => {
    const list = sels.split(',').map((x) => x.trim());
    return `${end}${list.map((x) => (x.startsWith(scope) && !/[\w-]/.test(x.charAt(scope.length)) ? x : `${scope} ${x}`)).join(',')}{`;
  });
