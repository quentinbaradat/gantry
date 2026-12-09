/**
 * Problems reported by core (invalid input, refused edits, invalid files) are a code
 * plus parameters. The French text is produced here today; in phase 2 this table
 * moves to i18n/ and the UI formats the message in the user's language.
 */

export type Params = Record<string, string | number>;

const FR = {
  // edits (commands.ts)
  invalidProgress: () => 'Avancement invalide.',
  invalidDate: () => 'Date invalide. Format attendu : JJ/MM/AAAA.',
  invalidDuration: () => 'Durée invalide.',
  linkOnSummary: () => 'Les liens se créent entre tâches ou jalons, pas sur les groupes.',
  linkWithoutDates: () => "Cette tâche n'a pas encore de dates.",
  linkExists: () => 'Ce lien existe déjà.',
  linkCycle: () => 'Ce lien créerait une boucle de dépendances.',
  // files (format.ts)
  notJson: () => "Ce fichier n'est pas un JSON valide.",
  notProject: () => 'Ce fichier ne contient pas de projet Gantt.',
  wrongFormat: (p: Params) => `Ce fichier n'est pas un projet Gantt (format « ${p.format} »).`,
  noVersion: () => "Champ « version » manquant : ce fichier n'est pas un projet Gantt.",
  newerVersion: (p: Params) =>
    `Ce fichier utilise la version ${p.version} du format, plus récente que celle prise en charge (${p.supported}).`,
  badVersion: (p: Params) => `Version de format invalide : ${p.version}.`,
  noTasks: () => 'La liste « tasks » est manquante.',
  invalidElement: (p: Params) => `Élément invalide : ${p.where}.`,
  missingId: (p: Params) => `Identifiant manquant : ${p.where}.`,
  duplicateId: (p: Params) => `Identifiant en double « ${p.id} ».`,
  missingName: (p: Params) => `Nom manquant : ${p.where}.`,
  unknownKind: (p: Params) => `Type inconnu « ${p.kind} » : ${p.where}.`,
  missingDate: (p: Params) => `Date manquante : ${p.where}.`,
  invalidDateValue: (p: Params) => `Date invalide « ${p.value} » : ${p.where}.`,
  datesTogether: (p: Params) => `Début et fin doivent être renseignés ensemble : ${p.where}.`,
  endBeforeStart: (p: Params) => `La fin précède le début : ${p.where}.`,
  invalidProgressValue: (p: Params) => `Avancement invalide : ${p.where}.`,
  invalidField: (p: Params) => `Valeur invalide pour « ${p.field} » : ${p.where}.`,
  missingParent: (p: Params) => `Parent introuvable pour la tâche « ${p.name} ».`,
  milestoneParent: (p: Params) => `Un jalon ne peut pas avoir de sous-tâches (« ${p.name} »).`,
  circularHierarchy: (p: Params) => `Hiérarchie circulaire autour de « ${p.name} ».`,
  invalidDependencies: () => 'La liste « dependencies » est invalide.',
  invalidDependency: (p: Params) => `Dépendance n° ${p.n} invalide : tâche introuvable.`,
  dependencyCycle: () => 'Le fichier contient une boucle de dépendances.',
  invalidMarkers: () => 'La liste « markers » est invalide.',
  invalidRange: (p: Params) => `Plage invalide : ${p.where}.`,
  invalidView: () => 'Le bloc « view » est invalide.',
} satisfies Record<string, (p: Params) => string>;

export type MessageCode = keyof typeof FR;

export interface Problem {
  code: MessageCode;
  params?: Params;
}

/** The French text of a problem. */
export const messageFr = (p: Problem): string => FR[p.code](p.params ?? {});

/** Where in a file: "tâche n° 3", "repère n° 1", "début du projet". */
export const where = {
  task: (i: number) => `tâche n° ${i + 1}`,
  marker: (i: number) => `repère n° ${i + 1}`,
  projectStart: 'début du projet',
};
