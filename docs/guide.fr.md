# Guide d'utilisation de Gantry

Comment utiliser l'éditeur de Gantry, `gantt.html`. C'est un seul fichier qui s'ouvre dans un navigateur depuis le disque : pas de serveur, pas de compte, pas de réseau. Ce guide existe aussi [en anglais](guide.md).

## Démarrer

- Ouvrez `gantt.html` dans Chrome, Edge, Firefox ou Safari. La première fois, le planning est vide. Sous la frise vide : **Ajouter une première tâche**, **Ouvrir un fichier** (ou déposez-le sur la page), et **Charger l'exemple**, un projet de démonstration pour essayer. L'exemple est aussi dans l'aide (?) : il demande confirmation avant de remplacer un planning qui n'est pas vide.
- **Nouveau projet** (barre d'outils) part d'un projet vide. **Propriétés du projet** (cliquez sur le nom du projet) fixe son nom, sa date de début et sa description.
- L'interface suit la langue du navigateur (français ou anglais). La liste des langues dans la barre d'outils la change.
- Le thème suit le réglage clair ou sombre du système. Le bouton lune le change, et ce choix est conservé.

## Tâches, groupes et jalons

- **Ajouter une tâche** :
  - le bouton **Tâche** ou la touche Inser ;
  - la ligne « Ajouter une tâche » en bas de la liste ;
  - glissez sur une partie vide de la frise pour dessiner une barre, ou double-cliquez-y pour une tâche rapide.
- **Renommer** : double-cliquez sur le nom, ou choisissez la ligne et appuyez sur F2. Les autres cellules se modifient de la même façon.
- **Détails** : double-cliquez sur une barre, ou choisissez-la et appuyez sur Entrée. Le panneau de droite a tous les champs :
  - nom, type, responsable, dates, durée, avancement, couleur, notes ;
  - prédécesseurs.
- **Avancement** : chaque tâche a un avancement (0 à 100 %), affiché dans sa barre. Si vous ne le suivez pas, décochez **Suivre l'avancement des tâches** dans les propriétés du projet : l'avancement ne s'affiche alors nulle part (barres, panneau, infobulles, exports), et les valeurs restent dans le fichier pour le jour où vous le réactivez.
- **Effort** : pour estimer le travail, choisissez une unité dans les propriétés du projet, **Effort des tâches** : story points ou jours-homme (non suivi par défaut). Une colonne **Effort** vient alors après la durée (saisissez un nombre, 1,5 par exemple), et le panneau de la tâche a le champ. Un groupe affiche la somme de ses tâches, marquée Σ, non modifiable ; un jalon n'en a pas. La barre d'état donne le total du planning, celui de ce que la recherche et les filtres gardent, et celui de la sélection. Désactivé, l'effort ne s'affiche plus nulle part, et les valeurs restent dans le fichier.
- **Groupes** :
  - le bouton **Groupe** en ajoute un ;
  - Tab indente les lignes choisies sous la ligne du dessus, Maj+Tab les désindente ;
  - les dates et l'avancement d'un groupe sont calculés à partir de ses sous-tâches ;
  - la flèche devant un groupe le replie, et « Tout réduire » et « Tout développer » sont dans la barre d'outils ;
  - le plan a au plus 7 niveaux : une indentation au-delà est refusée, avec un message.
- **Jalons** : le bouton **Jalon**, ou « Type » dans le panneau. Un jalon dure un jour et se dessine en losange.
- **Déplacer et redimensionner** à la souris :
  - glissez une barre pour la déplacer, et ses bords pour changer le début ou la fin ;
  - glissez le triangle pour l'avancement.

  Au clavier : gauche et droite décalent la sélection d'un jour. Maj change la fin, Alt le début.

- **Plusieurs lignes** : Ctrl+clic ou Maj+clic, ou Maj+glisser dans le vide (lasso), ou Ctrl+A. Elles se déplacent ensemble.
- **Réordonner** : glissez la poignée à gauche d'une ligne, ou Ctrl+glisser une barre vers le haut ou le bas.
- **Dupliquer** (Ctrl+D) copie la sélection avec ses sous-tâches. **Supprimer** (Suppr) l'enlève.

## Dépendances et décalage automatique

- **Lier deux tâches** : glissez depuis le point au bout d'une barre jusqu'à la tâche suivante. Ou ajoutez un prédécesseur dans le panneau de la tâche.
- **Retirer un lien** : cliquez dessus, puis « Supprimer le lien ». Ou utilisez le bouton de retrait à côté du prédécesseur dans le panneau.
- **Décalage auto** (barre d'outils, ou dans les propriétés du projet) : quand une tâche recule, les tâches qui en dépendent reculent aussi, en gardant leur durée. Un lien qui ne peut pas être respecté (un successeur qui commence trop tôt) est dessiné en rouge.
- Un lien qui ferait une boucle est refusé.

## Jours ouvrés

- Cochez **Durées en jours ouvrés (lundi à vendredi)** dans les propriétés du projet.
- Les durées ne comptent alors que les jours de semaine, et une tâche ne commence pas un week-end.
- Une tâche décalée par une dépendance garde son nombre de jours ouvrés.

## Repères et ligne du jour

- **Repères** (barre d'outils) liste les repères verticaux : une date, ou une plage avec une date de fin, avec un libellé, une couleur et un style.
- Double-cliquez dans l'en-tête de la frise pour ajouter un repère à cette date. Glissez un repère pour le déplacer.
- « Afficher la ligne « Aujourd'hui » » est dans le même panneau.

## Itérations : PI et sprints

- **Itérations** (barre du haut) liste les incréments de planification (PI) et les sprints, chacun avec un nom, un premier et un dernier jour. Modifiez-les sur place, ajoutez-en un après le dernier (**Ajouter un PI**, **Ajouter un sprint**), supprimez-en un avec sa croix, ou **Tout supprimer** (après confirmation). Deux PI, ou deux sprints, ne peuvent pas partager un jour ; des sprints peuvent laisser des trous entre eux. Un sprint appartient au PI qui contient son premier jour. Ce sont des modifications du planning : Ctrl+Z les annule.
- **Générer une cadence** : le premier jour, la durée d'un sprint en semaines (2), le nombre de sprints par PI (5) et de PI (4), ou **Sprints seulement**. Les noms suivent un modèle : `PI {n}` et `{pi}.{n}` par défaut (PI 1, puis 1.1, 1.2…) ; **Dernier sprint de chaque PI : IP** le nomme « IP ». La ligne sous le formulaire montre les premiers noms et la date de fin. Si le planning a déjà des itérations, Gantry demande s'il faut les remplacer ou ajouter la nouvelle cadence à la suite (elle commence alors le lendemain de la dernière, avec la numérotation qui suit).
- La frise montre une ligne des PI et une ligne des sprints sous les dates (seulement celles que le planning a). Une période étroite raccourcit ou masque son nom ; au survol, son nom complet, ses dates et, si le planning suit l'effort, l'effort des tâches qui s'y terminent (affiché aussi dans la ligne quand il tient). Des traits légers marquent leurs limites sur le graphique ; le PI et le sprint en cours sont mis en évidence. **Cliquez sur une période pour y zoomer.** Au clavier, Tab atteint les périodes comme un groupe de boutons : les flèches passent de l'une à l'autre, Entrée zoome.
- Une tâche appartient au sprint, et au PI, qui contient sa **date de fin**. Les colonnes **PI** et **Sprint** l'affichent (calculées, non modifiables ; vides pour un groupe ou une tâche hors de toute itération). Elles sont masquées tant que vous ne les cochez pas dans la fenêtre Colonnes, et figurent dans les **Filtres**, avec « (aucun) ».
- « Décaler tout le planning » (propriétés du projet, avec la date de début) déplace les itérations avec les tâches et les repères.

## Épinglage, colonnes et zoom

- **Épingler une ligne** (P, ou le bouton épingle de la ligne) : elle reste dans une bande en haut pendant que la liste défile.
- **Colonnes** :
  - le bouton **Colonnes** dans l'en-tête du nom des tâches (ou un clic droit sur l'en-tête) affiche ou masque chaque colonne sauf le nom de la tâche, et change leur ordre : glissez une ligne, ou utilisez ses boutons monter et descendre (Alt+Haut et Alt+Bas sur sa case à cocher). **Rétablir** affiche toutes les colonnes dans l'ordre par défaut ;
  - glissez le bord d'une colonne pour la redimensionner, ou double-cliquez sur le bord pour l'ajuster au contenu ;
  - glissez la ligne entre la liste et la frise pour partager la largeur.

  Les colonnes sont enregistrées avec le planning (dans le fichier et la sauvegarde automatique), comme le pliage : ce n'est pas une modification à annuler. Une colonne masquée ne retire rien des données : les exports CSV et Excel gardent toutes les colonnes, et l'impression et le PNG montrent les colonnes que la liste montre.

- **Colonnes personnalisées** : **Ajouter une colonne…** dans la fenêtre Colonnes, ou **Colonnes personnalisées…** dans les propriétés du projet, ouvre leur gestion :
  - ajoutez une colonne, renommez-la, choisissez son type : texte, nombre ou liste de valeurs ;
  - les valeurs d'une liste : ajouter (saisissez-la puis Entrée), renommer, réordonner, retirer (les tâches qui avaient une valeur retirée la perdent) ;
  - supprimer une colonne : une confirmation dit combien de tâches ont une valeur.

  Ce sont des modifications du planning (Ctrl+Z les annule). Une colonne personnalisée s'affiche, se masque et se déplace comme les autres ; ses cellules se modifient dans la liste (celles d'une liste par un choix parmi ses valeurs, ou aucune) ou dans le panneau de la tâche. Les groupes peuvent aussi avoir des valeurs. Les exports CSV et Excel ont les colonnes personnalisées, les nombres en nombres.

- **Zoom** :
  - Jour, Semaine, Mois et Trimestre ;
  - **Ajuster** montre tout le projet, et **Aujourd'hui** va à aujourd'hui ;
  - Ctrl+molette zoome autour du pointeur.
- **Recherche** (le champ de la barre d'outils) filtre les lignes par nom ou responsable.
- **Filtres** (le bouton à côté de la recherche) liste les responsables, les PI et les sprints (quand le planning en a) et les valeurs de chaque colonne personnalisée, avec le nombre de tâches qui ont chacune, et « (vide) ». Cochez des valeurs pour ne garder que les tâches qui les ont : l'une des valeurs cochées d'une colonne, et toutes les colonnes qui ont des valeurs cochées (avec la recherche aussi). Un groupe reste, grisé, quand l'une de ses tâches est gardée, et la barre d'état dit combien de tâches sont gardées (« 4 sur 22 éléments »). Les filtres en cours s'affichent en pastilles au-dessus de la liste : la croix en retire un, **Tout effacer** les retire tous. Les filtres sont enregistrés avec le planning, comme les colonnes, et ne sont pas une modification à annuler. L'impression et le PNG montrent les lignes filtrées ; les exports CSV et Excel ont toujours toutes les tâches, comme avec la recherche.

## Annuler, fichiers et sauvegarde automatique

- **Annuler et rétablir** : Ctrl+Z et Ctrl+Y, ou les flèches de la barre d'outils. Les 200 dernières modifications.
- **Sauvegarde automatique** : chaque modification est gardée dans le navigateur (son stockage local) et revient quand la page est rouverte. Ce n'est pas un fichier : enregistrez pour garder ou partager le planning. Un point à côté du nom signale des modifications non enregistrées.
- **Enregistrer** (Ctrl+S) et **Enregistrer sous** (Ctrl+Maj+S) :
  - dans Chrome et Edge, le fichier est écrit là où vous le choisissez ;
  - dans les autres navigateurs, il est téléchargé.

  Les plannings sont des fichiers `.gantt.json` (format 4, spécifié dans [FORMAT.md](FORMAT.md), en anglais, et décrit par `gantt.schema.json`).

- **Ouvrir** (Ctrl+O), ou déposez un fichier `.json` sur la page. Les fichiers XML de Microsoft Project s'ouvrent aussi : voir [Fichiers Microsoft Project](#fichiers-microsoft-project-xml).
- Les fichiers des versions précédentes (formats 1 à 3) s'ouvrent et sont enregistrés au format 4. Les versions précédentes de l'application n'ouvrent pas les fichiers au format 4 : elles indiquent que le fichier est plus récent que ce qu'elles prennent en charge.
- Un planning enregistré par une version plus récente de Gantry s'ouvre. S'il contient des éléments que cette version ne connaît pas, un message sous la barre d'outils le signale : ils sont conservés à l'enregistrement, mais pas affichés. Un planning qui a besoin d'une fonction que cette version ne sait pas afficher est refusé, et le message invite à mettre Gantry à jour.
- Un planning sans nom s'affiche « Sans titre » ; le fichier ne garde pas de nom, il se lit donc de la même façon dans toutes les langues.

## Exports et impression

**Exporter** (barre d'outils) :

- **Image PNG du planning** ;
- **Classeur Excel** (synthèse, planning, tâches, jalons, dépendances ; avec des itérations, la synthèse a un tableau des itérations et le planning une ligne des PI et une ligne des sprints au-dessus des dates) ;
- **Liste des tâches (CSV)** ;
- **Microsoft Project (XML)** : voir plus bas ;
- **Imprimer / PDF**. L'impression utilise toujours le thème clair.

Les fichiers enregistrés et exportés portent le nom du planning. WebKit sous Linux remplace les espaces du nom d'un fichier téléchargé par des tirets bas (constaté dans le navigateur de test ; GNOME Web fait probablement de même).

## Fichiers Microsoft Project (XML)

Gantry lit et écrit le format XML de Microsoft Project (MSPDI) : les fichiers `.xml` que Project enregistre avec **Enregistrer sous › Format XML**, et que ProjectLibre, GanttProject et d'autres outils de planification importent et exportent. Il ne lit pas les fichiers `.mpp` : enregistrez-les d'abord en XML dans Project. Les fichiers exportés par Gantry suivent le schéma publié par Microsoft pour ce format ; ils n'ont pas été ouverts dans Microsoft Project lui-même pendant les tests.

**Export** : **Exporter › Microsoft Project (XML)** télécharge `<nom du planning>.xml`.

- **Transmis** : les lignes dans l'ordre avec leur hiérarchie (niveaux et numéros hiérarchiques), les noms, les dates de début et de fin, les durées, les jalons et les tâches récapitulatives, l'avancement (quand le planning le suit), les notes, les dépendances (fin-début, sans décalage), les responsables (une ressource par texte de responsable distinct, affectée à ses tâches), l'effort (les jours-homme comme travail des tâches ; les story points comme champ personnalisé Nombre nommé « Story points »), et les colonnes personnalisées comme champs personnalisés Texte et Nombre au nom de la colonne (une colonne liste devient du texte). Project a 30 champs texte et 20 champs nombre : les colonnes au-delà sont laissées de côté, et l'export dit combien.
- **Calendrier** : du lundi au vendredi quand le planning compte les jours ouvrés, sept jours sur sept sinon, de 8 h à 17 h avec une heure de pause (8 heures par jour).
- **Garder vos dates** : un outil qui calcule le planning (Project, ProjectLibre) placerait chaque tâche au plus tôt. Chaque tâche datée a donc la contrainte « Début au plus tôt le » sa date de début : l'outil la garde à sa date tant que ses liens le permettent. Un lien que Gantry montre en rouge y décale son successeur plus tard. Les tâches sont « à durée fixe » : affecter une ressource ne change pas une durée.
- Une tâche sans dates est écrite sans dates ; l'autre outil décide où la placer.
- **Non exportés** : les repères, les itérations, les couleurs, la vue (colonnes, repli, lignes épinglées, filtres), et les réglages de décalage automatique et de ligne du jour.

**Import** : ouvrez (Ctrl+O) ou déposez un fichier `.xml`. Gantry reconnaît un fichier Microsoft Project à son contenu, quel que soit son nom ; un autre fichier XML est refusé avec un message, de même qu'un fichier qui déclare un DOCTYPE (Project n'en écrit jamais). Le fichier devient un **nouveau planning, pas encore enregistré**, au nom du projet : **Enregistrer** écrit un fichier `.gantt.json`, et le fichier XML n'est jamais modifié. Un compte rendu liste ensuite ce qui a été importé, et ce qui ne l'a pas été et pourquoi.

- **Transmis** : les tâches dans l'ordre du fichier avec leur hiérarchie (une tâche qui a des sous-tâches devient un groupe), les noms, les jours de début et de fin, les jalons, le pourcentage achevé, les notes (le texte enrichi devient du texte simple), les noms des ressources affectées à une tâche (comme responsable, séparés par des virgules), le travail comme effort en jours-homme sur les tâches sans sous-tâches (avec les heures par jour du fichier), un champ Nombre nommé « Story points » comme effort en points quand il n'y a pas de travail, les champs personnalisés Texte et Nombre qui ont des valeurs (nommés par leur alias), et les jours ouvrés quand le week-end du calendrier est le samedi et le dimanche.
- **Dates** : Gantry planifie en jours entiers. Une tâche se termine le jour de sa fin, ou la veille quand elle finit à minuit ou au début de la journée de travail (8 h sauf si le fichier dit autrement). Un jalon est placé sur son jour de début, même si le fichier lui donne une durée.
- **Liens** : un lien n'est gardé que s'il est fin-début et que les dates le respectent déjà selon la règle de Gantry (le successeur commence après le dernier jour du prédécesseur ; le même jour quand l'un des deux est un jalon). Les autres types de liens (début-début, fin-fin, début-fin), les avances, les liens vers des tâches récapitulatives ou des tâches sans dates, et les liens que les dates ne respectent pas (des tâches de moins d'un jour, par exemple) sont abandonnés, et comptés dans le compte rendu. Un décalage positif est abandonné et son lien gardé. L'import ne déplace donc jamais une tâche, ni à l'ouverture ni à votre modification suivante avec le décalage automatique.
- **Non importés** : les exceptions du calendrier (jours fériés) et toute autre semaine de travail, les calendriers des tâches, les contraintes (les dates sont gardées), les échéances, les planifications initiales, les coûts, le détail des ressources, les autres champs personnalisés (indicateurs, dates, coûts, durées, codes hiérarchiques), et la tâche récapitulative du projet.

## Copies en lecture seule

Pour montrer un planning en lecture seule dans une page web, un wiki ou un site MkDocs, voir [EMBEDDING.md](EMBEDDING.md) (en anglais). Pour le clavier et les technologies d'assistance, voir [ACCESSIBILITY.md](ACCESSIBILITY.md) (en anglais).

## Raccourcis clavier

La même liste que l'aide de l'éditeur (`?`), générée à partir d'elle :

<!-- shortcuts:start (generated from src/i18n/fr-edit.ts helpRows: npm run docs:shortcuts) -->
<!-- prettier-ignore-start -->
| Touches ou geste | Action |
| --- | --- |
| Glisser une barre | Déplacer (bords : début / fin, triangle : avancement, point : lien) |
| Glisser dans le vide | Dessiner une barre · double-clic : tâche rapide |
| <kbd>Alt</kbd> en glissant | Aligner sur la semaine |
| <kbd>Maj</kbd> en glissant | Aimanter aux bords des tâches et repères |
| <kbd>Ctrl</kbd> / <kbd>Maj</kbd> + clic | Sélection multiple |
| <kbd>Maj</kbd> + glisser (vide) | Sélection au lasso |
| <kbd>Ctrl</kbd> + glisser barre | Réordonner verticalement |
| <kbd>←</kbd> <kbd>→</kbd> | Décaler de 1 jour |
| <kbd>Maj</kbd>+<kbd>←</kbd> <kbd>Maj</kbd>+<kbd>→</kbd> | Modifier la fin |
| <kbd>Alt</kbd>+<kbd>←</kbd> <kbd>Alt</kbd>+<kbd>→</kbd> | Modifier le début |
| <kbd>↑</kbd> <kbd>↓</kbd> | Choisir la ligne au-dessus / en dessous (depuis le diagramme : la première ligne affichée) |
| <kbd>Ctrl</kbd>+<kbd>←</kbd> <kbd>Ctrl</kbd>+<kbd>→</kbd> | Replier / déplier le groupe choisi |
| <kbd>Ctrl</kbd>+<kbd>A</kbd> | Sélectionner toutes les lignes |
| <kbd>Échap</kbd> | Annuler le glissement en cours, sinon fermer le panneau, le menu ou la boîte de dialogue, sinon désélectionner |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Annuler / rétablir |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> <kbd>Ctrl</kbd>+<kbd>O</kbd> | Enregistrer / ouvrir |
| <kbd>Suppr</kbd> | Supprimer la sélection |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Dupliquer |
| <kbd>Inser</kbd> | Ajouter une tâche |
| <kbd>Tab</kbd> <kbd>Maj</kbd>+<kbd>Tab</kbd> | Indenter / désindenter |
| <kbd>F2</kbd> <kbd>Entrée</kbd> | Renommer / détails |
| <kbd>P</kbd> | Épingler / détacher la ligne |
| Bord de colonne | Glisser : redimensionner · double-clic : ajuster au contenu |
| <kbd>Ctrl</kbd> + molette | Zoomer sur la frise |
| <kbd>?</kbd> | Cette aide |
<!-- prettier-ignore-end -->
<!-- shortcuts:end -->
