<div align="center">

<img src="docs/images/banniere.webp" alt="No Excuses : l'app de salle de sport qui ne compte pas tes kilos, mais tes promesses. Trois écrans de téléphone montrent les exercices par muscle, l'accueil et un squat en 3D." />

<br />

**Une app iPhone qui fait tenir les séances prévues, avec un coach qui n'oublie aucune excuse.**<br />
735 exercices en 3D, hors ligne et sans IA s'il le faut. Un projet personnel, en français.

[![CI](https://github.com/NoahCherel/No-Excuses/actions/workflows/ci.yml/badge.svg)](https://github.com/NoahCherel/No-Excuses/actions/workflows/ci.yml)
[![Licence : MIT](https://img.shields.io/badge/licence-MIT-5B96FF.svg)](LICENSE)
![React 18](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-iPhone-5a0fc8)

[**Aperçu**](#aperçu) · [**Fonctionnalités**](#fonctionnalités) · [**Comment ça marche**](#comment-ça-marche) · [Démo](https://no-excuses-cyan.vercel.app/?demo=1)

</div>

## Pourquoi No Excuses

La plupart des apps de sport mesurent des performances. No Excuses vérifie autre chose : que tu
fais ce que tu as dit que tu ferais.

- **Un seul chiffre compte.** L'assiduité sur huit semaines. Une séance sans aucune saisie compte
  comme tenue.
- **Reporter coûte quelque chose.** Une nouvelle date et une raison, à chaque fois. Au bout de
  quelques reports, le coach te ressort tes propres mots.
- **Répondre prend deux secondes.** « J'y vais », « Je reporte » ou « Je n'irai pas », sans rien
  chercher dans l'app.
- **Échouer ne ferme pas la porte.** Après une série cassée, l'app propose la prochaine séance,
  sans humiliation.
- **Le geste se voit.** Chaque exercice est joué en 3D : ce qui travaille, ce qui bouge, et l'erreur à
  éviter.

## Aperçu

<table>
<tr>
<td width="33%" align="center" valign="top"><img src="docs/images/accueil.webp" alt="Accueil : « 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ? », trois réponses possibles, 83 % d'assiduité et 4 semaines de série" /><br /><b>Accueil</b><br />La séance du jour, trois réponses, et l'assiduité. Rien d'autre à regarder.</td>
<td width="33%" align="center" valign="top"><img src="docs/images/interpellation.webp" alt="Écran d'interpellation : « 19 h 30, toujours d'actualité ? », 1 h 18 avant la séance" /><br /><b>Interpellation</b><br />L'écran qui s'ouvre depuis une relance. Le temps qui reste, et une réponse à donner.</td>
<td width="33%" align="center" valign="top"><img src="docs/images/coach.webp" alt="Coach : « Crevé, c'est 3 de tes 8 dernières excuses », suivi de l'engagement signé" /><br /><b>Coach</b><br />Il connaît tes excuses, avec les chiffres, et te remet ton engagement signé sous les yeux.</td>
</tr>
<tr>
<td width="33%" align="center" valign="top"><img src="docs/images/seance.webp" alt="Mode séance : développé couché en 3D, objectif du jour 4 × 8 à 62,5 kg, deux séries faites, repos en cours" /><br /><b>Séance</b><br />Le geste, l'objectif, la dernière fois en face d'aujourd'hui, et un toucher par série.</td>
<td width="33%" align="center" valign="top"><img src="docs/images/exercices.webp" alt="Bibliothèque : quinze muscles en gros plan et les étirements, avec le nombre d'exercices de chacun" /><br /><b>Bibliothèque</b><br />735 exercices en 3D. On entre par le muscle, puis par le matériel libre.</td>
<td width="33%" align="center" valign="top"><img src="docs/images/corps.webp" alt="Corps : muscles travaillés dans la semaine, de face et de dos" /><br /><b>Corps</b><br />Les muscles de la semaine, avec un repère à dix séries, et ce qui reste à renforcer.</td>
</tr>
</table>

<img src="docs/images/ordinateur.webp" alt="Version ordinateur, onglet Corps : séries par muscle à gauche, progression du développé couché de 50 à 60 kg à droite" />

<sub>Sur ordinateur, à partir de 1024 px de large. Toutes les captures viennent de la démo, avec des données fictives.</sub>

## Fonctionnalités

### Voir le geste

<img src="docs/images/demonstrations.webp" alt="La fiche du squat en trois vues : les muscles qui travaillent, les articulations avec leurs angles, et l'erreur des genoux qui rentrent, en orange" />

- **Muscles** : en rouge vif ce qui fait le travail, en rouge clair ce qui aide. Un toucher en isole un.
- **Articulations** : l'angle au moment même, et l'amplitude totale du mouvement.
- **Erreurs** : le mauvais geste, puis le bon, vus du même endroit, avec la correction.
- On tourne autour au doigt, on ralentit, on choisit un corps d'homme ou de femme.
- **Matériel pris ?** La fiche propose jusqu'à six exercices qui font le même travail avec autre chose.

### Tenir ses séances

- Programme de la semaine, **relances** avant chaque séance, bilan du dimanche et plage
  silencieuse. Une séance tôt le matin est rappelée la veille.
- Neuf statuts de séance, de « prévue » à « excusée », avec partout la même couleur, la même icône
  et le même mot.
- **Casier des excuses** : les raisons données, par jour de la semaine.
- Mode pause pour les vacances, une blessure ou une maladie : les semaines en pause ne comptent
  pas.

### Un coach qui agit

<img src="docs/images/coach-agit.webp" alt="Trois échanges avec le coach : une séance raccourcie à 35 minutes, une semaine à quatre jours proposée avec sa nouvelle séance, et une série notée puis un exercice remplacé en pleine séance" />

- **Une phrase suffit** : raccourcir la séance du soir, passer à quatre jours, prévoir une pause,
  noter une série les mains prises, remplacer un exercice parce que la barre est occupée.
- Ce qui change s'affiche ligne par ligne et **s'annule d'un toucher**. Ce qui dure (programme,
  séances types, pause) se propose d'abord.
- Il explique un exercice avec sa démonstration, et fait un bilan avec **tes vrais chiffres**.
- Chaque action de l'IA passe par **les mêmes règles que les boutons**. Il ne peut ni excuser une
  séance, ni signer un objectif à ta place, ni donner un avis médical.
- **Douleur, blessure et maladie** sont repérées sur l'appareil, sans passer par l'IA. La réponse :
  repos, jamais de pression, et le numéro à appeler si c'est une urgence.
- Personnalité, ton et exigence réglables. Ce qu'il retient de toi est daté, se consulte et se
  corrige.

### Devenir plus fort

- **Un objectif par exercice**, calculé sur les séances saisies : d'abord des répétitions, puis de
  la charge. Le poids du corps et le gainage progressent aussi.
- **Stagnation** repérée après trois séances sans mieux. Une séance allégée est proposée, jamais
  imposée.
- Records de charge, de répétitions et de maximum estimé, exercice par exercice.

### En séance

- Tout se règle au pouce : charge, répétitions, repos, série faite.
- Séries préremplies, minuteur de repos, échauffement calculé en un toucher, chrono pour le
  gainage, supersets et disques à charger de chaque côté de la barre.
- Un exercice se remplace, s'ajoute ou change de place sans quitter la séance.
- Récapitulatif à la fin : durée, volume, charges jamais atteintes, et l'objectif de la prochaine
  fois.

### Suivre son physique

- Poids et mensurations en courbes, photos avant et après. Tout est **facultatif et sans
  jugement**.
- Les photos restent sur l'appareil. Ni elles ni les mesures ne vont à l'IA : un poids dit au coach
  est noté par l'app elle-même.

### Fiable partout

- **Hors ligne**, l'app s'ouvre sur sa copie locale, puis se synchronise au retour du réseau. Les
  démonstrations des séances à venir se chargent d'avance.
- **Sans IA**, les séances, le planning, les relances et les réponses rapides continuent de marcher.
- Accessible : cibles de 44 px, contraste AA, graphiques lisibles au lecteur d'écran, animations
  réduites si l'iPhone le demande.

## Comment ça marche

```
 iPhone                                   Supabase                                     IA
┌──────────────────────────┐             ┌──────────────────────────────────┐
│ React et Zustand         │ <─────────> │ Connexion par code e-mail        │
│ Copie locale, hors ligne │ <─────────> │ Postgres, un accès par compte    │         ┌─────────────┐
│ Message au coach         │ <─────────> │ Fonction coach                   │ <─────> │ NanoGPT     │
│ Service worker           │ <─relances─ │ Fonction tick, toutes les 5 min  │         │ modèle GLM  │
└──────────────────────────┘             └──────────────────────────────────┘         └─────────────┘
```

- **La logique est à part.** Statuts, assiduité, reports, relances et progression sont des fonctions
  pures et testées, dans `src/domain/`. Les écrans ne calculent rien.
- **Le serveur réutilise ce même code.** Une relance envoyée par le serveur et celle affichée dans
  l'app sortent de la même fonction.
- **L'IA propose, l'app vérifie.** La réponse du coach est lue, validée et bornée avant d'être
  appliquée.
- **La démo est la vraie app.** Seules les données et l'horloge changent.

## Questions

**Qui peut lire mes données ?** Elles sont rangées par compte, et chaque compte ne lit que les
siennes. Un message libre au coach part au fournisseur d'IA avec ce qu'il faut pour répondre
(séances, programme, excuses). Les photos et la position GPS ne quittent pas l'appareil.

**Que se passe-t-il si l'IA tombe en panne ?** Pour une séance, le coach répond avec des phrases
prévues d'avance. Une question reste affichée, à renvoyer d'un toucher. Tout le reste fonctionne
comme d'habitude.

**Et Apple Santé ?** Une app web n'y a pas accès : il faudrait une app iOS native. Il n'y a pas non
plus de nutrition, de classement ni de fil social, par choix.

**Que montre la démo ?** Le lundi 9 novembre 2026 à 18 h 12, juste avant la séance de Léo. La
pastille « Démo » change l'heure, le statut de la séance ou la situation (hors ligne, IA
indisponible…).

## Structure du projet

```
src/
├── domain/        Logique métier pure et testée
├── features/      Écrans : accueil, coach, séances, mode séance, historique, paramètres
├── components/    Éléments communs : statuts, semaines, démonstrations 3D
├── store/         État de l'app (Zustand), synchronisation et copie locale
├── api/           Accès aux données : démo ou Supabase
├── coach/         Réponses sans IA, repérage des sujets de santé
├── server/        Relances et messages au coach, côté serveur
└── data/          Exercices, programmes prêts, données de la démo
public/3d/         Mouvements, corps et matériel en 3D
scripts/3d/        Fabrique des démonstrations
supabase/          Tables, sécurité, tâche planifiée et fonctions serveur
docs/              Brief, décisions, mise en service, maquette d'origine
```

## Développement

Avec Node.js 22.22 ou 24.15 et plus :

```bash
git clone https://github.com/NoahCherel/No-Excuses.git
cd No-Excuses
npm install
npm run dev
```

Sans configuration, l'app tourne en démo, sans compte ni service externe.

| Commande                   | Ce qu'elle fait                                 |
| -------------------------- | ----------------------------------------------- |
| `npm run dev`              | Serveur de développement                        |
| `npm test`                 | Tests du domaine, du serveur et des parcours    |
| `npm run build`            | Vérification TypeScript, puis version finale    |
| `npm run deploy:functions` | Met en ligne les fonctions serveur              |

| Document                                   | Contenu                                            |
| ------------------------------------------ | -------------------------------------------------- |
| [docs/BRIEF.md](docs/BRIEF.md)             | Le brief d'origine : principes et règles de calcul |
| [docs/HANDOFF.md](docs/HANDOFF.md)         | Les décisions prises et l'état actuel de l'app     |
| [docs/EXERCICES.md](docs/EXERCICES.md)     | D'où viennent les exercices, comparaison           |
| [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Mise en service, variables et dépannage            |
| [CONTRIBUTING.md](CONTRIBUTING.md)         | Règles du code et du texte                         |
| [SECURITY.md](SECURITY.md)                 | Signaler une faille                                |

## Licence

[MIT](LICENSE) © 2026 Noah Cherel

Les démonstrations 3D partent de [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises)
(MIT, Mustafa Cihat Aykaş) et de [gym3d](https://github.com/devteamdrew/gym3d) (MIT, devteamdrew), complétées
par 55 mouvements. Détails dans [docs/EXERCICES.md](docs/EXERCICES.md).
