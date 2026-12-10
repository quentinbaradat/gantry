/**
 * The edit handles: markup that only the editor draws (resize zones, progress handle,
 * connector dots, marker hit zones, row grips, the "add a task" row) and their styles.
 * Render calls these through c.edit, so the read-only viewer carries none of it.
 */
import { esc } from '../core/text';
import { ROW, type EditMarkup } from '../render/view';
import type { Strings, ViewStrings } from '../i18n';

const GRIP =
  '<svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor"><circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></svg>';

/** The editor's context always holds its whole table (src/i18n/edit.ts); render passes it typed as the viewer's part. */
const whole = (t: ViewStrings) => t as Strings;

export const EDIT_MARKUP: EditMarkup = {
  task(w, p, body) {
    const short = w < 26;
    let bx0 = 0,
      bx1 = w;
    if (w < 10) {
      bx0 = (w - 10) / 2;
      bx1 = bx0 + 10;
    }
    const lz = short ? bx0 - 12 : -3,
      rz = short ? bx1 : w - 7,
      bodyX = short ? bx0 : 7,
      bodyW = short ? bx1 - bx0 : w - 14,
      zw = short ? 12 : 10;
    const dotX = short ? bx1 + 20 : w + 11;
    const hv = short
      ? `<rect class="hv grip-o" x="${lz + 5}" y="3" width="3.5" height="14" rx="1.75"/><rect class="hv grip-o" x="${rz + 3.5}" y="3" width="3.5" height="14" rx="1.75"/>`
      : `<path class="hv grip-i" d="M4.5 6V14M${w - 4.5} 6V14"/>`;
    return (
      `<rect class="pad" x="${lz - 12}" y="-7" width="${dotX + 12 - (lz - 12)}" height="34"/><rect class="b-ring" x="-1.5" y="-1.5" width="${w + 3}" height="23" rx="6.5"/>` +
      body +
      hv +
      `<rect class="z z-move" data-z="move" x="${bodyX}" y="0" width="${bodyW}" height="20"/>` +
      `<rect class="z z-l" data-z="l" x="${lz}" y="-2" width="${zw}" height="24"/><rect class="z z-r" data-z="r" x="${rz}" y="-2" width="${zw}" height="24"/>` +
      (p == null
        ? ''
        : `<path class="hv prog-h" d="M${p} 21l4.5 6.5h-9z"/><rect class="z z-prog" data-z="prog" x="${p - 8}" y="20" width="16" height="10"/>`) +
      `<circle class="z z-dep" data-z="dep" cx="${dotX}" cy="10" r="9"/><circle class="hv dot-v" cx="${dotX}" cy="10" r="4.5"/>`
    );
  },
  milestone: (body) =>
    `<rect class="pad" x="-22" y="-17" width="66" height="34"/><path class="b-ring" d="M0 -11L11 0L0 11L-11 0Z"/>${body}<rect class="z z-move" data-z="move" x="-13" y="-13" width="26" height="26"/><circle class="z z-dep" data-z="dep" cx="20" cy="0" r="9"/><circle class="hv dot-v" cx="20" cy="0" r="4.5"/>`,
  summary: (w, body) =>
    `<path class="b-ring" d="M0 -2H${w}V16H0Z"/>${body}<rect class="z z-move" data-z="move" x="0" y="-5" width="${w}" height="24"/>`,
  markerHits: (id, x, x2, H) =>
    x2 == null
      ? `<rect class="mk-hit" data-mid="${esc(id)}" data-part="m" x="${x - 6}" y="0" width="12" height="${H}"/>`
      : `<rect class="mk-hit" data-mid="${esc(id)}" data-part="l" x="${x - 6}" y="0" width="12" height="${H}"/><rect class="mk-hit" data-mid="${esc(id)}" data-part="r" x="${x2 - 6}" y="0" width="12" height="${H}"/>`,
  depHit: (line) => `<path class="dep-hit" d="${line}"/>`,
  grip: (t) => `<span class="grip" title="${whole(t).gripTitle}">${GRIP}</span>`,
  colorDot: (col, t) =>
    `<span class="cdot" data-act="color" title="${whole(t).fieldColor}" style="background:${col}"></span>`,
  addRow: (n, t) =>
    `<div class="row addrow" data-act="add" aria-hidden="true" style="top:${n * ROW}px"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>${whole(t).addRow}</div>`,
};

/** The live chart, editing part: handles, cursors, drag feedback. */
export const EDIT_SVG_CSS = `
.z-move{cursor:grab}.z-l,.z-r,.z-prog{cursor:ew-resize}.z-dep{cursor:crosshair}
.hv{opacity:0;transition:opacity .1s;pointer-events:none}
.bar:hover .hv,.bar.sel .hv,.bar.active .hv{opacity:1}
.gantt.dragging .bar:not(.active) .hv{opacity:0}
.b-label{transition:transform .1s}
.bar:hover .b-label,.bar.sel .b-label{transform:translateX(16px)}
.bar.short:hover .b-label,.bar.short.sel .b-label{transform:translateX(30px)}
.gantt.dragging .bar .b-label{transition:none}
.grip-i{stroke:rgba(255,255,255,.95);stroke-width:2;stroke-linecap:round}
.grip-o{fill:var(--acc)}
.prog-h{fill:var(--tx2)}
.dot-v{fill:var(--bg);stroke:var(--acc);stroke-width:1.8}
.bar .z-dep:hover + .dot-v{fill:var(--acc)}
.dep{cursor:pointer}
.dep-hit{fill:none;stroke:transparent;stroke-width:11;pointer-events:stroke}
.dep:hover .dep-line{stroke:var(--acc);stroke-width:1.8}.dep:hover .dep-head{fill:var(--acc)}
.dep.sel .dep-line{stroke:var(--acc);stroke-width:2.2}.dep.sel .dep-head{fill:var(--acc)}
.mk-hit{fill:transparent;cursor:ew-resize}
.pill{cursor:ew-resize}
.pill.builtin{cursor:default}
.ghost{fill:var(--tx3);fill-opacity:.17;stroke:var(--tx3);stroke-opacity:.7;stroke-dasharray:3 3;pointer-events:none}
.draw-ghost{fill:var(--acc);fill-opacity:.32;stroke:var(--acc);stroke-width:1.4;pointer-events:none}
.guide{stroke:var(--acc);stroke-width:1;stroke-dasharray:4 3;pointer-events:none}
.rubber{fill:var(--acc);fill-opacity:.08;stroke:var(--acc);stroke-width:1;pointer-events:none}
.dep-tmp{fill:none;stroke:var(--acc);stroke-width:1.8;stroke-dasharray:5 3;pointer-events:none}
.hdr-hi{fill:var(--acc);fill-opacity:.17;pointer-events:none}
.drop-l{stroke:var(--acc);stroke-width:2;pointer-events:none}
`;
