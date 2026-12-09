/**
 * Keyboard, navigation base. Only the active instance (the last one pressed or focused)
 * takes keys, and in the viewer only while the focus is inside it (c.keysNeedFocus); a running drag takes Escape and the modifiers first. The editor's keys go
 * through c.hooks.keyFirst / c.hooks.key.
 */
import { clamp } from '../core/text';
import type { Ctx } from './context';
import { cancelDrag } from './drag';
import { getTask, isSummary } from '../core/project-index';
import { ROW, headH } from '../render/view';
import { pinH, refreshSelection } from './draw';
import { revealRow, toggleCollapse, togglePin } from './navigation';
import { closePanel, openPanel } from './panel';
import { clearSelection, selectOnly } from './selection';

const MODIFIERS = new Set(['Alt', 'Shift', 'Control']);
/** Keys a focused button keeps (it is pressed with them). The others still act on the selection, as they always did. */
const CONTROL_KEYS = new Set(['Enter', ' ']);

export function installKeyboard(c: Ctx): void {
  const { listen } = c.life;
  const { S, hooks } = c;
  // a guest of the page (the embed) listens on its own element: keys need its focus anyway
  const target: EventTarget = c.keysNeedFocus ? c.host : document;
  listen(target, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    const D = c.D;
    if (D) {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelDrag(c);
        return;
      }
      if (MODIFIERS.has(e.key)) {
        e.preventDefault();
        D.alt = e.altKey;
        D.shift = e.shiftKey;
        D.ctrl = e.ctrlKey;
        D.dirty = true;
        return;
      }
      if (e.altKey) e.preventDefault();
      return;
    }
    if (!c.active) return; // another instance on the page has the keyboard
    if (c.keysNeedFocus && !hasFocus(c)) return; // the page's own shortcuts
    if (hooks.keyFirst?.(e)) return;
    const kt = e.composedPath()[0] as HTMLElement; // the real target, also inside a shadow root
    const inField = kt.matches && kt.matches('input,textarea,select');
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase();
    if (inField) {
      // Escape leaves the field (it commits as it loses the focus); in the panel, the focus
      // stays in the panel, on its close button (a second Escape closes the panel)
      if (e.key === 'Escape') {
        kt.blur();
        if (S.panel.mode && c.els.panel.contains(kt))
          c.els.panel.querySelector<HTMLElement>('#panelClose')?.focus({ preventScroll: true });
      }
      return;
    }
    // a focused control (a toolbar button, a link) keeps Enter and Space: they press it
    if (
      kt !== c.els.sc &&
      kt.closest?.('button, a[href], [role="button"], [role="menuitem"]') &&
      CONTROL_KEYS.has(e.key)
    )
      return;
    if (hooks.key?.(e, mod, k)) return;
    if (mod && k === 'a') {
      e.preventDefault();
      S.sel = new Set(S.rows.map((r) => r.t.id));
      refreshSelection(c);
      return;
    }
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown': {
        if (!S.sel.size) {
          // nothing selected, the chart has the focus: the first (down) or last (up) row in view
          const sc = c.els.sc;
          if (!(kt === sc || sc.contains(kt)) || !S.rows.length || e.altKey || mod) return;
          e.preventDefault();
          const top = Math.ceil(sc.scrollTop / ROW),
            shown = Math.max(1, Math.floor((sc.clientHeight - headH(c) - pinH(c)) / ROW));
          const id = S.rows[clamp(e.key === 'ArrowDown' ? top : top + shown - 1, 0, S.rows.length - 1)]!.t.id;
          selectOnly(c, id);
          revealRow(c, id);
          return;
        }
        e.preventDefault();
        const ids = [...S.sel].map((id) => S.rowIndex.get(id)).filter((v): v is number => v != null);
        if (!ids.length) return;
        const i = clamp(
          e.key === 'ArrowUp' ? Math.min(...ids) - 1 : Math.max(...ids) + 1,
          0,
          S.rows.length - 1,
        );
        const id = S.rows[i]!.t.id;
        selectOnly(c, id);
        revealRow(c, id);
        break;
      }
      case 'ArrowLeft':
      case 'ArrowRight': {
        // one group selected: left folds it, right unfolds it (else the keys scroll); in the
        // editor, where the arrows move tasks, with Ctrl
        if (S.sel.size !== 1 || S.filter || e.altKey || e.shiftKey) return;
        const id = [...S.sel][0]!,
          t = getTask(c.idx, id);
        const fold = e.key === 'ArrowLeft';
        if (!t || !isSummary(c.idx, t) || !!t.collapsed === fold) return;
        e.preventDefault();
        toggleCollapse(c, id);
        break;
      }
      case 'Enter':
        if (S.sel.size) {
          e.preventDefault();
          openPanel(c, 'task', [...S.sel][0]);
        }
        break;
      case 'p':
      case 'P':
        if (S.sel.size && !mod && !e.altKey) {
          e.preventDefault();
          togglePin(c, S.sel);
        }
        break;
      case 'Backspace':
        // As in the editor (where it deletes): never let it navigate the page back (WebKit does).
        e.preventDefault();
        break;
      case 'Escape':
        // the innermost first: the panel the focus is in, a popup, the selection, the panel
        if (S.panel.mode && c.els.panel.contains(kt)) {
          closePanel(c);
          break;
        }
        hooks.closePopups?.();
        if (S.sel.size || S.selDep || S.selMarker) clearSelection(c);
        else if (S.panel.mode) closePanel(c);
        break;
    }
  });
  listen(target, 'keyup', (ev) => {
    const e = ev as KeyboardEvent;
    const D = c.D;
    if (D && MODIFIERS.has(e.key)) {
      e.preventDefault();
      D.alt = e.altKey;
      D.shift = e.shiftKey;
      D.ctrl = e.ctrlKey;
      D.dirty = true;
      return;
    }
    if (e.key === 'Alt' && c.active && (!c.keysNeedFocus || hasFocus(c))) e.preventDefault();
  });
}

/** The focus is inside the instance (also inside a shadow root). */
export function hasFocus(c: Ctx): boolean {
  const a = c.root.activeElement;
  return !!a && c.host.contains(a);
}
