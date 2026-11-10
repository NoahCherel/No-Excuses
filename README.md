# No Excuses

PWA iPhone qui fait tenir ses engagements de salle de sport, avec un coach au centre. Version ordinateur à partir de 1024 px.
Règles du projet : `CLAUDE.md`. Produit : `docs/BRIEF.md`. Décisions et architecture : `docs/HANDOFF.md`. Maquette : `docs/prototype/`.

## Lancer

```bash
npm install
npm run dev        # http://localhost:5173 (panneau de démo visible en développement)
npm test           # Vitest : domaine et parcours (Testing Library)
npm run build      # vérification TypeScript stricte + build de production
npm run preview    # build servi en local ; ajouter ?demo=1 pour le panneau de démo
```

`node scripts/icons.mjs` régénère les icônes de la PWA depuis le monogramme.

## Démo

La démo s'ouvre le lundi 9 novembre 2026 à 18 h 12, semaine 46, avec les données de `src/data/mock.ts`.
La pastille « Démo » en haut de l'écran ouvre le panneau : les six parcours du brief, l'heure simulée, les neuf statuts de la séance du jour, les situations, les conditions (IA indisponible, hors ligne, notifications refusées, session expirée, limite d'usage, mise à jour, chargement, erreur) et les écrans hors navigation.
Une minute réelle fait avancer l'heure simulée d'une minute. Code de connexion de démo : `123456` (`000000` a expiré).

## Organisation

```
src/
  app/          routes, cadre iPhone et ordinateur, couches communes (feuilles, modales, bandeau, moments forts)
  config/       brand.ts : le nom, et nulle part ailleurs
  styles/       tokens de rôle et polices
  domain/       logique métier pure et testée (statuts, transitions, assiduité, série, reports, excuses,
                relances, programme, contenu des séances, historique, moments forts)
  data/         mock.ts : toutes les données fictives
  api/          interfaces et adaptateur mock (données, connexion)
  coach/        répliques de secours, intentions, réglages, adaptateur IA (vide au premier passage)
  store/        état (Zustand) qui orchestre le domaine
  features/     accueil, interpellation, coach, séances, mode séance, historique, paramètres, entrée
  components/   StatusBadge, WeekCases, ExerciseMedia, BodyMap, HoldToSign, Stepper…
  demo/         panneau de démo
public/         sw.js (coquille hors ligne, push), icônes
```

## Hors du premier passage

Serveur de push réel, IA réelle, authentification réelle, preuve photo et GPS : derrière des interfaces dans `api/` et `coach/`, avec des adaptateurs mock.
