/** Autosave in localStorage: the document, whether it was saved, and the view preferences. */
import type { Lang } from '../i18n';
import type { IoCtx } from './context';
import { isDirty, serialize } from './context';

/** What the autosave holds (also what an embedding page passes as `project`). */
export interface Autosave {
  /** The document (file text, or a parsed file object). */
  doc: unknown;
  /** The document had unsaved changes. */
  dirty?: boolean;
  fileName?: string | null;
  ui?: {
    ppd?: number;
    gw?: number;
    colW?: Partial<Record<string, number>>;
    dark?: boolean;
    /** UI language chosen with the switch (a UI preference, never in the file). */
    lang?: Lang;
    /** Theme chosen with the theme button; absent: the `theme` option or 'auto'. Older autosaves only have `dark`. */
    theme?: 'light' | 'dark';
    /** Scroll position and timeline range. */
    sl?: number;
    st?: number;
    vs?: number;
    ve?: number;
  };
}

export function scheduleAutosave(c: IoCtx): void {
  c.life.clearTimeout(c.autosaveTimer);
  c.autosaveTimer = c.life.setTimeout(() => flushAutosave(c), 350);
}

export function flushAutosave(c: IoCtx): void {
  c.life.clearTimeout(c.autosaveTimer);
  if (!c.autosaveKey || c.destroyed) return;
  const { S, V, els } = c;
  const data: Autosave = {
    doc: serialize(c),
    dirty: isDirty(c),
    fileName: S.fileName,
    ui: {
      ppd: S.ppd,
      gw: S.gw,
      colW: S.colW,
      // Before `theme`, the dark theme was the only choice (light was the default)
      dark: c.themePref === 'dark',
      lang: c.langPref ?? undefined,
      theme: c.themePref ?? undefined,
      sl: els.sc.scrollLeft,
      st: els.sc.scrollTop,
      vs: V.start,
      ve: V.end,
    },
  };
  try {
    localStorage.setItem(c.autosaveKey, JSON.stringify(data));
  } catch {
    /* storage unavailable or full */
  }
}

/** The last autosave, or null. The keys of earlier releases are read, newest first, only when there is none under the current key. */
export function readAutosave(c: Pick<IoCtx, 'autosaveKey' | 'autosaveOlder'>): Autosave | null {
  if (!c.autosaveKey) return null;
  try {
    let raw = localStorage.getItem(c.autosaveKey);
    for (const k of c.autosaveOlder) raw ??= localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as Autosave) : null;
  } catch {
    return null;
  }
}

export function installAutosave(c: IoCtx): void {
  c.life.listen(window, 'pagehide', () => flushAutosave(c));
  c.life.listen(window, 'beforeunload', (e) => {
    flushAutosave(c);
    if (isDirty(c)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}
