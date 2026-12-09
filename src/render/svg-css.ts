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
`;

/** The light theme's colours, for the exported image. */
export const LIGHT_VARS =
  '--bg:#ffffff;--tx:#1f2733;--tx2:#566172;--tx3:#7f8a9a;--grid:#eff1f5;--grid2:#dde1e9;--we:#f5f6f9;--rowg:#fafbfc;--acc:#4661e6';
