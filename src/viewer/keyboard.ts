/**
 * Keyboard, navigation base. Only the active instance (the last one pressed or focused)
 * takes keys; a running drag takes Escape and the modifiers first. The editor's keys go
 * through c.hooks.keyFirst / c.hooks.key.
 */
import { clamp } from '../core/text';
import type { Ctx } from './context';
import { cancelDrag } from './drag';
import { refreshSelection } from './draw';
import { togglePin, revealRow } from './navigation';
import { closePanel, openPanel } from './panel';
import { clearSelection, selectOnly } from './selection';

const MODIFIERS = new Set(['Alt', 'Shift', 'Control']);

export function installKeyboard(c: Ctx): void {
  const { listen } = c.life;
  const { S, hooks } = c;
  listen(document, 'keydown', (e) => {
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
    if (hooks.keyFirst?.(e)) return;
    const kt = e.composedPath()[0] as HTMLElement; // the real target, also inside a shadow root
    const inField = kt.matches && kt.matches('input,textarea,select');
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase();
    if (inField) {
      if (e.key === 'Escape') kt.blur();
      return;
    }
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
        if (!S.sel.size) return;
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
        hooks.closePopups?.();
        if (S.sel.size || S.selDep || S.selMarker) clearSelection(c);
        else if (S.panel.mode) closePanel(c);
        break;
    }
  });
  listen(document, 'keyup', (e) => {
    const D = c.D;
    if (D && MODIFIERS.has(e.key)) {
      e.preventDefault();
      D.alt = e.altKey;
      D.shift = e.shiftKey;
      D.ctrl = e.ctrlKey;
      D.dirty = true;
      return;
    }
    if (e.key === 'Alt') e.preventDefault();
  });
}
