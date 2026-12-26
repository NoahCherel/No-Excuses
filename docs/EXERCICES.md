# Bibliothèque d'exercices : d'où elle vient, ce qu'elle vaut

735 exercices, tous en 3D, avec un corps d'homme et un corps de femme. Comparaison faite le 26 décembre 2026.

## D'où ça vient

| Partie | Source | Licence |
| --- | --- | --- |
| 680 mouvements, corps, matériel | [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises) | MIT |
| Machines, bancs, poulies | [gym3d](https://github.com/devteamdrew/gym3d), repris par le dépôt ci-dessus | MIT |
| 55 mouvements ajoutés | `scripts/3d/no_excuses.py`, écrits pour No Excuses | ce dépôt |
| Noms, consignes, erreurs et corrections en français | `src/data/library/`, `src/data/mistakes.ts` | ce dépôt |
| Amplitude des articulations, meilleur côté de caméra | mesurés sur les mouvements (`scripts/3d/pack.mjs`, `render.mjs views`) | ce dépôt |

Les textes des licences sont servis avec les fichiers (`public/3d/LICENSES.txt`) et lisibles dans Paramètres, Sources et licences.

## Face à MoveKit

[MoveKit](https://movekit.com) est la référence du domaine : 711 exercices en vidéo, vendus sous licence aux éditeurs d'apps. La comparaison s'appuie sur leurs [métadonnées publiques](https://huggingface.co/datasets/movekit/exercise-database) (CC BY 4.0, « Exercise data by MoveKit, licensed under CC BY 4.0. »). Rien de leurs vidéos, images ou consignes n'est repris.

| | No Excuses | MoveKit |
| --- | --- | --- |
| Exercices | 735 | 711 |
| Exercices communs | 669 au même identifiant, presque tous les autres sous un nom voisin | |
| Format | 3D en direct : on tourne autour, on ralentit, on isole un muscle | vidéo, angle fixe |
| Muscles | deux couleurs selon la part de l'effort, un par un au toucher | en couleur dans la vidéo |
| Articulations | angle au moment même et amplitude totale | absent |
| Erreurs fréquentes | le mauvais geste joué en 3D, puis le bon, avec la correction | absent |
| Remplaçants quand le matériel est pris | six, sur plusieurs matériels | absent |
| Corps | homme ou femme, au choix, pour chaque exercice | celui de la vidéo |
| Hors ligne | les séances à venir se chargent d'avance, environ 15 Ko par mouvement hors matériel | dépend de l'app qui les achète |
| Rendu | écorché net, sans visage ni vêtements | plus abouti à l'image |

Ce que MoveKit a et pas nous : l'éversion de cheville à l'élastique (le squelette ne tourne pas la cheville dans ce sens), et une image plus léchée.

## Vérifié à chaque test

`src/data/library.test.ts` : chaque exercice a son mouvement et ses fichiers pour les deux corps ; le muscle principal de la fiche est celui que la 3D colore ; chaque erreur a son texte français ; chaque exercice hors étirements a au moins trois remplaçants.
