/**
 * UI languages. One typed table per language, in two parts: the viewer's (fr.ts, en.ts:
 * all the read-only viewer can show, and core's messages) and the editor's (fr-edit.ts,
 * en-edit.ts: editor, files, exports, demo project; see edit.ts), so that the read-only
 * bundle does not carry the editor's text. The French tables are the reference: their
 * shapes define `ViewStrings` and `EditStrings`; another language must have exactly the
 * same keys (a missing or extra key is a compile error). Values are plain strings, arrays,
 * or functions for parameterised text. No runtime library.
 *
 * Adding a language: copy en.ts and en-edit.ts to xx.ts and xx-edit.ts, translate, and add
 * the language to LANGS, LANG_NAMES and langFromTag below, to TABLES here and in edit.ts.
 */
import type { Problem } from '../core/messages';
import { en } from './en';
import { fr } from './fr';
import type { frEdit } from './fr-edit';

type Widen<T> = T extends string
  ? string
  : T extends (...a: infer A) => infer R
    ? (...a: A) => Widen<R>
    : T extends object
      ? { [K in keyof T]: Widen<T[K]> } // arrays and tuples keep their shape
      : T;

/** The viewer's part of a language table. */
export type ViewStrings = Widen<typeof fr>;
/** The editor's part. */
export type EditStrings = Widen<typeof frEdit>;
/** A whole table (what the editor uses). */
export type Strings = ViewStrings & EditStrings;

export const LANGS = ['fr', 'en'] as const;
export type Lang = (typeof LANGS)[number];
/** Each language's name, in that language (for the switch). */
export const LANG_NAMES: Record<Lang, string> = { fr: 'Français', en: 'English' };

const TABLES: Record<Lang, ViewStrings> = { fr, en };

/** The viewer's part of the table of `lang` (the editor's whole table: edit.ts). */
export const strings = (lang: Lang): ViewStrings => TABLES[lang];

export const isLang = (v: unknown): v is Lang =>
  typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** A language tag (`fr-CA`, `en`, `de`…) to a supported language: French for fr*, English otherwise. */
export const langFromTag = (tag: string | null | undefined): Lang => (/^fr\b/i.test(tag ?? '') ? 'fr' : 'en');

/** The browser's preferred language. */
export const browserLang = (): Lang =>
  langFromTag(typeof navigator === 'undefined' ? '' : (navigator.languages?.[0] ?? navigator.language));

/** A core problem (code + params) in the table's language. */
export const message = (t: ViewStrings, p: Problem): string => t.messages[p.code](p.params ?? {});

/** An error for the user: a core problem when it is one, its message otherwise. */
export const errorText = (t: ViewStrings, err: unknown): string =>
  err && typeof err === 'object' && 'code' in err && typeof err.code === 'string' && err.code in t.messages
    ? message(t, err as Problem)
    : String((err as Error)?.message ?? err);

/** Keys whose value is plain text (for the markup's data-i18n attributes). */
export type TextKey = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];

/** The text of key `k` in a table that may be the viewer's part only ('' when it has no such key). */
export const textOf = (t: ViewStrings, k: string): string => {
  const v = (t as unknown as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : '';
};
