/* ============================================================
   3. RENDERING : virtualised grid + SVG chart (markup is built
   as strings; only the visible window is in the DOM)
   ============================================================ */
const ROW = 34, OVER_ROWS = 14, TIER1 = 26, TIER2 = 24;
const sc = $('#scroller'), chart = $('#chart'), hdr = $('#hdr'), gridRows = $('#gridRows');
const lyBg = $('#lyBg'), lySel = $('#lySel'), lyMarkers = $('#lyMarkers'), lyDeps = $('#lyDeps'), lyBars = $('#lyBars'), lyOver = $('#lyOver');
const hBg = $('#hBg'), hOv = $('#hOv'), hPills = $('#hPills'), rowHover = $('#rowHover');
const barEls = new Map(), gridEls = new Map(), depEls = new Map();
const pinChart = $('#pinChart'), pinRowsEl = $('#pinRows'), pinBg = $('#pinBg'), pinSel = $('#pinSel'), pinMarkers = $('#pinMarkers'), pinBars = $('#pinBars'), pinOv = $('#pinOv');
const pinBarEls = new Map(), pinGridEls = new Map();
const Win = { r0: 0, r1: 0, d0: 0, d1: 0 };
const ZOOMS = { day: 36, week: 16, month: 4.4, quarter: 1.7 };
const zoomMode = p => p >= 24 ? 'day' : p >= 7.5 ? 'week' : p >= 2.5 ? 'month' : 'quarter';
const Xr = d => Math.round((d - V.start) * S.ppd);
const headH = () => TIER1 + TIER2 + 1 + (S.laneCount ? S.laneCount * 19 + 5 : 0);
const vpW = () => Math.max(120, sc.clientWidth - S.gw);
const pinH = () => S.pinRows.length * ROW;
const maxPins = () => Math.max(1, Math.floor((sc.clientHeight - headH()) / ROW * .5));
const vpH = () => Math.max(120, sc.clientHeight - headH() - pinH());
const chartW = () => Math.ceil((V.end - V.start) * S.ppd);
const chartH = () => Math.max(S.rows.length + 5, Math.ceil(vpH() / ROW)) * ROW;
const barY = t => isSummary(t) ? 10 : t.kind === 'milestone' ? 17 : 7;
const barW = (s, e) => Math.max(Xr(e + 1) - Xr(s), 3);

const SVG_CSS = `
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
const SVG_CSS_LIVE = `
.bar .z,.pad{fill:transparent;stroke:none}
.z-move{cursor:grab}.z-l,.z-r,.z-prog{cursor:ew-resize}.z-dep{cursor:crosshair}
.hv{opacity:0;transition:opacity .1s;pointer-events:none}
.bar:hover .hv,.bar.sel .hv,.bar.active .hv{opacity:1}
body.dragging .bar:not(.active) .hv{opacity:0}
.b-ring{fill:none;stroke:none;pointer-events:none}
.bar.sel .b-ring{stroke:var(--acc);stroke-width:1.6}
.bar.drop .b-ring{stroke:var(--acc);stroke-width:3}
.b-label{transition:transform .1s}
.bar:hover .b-label,.bar.sel .b-label{transform:translateX(16px)}
.bar.short:hover .b-label,.bar.short.sel .b-label{transform:translateX(30px)}
body.dragging .bar .b-label{transition:none}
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
.mk-line{pointer-events:none}.mk-band{pointer-events:none}
.mk.sel .mk-line{stroke-width:2.5}
.pill{cursor:ew-resize}
.pill.sel rect{stroke:var(--tx);stroke-width:1.4}
.pill.builtin{cursor:default}
.ghost{fill:var(--tx3);fill-opacity:.17;stroke:var(--tx3);stroke-opacity:.7;stroke-dasharray:3 3;pointer-events:none}
.draw-ghost{fill:var(--acc);fill-opacity:.32;stroke:var(--acc);stroke-width:1.4;pointer-events:none}
.guide{stroke:var(--acc);stroke-width:1;stroke-dasharray:4 3;pointer-events:none}
.rubber{fill:var(--acc);fill-opacity:.08;stroke:var(--acc);stroke-width:1;pointer-events:none}
.dep-tmp{fill:none;stroke:var(--acc);stroke-width:1.8;stroke-dasharray:5 3;pointer-events:none}
.hdr-hi{fill:var(--acc);fill-opacity:.17;pointer-events:none}
.drop-l{stroke:var(--acc);stroke-width:2;pointer-events:none}
`;
const LIGHT_VARS = '--bg:#ffffff;--tx:#1f2733;--tx2:#566172;--tx3:#7f8a9a;--grid:#eff1f5;--grid2:#dde1e9;--we:#f5f6f9;--rowg:#fafbfc;--acc:#4661e6';
(() => { const st = document.createElement('style'); st.textContent = SVG_CSS + SVG_CSS_LIVE; document.head.appendChild(st); })();

const _shade = new Map();
function shade(c) { const k = c + (S.dark ? 'd' : 'l'); let v = _shade.get(k); if (!v) { v = S.dark ? { soft: mix(c, '#171b22', .52), prog: mix(c, '#ffffff', .1), base: mix(c, '#171b22', .3) } : { soft: mix(c, '#ffffff', .64), prog: mix(c, '#000000', .1), base: mix(c, '#ffffff', .45) }; _shade.set(k, v); } return v; }
const round1 = v => Math.round(v * 10) / 10;

/* --- Bars ----------------------------------------------------------- */
function progressPath(p, w, h, r) { if (p >= w) return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; const q = Math.min(r, p); return `M${q} 0H${p}V${h}H${q}A${q} ${r} 0 0 1 0 ${h - r}V${r}A${q} ${r} 0 0 1 ${q} 0Z`; }
function barInner(t, w, prog, exp) {
  const c = shade(safeColor(colorOf(t)));
  const name = esc(t.name);
  if (t.kind === 'milestone') {
    let s = `<path d="M0 -9L9 0L0 9L-9 0Z" fill="${c.prog}" stroke="${S.dark ? '#0000' : '#fff'}" stroke-width="1"/><text class="b-label" x="${idx.succ.get(t.id)?.length ? 26 : 15}" y="4.5">${name}</text>`;
    if (!exp) s = `<rect class="pad" x="-22" y="-17" width="66" height="34"/><path class="b-ring" d="M0 -11L11 0L0 11L-11 0Z"/>` + s + `<rect class="z z-move" data-z="move" x="-13" y="-13" width="26" height="26"/><circle class="z z-dep" data-z="dep" cx="20" cy="0" r="9"/><circle class="hv dot-v" cx="20" cy="0" r="4.5"/>`;
    return s;
  }
  if (isSummary(t)) {
    const tx = Math.min(6, w / 2), p = Math.round(w * prog / 100);
    let s = `<path d="M2 0H${w - 2}Q${w} 0 ${w} 2V14L${w - tx} 9H${tx}L0 14V2Q0 0 2 0Z" fill="${c.base}"/>`;
    if (p > 0) s += `<rect width="${p}" height="9" rx="2" fill="${c.prog}"/>`;
    s += `<text class="b-label" x="${w + 8}" y="11">${name}</text>`;
    if (!exp) s = `<path class="b-ring" d="M0 -2H${w}V16H0Z"/>` + s + `<rect class="z z-move" data-z="move" x="0" y="-5" width="${w}" height="24"/>`;
    return s;
  }
  const p = Math.round(w * clamp(prog, 0, 100) / 100);
  let s = `<rect width="${w}" height="20" rx="5" fill="${c.soft}"/>`;
  if (p > 0) s += `<path d="${progressPath(p, w, 20, 5)}" fill="${c.prog}"/>`;
  s += `<text class="b-label" x="${w + (idx.succ.get(t.id)?.length ? 20 : 8)}" y="14.5">${name}</text>`;
  if (exp) return s;
  const short = w < 26;
  let bx0 = 0, bx1 = w; if (w < 10) { bx0 = (w - 10) / 2; bx1 = bx0 + 10; }
  const lz = short ? bx0 - 12 : -3, rz = short ? bx1 : w - 7, bodyX = short ? bx0 : 7, bodyW = short ? bx1 - bx0 : w - 14, zw = short ? 12 : 10;
  const dotX = short ? bx1 + 20 : w + 11;
  let hv = short
    ? `<rect class="hv grip-o" x="${lz + 5}" y="3" width="3.5" height="14" rx="1.75"/><rect class="hv grip-o" x="${rz + 3.5}" y="3" width="3.5" height="14" rx="1.75"/>`
    : `<path class="hv grip-i" d="M4.5 6V14M${w - 4.5} 6V14"/>`;
  return `<rect class="pad" x="${lz - 12}" y="-7" width="${(dotX + 12) - (lz - 12)}" height="34"/><rect class="b-ring" x="-1.5" y="-1.5" width="${w + 3}" height="23" rx="6.5"/>` + s + hv +
    `<rect class="z z-move" data-z="move" x="${bodyX}" y="0" width="${bodyW}" height="20"/>` +
    `<rect class="z z-l" data-z="l" x="${lz}" y="-2" width="${zw}" height="24"/><rect class="z z-r" data-z="r" x="${rz}" y="-2" width="${zw}" height="24"/>` +
    `<path class="hv prog-h" d="M${p} 21l4.5 6.5h-9z"/><rect class="z z-prog" data-z="prog" x="${p - 8}" y="20" width="16" height="10"/>` +
    `<circle class="z z-dep" data-z="dep" cx="${dotX}" cy="10" r="9"/><circle class="hv dot-v" cx="${dotX}" cy="10" r="4.5"/>`;
}
function barMarkup(t, i, exp) {
  if (t.start == null) return '';
  const ms = t.kind === 'milestone', sum = isSummary(t);
  const x = ms ? Xr(t.start + .5) : Xr(t.start), w = ms ? 0 : barW(t.start, t.end);
  const cls = 'bar' + (sum ? ' sum' : ms ? ' ms' : '') + (!ms && !sum && w < 26 ? ' short' : '') + (S.sel.has(t.id) && !exp ? ' sel' : '');
  return `<g class="${cls}" data-id="${esc(t.id)}" data-w="${w}" transform="translate(${x} ${i * ROW + barY(t)})">${barInner(t, w, t.progress, exp)}</g>`;
}

/* --- Dependencies ---------------------------------------------------- */
function roundPoly(pts, r) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by), q = Math.min(r, l1 / 2, l2 / 2);
    if (q < .5) { d += `L${bx} ${by}`; continue; }
    d += `L${round1(bx - (bx - ax) / l1 * q)} ${round1(by - (by - ay) / l1 * q)}Q${bx} ${by} ${round1(bx + (cx - bx) / l2 * q)} ${round1(by + (cy - by) / l2 * q)}`;
  }
  const l = pts[pts.length - 1]; return d + `L${l[0]} ${l[1]}`;
}
function depGeom(d, over) {
  const ia = S.rowIndex.get(d.from), ib = S.rowIndex.get(d.to); if (ia == null || ib == null) return null;
  const A = T(d.from), B = T(d.to), a = over?.get(d.from) || A, b = over?.get(d.to) || B;
  if (a.end == null || b.start == null) return null;
  const y1 = ia * ROW + ROW / 2, y2 = ib * ROW + ROW / 2;
  const sx = A.kind === 'milestone' ? Xr(a.start + .5) + 10 : Xr(a.end + 1) + 1;
  const tx = B.kind === 'milestone' ? Xr(b.start + .5) - 10 : Xr(b.start) - 1;
  let pts;
  if (ia === ib) pts = [[sx, y1], [tx - 5, y2]];
  else if (tx - sx >= 18) { const mx = sx + 9; pts = [[sx, y1], [mx, y1], [mx, y2], [tx - 5, y2]]; }
  else { const ym = (ib > ia ? ia + 1 : ia) * ROW, l = tx - 13; pts = [[sx, y1], [sx + 8, y1], [sx + 8, ym], [l, ym], [l, y2], [tx - 5, y2]]; }
  return { line: roundPoly(pts, 4), head: `M${tx} ${y2}l-6.5 -3.8v7.6z`, r0: Math.min(ia, ib), r1: Math.max(ia, ib) };
}
function depMarkup(d, exp) {
  const g = depGeom(d); if (!g) return '';
  if (!exp && (g.r1 < Win.r0 || g.r0 > Win.r1)) return '';
  const cls = 'dep' + (depViolated(d) ? ' bad' : '') + (S.selDep === d.id && !exp ? ' sel' : '');
  return `<g class="${cls}" data-id="${esc(d.id)}">${exp ? '' : `<path class="dep-hit" d="${g.line}"/>`}<path class="dep-line" d="${g.line}"/><path class="dep-head" d="${g.head}"/></g>`;
}

/* --- Markers --------------------------------------------------------- */
function allMarkers() {
  const list = P.markers.map(m => { const o = S.mkOver.get(m.id); return o ? { ...m, ...o } : m; });
  if (P.settings.showToday) list.push({ id: '__today', label: "Aujourd'hui", date: todayN(), end: null, color: '#D6455D', style: 'solid', builtin: true });
  return list;
}
const markerX = m => m.builtin ? Xr(m.date + .5) : Xr(m.date);
const DASH = { solid: '', dashed: '6 4', dotted: '1.5 3.5' };
function markersMarkup(H, exp) {
  let s = '';
  for (const m of allMarkers()) {
    const x = markerX(m), c = safeColor(m.color), dash = DASH[m.style] ?? '', da = dash ? ` stroke-dasharray="${dash}"` : '';
    const sel = S.selMarker === m.id && !exp ? ' sel' : '';
    let g = '';
    if (m.end != null) {
      const x2 = Xr(m.end + 1);
      g += `<rect class="mk-band" x="${x}" y="0" width="${Math.max(2, x2 - x)}" height="${H}" fill="${c}" fill-opacity=".10"/>`;
      g += `<line class="mk-line" x1="${x + .5}" x2="${x + .5}" y1="0" y2="${H}" stroke="${c}" stroke-opacity=".65" stroke-width="1.5"${da}/><line class="mk-line" x1="${x2 + .5}" x2="${x2 + .5}" y1="0" y2="${H}" stroke="${c}" stroke-opacity=".65" stroke-width="1.5"${da}/>`;
      if (!exp) g += `<rect class="mk-hit" data-mid="${esc(m.id)}" data-part="l" x="${x - 6}" y="0" width="12" height="${H}"/><rect class="mk-hit" data-mid="${esc(m.id)}" data-part="r" x="${x2 - 6}" y="0" width="12" height="${H}"/>`;
    } else {
      g += `<line class="mk-line" x1="${x + .5}" x2="${x + .5}" y1="0" y2="${H}" stroke="${c}" stroke-width="1.5"${da}/>`;
      if (!exp && !m.builtin) g += `<rect class="mk-hit" data-mid="${esc(m.id)}" data-part="m" x="${x - 6}" y="0" width="12" height="${H}"/>`;
    }
    s += `<g class="mk${sel}" data-mk="${esc(m.id)}">${g}</g>`;
  }
  return s;
}
const PILL_FONT = `600 11px ${FONT}`;
const pillLabel = m => fitText(m.label || 'Repère', 150, PILL_FONT);
const pillW = m => Math.ceil(textW(pillLabel(m), PILL_FONT)) + 14;
function layoutPills() {
  const list = allMarkers().map(m => ({ m, x: markerX(m), w: pillW(m) })).sort((a, b) => a.x - b.x);
  const ends = []; S.lanes.clear();
  for (const it of list) {
    let lane = ends.findIndex(e => e + 5 <= it.x);
    if (lane < 0) { if (ends.length < 3) { lane = ends.length; ends.push(0); } else lane = ends.indexOf(Math.min(...ends)); }
    ends[lane] = it.x + it.w; S.lanes.set(it.m.id, lane);
  }
  S.laneCount = ends.length;
}
function pillsMarkup(hh, exp) {
  let s = '';
  for (const m of allMarkers()) {
    const x = markerX(m), lane = S.lanes.get(m.id) ?? 0, y = TIER1 + TIER2 + 4 + lane * 19, c = safeColor(m.color), w = pillW(m);
    const cls = 'pill' + (m.builtin ? ' builtin' : '') + (S.selMarker === m.id && !exp ? ' sel' : '');
    s += `<line x1="${x + .5}" x2="${x + .5}" y1="${y}" y2="${hh}" stroke="${c}" stroke-width="1.5"/>`;
    s += `<g class="${cls}" data-mid="${esc(m.id)}" data-part="m" transform="translate(${x} ${y})"><rect width="${w}" height="17" rx="4" fill="${c}"/><text class="pill-t" x="7" y="12.5" fill="${contrastText(c)}">${esc(pillLabel(m))}</text></g>`;
  }
  return s;
}

/* --- Timeline header ---------------------------------------------------- */
function headerCells(d0, d1, mode = zoomMode(S.ppd)) {
  const top = [], bot = [], td = todayN();
  const eachMonth = (fn) => { let [y, m] = n2ymd(d0); for (;;) { const s = ymd2n(y, m, 1); if (s >= d1) break; const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; fn(s, ymd2n(ny, nm, 1), y, m); y = ny; m = nm; } };
  const eachYear = (fn) => { for (let y = n2ymd(d0)[0]; ; y++) { const s = ymd2n(y, 1, 1); if (s >= d1) break; fn(s, ymd2n(y + 1, 1, 1), y); } };
  if (mode === 'day') {
    for (let d = monday(d0); d < d1; d += 7) { const [y, m] = n2ymd(d + 3); top.push({ s: d, e: d + 7, t: `S${isoWeek(d)} · ${MONTHS[m - 1]} ${y}` }); }
    for (let d = d0; d < d1; d++) bot.push({ s: d, e: d + 1, t: S.ppd >= 30 ? `${DOW[dow(d)]} ${n2ymd(d)[2]}` : String(n2ymd(d)[2]), now: d === td });
  } else if (mode === 'week') {
    eachMonth((s, e, y, m) => top.push({ s, e, t: `${MONTHS[m - 1]} ${y}` }));
    for (let d = monday(d0); d < d1; d += 7) bot.push({ s: d, e: d + 7, t: S.ppd * 7 >= 92 ? `S${isoWeek(d)} · ${pad2(n2ymd(d)[2])}/${pad2(n2ymd(d)[1])}` : `S${isoWeek(d)}`, now: td >= d && td < d + 7 });
  } else if (mode === 'month') {
    eachYear((s, e, y) => top.push({ s, e, t: String(y) }));
    eachMonth((s, e, y, m) => bot.push({ s, e, t: S.ppd >= 3.4 ? MONTHS_S[m - 1] : MONTHS_S[m - 1].slice(0, 1).toUpperCase(), now: td >= s && td < e }));
  } else {
    eachYear((s, e, y) => top.push({ s, e, t: String(y) }));
    eachMonth((s, e, y, m) => { if ((m - 1) % 3 === 0) { const [ny, nm] = m + 3 > 12 ? [y + 1, m - 9] : [y, m + 3]; bot.push({ s, e: ymd2n(ny, nm, 1), t: `T${(m + 2) / 3}`, now: td >= s && td < ymd2n(ny, nm, 1) }); } });
    let [fy, fm] = n2ymd(d0); fm = fm - ((fm - 1) % 3); const qs = ymd2n(fy, fm, 1); if (qs < d0 && !bot.some(b => b.s === qs)) { const [ny, nm] = fm + 3 > 12 ? [fy + 1, fm - 9] : [fy, fm + 3]; bot.unshift({ s: qs, e: ymd2n(ny, nm, 1), t: `T${(fm + 2) / 3}`, now: false }); }
  }
  return { top, bot };
}
const TOP_FONT = `600 11.5px ${FONT}`;
function headerMarkup(d0, d1, W, exp) {
  const { top, bot } = headerCells(d0, d1);
  let s = '', lines = '';
  if (S.ppd >= 7.5) for (let d = d0; d < d1; d++) if (dow(d) === 5) s += `<rect class="h-we" x="${Xr(d)}" y="${TIER1}" width="${Xr(d + 2) - Xr(d)}" height="${TIER2}"/>`;
  for (const c of top) { const x = Xr(c.s); lines += `M${x + .5} 0V${TIER1 + TIER2}`; const tw = Math.ceil(textW(c.t, TOP_FONT)); if (exp && Math.min(Xr(c.e), W) - Math.max(x, 0) < tw + 12) continue; s += `<text class="h-top" y="17" x="${exp ? Math.max(x, 0) + 8 : x + 8}" data-s="${c.s}" data-e="${c.e}" data-w="${tw}">${esc(c.t)}</text>`; }
  for (const c of bot) { const x = Xr(c.s), x2 = Xr(c.e); lines += `M${x + .5} ${TIER1}V${TIER1 + TIER2}`; const a = exp ? Math.max(x, 0) : x, b = exp ? Math.min(x2, W) : x2; if (b - a > 11 && (!exp || b - a >= textW(c.t) + 6)) s += `<text class="h-bot${c.now ? ' t' : ''}" x="${(a + b) / 2}" y="${TIER1 + 16}">${esc(c.t)}</text>`; }
  lines += `M0 ${TIER1 + .5}H${W}M0 ${TIER1 + TIER2 + .5}H${W}`;
  return s + `<path class="h-line" d="${lines}" fill="none"/>`;
}
function stickTopLabels() {
  const vis = sc.scrollLeft;
  for (const el of hBg.querySelectorAll('.h-top')) {
    const a = Xr(+el.dataset.s), b = Xr(+el.dataset.e), w = +el.dataset.w;
    let x = Math.max(a + 8, vis + 8); x = Math.max(a + 8, Math.min(x, b - w - 8));
    el.setAttribute('x', x);
  }
}

/* --- Chart background -------------------------------------------------- */
function bgMarkup(d0, d1, r0, r1, W, H, exp, rows = S.rows) {
  let s = '';
  for (let i = r0; i < Math.min(r1, rows.length); i++) if (isSummary(rows[i].t)) s += `<rect class="c-g" x="0" y="${i * ROW}" width="${W}" height="${ROW}"/>`;
  if (S.ppd >= 7.5) for (let d = d0 - 6; d < d1; d++) if (dow(d) === 5) s += `<rect class="c-we" x="${Xr(d)}" y="0" width="${Xr(d + 2) - Xr(d)}" height="${H}"/>`;
  const { top, bot } = headerCells(d0, d1);
  let v = '', v2 = '', h = '';
  if (exp || S.ppd >= 7.5 || zoomMode(S.ppd) !== 'day') for (const c of bot) v += `M${Xr(c.s) + .5} 0V${H}`;
  for (const c of top) v2 += `M${Xr(c.s) + .5} 0V${H}`;
  const rEnd = exp ? rows.length : r1;
  for (let i = r0; i <= rEnd; i++) h += `M0 ${i * ROW + .5}H${W}`;
  return s + `<path class="c-v" d="${v}"/><path class="c-v2" d="${v2}"/><path class="c-h" d="${h}"/>`;
}

/* --- Grid rows ---------------------------------------------------------- */
const GRIP = '<svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor"><circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></svg>';
const CHEV = '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>';
const PIN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6"/></svg>';
function rowHTML(r, i, pin) {
  const t = r.t, sum = isSummary(t), f = norm(S.filter).trim();
  const dim = f && !(norm(t.name).includes(f) || norm(t.owner).includes(f));
  const col = safeColor(colorOf(t));
  const tw = r.has ? `<button class="tw${t.collapsed && !f ? ' closed' : ''}" data-act="toggle" title="Réduire / développer">${CHEV}</button>` : '<span class="tw-sp"></span>';
  const ic = t.kind === 'milestone' ? `<span class="msi" style="color:${col}">◆</span>` : sum ? `<span class="cdot" data-act="color" title="Couleur" style="background:${col}"></span>` : '';
  const dur = durationOf(t);
  return `<div class="row cols${sum ? ' group' : ''}${S.sel.has(t.id) ? ' sel' : ''}${dim ? ' dim' : ''}" data-id="${esc(t.id)}" style="top:${i * ROW}px">` +
    `<div class="c c-wbs">${pin ? '<span style="width:14px;flex:none"></span>' : `<span class="grip" title="Glisser pour réordonner">${GRIP}</span>`}<span>${esc(idx.wbs.get(t.id))}</span></div>` +
    `<div class="c c-name" data-f="name"><span style="width:${r.lvl * 16}px;flex:none"></span>${tw}${ic}<span class="lbl" title="${esc(t.name)}">${esc(t.name)}</span><button class="pinb${t.pinned ? ' on' : ''}" data-act="pin" title="${t.pinned ? 'Détacher la ligne' : 'Épingler la ligne'}" aria-label="${t.pinned ? 'Détacher la ligne' : 'Épingler la ligne'}">${PIN}</button></div>` +
    `<div class="c c-owner" data-f="owner">${esc(t.owner)}</div>` +
    `<div class="c c-start" data-f="start">${fr(t.start)}</div><div class="c c-end" data-f="end">${fr(t.end)}</div>` +
    `<div class="c c-dur" data-f="dur">${t.kind === 'milestone' ? '0 j' : durText(dur)}</div></div>`;
}
function drawGrid() {
  let s = '';
  const n = S.rows.length;
  for (let i = Win.r0; i < Math.min(Win.r1, n); i++) s += rowHTML(S.rows[i], i);
  if (!S.filter && Win.r1 >= n) s += `<div class="row addrow" data-act="add" style="top:${n * ROW}px"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Ajouter une tâche</div>`;
  gridRows.innerHTML = s;
  gridEls.clear();
  for (const el of gridRows.children) if (el.dataset.id != null) gridEls.set(el.dataset.id, el);
  S.editing = null;
}
function drawPins() {
  const rows = S.pinRows, n = rows.length, W = chartW(), H = n * ROW;
  pinRowsEl.innerHTML = rows.map((r, i) => rowHTML(r, i, true)).join('');
  pinGridEls.clear(); for (const el of pinRowsEl.children) pinGridEls.set(el.dataset.id, el);
  pinChart.setAttribute('width', W); pinChart.setAttribute('height', H);
  pinBg.innerHTML = n ? bgMarkup(Win.d0, Win.d1, 0, n, W, H, true, rows) : '';
  pinMarkers.innerHTML = n ? markersMarkup(H, true) : '';
  pinBars.innerHTML = rows.map((r, i) => barMarkup(r.t, i)).join('');
  pinBarEls.clear(); for (const el of pinBars.children) pinBarEls.set(el.dataset.id, el);
}
function drawHeader() {
  const W = chartW(), hh = headH() - 1;
  hdr.setAttribute('width', W); hdr.setAttribute('height', hh);
  hBg.innerHTML = headerMarkup(Win.d0, Win.d1, W);
  hPills.innerHTML = pillsMarkup(hh);
  stickTopLabels();
}
function drawChart() {
  const W = chartW(), H = chartH();
  chart.setAttribute('width', W); chart.setAttribute('height', H);
  rowHover.setAttribute('width', W);
  lyBg.innerHTML = bgMarkup(Win.d0, Win.d1, Win.r0, Win.r1, W, H);
  lyMarkers.innerHTML = markersMarkup(H);
  let dp = ''; for (const d of P.deps) dp += depMarkup(d);
  lyDeps.innerHTML = dp;
  let b = '';
  for (let i = Win.r0; i < Math.min(Win.r1, S.rows.length); i++) b += barMarkup(S.rows[i].t, i);
  lyBars.innerHTML = b;
  barEls.clear(); for (const el of lyBars.children) barEls.set(el.dataset.id, el);
  depEls.clear(); for (const el of lyDeps.children) depEls.set(el.dataset.id, el);
  drawSelBands();
  if (typeof D !== 'undefined' && D && D.active) { D.prevKeys = null; D.update(); }
}
function drawSelBands() {
  let s = ''; const W = chartW();
  for (const id of S.sel) { const i = S.rowIndex.get(id); if (i != null && i >= Win.r0 && i < Win.r1) s += `<rect x="0" y="${i * ROW}" width="${W}" height="${ROW}" fill="var(--sel)" style="pointer-events:none"/>`; }
  lySel.innerHTML = s;
  let p = ''; for (const id of S.sel) { const i = S.pinIndex.get(id); if (i != null) p += `<rect x="0" y="${i * ROW}" width="${W}" height="${ROW}" fill="var(--sel)" style="pointer-events:none"/>`; }
  pinSel.innerHTML = p;
}
function visRange() {
  const st = sc.scrollTop, sl = sc.scrollLeft;
  return { r0: Math.floor(st / ROW), r1: Math.ceil((st + vpH()) / ROW), d0: V.start + Math.floor(sl / S.ppd), d1: V.start + Math.ceil((sl + vpW()) / S.ppd) };
}
function drawWindow() {
  const v = visRange(), overD = Math.ceil(vpW() / S.ppd * .75) + 7;
  Win.r0 = Math.max(0, v.r0 - OVER_ROWS); Win.r1 = v.r1 + OVER_ROWS;
  Win.d0 = Math.max(V.start, v.d0 - overD); Win.d1 = Math.min(V.end, v.d1 + overD);
  drawGrid(); drawHeader(); drawPins(); drawChart();
}
function onScroll() {
  closeLinkPop(); closeMenus();
  const v = visRange(), n = Math.max(S.rows.length + 1, Math.ceil(chartH() / ROW));
  const need = v.r0 < Win.r0 || Math.min(v.r1, n) > Win.r1 || Math.max(v.d0, V.start) < Win.d0 || Math.min(v.d1, V.end) > Win.d1;
  if (need) { if (S.editing) commitEdit(); drawWindow(); refreshSelectionClasses(); }
  else stickTopLabels();
  if (typeof D !== 'undefined' && D) D.dirty = true;
}
/** Grow the timeline range around the project; never shrink under the user. */
function ensureView() {
  const e = projectExtent(), lo = e.min - 45, hi = e.max + 90;
  if (V.start == null) { V.start = lo; V.end = hi; }
  let shift = 0;
  if (lo < V.start) { shift = V.start - lo; V.start = lo; }
  V.end = Math.max(V.end, hi);
  const minEnd = V.start + Math.ceil(vpW() / S.ppd) + 14;
  if (V.end < minEnd) V.end = minEnd;
  return shift;
}
const COL_KEYS = ['wbs', 'name', 'owner', 'start', 'end', 'dur'];
function applyCols() {
  const c = S.colW, st = document.documentElement.style;
  st.setProperty('--cols', `${c.wbs}px minmax(${c.name}px,1fr) ${c.owner}px ${c.start}px ${c.end}px ${c.dur}px`);
  st.setProperty('--c-wbs', c.wbs + 'px');
}
function applySizes() {
  applyCols();
  document.documentElement.style.setProperty('--head-h', headH() + 'px');
  document.documentElement.style.setProperty('--pin-h', pinH() + 'px');
  $('#sheet').classList.toggle('haspins', S.pinRows.length > 0);
  $('#pinWrap').style.width = chartW() + 'px';
  document.documentElement.style.setProperty('--gw', S.gw + 'px');
  $('#hdrWrap').style.width = chartW() + 'px';
  $('#chartWrap').style.width = chartW() + 'px';
  $('#chartWrap').style.height = chartH() + 'px';
  gridRows.style.height = chartH() + 'px';
  chart.setAttribute('width', chartW()); chart.setAttribute('height', chartH());
}
function renderAll() {
  reindex(); recompute(); buildRows(); layoutPills(); buildPins();
  const shift = ensureView();
  applySizes();
  if (shift) sc.scrollLeft += shift * S.ppd;
  drawWindow();
  refreshSelection(); setDirtyUI(); updateStatus(); fillPanel(); updateToolbar();
  const em = $('#empty'), none = !P.tasks.length;
  em.style.display = none ? 'block' : 'none';
  if (none) { em.style.left = (S.gw + 40) + 'px'; em.style.right = '40px'; em.style.top = (headH() + 90) + 'px'; }
}
function refreshSelectionClasses() {
  for (const [id, el] of barEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of gridEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of pinBarEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of pinGridEls) el.classList.toggle('sel', S.sel.has(id));
  for (const [id, el] of depEls) el.classList.toggle('sel', id === S.selDep);
  for (const el of lyMarkers.children) el.classList.toggle('sel', el.dataset.mk === S.selMarker);
  for (const el of hPills.querySelectorAll('.pill')) el.classList.toggle('sel', el.dataset.mid === S.selMarker);
  drawSelBands();
}
function refreshSelection() { refreshSelectionClasses(); updateToolbar(); updateStatus(); if (S.panel.mode === 'task' || S.panel.mode === 'multi') syncTaskPanel(); }
function updateToolbar() {
  const has = S.sel.size > 0;
  for (const id of ['bDup', 'bIndent', 'bOutdent', 'bDetails', 'bPin']) $('#' + id).disabled = !has;
  $('#bDel').disabled = !(has || S.selDep || S.selMarker);
  $('#bPush').classList.toggle('on', P.settings.autoPush);
  $('#projNameText').textContent = P.name || 'Sans titre';
  const mode = zoomMode(S.ppd);
  for (const b of $$('#zoomSeg button')) b.classList.toggle('on', b.dataset.z === mode);
  $('#bMarkers').classList.toggle('on', S.panel.mode === 'markers' || S.panel.mode === 'marker');
}
function updateStatus() {
  const n = P.tasks.length, sel = S.sel.size;
  $('#stCount').innerHTML = `<b>${n}</b> élément${n > 1 ? 's' : ''}` + (S.filter ? ` · <b>${S.rows.length}</b> affiché${S.rows.length > 1 ? 's' : ''}` : '') + (sel ? ` · <b>${sel}</b> sélectionné${sel > 1 ? 's' : ''}` : '') + (S.pinHidden ? ` · <b>${S.pinHidden}</b> épinglé${S.pinHidden > 1 ? 's' : ''} masqué${S.pinHidden > 1 ? 's' : ''} (fenêtre trop petite)` : '');
  const e = projectExtent(), weeks = e.hasTasks ? Math.ceil((e.taskMax - e.taskMin + 1) / 7) : 0;
  $('#cornerInfo').textContent = e.hasTasks ? `Du ${fr(e.taskMin)} au ${fr(e.taskMax)} · ${weeks} semaine${weeks > 1 ? 's' : ''}` : '';
  $('#stHint').textContent = 'Glisser sur la frise : créer  ·  Maj+glisser dans le vide : lasso  ·  Alt : aligner sur la semaine  ·  Maj : aimanter aux bords  ·  Ctrl+glisser une barre : réordonner  ·  Échap : annuler';
}

/* --- Full chart as a standalone SVG (PNG export and print) ------------- */
function buildExportSVG(ppd) {
  const saved = { ppd: S.ppd, dark: S.dark, start: V.start, end: V.end, r0: Win.r0, r1: Win.r1 };
  const e = projectExtent();
  S.dark = false; S.ppd = ppd; V.start = e.min - 3; V.end = e.max + 8;
  for (const { t } of S.rows) if (t.start != null) V.end = Math.max(V.end, Math.ceil((t.kind === 'milestone' ? t.start + 1 : t.end + 1) + (textW(t.name, `600 12px ${FONT}`) + 44) / ppd));
  layoutPills();
  const rows = S.rows, cw = chartW(), hh = headH(), H = rows.length * ROW + 1;
  const F13 = `13px ${FONT}`;
  let nameW = 160; for (const r of rows) nameW = Math.max(nameW, Math.min(340, textW(r.t.name, `600 13px ${FONT}`) + r.lvl * 16 + 26));
  const cols = [52, Math.ceil(nameW), 110, 84, 84, 54], gw = cols.reduce((a, b) => a + b, 0), W = gw + cw;
  let g = `<rect width="${gw}" height="${hh}" fill="#f7f8fa"/>`;
  const heads = ['N°', 'Tâche', 'Responsable', 'Début', 'Fin', 'Durée'];
  let cx = 0; heads.forEach((h, i) => { const anchor = i === 5 ? 'end' : 'start', tx = i === 5 ? cx + cols[i] - 8 : cx + 8; g += `<text x="${tx}" y="${hh - 10}" font-size="11.5" font-weight="600" fill="#566172" text-anchor="${anchor}">${h}</text>`; cx += cols[i]; });
  rows.forEach((r, i) => {
    const t = r.t, y = hh + i * ROW, b = y + 21, sum = isSummary(t), fw = sum ? ' font-weight="600"' : '';
    if (sum) g += `<rect y="${y}" width="${gw}" height="${ROW}" fill="#fafbfc"/>`;
    let x = 0;
    g += `<text x="${x + 8}" y="${b}" font-size="11.5" fill="#7f8a9a">${esc(idx.wbs.get(t.id))}</text>`; x += cols[0];
    const ind = 6 + r.lvl * 16;
    g += `<text x="${x + ind}" y="${b}" font-size="13" fill="#1f2733"${fw}>${t.kind === 'milestone' ? '◆ ' : ''}${esc(fitText(t.name, cols[1] - ind - 8, F13))}</text>`; x += cols[1];
    g += `<text x="${x + 8}" y="${b}" font-size="12.5" fill="#566172">${esc(fitText(t.owner || '', cols[2] - 14, F13))}</text>`; x += cols[2];
    g += `<text x="${x + 8}" y="${b}" font-size="12.5" fill="#566172">${fr(t.start)}</text>`; x += cols[3];
    g += `<text x="${x + 8}" y="${b}" font-size="12.5" fill="#566172">${fr(t.end)}</text>`; x += cols[4];
    g += `<text x="${x + cols[5] - 8}" y="${b}" font-size="12.5" fill="#566172" text-anchor="end">${t.kind === 'milestone' ? '0 j' : durText(durationOf(t))}</text>`;
    g += `<path d="M0 ${y + ROW - .5}H${gw}" stroke="#eff1f5"/>`;
  });
  let c = `<rect width="${cw}" height="${hh}" fill="#f7f8fa"/>${headerMarkup(V.start, V.end, cw, true)}${pillsMarkup(hh - 1, true)}`;
  let bars = ''; rows.forEach((r, i) => { bars += barMarkup(r.t, i, true); });
  let deps = ''; for (const d of P.deps) deps += depMarkup(d, true);
  c += `<g transform="translate(0 ${hh})">${bgMarkup(V.start, V.end, 0, rows.length, cw, H, true)}${markersMarkup(H, true)}${deps}${bars}</g>`;
  c = `<svg x="${gw}" y="0" width="${cw}" height="${hh + H}">${c}</svg>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${hh + H}" viewBox="0 0 ${W} ${hh + H}" font-family="${FONT}"><style>svg{${LIGHT_VARS}}${SVG_CSS}</style><rect width="${W}" height="${hh + H}" fill="#fff"/>${g}<path d="M${gw - .5} 0V${hh + H}M0 ${hh - .5}H${W}" stroke="#d3d8e1"/>${c}</svg>`;
  S.ppd = saved.ppd; S.dark = saved.dark; V.start = saved.start; V.end = saved.end; Win.r0 = saved.r0; Win.r1 = saved.r1;
  layoutPills();
  return { svg, W, H: hh + H };
}
