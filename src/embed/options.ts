/**
 * The embed's options: the same names as `data-*` attributes (kebab-case) and as an
 * options object (camelCase). An invalid value is ignored with a console warning; the
 * default applies.
 */
import { type Lang, isLang } from '../i18n';
import { type CollapsedOption, ZOOM_OPTIONS, type ZoomOption } from '../viewer/viewer';
import { type ThemeMode, isThemeMode } from '../viewer/theme';
import type { ColKey } from '../render/view';

/** Column names in the columns option ("no" is the outline number). */
const COLUMN_NAMES: Record<string, ColKey | undefined> = {
  no: 'wbs',
  wbs: 'wbs',
  name: 'name',
  owner: 'owner',
  start: 'start',
  end: 'end',
  duration: 'dur',
  dur: 'dur',
  effort: 'effort',
  pi: 'pi',
  sprint: 'sprint',
};

export interface EmbedOptions {
  /** URL of the plan (.gantt.json), resolved against the base (see configure()). */
  src?: string;
  /** The plan itself (object or text), instead of src. Not an attribute: use an inline JSON block. */
  project?: unknown;
  /** 'auto' (default: the rows' height, up to maxHeight) or a CSS length ('480px', '60vh'). */
  height?: string;
  /** Upper limit of the auto height (CSS length, default '70vh'). */
  maxHeight?: string;
  /** 'fr' or 'en' (default: the page's lang). */
  lang?: Lang;
  /** 'auto' (default), 'light' or 'dark'. */
  theme?: ThemeMode;
  /** 'day', 'week' (default), 'month', 'quarter' or 'fit'. */
  zoom?: ZoomOption;
  /** The task grid (default true), and its width in pixels. */
  grid?: boolean;
  gridWidth?: number;
  /**
   * The grid columns, as a comma-separated list or an array of: no, name, owner, start, end,
   * duration, effort, pi, sprint (the name is always shown). Default: those that fit (see the viewer).
   */
  columns?: string | readonly string[];
  /**
   * The initial filters: `column=value|value;column=value`, the column being owner, a custom
   * column's name (any case) or field:<id> (default: the plan's saved filters). The reader
   * may change them.
   */
  filter?: string;
  /** 'file' (as saved, default), 'all' or 'none'. */
  collapsed?: CollapsedOption;
  /** The toolbar (default true). */
  toolbar?: boolean;
  /** The PNG export button (default true). */
  png?: boolean;
  /** A link to download the plan's JSON (default false; needs src). */
  download?: boolean;
  /** Remember zoom, widths, folding and scroll for this plan in sessionStorage (default true). */
  remember?: boolean;
}

type Optional = 'src' | 'project' | 'lang' | 'gridWidth' | 'columns' | 'filter';
export type Resolved = Required<Omit<EmbedOptions, Optional>> &
  Pick<EmbedOptions, 'src' | 'project' | 'lang' | 'gridWidth' | 'filter'> & { columns?: ColKey[] };

export const DEFAULTS: Omit<Resolved, Optional> = {
  height: 'auto',
  maxHeight: '70vh',
  theme: 'auto',
  zoom: 'week',
  grid: true,
  collapsed: 'file',
  toolbar: true,
  png: true,
  download: false,
  remember: true,
};

/** Option name -> attribute name. */
export const ATTRS = {
  src: 'data-src',
  height: 'data-height',
  maxHeight: 'data-max-height',
  lang: 'data-lang',
  theme: 'data-theme',
  zoom: 'data-zoom',
  grid: 'data-grid',
  gridWidth: 'data-grid-width',
  columns: 'data-columns',
  filter: 'data-filter',
  collapsed: 'data-collapsed',
  toolbar: 'data-toolbar',
  png: 'data-png',
  download: 'data-download',
  remember: 'data-remember',
} as const;
type Key = keyof typeof ATTRS;

const warn = (where: string, name: string, v: unknown, expected: string) =>
  console.warn(`gantt-viewer: ${where}: ignoring ${name}=${JSON.stringify(v)} (expected ${expected})`);

/** A CSS length the viewer accepts for its height: a number with px, vh, em, rem or %. */
const LENGTH = /^\d+(\.\d+)?(px|vh|dvh|svh|em|rem|%)$/;

function bool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (v === '' || v === 'true' || v === 'yes' || v === 'on' || v === '1') return true;
  if (v === 'false' || v === 'no' || v === 'off' || v === '0') return false;
  return undefined;
}

function check(key: Key, v: unknown): unknown {
  switch (key) {
    case 'src':
      return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    case 'height':
      return v === 'auto' || (typeof v === 'string' && LENGTH.test(v)) ? v : undefined;
    case 'maxHeight':
      return typeof v === 'string' && LENGTH.test(v) ? v : undefined;
    case 'lang':
      return isLang(v) ? v : undefined;
    case 'theme':
      return isThemeMode(v) ? v : undefined;
    case 'zoom':
      return (ZOOM_OPTIONS as readonly unknown[]).includes(v) ? v : undefined;
    case 'collapsed':
      return v === 'file' || v === 'all' || v === 'none' ? v : undefined;
    case 'columns': {
      const list = typeof v === 'string' ? v.split(/[\s,]+/).filter(Boolean) : Array.isArray(v) ? v : null;
      if (!list || !list.length) return undefined;
      const keys = list.map((x) => COLUMN_NAMES[String(x).toLowerCase()]);
      if (keys.some((k) => !k)) return undefined;
      return [...new Set<ColKey>(['name', ...(keys as ColKey[])])];
    }
    case 'filter':
      return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    case 'gridWidth': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
      return n >= 100 && n <= 2400 ? n : undefined;
    }
    default:
      return bool(v);
  }
}

const EXPECTED: Record<Key, string> = {
  src: 'a URL',
  height: "'auto' or a length such as 480px or 60vh",
  maxHeight: 'a length such as 600px or 70vh',
  lang: "'fr' or 'en'",
  theme: "'auto', 'light' or 'dark'",
  zoom: "'day', 'week', 'month', 'quarter' or 'fit'",
  grid: 'true or false',
  gridWidth: 'a number of pixels, 100 to 2400',
  columns: 'a list of: no, name, owner, start, end, duration, effort, pi, sprint',
  filter: 'column=value|value;column=value',
  collapsed: "'file', 'all' or 'none'",
  toolbar: 'true or false',
  png: 'true or false',
  download: 'true or false',
  remember: 'true or false',
};

/** The options of `el`: its data-* attributes, then `given` over them. */
export function readOptions(el: Element, given: EmbedOptions = {}): Resolved {
  const out: Record<string, unknown> = { ...DEFAULTS };
  const where = el.id ? `#${el.id}` : el.getAttribute('data-src') || 'gantt-view';
  for (const key of Object.keys(ATTRS) as Key[]) {
    const attr = el.getAttribute(ATTRS[key]);
    for (const [v, name] of [
      [attr, ATTRS[key]],
      [given[key], key],
    ] as const) {
      if (v == null) continue;
      const ok = check(key, v);
      if (ok === undefined) warn(where, name, v, EXPECTED[key]);
      else out[key] = ok;
    }
  }
  if (given.project !== undefined) out.project = given.project;
  return out as Resolved;
}
