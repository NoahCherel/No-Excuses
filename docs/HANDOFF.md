# No Excuses — handoff de développement

Ce document complète `BRIEF.md`. Le brief reste la source de vérité ; ce fichier liste ce qui a été décidé pendant la conception, la structure attendue du code et l'ordre de construction.

Le dossier `prototype/` contient la maquette interactive (format `.dc.html`, un HTML autonome avec une classe JS). C'est une **référence**, pas du code à copier : on y lit les textes exacts, les états, les données fictives et la logique métier, puis on réimplémente proprement en React.

| Fichier | Contenu |
|---|---|
| `prototype/Main.dc.html` | Toute l'app iPhone : balisage (HTML + styles inline) puis, en bas, la classe `Component` avec la logique, les données fictives et les textes. |
| `prototype/Desktop.dc.html` | La même app en version ordinateur (importe `Main` avec `desktop = true`). |
| `prototype/Systeme.dc.html` | Planche du système visuel : couleurs, typo, boutons, les neuf statuts. |
| `prototype/Notifications.dc.html` | Les huit notifications et la maquette d'écran verrouillé. |

Repères dans `Main.dc.html` : les constantes en tête du script (`ST`, `EXOS`, `TPL0`, `PROG`, `MEM0`, `PERSO`, `PREVIEW`, `SCEN0`…) sont les données ; `renderVals()` construit chaque écran ; les méthodes `go()`, `patch()`, `intent()`, `planOf()`, `recap()`, `hv()` portent la logique.

---

## 1. Stack et architecture

- **Vite + React 18 + TypeScript strict**, Tailwind CSS, shadcn/ui, icônes `lucide-react`.
- **PWA** : `manifest.webmanifest` (standalone, fond `#060A13`, icône monogramme), service worker pour le push et le cache hors ligne.
- **Routage** : React Router. Les écrans hors navigation (interpellation, mode séance, récapitulatif, bilan hebdomadaire, entrée) sont des routes plein écran sans barre.
- **État** : un store léger (Zustand) découpé par domaine. Pas de logique métier dans les composants.
- **Tests** : Vitest pour le domaine, Testing Library pour les parcours clés.

```
src/
  app/                 routes, layout iPhone (barre du bas) et ordinateur (barre latérale ≥ 1024 px)
  config/brand.ts      nom « No Excuses » déclaré ici, et nulle part ailleurs
  styles/tokens.css    couleurs par rôle (voir §2), polices
  domain/              fonctions pures + tests : statuts, transitions, assiduité, série, reports, excuses,
                       progression des charges, programmes, actions du coach, séance en cours, conversations
  data/mock.ts         TOUTES les données fictives de la démo (un seul fichier)
  data/library.ts      bibliothèque d'exercices, commune à tous les comptes (pas des données fictives) ; les fiches sont dans
                       data/library/ (classics.ts : les 307 d'origine, more.ts : les autres)
  data/motions.json    ce que la 3D sait de chaque mouvement : muscles, articulations, erreurs (fabriqué par scripts/3d)
  data/mistakes.ts     erreurs fréquentes et corrections, en français
  data/programs.ts     programmes prêts à l'emploi
  api/                 interfaces, adaptateur de démo, Supabase, copie locale, push
  coach/               répliques de secours, réglages (personnalité, ton, exigence, fréquence), adaptateur IA
  server/              logique des fonctions serveur (cron, push, prompt et réponses du coach)
  store/               état (Zustand) : app, account, sync, cache, coach, planning, workout
  features/            accueil, seances, coach, historique, parametres, interpellation, workout, entree
  components/          StatusBadge, WeekCases, ActionCard, ContextCard, Sheet, Toast, Banner, Stepper, HoldToSign…
  components/exercise/ démonstration 3D (Demo, Stage), vignette (ExerciseMedia), carte du corps (BodyMap), moteur (3d/)
  demo/                panneau de démo (visible en dev ou avec ?demo=1)
```

## 2. Système visuel

Repris le 26 décembre 2026, palette **Cobalt** (choisie par l'utilisateur, à la place du vert de la maquette et du brief) : les surfaces pleines remplacent les contours, sauf pour les champs à remplir et les cartes du coach qui attendent une réponse. Classes communes dans `styles/` : `.icone`, `.tuile`, `.segments` (barre d'onglets), `.corps` (carte du corps).

Thème sombre uniquement, couleurs nommées par rôle pour permettre un thème clair plus tard.

| Rôle | Valeur | Usage |
|---|---|---|
| `--fond` | `#090B10` | écran |
| `--surface-1` | `#141821` | cartes, feuilles |
| `--surface-2` | `#202633` | boutons secondaires, tuiles, éléments surélevés |
| `--bordure` | `#2A3140` | séparateurs 1 px |
| `--contour` | `#4B566B` | contour des champs (la bordure seule ne tient pas 3:1) |
| `--texte` | `#F2F5FA` | texte |
| `--texte-2` | `#9AA5B8` | texte secondaire (`--neutre`, `#8D97A9`, pour les statuts neutres) |
| `--accent` | `#5B96FF` | action principale, réussite ; texte posé dessus en `#060A13` |
| `--muscle`, `--muscle-aide` | `#FF3B47`, `#FF8F6B` | réservés aux muscles, partout où l'on en montre un : celui qui travaille, ceux qui aident |
| `--repos` | `#56CFB4` | temps de repos |
| `--tension` | `#FF9340` | relances, reports, à valider ; « À éviter » dans les démonstrations (le rouge y dit le muscle) |
| `--echec` | `#FF4F5C` | manquée, abandonnée, destructif |

- **Titres et chiffres** : Big Shoulders (Google Fonts, famille « Big Shoulders », poids 900, majuscules, chiffres tabulaires). Réplique du coach 56 pt, réduite à 46, 40 puis 36 selon la longueur.
- **Texte** : Geist 16 pt, légendes 13 pt, jamais sous 12.
- **Rayons** : cartes 20, boutons 14, pastilles rondes. Cibles tactiles 44 pt minimum.
- **Mouvement** : 150 à 250 ms, respecte `prefers-reduced-motion`. Aucun retour haptique.
- **Monogramme** : un N suivi d'un point carré, sombre sur bleu pour l'icône, bleu sur fond sombre au lancement (`scripts/icons.mjs`, qui lit les tokens).

## 3. Les neuf statuts

Couleur, icône Lucide et libellé toujours ensemble, identiques partout.

| Statut | Couleur | Lucide | Case de la semaine |
|---|---|---|---|
| Prévue | texte-2 | `Circle` | contour gris |
| Confirmée | accent | `CircleCheck` | contour bleu |
| En cours | accent | `Timer` | contour bleu pulsé |
| À valider | tension | `CircleHelp` | contour orange |
| Terminée | accent | `Check` | pleine bleue (remplissage animé) |
| Reportée | tension | `ArrowRight` | pointillés, « → mar. » |
| Abandonnée | echec | `Ban` | pleine rouge |
| Manquée | echec | `X` | pleine rouge |
| Excusée | texte-2 | `Minus` | hachurée |

Transitions, règles de calcul et délais : `BRIEF.md`, sections « Statuts de séance et règles » et « Règles de calcul ». À coder dans `domain/` avec un test par ligne du tableau des transitions.

## 4. Décisions prises pendant la conception

Ces points s'écartent du brief ou le précisent. Ils priment sur le brief.

**Navigation et accueil**
- L'onglet « Planning » s'appelle **« Séances »** et contient quatre vues sur un seul niveau d'onglets : Semaine, Mois, Séances types, Exercices.
- L'accueil montre, dans l'ordre : la réplique du coach et l'action du moment, l'assiduité et la série (visibles sans défiler), la semaine, les huit dernières semaines.
- La couleur de « tension du jour » s'applique à la réplique du coach elle-même (bleu → orange → bleu).
- Sous l'heure, une ligne « Ce soir : Haut du corps · 6 exercices, proposée par le coach » ouvre le contenu de la séance.

**Contenu des séances** (ajouté au brief, qui le mettait hors périmètre)
- L'assiduité reste le seul chiffre de l'accueil. Une séance sans aucune saisie compte comme tenue.
- Le coach **propose** la séance du jour à partir de la séance type rattachée au jour, avec des ajustements de charge justifiés (« 62,5 kg au lieu de 60 kg : 4 × 8 tenues deux lundis de suite »). L'utilisateur accepte, ajuste ou choisit une autre séance type. L'objectif de chaque exercice se calcule sur l'appareil : il reste là sans IA et sans réseau.
- Bibliothèque de 735 exercices, tous en 3D (muscle principal, secondaires, matériel, niveau, charge de référence, consigne), exercices perso. Treize programmes prêts à l'emploi, dont dos et épaules, haut du corps, fessiers et jambes, force, haltères seuls et poids du corps.
- Saisie : séries, répétitions, charge ; cardio en durée et intensité ; gainage en secondes.
- **Mode séance** : un exercice à la fois, séries préremplies, un toucher par série, minuteur de repos (90 s par défaut, réglable par exercice), la dernière série d'un exercice enchaîne seule sur le suivant, la dernière de la séance ouvre le récapitulatif. À la main aussi : ajouter un exercice (recherche), le retirer tant qu'il n'est pas commencé, le monter ou le descendre (`moveExerciseInWorkout`, le superset touché est délié), remplacer par n'importe quel exercice cherché par son nom. Reps et charge se tapent au clavier ; pas de charge selon le matériel (`loadStep`), réglable par exercice. Les séries de la dernière fois s'affichent série par série, avec la note laissée (`lastSets`). Le repos vit dans le store (`useWorkoutUi.timer`) : il continue quand on change d'exercice ou d'écran, avec −30 s et +30 s. « Terminer » passe par les transitions (`terminer`, ou `declarer_faite` si la séance attend d'être validée) et demande confirmation s'il reste des séries. Une séance finie se corrige (« Corriger la saisie », depuis le récap ou la fiche) tant qu'elle n'est pas verrouillée (24 h) ; au-delà, `/seance/:id` renvoie au récap et le ressenti ne change plus. Après minuit, une séance commencée la veille reste la séance du moment (`currentSession`). Historique : « dernière fois » d'après les reps faites, Progression liste aussi les exercices hors séance type (« Autres »), l'échauffement ne compte pas dans le point de la semaine.
- **Récapitulatif** remplace le bilan rapide pour une séance suivie : durée, séries, volume, charges jamais atteintes, carte du corps, ressenti sur 5 en un toucher.
- Les records ne sont **pas** un moment fort animé : une confirmation brève en séance et une phrase du coach.
- Historique, onglet Corps, deux vues : « Entraînement » (muscles travaillés avec le repère de 10 séries, à renforcer, progression de charge sur 8 semaines) et « Mesures et photos » (facultatif, aussi proposé avant la première séance : « Ton point de départ »). L'analyse porte sur les semaines complètes ; tant qu'aucune n'a d'issue connue, elle lit la semaine en cours (`periodWeeks`). L'état vide ne dépend que des séances, pas du drapeau du premier jour.
- Premier jour (`firstDay`) : s'achève à minuit du jour d'inscription ou dès la première séance tenue (`stillFirstDay`, appliqué à chaque avancée de l'horloge et synchronisé).
- **Illustrations** : les pictogrammes de la maquette ont laissé la place à de vraies démonstrations 3D (section 8).

**Coach**
- Le texte libre part vers l'IA (GLM via NanoGPT) quand elle est disponible ; les statuts de séance, la douleur et la maladie restent reconnus par mots-clés et traités sans elle. Sans IA : mots-clés et répliques de secours de `coach/`.
- Le coach peut faire tout ce que font les boutons : voir la section 8.
- Le fil principal s'appelle « Suivi » ; une question à part ouvre sa propre conversation.
- La voix du coach tient en quatre phrases, sauf pour une explication demandée : jusqu'à quatorze lignes, en liste.
- Une proposition acceptée (ex. « lundi devient mardi ») modifie réellement le programme.

**Paramètres**
- Réglages enregistrés automatiquement avec confirmation brève ; ils persistent entre les scénarios de démo.
- L'exigence pilote vraiment le seuil de la confrontation (3e report, 2e, ou chaque report).
- La frise des relances pilote les notifications : une relance coupée ou tombée dans la plage silencieuse ne part pas.
- Changer l'objectif hebdomadaire passe par une nouvelle signature (appui long 2 s) et s'applique le lundi suivant.
- Suppression du compte en 2 touchers depuis l'onglet, confirmation en tapant SUPPRIMER.

**Entrée**
- Connexion par code à 6 chiffres (pas de lien magique). États : e-mail invalide, envoi, code faux, code expiré, renvoi après 30 s.
- Onboarding en 7 étapes ; l'étape « objectif » passe seule à la suivante après le choix.
- Signature : phrase générée, complément « Pas de négociation le soir même. » ou phrase libre, appui long 2 s.
- L'étape « salle » demande aussi le niveau (débutant, intermédiaire, confirmé), qui règle les charges de départ.
- Un nouvel inscrit reçoit le programme conseillé pour son objectif, son nombre de séances et son niveau, réparti sur ses jours (en démo : les trois séances types de la maquette).
- Sur ordinateur : ni guide d'installation ni demande de notifications.

**Ordinateur (≥ 1024 px)**
- Barre latérale 240 px, contenu max 1200 px, accueil en deux colonnes, Séances en vue mois par défaut avec la fiche en panneau à droite, Coach avec panneau de contexte à droite, feuilles en modales centrées, écrans plein écran en cartes centrées, relances en bandeau.

## 5. Modèle de données (à affiner)

```ts
type SessionStatus = 'prevue' | 'confirmee' | 'en_cours' | 'a_valider' | 'terminee'
  | 'reportee' | 'abandonnee' | 'manquee' | 'excusee';

interface Session {
  id: string; date: string; time: string;            // 'HH:mm'
  status: SessionStatus;
  proof?: 'direct' | 'apres';                         // validée en direct / déclarée après coup
  arrivedAt?: string; startedAt?: string; endedAt?: string; durationMin?: number; feel?: 1 | 2 | 3 | 4 | 5;
  reportedTo?: { date: string; time: string }; reportedFrom?: string; reportCount?: number;
  reason?: ExcuseReason; motive?: ConstraintMotive; lateExcuse?: ExcuseReason;
  extra?: boolean;                                    // séance exceptionnelle
  plan?: SessionPlan; log?: SetLog[][];               // contenu proposé et saisi
  pendingSync?: boolean;
}
interface ProgramDay { weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6; time: string; templateId?: string }
interface Template { id: string; name: string; items: PlanItem[] }
interface PlanItem { exerciseId: string; sets?: number; reps?: number; weightKg?: number; seconds?: number;
  minutes?: number; intensity?: 'Léger' | 'Modéré' | 'Soutenu'; previousWeightKg?: number; why?: string }
interface Exercise { id: string; name: string; muscle: Muscle; secondary: Muscle[]; equipment: Equipment;
  kind: 'force' | 'temps' | 'cardio'; level: 1 | 2 | 3; tip: string; own?: boolean; media?: ExerciseMedia }
interface SetLog { reps?: number; weightKg?: number; seconds?: number; minutes?: number; done: boolean }
interface Memory { id: string; category: 'Habitudes' | 'Excuses' | 'Ce qui marche' | 'Contraintes';
  text: string; origin: string; date: string }
interface Commitment { text: string; signedAt: string }
```

Les données fictives (Léo, S38 à S46, casier des excuses, mémoire, fil du coach, charges) sont dans `Main.dc.html` et doivent être recopiées telles quelles dans `data/mock.ts` : tous les chiffres affichés en découlent (83 %, + 33 points, série 4, record 6, etc.).

## 6. Ordre de construction conseillé

Cet ordre a servi au premier passage ; tout est construit. La suite se décrit en section 8.

1. **Fondations** : projet, tokens, polices, composants de base, `brand.ts`, `data/mock.ts`, domaine (statuts, transitions, assiduité, série, reports) avec tests.
2. **Accueil et interpellation** : toutes les situations du haut de l'accueil, semaine en cases, confirmations avec Annuler, feuilles de report, d'abandon et de vraie contrainte, confrontation.
3. **Coach** : fil, réponses rapides et suggestions, cartes d'action et de contexte, répliques de secours, états d'indisponibilité.
4. **Séances** : calendrier semaine et mois, fiche, programme, déplacement, séances types, bibliothèque.
5. **Mode séance et récapitulatif.**
6. **Historique** : indicateurs, graphiques, casier, muscles, progression, bilan hebdomadaire.
7. **Paramètres.**
8. **Entrée et PWA** : installation, connexion, onboarding, signature, permission, manifest, service worker, push.
9. **Ordinateur et finitions** : layout ≥ 1024 px, états transverses, accessibilité, panneau de démo.

À chaque étape, vérifier : chaque bouton a un effet, les chiffres correspondent aux données fictives, les neuf statuts sont identiques partout, chaque page a ses versions remplie, vide, chargement et erreur, aucun texte tronqué à 390 px, tous les textes en français avec la voix du coach, sans emoji.

## 7. Hors périmètre PWA

Apple Santé (HealthKit) : non réalisable en PWA pure (requiert une app iOS native).

## 8. Depuis la mise en ligne (vrai compte)

Comptes, données, relances push et IA sont réels (Supabase, Vercel, NanoGPT) : voir `docs/DEPLOIEMENT.md`. Ce qui a changé par rapport aux sections précédentes :

- **Fiabilité & relances complètes** : l'app s'ouvre sur une copie locale du compte (`api/localCache.ts`, `store/cache.ts`), même sans réseau. Au retour au premier plan, elle recharge le compte et fusionne (`mergeRemote`, `store/sync.ts`). Les relances incluent les rappels de séance adaptés au ton (`notifications.tone`), la veille de séance en fréquence `Soutenue` (20 h), le bilan du dimanche soir à 19 h (`sundayRecap` -> `/bilan-hebdo`), la veille de reprise de pause (19 h) et la levée automatique de pause le jour J (`server/tick.ts`, `store/app.ts`).
- **Synchro et compte sans perte** (`store/sync.ts`, `store/account.ts`, `store/cache.ts`) : le profil part partie par partie (`profilePatch`, `api/convert.ts`), un réglage changé sur un autre appareil n'est donc pas écrasé, et la fusion se fait partie par partie. Sans session, l'envoi échoue et reste en file. Session expirée : la copie locale et la file restent sur l'appareil (`parkCache`) et reprennent à la reconnexion du même compte, avec retour à l'écran en cours ; un autre compte efface l'ancienne copie. La déconnexion envoie d'abord ce qui attend (refusée hors ligne) et désabonne l'appareil du push ; la suppression passe par le serveur avant d'effacer quoi que ce soit. Le fuseau est envoyé à chaque ouverture. Les séances créées par le programme ont des identifiants stables `s-<date>` (pas de doublon entre appareils). Si un envoi échoue, un changement fait entre-temps l'emporte (supprimer puis « Annuler » pendant une coupure ne supprime plus la séance du compte). Séances et fil se lisent par pages de 1 000 (`readAll`, `api/remote.ts`). La bibliothèque d'exercices vient toujours de l'app, jamais de la copie locale.
- **Relances de veille** (`eveReminder`, `domain/reminders.ts`) : une seule fonction pour le serveur, l'app et l'écran verrouillé. Elle part à 20 h en fréquence `Soutenue`, et, quelle que soit la fréquence, pour une séance du matin dont le rappel tomberait dans la plage silencieuse (`silenced`, « Je ne t'écris pas la nuit ») ; une séance excusée, reportée ou déplacée ne déclenche jamais de relance tirée du programme. Une séance en plus, reportée ou déplacée depuis une autre semaine n'empêche plus la semaine du programme de naître (`isBorn`, `materializeWeek`, `domain/program.ts`) ; une semaine déjà entamée ne reçoit que des séances à venir. Le serveur charge aussi les séances par identifiant (`weekIds`, `server/tick.ts`) pour ne pas recréer une séance déplacée.
- **Ce qui était préparé reste** : enregistrer le programme garde le contenu personnalisé et les séances déplacées (`applyProgram`), un report emporte le contenu (`applyReport`), et les jours de report proposés tiennent compte de la semaine suivante (`reportChoices`, `store/planning.ts`). Deux séances le même jour : l'accueil montre la première encore ouverte (`currentSession`, `domain/today.ts`). Une séance ne s'ajoute plus à une heure passée.
- **Pause** (`store/settings.ts`) : tout ce qui était à venir s'arrête, séances confirmées et en plus comprises, et reste de côté dans `pause.suspended` ; « Reprendre maintenant » le rend tel quel, séance du soir comprise. Une pause refaite pendant une pause remplace la période en cours et garde ce qui était de côté.
- **Mises à jour et hors ligne** (`public/sw.js`, plugin `sw` de `vite.config.ts`, `app/swUpdate.ts`) : un cache par build avec tous les fichiers de l'app mis en cache à l'installation (ouverture hors ligne dès la première visite) ; navigation réseau d'abord avec repli sur la copie après 3 s. La nouvelle version attend : le bandeau « Nouvelle version » la propose, « Recharger » l'active puis recharge. La géolocalisation est autorisée par `vercel.json` (`Permissions-Policy`).
- **Planning modifiable à la main** (`store/planning.ts`, `features/seances/SeancesSheets.tsx`, `features/workout/ContentSheets.tsx`) : une séance se renomme depuis son contenu (`renameSession`) ; renommer une séance type renomme les séances à venir qui portaient son nom. « Nouvelle date » et « Toutes les suivantes » acceptent le même jour avec une autre heure (règle des 24 h inchangée). Un exercice se monte ou se descend (`moveItem`, `domain/content.ts`), ses valeurs se tapent au clavier (`Stepper` avec `onType`), et « dernière fois » s'affiche pendant la préparation. Le choix d'exercice a une recherche et « Créer un exercice ». Une séance sans contenu se compose exercice par exercice (« Séance libre »). Séances types : « Dupliquer », « Enregistrer comme séance type » depuis une séance, choix de la séance type de chaque jour dans la feuille Programme (`followTemplate` : les séances à venir sans contenu choisi suivent) ; une séance type créée puis laissée vide disparaît. Séances en plus : « Je l'ai faite » sur un jour passé sans séance (7 jours, `doneDays`, `logDoneExtra` : tenue, déclarée après coup, elle compte), « Séance libre, maintenant » (`startFreeSession` : confirmée puis commencée, à composer), et une séance en plus pas commencée se retire, annulable (`removeExtra`) ; une séance du programme, non. Exercice perso : type choisi à la création (répétitions, secondes, minutes), nom unique, modifiable, supprimé aussi des séances pas encore jouées.
- **Finitions** : oublier une observation passe par une carte annulable (`Undo.memories`) ; l'engagement re-signé ne change que le nombre et garde la phrase de l'utilisateur (`resignedText`, `coach/settings.ts`) ; l'export ajoute vérification, pause en cours, fuseau et repos par exercice, et libère son fichier ; la photo n'est dite « enregistrée » que si elle l'est. Accessibilité : barre de repos en `progressbar`, raison donnée sur « Remplacer » et « Retirer une série » grisés, cases du bilan hebdo non cliquables (plus de faux boutons).
- **Charges réelles, disques & 1RM** (`domain/progression.ts`) : double progression (hors séries d'échauffement `warmup`), toujours d'au moins un cran en plus ou en moins (`harderLoad`, `easierLoad`) ; exercices assistés (`assisted`, tractions assistées) où la charge est une aide : moins il y en a, mieux c'est, pour la progression, les records et le niveau de départ, hors volume et 1RM, calculateur de disques par côté sur barre 20 kg (`platesLabel`) et 1RM estimé (Epley) dans Historique > Corps et sur la fiche de l'exercice. Les charges s'affichent au quart de kilo (`kg` : « 61,25 kg »).
- **Objectif du jour** (`domain/goals.ts`, `withGoal`) : d'abord des répétitions, puis de la charge. La fourchette vient de la dose prévue (`repsRange` : 5 reste de la force, 8 devient 8 à 10, 12 devient 12 à 15) ; en haut partout, la charge prend un cran et les répétitions repartent du bas. Séries incomplètes : on retente ; deux fois de suite sans mieux : environ 5 % de moins. Force (5 ou moins) : un cran après deux séances tenues. Poids du corps : + 1 répétition (30 au plus). Secondes : + 5 s (120 au plus). Séance tenue et notée 4 ou 5 sur 5 (5 = très facile, écrit sous les boutons) : la charge monte sans attendre. L'objectif vit dans `PlanItem.goal` (facultatif ; `base` garde la dose de la séance type) ; changer la dose à la main le retire (`redose`). En démo, les séances tenues de S38 à S45 ont une saisie (`played`, `data/mock.ts`) : records, courbes et « dernière fois » en viennent.
- **Pas de charge** (`loadStep`, `stepChoices`) : une seule fonction pour les boutons, la progression et le coach. Le réglage par exercice est rangé dans `coach.steps` (synchronisé avec le profil, sans migration) et appliqué par `libraryOf` (`store/derived.ts`) : tout calcul de charge passe par cette bibliothèque-là, pas par `exercises`.
- **Stagnation** (`stallOf`, `STALL_AFTER` = 3) : trois séances sans faire mieux depuis le dernier allègement, sauf si la charge s'apprête à monter. L'allègement est proposé (accueil, contenu, carte du coach) quand deux exercices au moins stagnent, jamais imposé, annulable (`lightenSession`). Une séance `light` ne compte ni comme un recul, ni comme la base de la suite.
- **Échauffement et chrono** : l'échauffement se calcule en un toucher (`toggleWarmups` : 50, 70 et 85 % de la charge, arrondis en dessous, jamais sous la barre), se numérote à part, à l'écran comme pour le coach (`setName`, `workingIndex`), se retire, et ne compte ni dans les séries ni dans le volume ; repos d'une minute au plus. Les exercices en secondes ont un chrono : 5 s pour se placer, son à la fin, série cochée seule ; « Arrêter » note le temps tenu.
- **Progression sur la fiche** (`features/seances/ExerciseProgress.tsx`, `exerciseStats`) : courbe de charge (`trend`), records de charge, de répétitions et de 1RM estimé, prochaine fois, toutes les séances, pas de charge ; ouverte aussi depuis Historique > Corps. Le récapitulatif compte les objectifs atteints et annonce la prochaine fois (`nextGoals`).
- **Le coach et les objectifs** : le contexte porte l'objectif, sa raison (des chiffres seulement) et « stagne depuis N séances » (`progressText`, `store/coachContext.ts`) ; le prompt lui demande de s'appuyer dessus, sans proposer plus dur de lui-même.
- **Mode séance** (`domain/workout.ts`) : édition série par série (y compris sur une série déjà faite), séries d'échauffement (`warmup`), supersets A1/A2 sans repos entre les deux (`superset`), série en plus ou en moins, remplacement/ajout/retrait d'exercice, repos réglable par exercice, note, écran allumé, et coach en direct.
- **Recherche d'exercices** (`searchExercises`, `domain/content.ts`) : une seule fonction pour la bibliothèque, l'ajout et le remplacement ; sans accents, par début de mot, sur le nom, le surnom (`NICKNAMES` : « bench », « souleve »), le muscle et le matériel.
- **Textes justes** : « ce matin », « aujourd'hui » ou « ce soir » selon l'heure (`momentOf`, `domain/format.ts`) ; singuliers par `plural` ; heures limites et relances calées sur la durée de séance (`offsetOf`, `domain/reminders.ts`) ; jamais « 0 kg » (`loadText` : « poids du corps », « sans aide »). La prochaine séance annoncée tient compte des semaines pas encore créées et des pauses (`upcoming`, `store/derived.ts` ; `next` reste la séance réelle à ouvrir). Sans lundi au programme, le coach ne parle plus du lundi.
- **Bilan du dimanche** (`recapWeek`, `recapStreak`, `domain/history.ts`) : la carte de l'historique et l'écran racontent la même semaine ; rien avant l'inscription ; une semaine encore jouable n'est pas barrée, une semaine manquée annonce la fin de la série.
- **Mêmes règles partout** : charges au même pas et dans les mêmes bornes (`bumpLoad`, `typedLoad`, `MAX_LOAD` = 400 kg, `domain/content.ts`), à la main comme par le coach ; un exercice ne s'ajoute qu'une fois à une séance ; une troisième excusée en 30 jours est signalée (`flagged`) et la pause proposée, depuis les boutons aussi ; la limite de correction affichée est celle appliquée (24 h après `missedAt`) ; la couleur d'un pourcentage vient de `rateTone`, le badge de l'accueil précise « 4 sem. ». La pastille « non lu » compare le fil au dernier message lu sur l'appareil (`hasNews`, `domain/conversations.ts`).
- **Bibliothèque** (`data/library.ts`, fiches dans `data/library/`) : 735 exercices, chacun avec son mouvement 3D à lui (`motion`, l'identifiant dans `motions.json`), sa charge de référence (`refKg` ; le lest seul pour les mouvements lestés) et sa consigne. Les 307 d'origine (`classics.ts`) gardent leur identifiant : rien ne change dans les comptes. Quinze groupes, dont trapèzes, lombaires, avant-bras et adducteurs ; ces quatre-là (`SMALL_MUSCLES`) ne sont jamais reprochés dans « Rien pour… ». Matériel : kettlebell (pas de 4 kg, départ sur un poids qui existe), élastique et sangles (aucune charge à régler, `takesLoad`). Pas de 1RM pour le poids du corps lesté (`has1RM`). On entre par le muscle (`MuscleGrid.tsx`), les étirements ont leur tuile et ne se mêlent pas au renforcement ; le filtre de matériel ne propose que ce qui existe pour ce muscle. Provenance et comparaison avec MoveKit : `docs/EXERCICES.md`. Ajouter un exercice : `scripts/3d/README.md`.
- **Démonstrations 3D** (`components/exercise/`) : `Demo` sur la fiche, `DemoMini` en séance et dans l'ajustement, `ExerciseMedia` pour les vignettes. `Stage` tient la scène et charge le moteur (`3d/player.ts`, three.js) à la demande ; il dort hors de l'écran, sous une feuille et en arrière-plan, et dessine à 30 images par seconde. Trois vues : **Muscles** (deux couleurs selon la part de l'effort, un par un au toucher), **Articulations** (corps transparent, angle au moment même, amplitude totale ; la phrase vient de `domain/joints.ts`, qui relie chaque muscle aux articulations qu'il commande), **Erreurs** (le mauvais geste puis le bon, vus du même endroit). Corps allongé et muscle tourné vers le haut (développé couché, abdos) : la caméra monte d'elle-même (`facesUp`). La scène ne rétrécit jamais (`flex-none`) : dans une feuille qui défile, elle tombait à 0 px. Un doigt de côté fait tourner, de haut en bas fait défiler la page. « Réduire les animations » : rien ne part seul, la caméra change d'un coup. Le fichier du corps est partagé par tous les exercices : `Skin` en fait une copie avant d'y écrire, sinon les mains se déforment un peu plus à chaque exercice ouvert (`skin.test.ts`). Corps homme ou femme au choix dans Profil (`useSex`, gardé sur l'appareil).
- **Une séance en images** : la semaine, les séances types et la fiche d'une séance montrent les exercices (`PlanStrip`) ; toucher la carte ouvre le contenu. Petit iPhone (moins de 700 px de haut) : variante Tailwind `petit:`, pour que l'action du jour reste visible sans défiler ; en séance, la page descend seule à la série en cours dès la première série faite.
- **Démonstrations hors ligne** (`app/warmMedia.ts`, `public/sw.js`) : quatre secondes après l'ouverture, l'app charge d'avance le corps et les mouvements des séances des sept prochains jours et des séances types, sauf en économie de données. Les autres sont gardés dès la première ouverture. Le cache `ne-3d-<version>` survit aux mises à jour tant que `public/3d` ne change pas. Sans réseau et jamais ouvert : la carte des muscles remplace la scène, et la démonstration se charge seule au retour du réseau. Le canvas reste monté même vide : le moteur le garde d'un exercice à l'autre.
- **Matériel pris** (`alternatives`, `domain/similar.ts`) : jusqu'à six remplaçants sur la fiche, même muscle et même famille d'abord, deux au plus par matériel tant qu'il y a le choix. Un étirement ne remplace jamais une série de travail.
- **Carte du corps** (`BodyMap.tsx`) : le vrai écorché, une image et un masque par groupe (`public/3d/body`, `BODY_LAYERS`). Elle sert à l'accueil (muscles du soir), au récapitulatif, à l'historique et aux exercices perso.
- **Écran de séance** (`Workout.tsx`) : la démonstration en haut, sur un tiers de l'écran, montrée en entier à chaque nouvel exercice, l'objectif, les séries en face de celles de la dernière fois, puis, sous le pouce, le repos, la charge, les répétitions et le gros bouton. Les réglages rares (repos, échauffement, superset, note, pas de charge…) sont des tuiles sous les séries.
- **Longues listes** (`components/MoreList.tsx`, `useChunks`) : 24 exercices dessinés d'abord, la suite en défilant ou au toucher. Sur téléphone, les longs filtres tiennent sur une ligne qui défile (`line` de `Chips`).
- **Écrans à la demande** (`app/pages.tsx`, `lazyPage`) : l'accueil s'ouvre avec le strict nécessaire, le reste se charge 1,2 s après (`preloadPages`), et le service worker garde tout pour le hors-ligne. En échec : « Réessayer », puis rechargement si une version plus récente est en ligne. Tout nouvel écran passe par là ; `test/render.tsx` les charge d'avance.
- **Le coach agit sur tout** (`domain/coachActions.ts`, `server/coach.ts`, `store/coach.ts`) : tout texte libre passe par l'IA quand elle est active, sauf la santé. `healthSignal` (`coach/health.ts`) reconnaît maladie, douleur ou blessure, détresse (numéro d'écoute 3114, pause proposée) et le doute (« mon genou me lance », une crampe, une chute, un médicament) : dans ce cas le message reste dans l'app et le coach demande « Douleur, ou juste difficile ? » ; il ne part que sur « Non, juste difficile ». Ces messages sont traités même hors ligne. Le même filtre retire ces textes de l'historique, des mémoires, des notes, de l'engagement, de l'objectif, des noms de séance et des exercices personnels envoyés à l'IA (`mentionsHealth`), et le motif d'excuse n'y figure jamais. La bibliothèque est trop grande pour partir entière : `shortList` (`domain/content.ts`) en choisit 400, d'abord tes exercices et ceux dont tu parles, puis ce que vise la question (matériel, famille), puis les classiques. Le prompt dit que l'app en a davantage. Un exercice cité part avec ses articulations et ses erreurs fréquentes (`motionText`, `store/coachContext.ts`). Toute nouvelle tournure s'ajoute avec sa phrase de test dans `coach/intents.test.ts`, dans les deux sens. Signes d'urgence (poitrine, souffle, malaise) : signal `urgent`, le 15 ou le 112. « Je fais poitrine ce soir » et « avc » pour « avec » n'en sont pas : tester les deux sens. Création/modification/suppression de séances types, affectation à un jour du programme (`assign_template` ou proposition unifiée avec `create_template`), modification d'horaire (`set_program_time`), ajout direct de séance exceptionnelle (`add_session`), oubli d'une observation (`forget_memory`), réglages étendus et actions complètes en mode séance (`w_set_one`, `w_warmup`, `w_superset`, `w_add_exercise`, `w_remove_exercise`). Interdits maintenus : excuser une séance, modifier l'objectif hebdomadaire signé, toucher à une séance close, supprimer le compte, donner un avis médical.
- **Tout ce que fait l'app, en une phrase** (décembre 2026) : semaine complète en une proposition (`set_program`, avec ses séances types), pause datée, saisie dictée (`log_session`), séance faite hors planning, ressenti, superset, ordre, nom, relances, pas de charge par exercice ou par matériel (`stepKey`), repos, retouche d'une séance type exercice par exercice (`update_template` avec `add`, `remove`, `with`), séance libre composée sur place (`free`), objectif à signer (un bouton vers la signature, jamais une écriture). En séance : `w_done` coche la série par l'écran (`useWorkoutUi.check`), « on arrête là » passe par son bouton Terminer (`finish`).
- **Dates du coach** (`domain/coachCalendar.ts`) : l'IA reçoit un calendrier de trois semaines et nomme le jour (`day`) ; le jour nommé l'emporte sur une date mal comptée (`dateFor`). Le contexte couvre deux semaines, celle qui n'est pas encore créée comprise : `bringToLife` crée la séance visée. Deux séances s'échangent dans le même message. Moins de 24 h avant, un déplacement devient le parcours de report, avec la raison et le jour déjà dits (`wish`).
- **Ce que lit l'IA** (`store/coachContext.ts`, un seul fichier) : semaine en cours, huit semaines, mois, volume par muscle, excuses, contenu réel des quatre dernières séances (`doneText`), historique complet des exercices cités, et ce qui attend une réponse à l'écran (`pendingContext`, `store/coach.ts`). Règle du prompt : rien d'affirmé qui n'y soit pas. La charge de référence d'un exercice (`refKg`) n'y figure pas : elle passerait pour une charge soulevée.
- **Mémoire du coach** (`domain/memory.ts`) : vingt observations au plus partent à l'IA, celles qu'il a dites lui-même d'abord, puis les plus récentes, chacune avec sa source et sa date. Un engagement d'une semaine finie et une séance manquée (déjà comptée avec les excuses) n'y vont pas ; « j'y étais » efface l'observation « manquée ». Dans l'historique, un message d'un autre jour porte sa date entre crochets : sans elle, « j'irai demain » se lirait comme s'il venait d'être dit.
- **Compris sans IA, hors ligne compris** (`understood`, `store/coach.ts`) : une mesure du corps (`coach/measures.ts`, notée ici, retirée de l'historique envoyé ; seul le reste de la phrase part), « oui » ou « non » à la dernière question posée (la proposition affichée, ou « Tu y vas ? »), une série dictée en séance (`setSaid` : « série faite », « 8 à 62,5 » ; une phrase ambiguë comme « c'est bon » part à l'IA), une réponse affichée, « tu sais faire quoi ? ».
- **Garde-fous sur les réponses** : format JSON imposé ; une liste n'est jamais coupée même sans `long` ; une proposition ne s'annonce pas comme faite ; une explication annoncée mais absente est remplacée par celle de l'app ; les fiches des exercices conseillés sont posées d'office ; un silence de plus de 14 h est refusé ; une réponse en train de s'écrire se pose d'un coup s'il répond (`settleSpeech`) et reste dans sa conversation. Sans réponse de l'IA, une question passe en « Non envoyé », avec « Réessayer ». Limite du jour atteinte (`CoachLimit`) : l'app le dit, ce qu'elle comprend seule passe encore, et minuit la lève (`applyTime`). Un fournisseur débordé n'est pas une limite du jour.
- **Écrans ouverts par le coach** (élément du fil `link`, `features/coach/links.ts`, `LinkCard.tsx`) : un bouton sous sa réponse ; pour un exercice, sa vignette et ses muscles.
- **Pauses prévues** (`domain/pauses.ts`, `setPause`, `cancelPause`) : `PausePeriod.planned` attend son jour ; l'app (`applyTime`) ou le serveur (`pauseNow`, `server/tick.ts`) la lance. Les séances de ses dates sont gardées de côté et reviennent si elle est annulée. Réglable aussi dans Paramètres, Mode pause.
- **Pense-bête et veille** (`Session.memo`, `Session.eve`) : « rappelle-moi ma ceinture vendredi » s'affiche sur l'accueil, dans la fiche et dans le rappel du jour ; « préviens-moi la veille » ajoute un rappel à 20 h pour cette séance. Rangés dans la séance : aucune migration.
- **Texte à l'écran** (`typo`, `domain/format.ts`) : « ? », « : », « kg » restent collés à leur mot. Les textes gardent des espaces simples.
- **Volume par muscle** (`domain/physique.ts`) : `weekSets` compte les séries des séances tenues (une demie pour un muscle qui aide), face au repère `WEEK_SETS` = 10 par semaine. « À renforcer » (`typicalSets`, `behindMuscles`) : les trois muscles les plus loin du repère, en moyenne sur les semaines entraînées parmi les 4 dernières complètes ; une semaine sans séance n'y compte pas, les petits groupes et le cardio n'y figurent jamais. Un toucher ouvre la bibliothèque filtrée sur le muscle (`useSeancesUi.muscle`).
- **Mesures du corps** (`Measure`, `store/physique.ts`, `features/historique/Physique*.tsx`) : poids et sept tours, une ligne par jour (`m-AAAA-MM-JJ`, `withMeasure`). Un constat, jamais un avis : ni couleur, ni objectif, ni relance. Synchronisées comme le reste, table `public.measurements` (**migration `20261223000001_measurements.sql`, à passer avant le site**). Sans la table, le compte s'ouvre quand même, mais les mesures restent en attente d'envoi et bloquent la déconnexion. Elles sont dans l'export et ne vont ni à l'IA, ni aux fonctions serveur.
- **Photos du physique** (`api/physiquePhotos.ts`) : IndexedDB de l'appareil, base à part de `localVerification.ts` : ni expiration, ni effacement à la déconnexion. Chaque photo porte son compte, un autre compte ne la voit pas. Effacées une par une, toutes d'un coup dans Confidentialité, ou avec le compte. Hors de `AppState` exprès : elles ne partent ni au serveur, ni dans l'export, ni dans la copie locale. « Enregistrer ailleurs » passe par la feuille de partage de l'iPhone.
- **Vérification optionnelle (GPS & Photo)** (`domain/verification.ts`, `api/localVerification.ts`) : désactivée par défaut, activable séparément dans Paramètres > Vérification, jamais bloquante. Position de référence de la salle en `localStorage` uniquement (rayon 150 m, seul le statut est conservé) et vignettes photo compressées uniquement en IndexedDB locale (purge 30 jours, jamais envoyées au serveur).
- **Sécurité, quota & rétention** : `coach` vérifie `auth.getUser`, borne la taille (`sanitizeCoachRequest`, 96 Ko max, 400 exercices max, 1 000 car./ligne) et applique le quota journalier (`public.ai_usage`, `public.consume_ai_quota`, lecture seule par l'utilisateur via `public.get_my_ai_usage` pour Paramètres > Fournisseur d'IA). Endpoints Web Push validés anti-SSRF (`isValidPushEndpoint` + contrainte SQL). Purge quotidienne `pg_cron` (`no-excuses-cleanup`). Le quota (`COACH_DAILY_LIMIT`, `server/coach.ts`) est le même pour la fonction serveur et le compteur de l'app ; il se remet à zéro à minuit dans le fuseau du profil (`user_today`, migration `20261120000001`).

**Vérifier le coach en vrai** : les tests ne parlent pas à l'IA. `npm run dev`, puis `/?demo=1&ia=1` : la démo parle au vrai modèle, par le serveur de développement (`coach-dev`, `vite.config.ts`), avec la clé de `supabase/functions/.env` (ignoré par git). C'est le même code que la fonction en ligne (`askModel`, `server/coach.ts` : une seconde demande si la première échoue ou traîne plus de 9 s, 25 s au plus). Rien de cet accès n'est dans le site construit. À rejouer après tout changement de prompt : « j'ai que 35 minutes ce soir », « passe-moi à 4 jours » puis « oui », « décale mercredi à jeudi 18 h », « pause du 20 au 30 », « comment faire un rowing barre ? », « j'y étais hier », et une séance entière dictée. « J'ai fait quoi à ma dernière séance ? » doit lister les exercices. GLM 5.3 et 5.4 se valent en vitesse (2 à 8 s) ; 5.3 suit mieux les dates et les propositions.

**Vérifier sur le moteur de Safari** : Chrome ne montre pas les défauts propres à l'iPhone. Playwright installé hors du dépôt (`npx playwright install webkit`), avec un écran de 393 × 852 et de 375 × 667, et `env(safe-area-inset-*)` remplacé par 59 et 34 px. Ce n'est pas un iPhone : ni notifications, ni installation, ni vibreur, ni vitesse réelle.

Ajouter une action au coach : son type et sa validation dans `domain/coachActions.ts` (avec un test), sa description dans le prompt (`server/coach.ts`), son effet dans `applyReply` (`store/coach.ts`), puis `npm run build:functions` et le déploiement de `coach`.
