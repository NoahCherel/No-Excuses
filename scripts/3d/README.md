# Démonstrations 3D

Comment les fichiers de `public/3d/` et `src/data/motions.json` sont fabriqués. Rien de tout ça ne tourne dans l'app : c'est un
atelier, à rouvrir pour ajouter ou corriger un mouvement.

## Les pièces

| Fichier | Rôle |
| --- | --- |
| `no_excuses.py` | Les 55 mouvements écrits ici, et la pose de la carte du corps. Même langage que le dépôt d'origine. |
| `pack.mjs` | Compresse mouvements, corps et matériel (160 Ko deviennent une quinzaine), mesure l'amplitude des articulations, écrit `motions.json`. |
| `sculpt.mjs` | Retouche du corps, appelée par `pack.mjs` : bassin de mannequin (moins de volume, aucun détail), poitrine neutre. |
| `render.mjs` | Ouvre le studio dans Chrome sans fenêtre : vignettes, meilleur côté de caméra, carte du corps, planches de contrôle. |
| `studio.html`, `studio.ts` | La page que `render.mjs` photographie. Elle utilise le même lecteur que l'app. |
| `points.json` | Position des articulations sur chaque corps. |

Le format compressé se lit dans `src/components/exercise/3d/pack.ts`. Il change des deux côtés à la fois, avec un nouveau numéro de
version.

## Ajouter ou corriger un mouvement

Il faut Python 3.12 avec numpy, Node, et Chrome (son chemin dans `CHROME` s'il n'est pas trouvé).

```bash
# 1. Le dépôt d'origine, à côté (une seule fois)
git clone https://github.com/cihataykas/talktofit-3d-exercises ../talktofit

# 2. Écrire le mouvement dans scripts/3d/no_excuses.py, puis le fabriquer
cp scripts/3d/no_excuses.py ../talktofit/motions/sets/z_noexcuses.py
(cd ../talktofit && python motions/build.py larsen-press)

# 3. L'empaqueter pour l'app, et le regarder
node scripts/3d/pack.mjs ../talktofit larsen-press
node scripts/3d/render.mjs sheet planche.png size=300x250 shots=0,.25,.48 origin=1 larsen-press

# 4. Quand il est bon : le côté d'où l'exercice se lit le mieux, puis les vignettes
node scripts/3d/render.mjs views larsen-press
node scripts/3d/render.mjs thumbs larsen-press
```

`build.py` affiche ce qui cloche : `FLOOR` (le corps passe sous le sol), `TWIST` et `WRIST` (articulation au-delà de ses limites),
`JERK` (à-coup). Une planche se regarde toujours à l'œil : un mouvement peut être juste sur le papier et faux à l'image.

Ensuite, sa fiche : une ligne dans `src/data/library/more.ts`, avec le même identifiant que le mouvement. Une erreur fréquente
nouvelle a besoin de son texte dans `src/data/mistakes.ts`. `npm test` dit ce qui manque.

`views` note chaque côté sur trois choses : le muscle visible, le corps dégagé (rien devant), l'ampleur du geste. Quand le calcul se
trompe, le comparer à l'œil (`sheet planche.png sides=-125,-75,0,75,125 across=1 larsen-press`), puis inscrire le bon côté dans `CHOSEN`
(`render.mjs`). La vignette est prise au moment où le corps est le plus loin de sa position de départ.

Sans identifiant, `pack.mjs`, `views` et `thumbs` refont tout, et `sheet` met toute la bibliothèque en planches de 48. La carte du corps se refait avec `node scripts/3d/render.mjs body`.

Après une retouche du corps (`sculpt.mjs`) : `node scripts/3d/pack.mjs ../talktofit corps` ne refait que les corps (aucun mouvement ne porte ce nom), puis `body` et `thumbs`. Après un changement de palette (`src/styles/tokens.css`) : `body`, `thumbs`, et `node scripts/icons.mjs`.

## Cache

L'adresse de chaque fichier porte `?v=`, une empreinte de `public/3d/` calculée au build (`vite.config.ts`). Modifier un seul fichier
change donc toutes les adresses, et les téléphones reprennent leurs démonstrations : regrouper les corrections.

## Licences

Mouvements, corps et matériel : MIT, Mustafa Cihat Aykaş. Machines `gym-*` : MIT, gym3d (devteamdrew). Les textes complets sont dans
`public/3d/LICENSES.txt`, servis avec les fichiers, et liés depuis Paramètres, Sources et licences.
