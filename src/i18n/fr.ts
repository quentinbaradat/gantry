/**
 * French UI text of the viewer (everything the read-only viewer can show) and core's
 * messages: the reference table. Its keys and value types define `ViewStrings` (index.ts);
 * every other language must have the same keys. The editor's part is fr-edit.ts. Texts are
 * kept exactly as the original app had them (the browser checks compare them).
 */
import { fr as frDate } from '../core/dates';
import type { MessageCode, Params } from '../core/messages';
import type { EffortUnit } from '../core/model';

/** Plural suffix: '' for 0 and 1, `s` otherwise (French counts 0 as singular). */
const pl = (n: number, s = 's') => (n > 1 ? s : '');

/** Where in a file (FormatError params): "tâche n° 3", "repère n° 1", "début du projet". */
const where = (w: unknown): string => {
  const [kind, n] = String(w).split(':');
  if (kind === 'task') return `tâche n° ${n}`;
  if (kind === 'marker') return `repère n° ${n}`;
  if (kind === 'dependency') return `dépendance n° ${n}`;
  if (kind === 'field') return `champ personnalisé n° ${n}`;
  if (kind === 'iteration') return `itération n° ${n}`;
  if (kind === 'projectStart') return 'début du projet';
  if (kind === 'project') return 'projet';
  return String(w);
};

const messages: Record<MessageCode, (p: Params) => string> = {
  // edits (core/commands.ts)
  invalidProgress: () => 'Avancement invalide.',
  invalidDate: () => 'Date invalide. Format attendu : JJ/MM/AAAA.',
  invalidDuration: () => 'Durée invalide.',
  invalidEffort: () => 'Effort invalide : un nombre positif ou nul (1,5 par exemple).',
  invalidNumber: () => 'Nombre invalide.',
  linkOnSummary: () => 'Les liens se créent entre tâches ou jalons, pas sur les groupes.',
  linkWithoutDates: () => "Cette tâche n'a pas encore de dates.",
  linkExists: () => 'Ce lien existe déjà.',
  linkCycle: () => 'Ce lien créerait une boucle de dépendances.',
  // files (core/format.ts)
  notJson: () => "Ce fichier n'est pas un JSON valide.",
  notProject: () => 'Ce fichier ne contient pas de projet Gantt.',
  wrongFormat: (p) => `Ce fichier n'est pas un projet Gantt (format « ${p.format} »).`,
  noVersion: () => "Champ « version » manquant : ce fichier n'est pas un projet Gantt.",
  newerVersion: (p) =>
    `Ce fichier utilise la version ${p.version} du format, plus récente que celle prise en charge (${p.supported}).`,
  badVersion: (p) => `Version de format invalide : ${p.version}.`,
  noTasks: () => 'La liste « tasks » est manquante.',
  invalidElement: (p) => `Élément invalide : ${where(p.where)}.`,
  missingId: (p) => `Identifiant manquant : ${where(p.where)}.`,
  duplicateId: (p) => `Identifiant en double « ${p.id} ».`,
  missingName: (p) => `Nom manquant : ${where(p.where)}.`,
  unknownKind: (p) => `Type inconnu « ${p.kind} » : ${where(p.where)}.`,
  missingDate: (p) => `Date manquante : ${where(p.where)}.`,
  invalidDateValue: (p) => `Date invalide « ${p.value} » : ${where(p.where)}.`,
  datesTogether: (p) => `Début et fin doivent être renseignés ensemble : ${where(p.where)}.`,
  endBeforeStart: (p) => `La fin précède le début : ${where(p.where)}.`,
  invalidProgressValue: (p) => `Avancement invalide : ${where(p.where)}.`,
  invalidField: (p) => `Valeur invalide pour « ${p.field} » : ${where(p.where)}.`,
  missingParent: (p) => `Parent introuvable pour la tâche « ${p.name} ».`,
  milestoneParent: (p) => `Un jalon ne peut pas avoir de sous-tâches (« ${p.name} »).`,
  circularHierarchy: (p) => `Hiérarchie circulaire autour de « ${p.name} ».`,
  invalidDependencies: () => 'La liste « dependencies » est invalide.',
  invalidDependency: (p) => `Dépendance n° ${p.n} invalide : tâche introuvable.`,
  dependencyCycle: () => 'Le fichier contient une boucle de dépendances.',
  invalidMarkers: () => 'La liste « markers » est invalide.',
  invalidRange: (p) => `Plage invalide : ${where(p.where)}.`,
  invalidView: () => 'Le bloc « view » est invalide.',
  invalidFields: () => 'La liste « fields » est invalide.',
  unknownFeatures: (p) =>
    `Ce planning utilise des fonctions que cette version ne connaît pas : ${p.features}. Mettez Gantry à jour.`,
  invalidIterations: () => 'La liste « iterations » est invalide.',
};

export const fr = {
  lang: 'fr',
  /** Problems from core (code + params). */
  messages,

  /* --- Dates, numbers, units --- */
  date: (n: number | null | undefined) => frDate(n),
  months: [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ],
  monthsShort: [
    'janv.',
    'févr.',
    'mars',
    'avr.',
    'mai',
    'juin',
    'juil.',
    'août',
    'sept.',
    'oct.',
    'nov.',
    'déc.',
  ],
  /** Weekday initials, Monday first. */
  dayInitials: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
  /** Week number label: S46. */
  week: (n: number) => `S${n}`,
  /** Quarter label: T1. */
  quarter: (n: number) => `T${n}`,
  /** Day and month in the week tier: 10/11. */
  dayMonth: (d: number, m: number) => `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
  /** A duration in the grid: "5 j". */
  days: (n: number) => `${n} j`,
  /** A duration in labels: "5 j" or "5 j ouvrés". */
  daysLong: (n: number | null, working: boolean) => `${n}${working ? ' j ouvrés' : ' j'}`,
  percent: (n: number | string) => `${n} %`,
  /* --- Default names --- */
  untitled: 'Sans titre',
  newerMinor:
    'Ce planning a été enregistré par une version plus récente de Gantry. Ce que cette version ne connaît pas est conservé, mais pas affiché.',
  noticeDismiss: 'Masquer ce message',
  marker: 'Repère',
  today: "Aujourd'hui",
  /** File name when the project has no usable name. */
  fileBase: 'projet',
  /** Window title: "Nom — Gantry" (the product name, the same in every language). */
  windowTitle: (name: string) => `${name} — Gantry`,

  /* --- Item kinds --- */
  kindTask: 'Tâche',
  kindGroup: 'Groupe',
  kindMilestone: 'Jalon',
  kindSummaryLong: 'Tâche récapitulative',

  /* --- Columns and fields --- */
  colWbs: 'N°',
  colName: 'Tâche',
  colOwner: 'Responsable',
  colStart: 'Début',
  colEnd: 'Fin',
  colDur: 'Durée',
  /** The effort column, by unit: story points ("pts", as French agile teams write them) or person-days. */
  colEffort: (u: EffortUnit) => (u === 'days' ? 'Effort (j·h)' : 'Effort (pts)'),
  /** The computed iteration columns (the iteration holding the task's end date). */
  colPi: 'PI',
  colSprint: 'Sprint',
  colResize: 'Glisser pour redimensionner, double-cliquer pour ajuster',
  fieldName: 'Nom',
  fieldOwner: 'Responsable',
  fieldDate: 'Date',
  fieldStart: 'Début',
  fieldEnd: 'Fin',
  fieldDuration: 'Durée',
  fieldDurationUnit: (working: boolean) => (working ? 'Durée (jours ouvrés)' : 'Durée (jours)'),
  fieldProgress: 'Avancement',
  fieldNotes: 'Notes',
  fieldPreds: 'Prédécesseurs (fin → début)',
  fieldEffort: (u: EffortUnit) => (u === 'days' ? 'Effort (jours-homme)' : 'Effort (story points)'),
  /** A number in French: decimal comma. */
  num: (n: number) => String(n).replace('.', ','),
  /** Short effort unit after a number. */
  effortUnit: (u: EffortUnit) => (u === 'days' ? 'j·h' : 'pts'),
  effortSum: 'Somme des sous-tâches',
  /* --- Filters --- */
  bFilter: 'Filtres',
  bFilterTitle: 'Filtrer les tâches par responsable ou par colonne personnalisée',
  filterEmpty: '(vide)',
  filterClear: 'Tout effacer',
  filterClearTitle: 'Retirer tous les filtres',
  filterRemove: (what: string) => `Retirer le filtre ${what}`,
  filterNone: 'Rien à filtrer : aucune tâche.',
  filterBar: 'Filtres actifs',
  filterChip: (col: string, vals: string) => `${col} : ${vals}`,
  /** A task outside every iteration, in the filters. */
  filterNoIteration: '(aucun)',
  /* --- Iterations (header bands) --- */
  iterations: 'Itérations',
  /** A band's accessible name and tooltip: "Sprint 1.2, du 04/01/2027 au 15/01/2027, 21 pts". */
  iterBand: (what: string, from: string, to: string, effort: string) =>
    `${what}, du ${from} au ${to}${effort ? `, ${effort}` : ''}`,
  iterTasks: (n: number) => `${n} tâche${pl(n)} se termine${n > 1 ? 'nt' : ''} dans cette période`,
  iterZoom: 'Cliquer (ou Entrée) pour zoomer sur la période',

  searchPlaceholder: 'Nom ou responsable…',
  searchLabel: 'Filtrer',
  bTheme: 'Mode clair / sombre',
  bDetails: 'Détails de la tâche (Entrée)',
  bCollapse: 'Tout réduire',
  bExpand: 'Tout développer',
  zoom: 'Zoom',
  zoomDay: 'Jour',
  zoomWeek: 'Semaine',
  zoomMonth: 'Mois',
  zoomQuarter: 'Trimestre',
  bFit: 'Ajuster',
  bFitTitle: "Ajuster le projet à l'écran",
  bToday: "Aujourd'hui",
  bTodayTitle: "Aller à aujourd'hui",
  bPng: 'Image PNG du planning',
  split: 'Redimensionner',
  close: 'Fermer',
  emptyViewer: '<strong>Ce planning est vide</strong>Aucune tâche à afficher.',
  hintViewer:
    'Glisser : faire défiler  ·  Ctrl+molette : zoomer  ·  Double-clic sur une barre : détails  ·  P : épingler la ligne',
  /* --- Grid --- */
  toggleRow: 'Réduire / développer',
  pinRow: 'Épingler la ligne',
  unpinRow: 'Détacher la ligne',
  /* --- Status bar --- */
  stItems: (n: number) => `<b>${n}</b> élément${pl(n)}`,
  stSelected: (n: number) => ` · <b>${n}</b> sélectionné${pl(n)}`,
  /** The count when the search or filters keep only some tasks: "x sur y". */
  stOf: (x: number, y: number) => `<b>${x}</b> sur <b>${y}</b> élément${pl(y)}`,
  stEffort: (n: string, unit: string) => ` · <b>${n}</b> ${unit}`,
  stEffortShown: (n: string, unit: string) => ` · <b>${n}</b> ${unit} affichés`,
  stEffortSel: (n: string, unit: string) => ` · <b>${n}</b> ${unit} sélectionnés`,
  stPinHidden: (n: number) => ` · <b>${n}</b> épinglé${pl(n)} masqué${pl(n)} (fenêtre trop petite)`,
  range: (a: string, b: string, weeks: number) => `Du ${a} au ${b} · ${weeks} semaine${pl(weeks)}`,

  /* --- Panels --- */
  details: 'Détails',
  selectTaskHint: 'Sélectionnez une tâche pour afficher ses détails.',
  selection: 'Sélection',
  multiViewer: (n: number) => `${n} éléments sélectionnés.`,
  pngDone: 'Image PNG exportée',
  pngFailed: "Impossible de générer l'image.",
  tooManyPins: (n: number) => `${n} lignes épinglées au maximum à cette taille de fenêtre.`,
  /* --- Tooltips --- */
  tipDate: 'Date',
  /* --- Embedded viewer (src/embed) --- */
  regionLabel: (name: string) => `Planning : ${name}`,
  chartLabel:
    'Diagramme de Gantt (haut et bas : choisir une tâche, gauche et droite : replier ou déplier, Entrée : détails, P : épingler, Échap : désélectionner)',
  gridLabel: 'Tâches',
  bFullscreen: 'Plein écran',
  bExitFullscreen: 'Quitter le plein écran (Échap)',
  bJson: 'Télécharger le planning (JSON)',
};
