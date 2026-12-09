// Test-page instrumentation: records the listeners added to window and document and the
// timers and animation frames started after install(), to check that destroy() releases them.
type Listener = { target: string; type: string; signal?: AbortSignal; removed: boolean; fn: unknown };

export interface Probe {
  /** Listeners on window/document still attached (not removed, signal not aborted). */
  liveListeners(): string[];
  /** Timers and frames started and neither run nor cancelled. */
  pendingTimers(): number;
}

export function installProbe(): Probe {
  const listeners: Listener[] = [];
  for (const [name, target] of [
    ['window', window],
    ['document', document],
  ] as const) {
    const add = target.addEventListener.bind(target),
      remove = target.removeEventListener.bind(target);
    target.addEventListener = (
      type: string,
      fn: EventListenerOrEventListenerObject,
      o?: boolean | AddEventListenerOptions,
    ) => {
      listeners.push({
        target: name,
        type,
        signal: typeof o === 'object' ? o.signal : undefined,
        removed: false,
        fn,
      });
      add(type, fn, o);
    };
    target.removeEventListener = (
      type: string,
      fn: EventListenerOrEventListenerObject,
      o?: boolean | EventListenerOptions,
    ) => {
      for (const l of listeners) if (l.target === name && l.type === type && l.fn === fn) l.removed = true;
      remove(type, fn, o);
    };
  }
  const pending = new Set<string>();
  const st = window.setTimeout.bind(window),
    ct = window.clearTimeout.bind(window),
    raf = window.requestAnimationFrame.bind(window),
    caf = window.cancelAnimationFrame.bind(window);
  window.setTimeout = ((fn: () => void, ms?: number) => {
    const id: number = st(() => {
      pending.delete('t' + id);
      fn();
    }, ms);
    pending.add('t' + id);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = (id?: number) => {
    pending.delete('t' + id);
    ct(id);
  };
  window.requestAnimationFrame = (fn: FrameRequestCallback) => {
    const id = raf((t) => {
      pending.delete('f' + id);
      fn(t);
    });
    pending.add('f' + id);
    return id;
  };
  window.cancelAnimationFrame = (id: number) => {
    pending.delete('f' + id);
    caf(id);
  };
  return {
    liveListeners: () =>
      listeners.filter((l) => !l.removed && !l.signal?.aborted).map((l) => `${l.target}:${l.type}`),
    pendingTimers: () => pending.size,
  };
}
