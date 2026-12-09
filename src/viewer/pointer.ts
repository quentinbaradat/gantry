/**
 * Pointer handling, navigation base: selecting, panning, hovering, column and grid
 * resizing, zooming with Ctrl+wheel (and trackpad pinch). The editor claims presses and
 * double-clicks first through c.hooks; what it leaves is handled here.
 */
import { clamp } from '../core/text';
import { type ColKey } from '../render/view';
import type { Ctx } from './context';
import { busy, chartPt, dragStart, rowAt, startPan } from './drag';
import { onScroll, renderAll, vpW } from './draw';
import { barTip, hideTip, setHover } from './hover';
import { colContentW, colContext, setColW, setZoom, toggleCollapse, togglePin } from './navigation';
import { openPanel } from './panel';
import { clearSelection, clickSelect, pressSelect, selectOnly, selectRange, toggleSel } from './selection';

const isSecondary = (e: PointerEvent) => e.pointerType === 'mouse' && e.button !== 0;
const zoneOf = (tg: Element) => (tg as HTMLElement | SVGElement).dataset?.z;
const mods = (e: PointerEvent | MouseEvent) => ({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });

export function installPointer(c: Ctx): void {
  const { els, S, hooks } = c;
  const { listen } = c.life;
  const { chart, gridRows, pinChart, pinRows, sc, corner, split } = els;

  /* --- Chart --------------------------------------------------------------- */
  chart.addEventListener('pointerdown', (e) => {
    if (isSecondary(e) || busy(c, e)) return;
    hooks.beforeRedraw?.();
    if (hooks.chartPointerDown?.(e)) return;
    const tg = e.target as Element,
      barEl = tg.closest<SVGGElement>('.bar');
    if (zoneOf(tg) && barEl) {
      const id = barEl.dataset.id!,
        m = mods(e);
      pressSelect(c, id, e);
      startPan(c, e, () => clickSelect(c, id, m));
      return;
    }
    startPan(c, e, () => clearSelection(c));
  });
  /* A long press must not open the browser's context menu: it would cancel the gesture. */
  chart.addEventListener('contextmenu', (e) => {
    if (c.D || S.lastPT === 'touch') e.preventDefault();
  });
  chart.addEventListener('pointermove', (e) => {
    if (c.D) return;
    setHover(c, rowAt(chartPt(c, e.clientX, e.clientY).y));
    barTip(c, e);
  });
  chart.addEventListener('pointerleave', () => {
    setHover(c, -1);
    hideTip(c);
  });
  chart.addEventListener('dblclick', (e) => {
    if (hooks.chartDblClick?.(e)) return;
    const tg = e.target as Element,
      barEl = tg.closest<SVGGElement>('.bar');
    if (barEl && zoneOf(tg)) {
      selectOnly(c, barEl.dataset.id!);
      openPanel(c, 'task', barEl.dataset.id!);
    }
  });

  /* --- Grid ---------------------------------------------------------------- */
  gridRows.addEventListener('pointerdown', (e) => {
    if (isSecondary(e) || busy(c, e)) return;
    const tg = e.target as Element;
    if (tg.closest('input,[data-act]')) return;
    const rowEl = tg.closest<HTMLElement>('.row');
    if (!rowEl) return;
    hooks.beforeRedraw?.();
    if (hooks.gridPointerDown?.(e, rowEl)) return;
    if (e.pointerType === 'touch') return; // selected on click
    const id = rowEl.dataset.id!;
    if (e.ctrlKey || e.metaKey) toggleSel(c, id);
    else if (e.shiftKey) selectRange(c, id);
    else selectOnly(c, id);
  });
  gridRows.addEventListener('click', (e) => {
    const tg = e.target as Element;
    const act = tg.closest<HTMLElement>('[data-act]');
    if (act) {
      if (hooks.gridAction?.(act, e)) return;
      const a = act.dataset.act,
        id = act.closest<HTMLElement>('.row')?.dataset.id;
      if (id == null) return;
      if (a === 'toggle') toggleCollapse(c, id);
      if (a === 'pin') togglePin(c, [id]);
      return;
    }
    if ((e as PointerEvent).pointerType === 'touch' || S.lastPT === 'touch') {
      const r = tg.closest<HTMLElement>('.row');
      if (r && r.dataset.id) selectOnly(c, r.dataset.id);
    }
  });
  // the last pointer type (touch or not); a guest of the page (the embed) only watches its own element
  listen(
    c.keysNeedFocus ? c.host : window,
    'pointerdown',
    (e) => {
      S.lastPT = (e as PointerEvent).pointerType;
    },
    true,
  );
  gridRows.addEventListener('pointermove', (e) => {
    if (c.D) return;
    const r = (e.target as Element).closest<HTMLElement>('.row');
    if (r && r.dataset.id != null) setHover(c, S.rowIndex.get(r.dataset.id) ?? -1);
  });
  gridRows.addEventListener('pointerleave', () => setHover(c, -1));

  /* --- Pinned rows: the same gestures, without vertical ones --------------- */
  pinChart.addEventListener('pointerdown', (e) => {
    if (isSecondary(e) || busy(c, e)) return;
    hooks.beforeRedraw?.();
    if (hooks.pinPointerDown?.(e)) return;
    const tg = e.target as Element,
      barEl = tg.closest<SVGGElement>('.bar');
    if (zoneOf(tg) && barEl) clickSelect(c, barEl.dataset.id!, mods(e));
  });
  pinChart.addEventListener('click', (e) => {
    const tg = e.target as Element;
    if (!tg.closest('.bar') || !zoneOf(tg)) clearSelection(c);
  });
  pinChart.addEventListener('dblclick', (e) => {
    const tg = e.target as Element,
      b = tg.closest<SVGGElement>('.bar');
    if (b && zoneOf(tg)) {
      selectOnly(c, b.dataset.id!);
      openPanel(c, 'task', b.dataset.id!);
    }
  });
  pinChart.addEventListener('pointermove', (e) => barTip(c, e));
  pinChart.addEventListener('pointerleave', () => hideTip(c));
  pinChart.addEventListener('contextmenu', (e) => {
    if (c.D || S.lastPT === 'touch') e.preventDefault();
  });
  pinRows.addEventListener('pointerdown', (e) => {
    const tg = e.target as Element;
    if (isSecondary(e) || tg.closest('input,[data-act]')) return;
    const r = tg.closest<HTMLElement>('.row');
    if (!r) return;
    hooks.beforeRedraw?.();
    const id = r.dataset.id!;
    if (e.ctrlKey || e.metaKey) toggleSel(c, id);
    else if (e.shiftKey) selectRange(c, id);
    else selectOnly(c, id);
  });
  pinRows.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!act) return;
    if (hooks.gridAction?.(act, e)) return;
    const id = act.closest<HTMLElement>('.row')?.dataset.id;
    if (id != null && act.dataset.act === 'pin') togglePin(c, [id]);
  });

  /* --- Column widths and the grid / chart splitter ------------------------- */
  corner.addEventListener('pointerdown', (e) => {
    const h = (e.target as Element).closest<HTMLElement>('.col-rs');
    if (!h || isSecondary(e) || busy(c, e)) return;
    const ctx = colContext(c, h.dataset.col as ColKey),
      saved = { ...S.colW },
      gw0 = S.gw;
    dragStart(
      c,
      {
        type: 'col',
        axes: '',
        thr: 1,
        update() {
          setColW(c, ctx, ctx.w0 + this.cx - this.x0);
        },
        commit() {
          renderAll(c);
          hooks.viewChanged?.();
        },
        onCancel() {
          S.colW = saved;
          S.gw = gw0;
        },
      },
      e,
      corner,
    );
  });
  corner.addEventListener('dblclick', (e) => {
    const h = (e.target as Element).closest<HTMLElement>('.col-rs');
    if (!h) return;
    const key = h.dataset.col as ColKey;
    setColW(c, colContext(c, key), colContentW(c, key));
    renderAll(c);
    hooks.viewChanged?.();
  });
  split.addEventListener('pointerdown', (e) => {
    if (isSecondary(e) || busy(c, e)) return;
    const gw0 = S.gw;
    dragStart(
      c,
      {
        type: 'splitter',
        axes: '',
        thr: 1,
        update() {
          S.gw = clamp(gw0 + this.cx - this.x0, 180, Math.max(260, sc.clientWidth - 160));
          c.host.style.setProperty('--gw', S.gw + 'px');
        },
        commit() {
          renderAll(c);
          hooks.viewChanged?.();
        },
        onCancel() {
          S.gw = gw0;
          c.host.style.setProperty('--gw', S.gw + 'px');
        },
      },
      e,
      split,
    );
  });

  /* --- Ctrl+wheel zoom (a trackpad pinch arrives as Ctrl+wheel), scrolling --- */
  let wheelAcc = 0,
    wheelRaf = 0,
    wheelX = 0;
  sc.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      wheelAcc += clamp(e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, -160, 160);
      wheelX = e.clientX;
      if (wheelRaf) return;
      wheelRaf = c.life.raf(() => {
        wheelRaf = 0;
        const r = chart.getBoundingClientRect(),
          x = clamp(wheelX - r.left, sc.scrollLeft, sc.scrollLeft + vpW(c));
        setZoom(c, S.ppd * Math.exp(-wheelAcc * 0.0016), c.V.start + x / S.ppd, x - sc.scrollLeft);
        wheelAcc = 0;
      });
    },
    { passive: false },
  );
  sc.addEventListener('scroll', () => onScroll(c), { passive: true });
}
