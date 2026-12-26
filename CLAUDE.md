# No Excuses — règles du projet

À lire avant toute modification. Détails : `docs/HANDOFF.md`, source de vérité produit : `docs/BRIEF.md`, maquette de référence : `docs/prototype/`. Quand ils se contredisent, `docs/HANDOFF.md` (§4 et §8) prime sur le brief et la maquette.

## Produit
- PWA iPhone (390 × 844, standalone) qui fait tenir ses engagements de salle de sport, avec un coach au centre. Version ordinateur à partir de 1024 px.
- Un seul chiffre compte sur l'accueil : l'assiduité. Une séance sans saisie compte comme tenue.
- L'app marche sans l'IA et sans réseau : séances, planning, relances et réponses rapides fonctionnent toujours ; hors ligne, elle s'ouvre sur sa copie locale.

## Texte
- Français partout, tutoiement. Semaine du lundi au dimanche. Heures « 19 h 30 », dates « lun. 9 nov. ».
- Voix du coach : phrases courtes, chiffres réels, quatre phrases au plus, finit par une question ou une échéance. Seule exception : une explication demandée (un exercice, une technique, un programme), en liste courte. Jamais d'emoji, jamais « Bravo champion », jamais de moquerie sur le corps ou la santé. Douleur, blessure, maladie : repos, jamais de pression.
- Reprendre les textes exacts de la maquette quand ils existent.

## Code
- React + TypeScript strict + Tailwind + shadcn/ui + lucide-react.
- Couleurs uniquement via les tokens de rôle (`--fond`, `--accent`, `--tension`…), jamais de hex dans les composants. Le rouge (`--muscle`) ne montre que des muscles, l'app reste bleue.
- Le nom « No Excuses » vient de `src/config/brand.ts` uniquement.
- Toutes les données fictives dans `src/data/mock.ts` ; les composants passent par `src/api/`. La bibliothèque d'exercices (`src/data/library.ts`, fiches dans `src/data/library/`) et les programmes prêts (`src/data/programs.ts`) ne sont pas fictifs : ils valent pour tous les comptes.
- Chaque exercice a sa démonstration 3D : fichiers dans `public/3d/`, données dans `src/data/motions.json`, tous deux fabriqués par `scripts/3d/` (jamais à la main, sauf `v`). Ajouter un exercice : `scripts/3d/README.md`. Une démonstration n'est jamais dessinée « à peu près » : si le mouvement est faux, on le corrige ou on ne l'ajoute pas.
- Démo et vrai compte partagent le même code : `demoMode` (`src/api/mode.ts`) ne sert qu'à choisir les données et l'horloge. Rien de fictif ne doit apparaître dans un vrai compte.
- Logique métier pure dans `src/domain/`, testée (Vitest). Les composants ne calculent pas l'assiduité ni les transitions.
- Les neuf statuts passent tous par `StatusBadge` / `statusMeta` : même couleur, icône et libellé partout.
- Accessibilité : vrais `<button>`, cibles 44 px, contraste AA, `aria-label` sur les boutons-icônes, statuts et graphiques lisibles au lecteur d'écran, `prefers-reduced-motion` respecté.
- Aucune notification n'a de bouton (limite iOS) : toute réponse passe par l'écran d'interpellation.
- Le coach n'applique rien directement : chaque action de l'IA passe par `src/domain/coachActions.ts` (validation, bornes). Les statuts de séance passent par les mêmes parcours que les boutons. Douleur, blessure, maladie ne vont jamais à l'IA.
- Aucun secret dans le dépôt ni dans un commit (clé NanoGPT, clé secrète Supabase, clé VAPID privée, secret du cron) : fichiers ignorés par git et secrets Supabase uniquement.

## Méthode
- Travailler par étapes. À la fin de chaque étape : tests verts, `npm run build` sans erreur (vérifier son code de sortie, pas seulement sa sortie), puis montrer le résultat avant de continuer.
- Un push sur `main` déploie le site (Vercel) : ne pas pousser un build cassé. Les fonctions serveur se déploient à part (`npm run deploy:functions`) après un changement dans `src/server/`, `src/domain/` ou `supabase/functions/`.
- L'état actuel de l'app est décrit dans `docs/HANDOFF.md` §8 : le tenir à jour quand une fonctionnalité change.
- En cas de doute, trancher dans l'esprit du brief et le signaler en une ligne.
