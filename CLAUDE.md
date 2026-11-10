# No Excuses — règles du projet

À lire avant toute modification. Détails : `docs/HANDOFF.md`, source de vérité produit : `docs/BRIEF.md`, maquette de référence : `docs/prototype/`.

## Produit
- PWA iPhone (390 × 844, standalone) qui fait tenir ses engagements de salle de sport, avec un coach au centre. Version ordinateur à partir de 1024 px.
- Un seul chiffre compte sur l'accueil : l'assiduité. Une séance sans saisie compte comme tenue.
- L'app marche sans l'IA : séances, planning, relances et réponses rapides fonctionnent toujours.

## Texte
- Français partout, tutoiement. Semaine du lundi au dimanche. Heures « 19 h 30 », dates « lun. 9 nov. ».
- Voix du coach : phrases courtes, chiffres réels, quatre phrases au plus, finit par une question ou une échéance. Jamais d'emoji, jamais « Bravo champion », jamais de moquerie sur le corps ou la santé. Douleur, blessure, maladie : repos, jamais de pression.
- Reprendre les textes exacts de la maquette quand ils existent.

## Code
- React + TypeScript strict + Tailwind + shadcn/ui + lucide-react.
- Couleurs uniquement via les tokens de rôle (`--fond`, `--accent`, `--tension`…), jamais de hex dans les composants.
- Le nom « No Excuses » vient de `src/config/brand.ts` uniquement.
- Toutes les données fictives dans `src/data/mock.ts` ; les composants passent par `src/api/`.
- Logique métier pure dans `src/domain/`, testée (Vitest). Les composants ne calculent pas l'assiduité ni les transitions.
- Les neuf statuts passent tous par `StatusBadge` / `statusMeta` : même couleur, icône et libellé partout.
- Accessibilité : vrais `<button>`, cibles 44 px, contraste AA, `aria-label` sur les boutons-icônes, statuts et graphiques lisibles au lecteur d'écran, `prefers-reduced-motion` respecté.
- Aucune notification n'a de bouton (limite iOS) : toute réponse passe par l'écran d'interpellation.

## Méthode
- Travailler par étapes (ordre dans `docs/HANDOFF.md` §6). À la fin de chaque étape : tests verts, `npm run build` sans erreur, puis montrer le résultat avant de continuer.
- En cas de doute, trancher dans l'esprit du brief et le signaler en une ligne.
