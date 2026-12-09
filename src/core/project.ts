/** Making projects and tasks. */
import { monday, type DayNumber } from './dates';
import { PALETTE } from './colors';
import type { NewId } from './ids';
import type { Project, Task } from './model';

/** Current file format version (see format.ts); also stored in the projects held in memory. */
export const FORMAT_VERSION = 2;

export function blankProject(today: DayNumber, name = 'Nouveau projet'): Project {
  return {
    version: FORMAT_VERSION,
    name,
    start: today,
    description: '',
    settings: { workingDays: false, autoPush: true, showToday: true },
    tasks: [],
    deps: [],
    markers: [],
  };
}

/** A task with defaults; `o` overrides any field. Calls newId even when `o` has an id. */
export function makeTask(newId: NewId, o: Partial<Task> = {}): Task {
  return Object.assign(
    {
      id: newId('t'),
      name: 'Nouvelle tâche',
      kind: 'task',
      parent: null,
      owner: '',
      start: null,
      end: null,
      progress: 0,
      color: null,
      notes: '',
      collapsed: false,
      pinned: false,
    } satisfies Task,
    o,
  );
}

/** The demo project shown on first start; dates are relative to today so that today is on screen. */
export function sampleProject(today: DayNumber, newId: NewId): Project {
  const b = monday(today) - 14;
  const p = blankProject(today, 'Refonte du portail client');
  p.start = b;
  p.description = 'Exemple de planning : refonte du portail client, du cadrage à la mise en production.';
  const add = (
    id: string,
    name: string,
    kind: Task['kind'],
    parent: string | null,
    owner: string,
    s: number | null,
    e: number | null,
    progress?: number,
    color?: string,
  ) => {
    p.tasks.push(
      makeTask(newId, {
        id,
        name,
        kind,
        parent,
        owner,
        start: s == null ? null : b + s,
        end: e == null ? null : b + e,
        progress: progress || 0,
        color: color || null,
      }),
    );
  };
  const C = (i: number) => PALETTE[i]!;
  add('g1', 'Cadrage', 'group', null, 'Claire Morel', null, null, 0, C(0));
  add('t11', 'Recueil des besoins', 'task', 'g1', 'Claire Morel', 0, 6, 100);
  add('t12', 'Ateliers métiers', 'task', 'g1', 'Hugo Lefèvre', 7, 15, 80);
  add('t121', 'Atelier ventes', 'task', 't12', 'Hugo Lefèvre', 7, 10, 100);
  add('t122', 'Atelier logistique', 'task', 't12', 'Inès Roche', 11, 15, 60);
  add('t13', 'Note de cadrage', 'task', 'g1', 'Claire Morel', 16, 18, 40);
  add('m1', 'Cadrage validé', 'milestone', 'g1', 'Claire Morel', 18, 18);
  add('g2', 'Conception', 'group', null, 'Nadia Benali', null, null, 0, C(2));
  add('t21', 'Maquettes UX', 'task', 'g2', 'Nadia Benali', 21, 32, 15);
  add('t22', 'Architecture technique', 'task', 'g2', 'Paul Girard', 21, 29, 20);
  add('t23', 'Spécifications détaillées', 'task', 'g2', 'Nadia Benali', 30, 39, 0);
  add('g3', 'Réalisation', 'group', null, 'Paul Girard', null, null, 0, C(5));
  add('t31', 'API', 'task', 'g3', 'Paul Girard', 42, 66, 0);
  add('t311', 'Authentification', 'task', 't31', 'Lucas Petit', 42, 51, 0);
  add('t312', 'Catalogue produits', 'task', 't31', 'Paul Girard', 52, 66, 0);
  add('t32', 'Interface web', 'task', 'g3', 'Sarah Vidal', 45, 73, 0);
  add('t33', 'Intégration continue', 'task', 'g3', 'Lucas Petit', 67, 73, 0);
  add('g4', 'Recette et déploiement', 'group', null, 'Claire Morel', null, null, 0, C(7));
  add('t41', 'Tests de bout en bout', 'task', 'g4', 'Inès Roche', 74, 83, 0);
  add('t42', 'Recette client', 'task', 'g4', 'Claire Morel', 84, 93, 0);
  add('t43', 'Formation des équipes', 'task', 'g4', 'Hugo Lefèvre', 88, 94, 0);
  add('m2', 'Mise en production', 'milestone', 'g4', 'Paul Girard', 95, 95);
  const dep = (from: string, to: string) => p.deps.push({ id: 'd' + from + to, from, to });
  dep('t11', 't121');
  dep('t122', 't13');
  dep('t13', 'm1');
  dep('m1', 't21');
  dep('m1', 't22');
  dep('t22', 't23');
  dep('t23', 't311');
  dep('t311', 't312');
  dep('t312', 't33');
  dep('t33', 't41');
  dep('t41', 't42');
  dep('t42', 'm2');
  p.markers.push({ id: 'mk1', label: 'Kick-off', date: b, end: null, color: C(8), style: 'solid' });
  p.markers.push({ id: 'mk2', label: 'Revue client', date: b + 42, end: null, color: C(6), style: 'dashed' });
  p.markers.push({
    id: 'mk3',
    label: 'Congés équipe',
    date: b + 56,
    end: b + 62,
    color: C(9),
    style: 'dotted',
  });
  return p;
}
