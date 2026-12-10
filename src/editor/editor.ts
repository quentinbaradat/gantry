/**
 * The editor: the navigation base (src/viewer) plus editing. It registers its hooks,
 * panel modes, gestures, keys, toolbar, and io (files, autosave, exports, print), then
 * opens the given project, the autosave, or an empty plan (src/editor/start.ts).
 */
import { todayN } from '../core/dates';
import { createIdGenerator } from '../core/ids';
import type { Project, Task } from '../core/model';
import { blankProject } from '../core/project';
import { LANGS, LANG_NAMES, type Lang, browserLang, isLang } from '../i18n';
import { editStrings } from '../i18n/edit';
import { isSummary, projectExtent, taskColor } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { clamp } from '../core/text';
import { buildExportSVG } from '../render/export-svg';
import { type ColKey, type ViewRange, headH } from '../render/view';
import { flushAutosave, installAutosave, readAutosave, scheduleAutosave } from '../io/autosave';
import { canon, createDocState, deserialize, isDirty, serialize } from '../io/context';
import { guardDirty, installFileInput, loadDoc, openProject, saveProject } from '../io/file';
import { installPrint } from '../io/print';
import { type XlsxWorkbook, buildXLSX, exportXLSX } from '../io/xlsx';
import { type MspdiExport, buildMSPDI } from '../io/mspdi';
import { type MspdiImport, readMSPDI } from '../io/mspdi-file';
import { exportPNG } from '../viewer/export-png';
import { type Instance, createBase, setLanguage } from '../viewer/instance';
import { maxPins, onScroll, reindex, renderAll, resetView, vpH, vpW } from '../viewer/draw';
import { colMin, togglePin } from '../viewer/navigation';
import { type ThemeMode, isThemeMode, setThemeMode } from '../viewer/theme';
import { closePanel, openPanel } from '../viewer/panel';
import { selectOnly, selectRange, toggleSel } from '../viewer/selection';
import { busy, chartPt, dayAt, rowAt } from '../viewer/drag';
import { EDITOR_CHROME } from './chrome';
import { installColumnChooser } from './columns-pop';
import { installEmptyStart, loadSample, startEmpty } from './start';
import { applyPlanColumns } from '../viewer/columns';
import type { EditorCtx, EditorOptions } from './context';
import EDIT_CSS from './editor.css?inline';
import { clearFeedback } from './feedback';
import {
  createFromDraw,
  selectDep,
  startBarDrag,
  startEmptyDrag,
  startMarkerDrag,
  startReorder,
} from './gestures';
import { EDITOR_ICONS } from './icons';
import { commitEdit, editCell } from './inline-edit';
import { EDIT_MARKUP, EDIT_SVG_CSS } from './markup';
import {
  addItem,
  deleteSelection,
  duplicateSelection,
  indentSelection,
  mkTask,
  mutate,
  nudge,
  outdentSelection,
  redo,
  setDirtyUI,
  undo,
} from './model';
import { installFieldsPanel } from './fields-panel';
import { installIterationsPanel, openIterationsPanel } from './iterations-panel';
import { addMarker, installEditPanels } from './panels';
import {
  closeLinkPop,
  closeMenus,
  closeModal,
  installPopupDismiss,
  modalOpen,
  trapTab,
  openColorPop,
  openExportMenu,
  showHelp,
  showModal,
} from './popups';

/**
 * The autosave key since file format 4. The keys of earlier releases are read when this one
 * is absent, never written: an earlier release that cannot read format 4 finds its own
 * autosave as it left it.
 */
export const DEFAULT_AUTOSAVE_KEY = 'gantt.autosave.v4';
const OLDER_AUTOSAVE_KEYS = ['gantt.autosave.v3', 'gantt.autosave.v2', 'gantt.autosave.v1'];

/** The test and debug surface of an editor instance (src/app/debug-api.ts). Not a stable API. */
export interface EditorDebug {
  readonly project: Project;
  readonly state: EditorCtx['S'];
  readonly view: ViewRange;
  serialize(): string;
  /** Strict validation: throws a FormatError (code + params). */
  deserialize(text: string | object): Project;
  isDirty(): boolean;
  flushAutosave(): void;
  renderAll(): void;
  mkTask(o?: Partial<Task>): Task;
  colorOf(t: Task): string;
  durationOf(t: Task, s?: number | null, e?: number | null): number | null;
  projectExtent(): ReturnType<typeof projectExtent>;
  vpW(): number;
  vpH(): number;
  headH(): number;
  maxPins(): number;
  exportPNG(): Promise<HTMLCanvasElement | null>;
  exportXLSX(): Promise<void>;
  buildXLSX(): XlsxWorkbook;
  buildMSPDI(): MspdiExport;
  readMSPDI(text: string, fileName?: string): MspdiImport;
  buildExportSVG(ppd: number): { svg: string; W: number; H: number };
  /** Opens the example project now, without asking (the tests start from it). */
  loadSample(): void;
  /** The editor started on an empty plan: no project given, no autosave to restore. */
  readonly startedEmpty: boolean;
}

export interface EditorInstance extends Instance {
  /** The UI language in use. */
  readonly lang: Lang;
  /**
   * Switches the UI language in place (as the language switch does): a UI preference, saved
   * with the autosave's view preferences; not an undo step, not an unsaved change.
   */
  setLanguage(lang: Lang): void;
  /** The theme mode in use ('auto' follows the system setting). */
  readonly theme: ThemeMode;
  /** Sets the theme mode; the same mode again re-reads the host page's tokens. Not saved. */
  setTheme(mode: ThemeMode): void;
  readonly debug: EditorDebug;
}

const zoneOf = (tg: Element) => (tg as HTMLElement | SVGElement).dataset?.z;

export function createEditor(container: Element | ShadowRoot, options: EditorOptions = {}): EditorInstance {
  const opts: {
    autosaveKey: string | null;
    title: boolean;
    project: unknown;
    lang?: unknown;
    theme?: unknown;
  } = {
    autosaveKey: DEFAULT_AUTOSAVE_KEY,
    title: false,
    project: null,
    ...options,
  };
  const key = opts.autosaveKey ?? null,
    older: readonly string[] = key === DEFAULT_AUTOSAVE_KEY ? OLDER_AUTOSAVE_KEYS : [];
  // Language: the option, else the one chosen with the switch (UI preference), else the browser's
  const ui = readAutosave({ autosaveKey: key, autosaveOlder: older })?.ui;
  const langPref = isLang(ui?.lang) ? ui.lang : null;
  const lang = isLang(opts.lang) ? opts.lang : (langPref ?? browserLang());
  // Theme: the option, else the one chosen with the button (older autosaves: dark: true), else 'auto'
  const themePref = ui?.theme === 'light' || ui?.theme === 'dark' ? ui.theme : ui?.dark ? 'dark' : null;
  const theme: ThemeMode = isThemeMode(opts.theme) ? opts.theme : (themePref ?? 'auto');
  const base = createBase(container, {
    chrome: EDITOR_CHROME,
    icons: EDITOR_ICONS,
    css: EDIT_CSS,
    svgCss: EDIT_SVG_CSS,
    edit: EDIT_MARKUP,
    lang,
    tables: editStrings,
    theme,
  });
  // The context grows into the editor's: document state, io and editing fields.
  const c = Object.assign(base.c, {
    newId: createIdGenerator(),
    autosaveKey: key,
    autosaveOlder: older,
    langPref,
    themePref,
    autosaveTimer: 0,
    dragDepth: 0,
    title: !!opts.title,
    modalResolve: null,
    modal: (t: string, b: string, btns: Parameters<typeof showModal>[3]) => showModal(c, t, b, btns),
  }) as EditorCtx;
  Object.assign(c.S, createDocState(), { editing: null });
  // the chart takes the keyboard focus, so that it scrolls by keyboard when it has no control in it
  c.els.sc.tabIndex = 0;
  c.els.sc.setAttribute('aria-label', c.t.chartLabel);
  installHooks(c);
  installEditPanels(c);
  installFieldsPanel(c);
  installIterationsPanel(c);
  installPointerEditing(c);
  installPopupDismiss(c);
  installFileInput(c);
  installAutosave(c);
  installPrint(c);
  installEmptyStart(c);
  installColumnChooser(c);
  bindToolbar(c);
  const startedEmpty = boot(c, opts.project);
  base.observeResize();

  const debug: EditorDebug = {
    get project() {
      return c.P;
    },
    get state() {
      return c.S;
    },
    get view() {
      return c.V;
    },
    serialize: () => serialize(c),
    deserialize: (text) => deserialize(c, text),
    isDirty: () => isDirty(c),
    flushAutosave: () => flushAutosave(c),
    renderAll: () => renderAll(c),
    mkTask: (o) => mkTask(c, o),
    colorOf: (t) => taskColor(c.idx, t),
    durationOf: (t, s = t.start, e = t.end) => durationOf(c.P.settings, t, s, e),
    projectExtent: () => projectExtent(c.P),
    vpW: () => vpW(c),
    vpH: () => vpH(c),
    headH: () => headH(c),
    maxPins: () => maxPins(c),
    exportPNG: () => exportPNG(c),
    exportXLSX: () => exportXLSX(c),
    buildXLSX: () => buildXLSX(c),
    buildMSPDI: () => buildMSPDI(c.P, c.idx),
    readMSPDI: (text, fileName) => readMSPDI(text, c.newId, fileName),
    buildExportSVG: (ppd) => buildExportSVG(c, ppd),
    loadSample: () => loadSample(c),
    startedEmpty,
  };
  // Live getters: Object.assign would copy their current values
  return Object.defineProperties(base.inst, {
    lang: { get: () => c.lang, enumerable: true },
    theme: { get: () => c.themeMode, enumerable: true },
    setLanguage: { value: (l: Lang) => chooseLanguage(c, l), enumerable: true },
    setTheme: { value: (m: ThemeMode) => setThemeMode(c, m), enumerable: true },
    debug: { value: debug, enumerable: true },
  }) as EditorInstance;
}

function installHooks(c: EditorCtx): void {
  const { S, hooks } = c;
  hooks.docState = () => setDirtyUI(c);
  hooks.toolbar = () => {
    const q = (id: string) => c.host.querySelector<HTMLButtonElement>('#' + id)!;
    const has = S.sel.size > 0;
    for (const id of ['bDup', 'bIndent', 'bOutdent', 'bDetails', 'bPin']) q(id).disabled = !has;
    q('bDel').disabled = !(has || S.selDep || S.selMarker);
    q('bPush').classList.toggle('on', c.P.settings.autoPush);
    q('bMarkers').classList.toggle('on', S.panel.mode === 'markers' || S.panel.mode === 'marker');
    q('bIter').classList.toggle('on', S.panel.mode === 'iterations');
  };
  hooks.beforeRedraw = () => {
    if (S.editing) commitEdit(c);
  };
  hooks.gridDrawn = () => {
    S.editing = null;
  };
  hooks.viewChanged = () => scheduleAutosave(c);
  hooks.closePopups = () => {
    closeMenus(c);
    closeLinkPop(c);
  };
  hooks.dragEnd = () => clearFeedback(c);
  hooks.beforeDestroy = () => flushAutosave(c);
  hooks.themeChosen = () => {
    c.themePref = c.S.dark ? 'dark' : 'light';
  };
  hooks.langChanged = () => {
    closeMenus(c);
    closeLinkPop(c);
    langSel(c).value = c.lang;
  };

  hooks.chartPointerDown = (e) => {
    const tg = e.target as Element,
      z = zoneOf(tg),
      barEl = tg.closest<SVGGElement>('.bar');
    if (z && barEl) startBarDrag(c, barEl.dataset.id!, z, e);
    else if (tg.closest('.dep')) selectDep(c, tg.closest<SVGGElement>('.dep')!.dataset.id!, e);
    else if (tg.classList.contains('mk-hit')) {
      const h = tg as SVGElement;
      startMarkerDrag(c, h.dataset.mid!, h.dataset.part!, e, c.els.chart);
    } else startEmptyDrag(c, e);
    return true;
  };
  hooks.pinPointerDown = (e) => {
    const tg = e.target as Element,
      z = zoneOf(tg),
      barEl = tg.closest<SVGGElement>('.bar');
    if (z && barEl) startBarDrag(c, barEl.dataset.id!, z, e, true);
    return true;
  };
  hooks.gridPointerDown = (e, rowEl) => {
    const id = rowEl.dataset.id!;
    if (e.pointerType === 'touch' && !(e.target as Element).closest('.grip')) return true;
    if (!(e.ctrlKey || e.metaKey || e.shiftKey) && !S.sel.has(id)) selectOnly(c, id);
    const ctrl = e.ctrlKey || e.metaKey,
      shift = e.shiftKey;
    startReorder(c, id, e, c.els.gridRows, {
      click() {
        if (shift) selectRange(c, id);
        else if (ctrl) toggleSel(c, id);
        else selectOnly(c, id);
      },
    });
    return true;
  };
  hooks.chartDblClick = (e) => {
    const tg = e.target as Element;
    if (tg.closest('.bar') && zoneOf(tg)) return false; // the viewer opens the details
    if (tg.classList.contains('mk-hit')) {
      openPanel(c, 'marker', (tg as SVGElement).dataset.mid);
      return true;
    }
    if (tg.closest('.dep')) return true;
    const p = chartPt(c, e.clientX, e.clientY),
      i = rowAt(p.y),
      d = dayAt(c, p.x),
      row = S.rows[i];
    if (row && row.t.kind === 'task' && row.t.start == null && !isSummary(c.idx, row.t)) {
      const t = row.t;
      mutate(c, () => {
        t.start = d;
        t.end = d + 4;
      });
      selectOnly(c, t.id);
      return true;
    }
    createFromDraw(c, i, d, d + 4);
    return true;
  };
  hooks.gridAction = (act) => {
    const a = act.dataset.act;
    if (a === 'add') {
      S.sel.clear();
      addItem(c, 'task');
      return true;
    }
    if (a === 'color') {
      const id = act.closest<HTMLElement>('.row')?.dataset.id;
      if (id != null) openColorPop(c, id, act);
      return true;
    }
    return false;
  };
  hooks.keyFirst = (e) => {
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      void saveProject(c, e.shiftKey);
      return true;
    }
    if (mod && k === 'o') {
      e.preventDefault();
      void openProject(c);
      return true;
    }
    if (modalOpen(c)) {
      if (e.key === 'Escape') closeModal(c);
      else if (e.key === 'Tab') trapTab(c, e);
      return true;
    }
    return false;
  };
  hooks.key = (e, mod, k) => {
    if (mod && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo(c);
      else undo(c);
      return true;
    }
    if (mod && k === 'd') {
      e.preventDefault();
      duplicateSelection(c);
      return true;
    }
    if (mod) return false;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        if (!S.sel.size && !S.selMarker) return true;
        e.preventDefault();
        nudge(c, e.shiftKey ? 'end' : e.altKey ? 'start' : 'move', e.key === 'ArrowLeft' ? -1 : 1);
        return true;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        deleteSelection(c);
        return true;
      case 'Tab':
        if (S.sel.size) {
          e.preventDefault();
          if (e.shiftKey) outdentSelection(c);
          else indentSelection(c);
        }
        return true;
      case 'F2':
        if (S.sel.size) {
          e.preventDefault();
          editCell(c, [...S.sel][0]!, 'name');
        }
        return true;
      case 'Insert':
        e.preventDefault();
        addItem(c, 'task');
        return true;
      case '?':
        showHelp(c);
        return true;
    }
    return false;
  };
}

/** Handlers on elements the navigation base leaves alone: grid double-click, header markers. */
function installPointerEditing(c: EditorCtx): void {
  const { els } = c;
  const cellEdit = (e: MouseEvent, pin: boolean) => {
    const tg = e.target as Element;
    const cell = tg.closest<HTMLElement>('[data-f]'),
      rowEl = tg.closest<HTMLElement>('.row');
    if (!cell || !rowEl || tg.closest('[data-act]')) return;
    editCell(c, rowEl.dataset.id!, cell.dataset.f!, pin);
  };
  els.gridRows.addEventListener('dblclick', (e) => cellEdit(e, false));
  els.pinRows.addEventListener('dblclick', (e) => cellEdit(e, true));
  els.hdr.addEventListener('pointerdown', (e) => {
    if (busy(c, e)) return;
    const p = (e.target as Element).closest<SVGGElement>('.pill');
    if (p && !p.classList.contains('builtin')) startMarkerDrag(c, p.dataset.mid!, 'm', e, els.hdr);
  });
  els.hdr.addEventListener('dblclick', (e) => {
    // an iteration band: its panel (its click has zoomed to it)
    if ((e.target as Element).closest('.itb')) return openIterationsPanel(c);
    const p = (e.target as Element).closest<SVGGElement>('.pill');
    if (p) {
      if (p.classList.contains('builtin')) openPanel(c, 'markers');
      else openPanel(c, 'marker', p.dataset.mid);
      return;
    }
    const r = els.hdr.getBoundingClientRect();
    addMarker(c, dayAt(c, e.clientX - r.left));
  });
}

async function newProject(c: EditorCtx): Promise<void> {
  if (!(await guardDirty(c))) return;
  loadDoc(c, blankProject(todayN(), c.t.newProject));
  openPanel(c, 'project');
  const inp = c.els.panelBody.querySelector<HTMLInputElement>('[data-p="name"]');
  inp?.focus();
  inp?.select();
}

function bindToolbar(c: EditorCtx): void {
  const { S } = c;
  const on = (id: string, fn: (e: MouseEvent) => void) =>
    c.host.querySelector('#' + id)!.addEventListener('click', fn as EventListener);
  on('bNew', () => void newProject(c));
  on('bOpen', () => void openProject(c));
  on('bSave', () => void saveProject(c, false));
  on('bSaveAs', () => void saveProject(c, true));
  on('bExport', (e) => {
    if (c.host.querySelector('.menu')) closeMenus(c);
    else openExportMenu(c, e.currentTarget as Element);
  });
  on('bUndo', () => undo(c));
  on('bRedo', () => redo(c));
  on('bIter', () => {
    if (S.panel.mode === 'iterations') closePanel(c);
    else openIterationsPanel(c);
  });
  on('bMarkers', () => {
    if (S.panel.mode === 'markers' || S.panel.mode === 'marker') closePanel(c);
    else openPanel(c, 'markers');
  });
  on('bHelp', () => showHelp(c));
  on('bAddTask', () => addItem(c, 'task'));
  on('bAddGroup', () => addItem(c, 'group'));
  on('bAddMs', () => addItem(c, 'milestone'));
  on('bDup', () => duplicateSelection(c));
  on('bDel', () => deleteSelection(c));
  on('bIndent', () => indentSelection(c));
  on('bOutdent', () => outdentSelection(c));
  on('bPin', () => togglePin(c, S.sel));
  on('bPush', () =>
    mutate(c, () => {
      c.P.settings.autoPush = !c.P.settings.autoPush;
    }),
  );
  on('projName', () => openPanel(c, 'project'));
  const sel = langSel(c);
  sel.innerHTML = LANGS.map((l) => `<option value="${l}">${LANG_NAMES[l]}</option>`).join('');
  sel.value = c.lang;
  sel.addEventListener('change', () => {
    if (isLang(sel.value)) chooseLanguage(c, sel.value);
  });
}

const langSel = (c: EditorCtx) => c.host.querySelector<HTMLSelectElement>('#langSel')!;

/** The language switch: a UI preference, saved with the autosave's view preferences. */
function chooseLanguage(c: EditorCtx, lang: Lang): void {
  c.langPref = lang;
  setLanguage(c, lang);
  flushAutosave(c);
}

/** Opens the given project, the autosave (with its view preferences), or an empty plan. Returns whether it is the empty plan. */
function boot(c: EditorCtx, project: unknown): boolean {
  const { S, V, els } = c;
  S.gw = clamp(Math.round((c.host.clientWidth || innerWidth) * 0.42), 200, 640);
  let saved = readAutosave(c);
  if (project != null) saved = { doc: project, dirty: false, ui: {} };
  let doc: Project | null = null;
  if (saved && saved.doc) {
    try {
      doc = deserialize(c, saved.doc);
    } catch {
      doc = null;
    }
  }
  if (doc && saved) {
    const ui = saved.ui || {};
    const fin = (v: unknown): v is number => Number.isFinite(v);
    if (fin(ui.ppd)) S.ppd = clamp(ui.ppd, 0.5, 90);
    if (fin(ui.gw)) S.gw = clamp(ui.gw, 180, Math.max(260, els.sc.clientWidth - 160));
    if (ui.colW)
      for (const [k, w] of Object.entries(ui.colW))
        if (fin(w)) S.colW[k] = clamp(w, colMin(k as ColKey), 2400);
    c.P = doc;
    applyPlanColumns(c); // after the autosave's widths: the plan's own win
    resetView(c);
    S.fileName = saved.fileName || null;
    reindex(c);
    S.savedCanon = saved.dirty ? null : canon(c);
    if (fin(ui.vs) && fin(ui.ve)) {
      V.start = ui.vs;
      V.end = ui.ve;
    }
    renderAll(c);
    if (fin(ui.sl)) els.sc.scrollLeft = ui.sl;
    if (fin(ui.st)) els.sc.scrollTop = ui.st;
    onScroll(c);
    return false;
  }
  startEmpty(c);
  return true;
}
