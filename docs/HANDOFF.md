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
- **PWA** : `manifest.webmanifest` (standalone, fond `#0B0D0C`, icône monogramme), service worker pour le push et le cache hors ligne.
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
  data/library.ts      bibliothèque d'exercices, commune à tous les comptes (pas des données fictives)
  data/programs.ts     programmes prêts à l'emploi
  api/                 interfaces, adaptateur de démo, Supabase, copie locale, push
  coach/               répliques de secours, réglages (personnalité, ton, exigence, fréquence), adaptateur IA
  server/              logique des fonctions serveur (cron, push, prompt et réponses du coach)
  store/               état (Zustand) : app, account, sync, cache, coach, planning, workout
  features/            accueil, seances, coach, historique, parametres, interpellation, workout, entree
  components/          StatusBadge, WeekCases, ActionCard, ContextCard, Sheet, Toast, Banner, Stepper,
                       ExerciseMedia, BodyMap, HoldToSign…
  demo/                panneau de démo (visible en dev ou avec ?demo=1)
```

## 2. Système visuel

Thème sombre uniquement, couleurs nommées par rôle pour permettre un thème clair plus tard.

| Rôle | Valeur | Usage |
|---|---|---|
| `--fond` | `#0B0D0C` | écran |
| `--surface-1` | `#151917` | cartes, feuilles |
| `--surface-2` | `#1E2320` | éléments surélevés |
| `--bordure` | `#2A302C` | séparateurs 1 px |
| `--contour` | `#4A524C` | **ajouté** : contour des boutons secondaires et champs (la bordure seule ne tient pas 3:1) |
| `--texte` | `#F4F6F1` | texte |
| `--texte-2` | `#8E968F` | texte secondaire, statuts neutres |
| `--accent` | `#B6FF2E` | action principale, réussite ; texte posé dessus en `#0B0D0C` |
| `--tension` | `#FF6A2B` | relances, reports, à valider |
| `--echec` | `#FF4D4D` | manquée, abandonnée, destructif |

- **Titres et chiffres** : Big Shoulders (Google Fonts, famille « Big Shoulders », poids 900, majuscules, chiffres tabulaires). Réplique du coach 56 pt, réduite à 46, 40 puis 36 selon la longueur.
- **Texte** : Geist 16 pt, légendes 13 pt, jamais sous 12.
- **Rayons** : cartes 20, boutons 14, pastilles rondes. Cibles tactiles 44 pt minimum.
- **Mouvement** : 150 à 250 ms, respecte `prefers-reduced-motion`. Aucun retour haptique.
- **Monogramme** : un N suivi d'un point carré, noir sur vert pour l'icône, vert sur noir au lancement (SVG dans `Systeme.dc.html`).

## 3. Les neuf statuts

Couleur, icône Lucide et libellé toujours ensemble, identiques partout.

| Statut | Couleur | Lucide | Case de la semaine |
|---|---|---|---|
| Prévue | texte-2 | `Circle` | contour gris |
| Confirmée | accent | `CircleCheck` | contour vert |
| En cours | accent | `Timer` | contour vert pulsé |
| À valider | tension | `CircleHelp` | contour orange |
| Terminée | accent | `Check` | pleine verte (remplissage animé) |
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
- La couleur de « tension du jour » s'applique à la réplique du coach elle-même (vert → orange → vert).
- Sous l'heure, une ligne « Ce soir : Haut du corps · 6 exercices, proposée par le coach » ouvre le contenu de la séance.

**Contenu des séances** (ajouté au brief, qui le mettait hors périmètre)
- L'assiduité reste le seul chiffre de l'accueil. Une séance sans aucune saisie compte comme tenue.
- Le coach **propose** la séance du jour à partir de la séance type rattachée au jour, avec des ajustements de charge justifiés (« 62,5 kg au lieu de 60 kg : 4 × 8 tenues deux lundis de suite »). L'utilisateur accepte, ajuste ou choisit une autre séance type. Sans IA, la séance type s'affiche telle quelle.
- Bibliothèque d'une centaine d'exercices (muscle principal, secondaires, matériel, niveau, charge de référence, consigne), exercices perso. Sept programmes prêts à l'emploi.
- Saisie : séries, répétitions, charge ; cardio en durée et intensité ; gainage en secondes.
- **Mode séance** : un exercice à la fois, séries préremplies, un toucher par série, minuteur de repos (90 s par défaut, réglable par exercice), la dernière série d'un exercice enchaîne seule sur le suivant, la dernière de la séance ouvre le récapitulatif.
- **Récapitulatif** remplace le bilan rapide pour une séance suivie : durée, séries, volume, charges jamais atteintes, carte du corps, ressenti sur 5 en un toucher.
- Les records ne sont **pas** un moment fort animé : une confirmation brève en séance et une phrase du coach.
- Historique : carte des muscles travaillés (semaine en cours ou précédente) et progression de charge par exercice sur 8 semaines.
- **Illustrations** : les pictogrammes animés de la maquette sont des placeholders dessinés en SVG. Prévoir un composant `ExerciseMedia` qui prendra plus tard des photos, vidéos ou GIF sous licence, sans toucher aux écrans.

**Coach**
- Le texte libre part vers l'IA (GLM via NanoGPT) quand elle est disponible ; les statuts de séance, la douleur et la maladie restent reconnus par mots-clés et traités sans elle. Sans IA : mots-clés et répliques de secours de `coach/`.
- Le coach peut agir (contenu des séances, charges, programme, réglages) : voir la section 8.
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

## 7. Hors du premier passage

Preuve photo et GPS (V2) : derrière des interfaces, non branchés. Supersets, calcul des disques, Apple Santé : pas commencés.

## 8. Depuis la mise en ligne (vrai compte)

Comptes, données, relances push et IA sont réels (Supabase, Vercel, NanoGPT) : voir le README, « Mise en service ». Ce qui a changé par rapport aux sections précédentes :

- **Fiabilité** : l'app s'ouvre sur une copie locale du compte (`api/localCache.ts`, `store/cache.ts`), même sans réseau. Au retour au premier plan, elle recharge le compte et fusionne (`mergeRemote`, `store/sync.ts`) : le serveur fait foi, sauf pour ce qui attend d'être envoyé. Les relances, les cartes « Séance manquée » et les séances de la semaine portent les mêmes identifiants côté app et côté serveur (`domain/reminders.ts`, `materializeWeek`) ; le serveur crée lui-même les séances de la semaine.
- **Charges réelles** (`domain/progression.ts`) : progression des charges (double progression), records et « la dernière fois » viennent des séances saisies. Un niveau à l'onboarding règle les charges de départ ; « Recaler mes charges » existe dans le profil.
- **Le coach agit** (`domain/coachActions.ts`) : l'IA renvoie un JSON `{ text, actions }` ; chaque action est validée avant d'être appliquée. Un changement de séance s'applique avec une carte « avant → après » annulable ; un changement durable (séance type, programme, recalage des charges) se propose et s'accepte. Les statuts de séance ne se règlent jamais directement : l'action `intent` lance le même parcours que les boutons (raison d'un report, confrontation). Douleur, blessure et maladie ne passent jamais par l'IA.
- **Mode séance** (`domain/workout.ts`) : série en plus ou en moins, remplacement d'un exercice pas commencé, repos réglable par exercice, note, écran qui reste allumé, et le coach en direct (il connaît l'exercice et la série en cours).
- **Écrans** : accueil recentré (assiduité et série visibles sans défiler), Séances sur un seul niveau d'onglets avec des cartes détaillées, Historique en quatre onglets (assiduité, excuses, corps, séances).
- **Actions du coach, en entier** : régler, ajouter, retirer, remplacer un exercice ; alléger ; changer de séance type ; composer une séance ; déplacer une séance à plus de 24 h ; modifier ou créer une séance type ; recaler toutes les charges à partir d'une seule ; proposer un programme prêt ; changer un jour du programme ; créer un exercice ; changer un réglage ; retenir une observation ; lancer un parcours (j'y vais, report, abandon, terminée…) ; et, pendant la séance, régler les séries restantes, ajouter ou retirer une série, remplacer, noter, régler le repos, passer à la suite. Vingt actions au plus par message. Interdits : excuser une séance, toucher à une séance close, supprimer des données, donner un avis médical.

- **Bibliothèque** (`data/library.ts`) : une centaine d'exercices de salle, chacun avec son illustration animée (`components/exercise/figures.ts` : deux poses par exercice ; `like` et `back` réutilisent un mouvement déjà dessiné) et sa charge de référence (`refKg`, niveau intermédiaire). Ces charges de référence servent au niveau de départ, au recalage et à la charge d'un exercice ajouté ou remplacé. Ajouter un exercice : une ligne dans `library.ts`, une entrée dans `figures.ts` (un test vérifie que rien ne manque).
- **Programmes prêts** (`data/programs.ts`, `domain/programs.ts`) : corps entier, recomposition, haut et bas, pousser-tirer-jambes, perte de poids, machines, express. Le programme conseillé dépend de l'objectif, du nombre de séances et du niveau ; un nouvel inscrit le reçoit, et il se change dans Séances → Séances types → Programmes prêts, ou en le demandant au coach.
- **Conversations** (`domain/conversations.ts`) : le fil principal (« Suivi ») garde les relances et les réponses de séance ; une question à part ouvre sa propre conversation (`conv` sur chaque message, aucun changement de base de données). Le coach du mode séance a une conversation par séance.
- **Réponses mises en forme** (`components/CoachText.tsx`, `cleanLongReply`) : pour une explication, le coach renvoie `"long": true` et un texte avec des lignes « - », des étapes « 1. » et du `**gras**`. Tout le reste reste sur une ligne de quatre phrases.
- **Sécurité et rétention** : la fonction `coach` vérifie l'utilisateur connecté (`auth.getUser`), borne la taille de la requête (`sanitizeCoachRequest`, 64 Ko max, 1 000 caractères par ligne) et applique un quota journalier par compte (`public.ai_usage` et `public.consume_ai_quota`, réservés à `service_role`, défaut 50/jour via `COACH_DAILY_LIMIT`). Les adresses Web Push sont limitées aux services officiels en HTTPS (`isValidPushEndpoint` et contrainte SQL `push_subscriptions_endpoint_check`). Une tâche quotidienne `pg_cron` (`no-excuses-cleanup`) purge les conversations (`thread_items`) de plus de 12 mois, les `sent_reminders` de plus de 30 jours et les compteurs `ai_usage` de plus de 7 jours.

**Vérifier le coach en vrai** : les tests ne parlent pas à l'IA. Pour essayer un changement de prompt, envoyer la même requête que l'app (`chatMessages` de `server/coach.ts`, contexte de `actionContext()`) à NanoGPT et lire le résultat avec `parseCoachReply` puis `planActions` ; la clé reste dans un fichier hors du dépôt.

Ajouter une action au coach : son type et sa validation dans `domain/coachActions.ts` (avec un test), sa description dans le prompt (`server/coach.ts`), son effet dans `applyReply` (`store/coach.ts`), puis `npm run build:functions` et le déploiement de `coach`.
