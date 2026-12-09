/**
 * The demo project's texts in each language (core/project.ts sampleProject builds it).
 * People's names are the same in every language.
 */
import type { SampleText } from '../core/project';
import type { Lang } from './index';

export const SAMPLE: Record<Lang, SampleText> = {
  fr: {
    name: 'Refonte du portail client',
    description: 'Exemple de planning : refonte du portail client, du cadrage à la mise en production.',
    tasks: {
      g1: 'Cadrage',
      t11: 'Recueil des besoins',
      t12: 'Ateliers métiers',
      t121: 'Atelier ventes',
      t122: 'Atelier logistique',
      t13: 'Note de cadrage',
      m1: 'Cadrage validé',
      g2: 'Conception',
      t21: 'Maquettes UX',
      t22: 'Architecture technique',
      t23: 'Spécifications détaillées',
      g3: 'Réalisation',
      t31: 'API',
      t311: 'Authentification',
      t312: 'Catalogue produits',
      t32: 'Interface web',
      t33: 'Intégration continue',
      g4: 'Recette et déploiement',
      t41: 'Tests de bout en bout',
      t42: 'Recette client',
      t43: 'Formation des équipes',
      m2: 'Mise en production',
    },
    markers: { mk1: 'Kick-off', mk2: 'Revue client', mk3: 'Congés équipe' },
  },
  en: {
    name: 'Customer portal redesign',
    description: 'Sample plan: a customer portal redesign, from scoping to go-live.',
    tasks: {
      g1: 'Scoping',
      t11: 'Requirements gathering',
      t12: 'Business workshops',
      t121: 'Sales workshop',
      t122: 'Logistics workshop',
      t13: 'Scoping note',
      m1: 'Scope signed off',
      g2: 'Design',
      t21: 'UX mock-ups',
      t22: 'Technical architecture',
      t23: 'Detailed specifications',
      g3: 'Build',
      t31: 'API',
      t311: 'Authentication',
      t312: 'Product catalogue',
      t32: 'Web interface',
      t33: 'Continuous integration',
      g4: 'Acceptance and rollout',
      t41: 'End-to-end tests',
      t42: 'Customer acceptance',
      t43: 'Team training',
      m2: 'Go-live',
    },
    markers: { mk1: 'Kick-off', mk2: 'Customer review', mk3: 'Team holidays' },
  },
};
