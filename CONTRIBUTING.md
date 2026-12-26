# Contribuer à No Excuses

Merci de ton intérêt. Correction de bug, nouvel exercice, programme, accessibilité ou doc : tout est bienvenu. Les issues et pull requests s'écrivent de préférence en français, comme l'app.

## Installer

```bash
npm install
npm run dev        # http://localhost:5173, en démo
npm test           # Vitest
npm run build      # TypeScript strict + build de production
```

Node.js 22.22+ ou 24.15+. Sans `.env.local`, tout tourne en démo : aucun service externe n'est nécessaire pour développer. Le panneau de démo (pastille en haut de l'écran) change l'heure simulée, les statuts et les situations, ce qui permet de voir chaque état d'un écran.

## Avant d'ouvrir une pull request

- [ ] `npm test` passe.
- [ ] `npm run build` se termine sans erreur (vérifier le code de sortie, pas seulement la sortie).
- [ ] La logique nouvelle vit dans `src/domain/` et a son test.
- [ ] Le changement est vérifié dans l'app, en démo, sur iPhone (390 × 844) et sur ordinateur (≥ 1024 px) si l'écran existe dans les deux.
- [ ] `docs/HANDOFF.md` §8 est à jour si une fonctionnalité change.
- [ ] Aucun secret, aucune donnée réelle.

Une pull request = un sujet. Les messages de commit suivent la forme du dépôt, en français : `Zone : ce qui change` (par exemple `Planning : séances types dupliquées`).

## Les règles qui comptent

Les règles complètes tiennent en une page dans [CLAUDE.md](CLAUDE.md) ; le produit est décrit dans [docs/BRIEF.md](docs/BRIEF.md), les décisions qui priment sur le brief dans [docs/HANDOFF.md](docs/HANDOFF.md) (§4 et §8). L'essentiel :

**Texte**
- Français partout, tutoiement. Semaine du lundi au dimanche, heures « 19 h 30 », dates « lun. 9 nov. » (utiliser `src/domain/format.ts`).
- Voix du coach : phrases courtes, chiffres réels, quatre phrases au plus, finit par une question ou une échéance. Jamais d'emoji, jamais de moquerie sur le corps ou la santé. Douleur, blessure, maladie : repos, jamais de pression.

**Code**
- Logique métier pure et testée dans `src/domain/`. Les composants n'y touchent qu'à travers le store et ne calculent ni l'assiduité ni les transitions.
- Couleurs uniquement via les tokens de rôle (`--fond`, `--accent`, `--tension`…), jamais de hex dans un composant. Le rouge `--muscle` ne montre que des muscles. Le nom de l'app vient de `src/config/brand.ts`.
- Les données fictives restent dans `src/data/mock.ts` ; les composants passent par `src/api/`. Rien de fictif ne doit apparaître dans un vrai compte.
- Les neuf statuts passent tous par `StatusBadge` / `statusMeta`.
- Toute action de l'IA passe par `src/domain/coachActions.ts` (validation, bornes). Douleur, blessure, maladie ne partent jamais à l'IA.
- Accessibilité : vrais `<button>`, cibles de 44 px, contraste AA, `aria-label` sur les boutons-icônes, `prefers-reduced-motion` respecté.
- Les notifications n'ont pas de bouton (limite iOS) : toute réponse passe par l'écran d'interpellation.

## Recettes

**Ajouter un exercice**
Son mouvement 3D d'abord, en suivant [scripts/3d/README.md](scripts/3d/README.md), puis une ligne dans `src/data/library/more.ts` (nom, muscle, muscles secondaires, matériel, famille, niveau, charge de référence, consigne). Un test échoue si un exercice n'a pas son mouvement pour les deux corps, si son muscle principal n'est pas celui que la 3D colore, ou si une erreur fréquente n'a pas son texte.

**Ajouter un programme**
Une entrée dans `src/data/programs.ts`. Un test vérifie les exercices, la durée de chaque séance et la couverture des muscles.

**Donner une nouvelle action au coach**
1. Son type et sa validation dans `src/domain/coachActions.ts`, avec un test.
2. Sa description dans le prompt (`src/server/coach.ts`).
3. Son effet dans `applyReply` (`src/store/coach.ts`).
4. `npm run deploy:functions` pour la fonction serveur.

Les tests ne parlent pas à l'IA. Pour essayer un changement de prompt, envoyer la même requête que l'app (`chatMessages` de `src/server/coach.ts`, contexte de `actionContext()`) à NanoGPT et lire le résultat avec `parseCoachReply` puis `planActions`, avec une clé gardée hors du dépôt.

**Changer le serveur**
Après un changement dans `src/server/`, `src/domain/` ou `supabase/functions/`, les fonctions Supabase se redéploient à part : `npm run deploy:functions`. Une évolution du schéma passe par une nouvelle migration dans `supabase/migrations/`, jamais par la modification d'une migration existante.

## Signaler un problème

Ouvrir une issue avec les étapes pour reproduire, ce qui était attendu, et l'appareil (iPhone ou ordinateur, version d'iOS ou du navigateur). Si le problème se voit en démo, préciser l'heure simulée et la situation du panneau. Pour une faille de sécurité, voir [SECURITY.md](SECURITY.md).
