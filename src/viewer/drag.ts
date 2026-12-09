/**
 * One drag controller for every gesture. pointermove only stores the position; a frame
 * loop computes the preview and touches only the dragged elements. The model and the
 * full render change once, on pointer up.
 */
import { clamp } from '../core/text';
import { ROW, chartW, headH } from '../render/view';
import type { Ctx, Drag, DragSpec } from './context';
import { applySizes, drawWindow, pinH, refreshSelectionClasses, renderAll, vpW } from './draw';
import { hideTip } from './hover';
import { flushFocus } from './ui';

/** Client position -> chart pixels. */
export const chartPt = (c: Ctx, cx: number, cy: number): { x: number; y: number } => {
  const r = c.els.chart.getBoundingClientRect();
  return { x: cx - r.left, y: cy - r.top };
};
export const dayAt = (c: Ctx, x: number): number => c.V.start + Math.floor(x / c.S.ppd);
export const rowAt = (y: number): number => Math.floor(y / ROW);

/** Starts a gesture from a press. Pointer capture waits for the threshold (capturing on press would retarget click and dblclick). */
export function dragStart(c: Ctx, spec: DragSpec, e: PointerEvent | SyntheticPress, capEl: Element): Drag {
  flushFocus(c);
  hideTip(c);
  c.hooks.closePopups?.();
  const p = chartPt(c, e.clientX, e.clientY);
  const D: Drag = Object.assign(
    {
      pid: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      sx: p.x,
      sy: p.y,
      alt: e.altKey,
      shift: e.shiftKey,
      ctrl: e.ctrlKey || e.metaKey,
      active: false,
      thr: 3,
      dirty: true,
      axes: 'x',
      capEl,
      raf: 0,
      lp: 0,
      pinIdx: null,
      prevKeys: null,
      leaf: null,
    },
    spec,
  );
  c.D = D;
  watchPointer(c);
  const tick = () => {
    const d = c.D;
    if (!d) return;
    if (!d.active && dragDist(d) >= d.thr) activateDrag(c, d);
    if (d.active) {
      autoScrollStep(c, d);
      if (d.dirty) {
        d.dirty = false;
        d.update();
      }
    }
    if (c.D) c.D.raf = c.life.raf(tick);
  };
  D.raf = c.life.raf(tick);
  return D;
}

/** A press recreated by code (long press turning into a draw). */
export interface SyntheticPress {
  pointerId: number;
  clientX: number;
  clientY: number;
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** True when this press must be ignored: a drag from another pointer runs. A stale drag from the same pointer is dropped. */
export function busy(c: Ctx, e: PointerEvent): boolean {
  if (!c.D) return false;
  if (e.pointerId !== c.D.pid) return true;
  cancelDrag(c);
  return false;
}

function activateDrag(c: Ctx, D: Drag): void {
  try {
    D.capEl.setPointerCapture(D.pid);
  } catch {
    /* synthetic pointer */
  }
  D.active = true;
  D.dirty = true;
  c.host.classList.add('dragging', 'drag-' + D.type);
  hideTip(c);
  D.onStart?.();
}

const dragDist = (D: Drag) => Math.hypot(D.cx - D.x0, D.cy - D.y0);
const autoSpeed = (t: number) => Math.ceil(2 + 20 * t * t);

/** Scrolls when the pointer is near an edge; grows the timeline at its ends. */
function autoScrollStep(c: Ctx, D: Drag): void {
  if (!D.axes) return;
  const { sc } = c.els,
    { S, V } = c;
  const r = sc.getBoundingClientRect(),
    M = 46;
  const L = r.left + S.gw,
    R = r.left + sc.clientWidth,
    Tp = r.top + headH(c) + pinH(c),
    B = r.top + sc.clientHeight;
  let dx = 0,
    dy = 0;
  if (D.axes.includes('x') && Math.abs(D.cx - D.x0) > 14) {
    if (D.cx < L + M) dx = -autoSpeed(clamp((L + M - D.cx) / M, 0, 1.4));
    else if (D.cx > R - M) dx = autoSpeed(clamp((D.cx - (R - M)) / M, 0, 1.4));
  }
  if (D.axes.includes('y') && Math.abs(D.cy - D.y0) > 14) {
    if (D.cy < Tp + M) dy = -autoSpeed(clamp((Tp + M - D.cy) / M, 0, 1.4));
    else if (D.cy > B - M) dy = autoSpeed(clamp((D.cy - (B - M)) / M, 0, 1.4));
  }
  if (dx) {
    const sl = sc.scrollLeft,
      W = chartW(c),
      vw = vpW(c);
    if (dx > 0 && sl + vw + dx >= W - 4) {
      V.end += 45;
      applySizes(c);
      drawWindow(c);
      refreshSelectionClasses(c);
    } else if (dx < 0 && sl + dx <= 4) {
      V.start -= 45;
      D.sx += 45 * S.ppd;
      applySizes(c);
      sc.scrollLeft = sl + 45 * S.ppd;
      drawWindow(c);
      refreshSelectionClasses(c);
      D.onRebase?.();
    }
    sc.scrollLeft += dx;
    D.dirty = true;
  }
  if (dy) {
    sc.scrollTop += dy;
    D.dirty = true;
  }
}

/** Ends the gesture and removes its feedback (without committing). */
export function endDrag(c: Ctx): void {
  const D = c.D;
  if (!D) return;
  const { els } = c;
  c.life.caf(D.raf);
  if (D.lp) c.life.clearTimeout(D.lp);
  if (D.active)
    try {
      D.capEl.releasePointerCapture(D.pid);
    } catch {
      /* already released */
    }
  c.host.classList.remove('dragging', 'drag-' + D.type);
  for (const el of [
    ...els.lyBars.querySelectorAll('.active,.drop'),
    ...els.pinBars.querySelectorAll('.active,.drop'),
  ])
    el.classList.remove('active', 'drop');
  els.lyOver.innerHTML = '';
  els.hOv.innerHTML = '';
  els.pinOv.innerHTML = '';
  c.hooks.dragEnd?.();
  c.S.mkOver.clear();
  c.D = null;
  stopWatching(c);
}

export function cancelDrag(c: Ctx): void {
  const D = c.D;
  if (!D) return;
  const was = D.active;
  D.onCancel?.();
  endDrag(c);
  if (was) renderAll(c);
}

function finishDrag(c: Ctx): void {
  const d = c.D;
  if (!d) return;
  if (!d.active && dragDist(d) >= d.thr) activateDrag(c, d);
  if (d.active) {
    d.update();
    const fn = d.commit;
    endDrag(c);
    fn?.call(d);
  } else {
    const fn = d.click;
    endDrag(c);
    fn?.call(d);
  }
}

/** Pan the chart with the pointer; a short press is a click. */
export function startPan(c: Ctx, e: PointerEvent, click: (this: Drag) => void): Drag {
  const sc = c.els.sc;
  const sl0 = sc.scrollLeft,
    st0 = sc.scrollTop;
  return dragStart(
    c,
    {
      type: 'pan',
      axes: '',
      thr: 8,
      onStart() {
        c.life.clearTimeout(this.lp);
        this.lp = 0;
      },
      update() {
        sc.scrollLeft = sl0 - (this.cx - this.x0);
        sc.scrollTop = st0 - (this.cy - this.y0);
      },
      click,
    },
    e,
    c.els.chart,
  );
}

const watching = new WeakMap<Ctx, AbortController>();

/**
 * The window listeners of a drag, while it lasts: the pointer may leave the instance. None
 * is installed otherwise (a page may hold many viewers; the original app had them always).
 */
function watchPointer(c: Ctx): void {
  stopWatching(c);
  const ac = new AbortController();
  watching.set(c, ac);
  c.life.signal.addEventListener('abort', () => ac.abort(), { once: true, signal: ac.signal });
  const o = { signal: ac.signal };
  addEventListener(
    'pointermove',
    (e) => {
      const D = c.D;
      if (!D || e.pointerId !== D.pid) return;
      D.cx = e.clientX;
      D.cy = e.clientY;
      D.alt = e.altKey;
      D.shift = e.shiftKey;
      D.ctrl = e.ctrlKey || e.metaKey;
      D.dirty = true;
    },
    o,
  );
  addEventListener(
    'pointerup',
    (e) => {
      const D = c.D;
      if (!D || e.pointerId !== D.pid) return;
      D.cx = e.clientX;
      D.cy = e.clientY;
      D.alt = e.altKey;
      D.shift = e.shiftKey;
      finishDrag(c);
    },
    o,
  );
  addEventListener(
    'pointercancel',
    (e) => {
      if (c.D && e.pointerId === c.D.pid) cancelDrag(c);
    },
    o,
  );
}

function stopWatching(c: Ctx): void {
  watching.get(c)?.abort();
  watching.delete(c);
}
