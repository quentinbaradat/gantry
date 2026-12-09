/** The texts of the standalone viewer page (src/app/viewer-page.ts, dist/gantt-viewer.html). */
import type { Lang } from './index';

export interface PageText {
  title: string;
  intro: string;
  open: string;
  drop: string;
  local: string;
}

export const PAGE_TEXT: Record<Lang, PageText> = {
  fr: {
    title: 'Visualiseur de planning Gantry',
    intro:
      'Affiche un planning (.gantt.json) en lecture seule. Rien n’est envoyé : le fichier est lu dans ce navigateur.',
    open: 'Ouvrir un planning…',
    drop: 'ou déposez un fichier .gantt.json sur cette page',
    local: 'Fichier local',
  },
  en: {
    title: 'Gantry plan viewer',
    intro: 'Shows a plan (.gantt.json), read-only. Nothing is uploaded: the file is read in this browser.',
    open: 'Open a plan…',
    drop: 'or drop a .gantt.json file on this page',
    local: 'Local file',
  },
};
