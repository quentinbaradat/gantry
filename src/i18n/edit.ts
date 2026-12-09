/** The editor's whole tables (viewer part + editor part), and what the editor gives core. */
import type { DefaultNames } from '../core/project';
import { enEdit } from './en-edit';
import { frEdit } from './fr-edit';
import { type EditStrings, type Lang, type Strings, strings } from './index';

const EDIT: Record<Lang, EditStrings> = { fr: frEdit, en: enEdit };
const cache = new Map<Lang, Strings>();

/** The whole table of `lang`. */
export function editStrings(lang: Lang): Strings {
  let t = cache.get(lang);
  if (!t) cache.set(lang, (t = { ...strings(lang), ...EDIT[lang] }));
  return t;
}

/** The names core gives to new items. */
export const defaultNames = (t: Strings): DefaultNames => ({
  task: t.newTask,
  phase: t.newPhase,
  milestone: t.newMilestone,
  copySuffix: t.copySuffix,
});
