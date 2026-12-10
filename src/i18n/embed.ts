/**
 * The texts of the embed (src/embed: loading and error states), apart from the shared table
 * so that the editor (dist/gantt.html) does not carry them.
 */
import type { Lang } from './index';

const fr = {
  loading: 'Chargement du planning…',
  errTitle: 'Impossible d’afficher le planning',
  errNotFound: (url: string) => `Fichier introuvable : ${url}`,
  errHttp: (url: string, status: number) => `Le serveur a répondu ${status} pour ${url}`,
  errNetwork: (url: string) => `Erreur réseau en chargeant ${url}`,
  errNoSource:
    'Aucun planning indiqué : ajoutez data-src, ou le planning dans un élément template ou un élément script de type application/json.',
  errRefused: (url: string) =>
    `Adresse refusée (seuls http, https et les chemins relatifs sont acceptés) : ${url}`,
  errNewer: (version: number, supported: number, release: string) =>
    `Ce planning a été enregistré au format ${version} par une version plus récente de l’éditeur ; ce visualiseur (version ${release}) ne lit que le format ${supported} et antérieurs. Le visualiseur du site doit être mis à jour.`,
  errFeatures: (features: string, release: string) =>
    `Ce planning utilise des fonctions que ce visualiseur (version ${release}) ne connaît pas : ${features}. Le visualiseur du site doit être mis à jour.`,
};

export type EmbedText = typeof fr;

export const EMBED_TEXT: Record<Lang, EmbedText> = {
  fr,
  en: {
    loading: 'Loading the plan…',
    errTitle: 'This plan cannot be shown',
    errNotFound: (url: string) => `File not found: ${url}`,
    errHttp: (url: string, status: number) => `The server answered ${status} for ${url}`,
    errNetwork: (url: string) => `Network error while loading ${url}`,
    errNoSource:
      'No plan given: add data-src, or the plan in a template element or a script element of type application/json.',
    errRefused: (url: string) => `Address refused (only http, https and relative paths are accepted): ${url}`,
    errNewer: (version: number, supported: number, release: string) =>
      `This plan was saved in format ${version} by a newer version of the editor; this viewer (version ${release}) reads format ${supported} and older. The site's viewer needs to be updated.`,
    errFeatures: (features: string, release: string) =>
      `This plan uses features this viewer (version ${release}) does not know: ${features}. The site's viewer needs to be updated.`,
  },
};
