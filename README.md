<div align="center">

<img src="public/icons/icon-192.png" alt="" width="88" height="88" />

# No Excuses

**L'app de salle de sport qui ne compte pas tes kilos, mais tes promesses.**

Une PWA iPhone qui te fait tenir tes séances, avec un coach qui te relance, te confronte à tes propres excuses et ajuste ton programme.

[![CI](https://github.com/NoahCherel/No-Excuses/actions/workflows/ci.yml/badge.svg)](https://github.com/NoahCherel/No-Excuses/actions/workflows/ci.yml)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-B6FF2E)](LICENSE)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-hors%20ligne-0B0D0C)

[**Essayer la démo**](https://no-excuses-cyan.vercel.app/?demo=1) · [Déployer sa version](docs/DEPLOIEMENT.md) · [Contribuer](CONTRIBUTING.md)

<br />

<img src="docs/captures/accueil.png" alt="Accueil : la réplique du coach, l'heure de la séance, les boutons J'y vais, Je reporte, Je n'irai pas, l'assiduité à 83 % et la série de 4 semaines" width="19%" />
<img src="docs/captures/interpellation.png" alt="Écran d'interpellation : 19 h 30, toujours d'actualité ? Compte à rebours avant la séance" width="19%" />
<img src="docs/captures/coach.png" alt="Fil du coach : assiduité sur 8 semaines, relance et réponses rapides" width="19%" />
<img src="docs/captures/seances.png" alt="Séances : la semaine 46 avec trois séances types prévues" width="19%" />
<img src="docs/captures/historique.png" alt="Historique : assiduité, séances prévues, effectuées, manquées, reportées" width="19%" />

</div>

## Pourquoi

La plupart des apps de sport mesurent des performances. No Excuses vérifie autre chose : que tu fais ce que tu as dit que tu ferais.

- **Un seul chiffre compte** : l'assiduité sur 8 semaines. Une séance sans saisie compte comme tenue.
- **Reporter coûte quelque chose** : une nouvelle date et une raison, jamais gratuit. Trop de reports, et le coach te ressort tes propres mots.
- **Répondre prend deux secondes** : « J'y vais », « Je reporte » ou « Je n'irai pas », sans navigation.
- **Échouer ne ferme pas la porte** : après une série cassée, l'app propose la prochaine séance, sans humiliation.

## Fonctionnalités

**Tenir ses séances**
- Programme de la semaine, relances push avant chaque séance, écran d'interpellation, plage silencieuse.
- Neuf statuts de séance (prévue, confirmée, en cours, à valider, terminée, reportée, abandonnée, manquée, excusée), identiques partout : même couleur, même icône, même libellé.
- Série de semaines tenues, bilan du dimanche, quatre moments forts seulement (objectif atteint, record de série, reprise après une série cassée, 10e, 25e, 50e et 100e séances).
- Casier des excuses : les raisons données, par jour de la semaine.

**Un coach qui agit**
- Coach IA (GLM via [NanoGPT](https://nano-gpt.com)) : il répond, explique un exercice, et peut régler à ta place le contenu d'une séance, les charges, le programme ou les réglages.
- Chaque action de l'IA passe par les mêmes règles et les mêmes bornes que les boutons. Il ne peut ni excuser une séance, ni changer l'objectif signé, ni donner d'avis médical.
- Douleur, blessure, maladie : reconnues localement, jamais envoyées à l'IA. Réponse : repos, jamais de pression.
- Personnalité, ton et exigence réglables ; mémoire des habitudes consultable et corrigeable.

**Le contenu des séances**
- Bibliothèque de plus de 300 exercices illustrés et animés, séances types, treize programmes prêts selon l'objectif, le matériel et le niveau.
- Mode séance : un exercice à la fois, séries préremplies, minuteur de repos, échauffement, supersets, calcul des disques par côté, coach en direct.
- Progression des charges calculée sur les séances réellement saisies, 1RM estimé, carte des muscles travaillés et séries par muscle.
- Suivi du physique, facultatif : poids et mensurations en courbes, photos avant et après gardées sur l'appareil.

**Fiable partout**
- Marche sans l'IA : séances, planning, relances et réponses rapides fonctionnent toujours.
- Hors ligne : l'app s'ouvre sur sa copie locale et synchronise au retour du réseau.
- Version ordinateur à partir de 1024 px, avec barre latérale.
- Accessible : vrais boutons, cibles de 44 px, contraste AA, statuts et graphiques lisibles au lecteur d'écran, `prefers-reduced-motion` respecté.
- Vie privée : vérification GPS et photo facultative, gardée sur l'appareil ; export des données et suppression du compte depuis l'app.

<p align="center">
  <img src="docs/captures/ordinateur.png" alt="Version ordinateur : barre latérale, accueil en deux colonnes avec l'assiduité et les huit dernières semaines" width="90%" />
</p>

## Essayer

La **[démo en ligne](https://no-excuses-cyan.vercel.app/?demo=1)** tourne entièrement dans le navigateur, avec des données fictives. Elle s'ouvre le lundi 9 novembre 2026 à 18 h 12. La pastille « Démo » en haut de l'écran ouvre un panneau pour changer l'heure simulée, le statut de la séance du jour, la situation (IA indisponible, hors ligne, notifications refusées…) et rejouer les parcours. Code de connexion de démo : `123456`.

L'app est en français et pensée pour l'iPhone (390 × 844) ; à partir de 1024 px de large, elle passe en version ordinateur.

## Démarrage rapide

Prérequis : Node.js 22.22+ ou 24.15+.

```bash
git clone https://github.com/NoahCherel/No-Excuses.git
cd No-Excuses
npm install
npm run dev        # http://localhost:5173, en démo
```

Sans fichier `.env.local`, l'app tourne en démo : aucun compte ni service externe n'est nécessaire. Pour brancher un vrai compte (Supabase, relances push, coach IA), suivre [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md). Avec un compte branché, `?demo=1` rouvre la démo sans toucher aux vraies données.

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm test` | Tests Vitest : domaine, serveur et parcours (Testing Library) |
| `npm run build` | Vérification TypeScript stricte puis build de production |
| `npm run preview` | Sert le build en local |
| `npm run setup:secrets` | Génère les clés VAPID et le secret du cron (déploiement) |
| `npm run deploy:functions` | Empaquette `src/server/` et déploie les fonctions Supabase |
| `node scripts/icons.mjs` | Régénère les icônes de la PWA depuis le monogramme |

## Architecture

```mermaid
flowchart LR
  subgraph iPhone["iPhone · PWA"]
    App["React + Zustand<br/>copie locale"]
    SW["Service worker<br/>hors ligne, push"]
  end
  subgraph Supabase
    Auth["Auth<br/>code e-mail"]
    DB[("Postgres<br/>sécurité par ligne")]
    Tick["Fonction tick"]
    Coach["Fonction coach"]
    Cron["pg_cron<br/>toutes les 5 min"]
  end
  App <--> Auth
  App <--> DB
  App -- "message libre" --> Coach
  Coach -- "prompt borné" --> AI["NanoGPT<br/>GLM"]
  Cron --> Tick
  Tick -- "transitions" --> DB
  Tick -- "Web Push" --> SW
```

- **`src/domain/`** porte toute la logique métier en fonctions pures et testées : statuts, transitions, assiduité, série, reports, excuses, relances, progression, programmes, actions du coach. Les composants ne calculent rien.
- **Un seul code pour la démo et le vrai compte** : `demoMode` (`src/api/mode.ts`) ne choisit que les données et l'horloge. Les composants passent par `src/api/`.
- **Le serveur réutilise le domaine** : `src/server/` (cron, Web Push, prompt du coach) est empaqueté avec `src/domain/` pour les fonctions Supabase. Une relance calculée côté serveur et l'écran verrouillé de l'app appellent la même fonction.
- **Le coach n'applique rien directement** : sa réponse est lue, validée et bornée par `src/domain/coachActions.ts`, puis passe par les mêmes parcours que les boutons.

```
src/
  app/          routes, cadre iPhone et ordinateur, couches communes (feuilles, modales, bandeau, moments forts)
  domain/       logique métier pure et testée
  store/        état (Zustand) qui orchestre le domaine : app, compte, synchro, cache, coach, planning, séance
  features/     écrans : accueil, interpellation, coach, séances, mode séance, historique, paramètres, entrée
  components/   StatusBadge, WeekCases, CoachText, ExerciseMedia (illustrations animées), HoldToSign…
  api/          adaptateurs démo et Supabase, copie locale, push
  coach/        répliques de secours, intentions par mots-clés, réglages, adaptateur IA
  server/       logique des fonctions serveur : passage du cron, Web Push, prompt et lecture des réponses
  data/         library.ts (exercices) et programs.ts (programmes prêts) pour tous ; mock.ts pour la démo
  config/       brand.ts : le nom de l'app, et nulle part ailleurs
  styles/       tokens de couleur par rôle, polices
  demo/         panneau de démo
public/         service worker, icônes
supabase/       migrations SQL (tables, sécurité, cron) et fonctions tick et coach
scripts/        secrets, empaquetage des fonctions, icônes
```

**Stack** : React 18, TypeScript strict, Vite, Tailwind CSS 4, shadcn/ui (Radix), lucide-react, Zustand, React Router, Vitest et Testing Library, Supabase (Postgres, Auth, Edge Functions, pg_cron), Web Push (VAPID), Vercel.

## Documentation

| Document | Contenu |
|---|---|
| [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Mettre en service sa propre instance, variables, dépannage |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Installer, règles du code et du texte, ajouter un exercice, un programme ou une action du coach |
| [docs/BRIEF.md](docs/BRIEF.md) | Le brief produit d'origine : principes, vocabulaire, statuts et règles de calcul |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Décisions prises en cours de route, système visuel, état actuel de l'app (§8) |
| [docs/prototype/](docs/prototype/) | La maquette interactive de référence (HTML autonome) |
| [CLAUDE.md](CLAUDE.md) | Les règles du projet en une page, aussi lues par les agents de code |

## Contribuer

Les contributions sont bienvenues : correction, exercice, programme, accessibilité, traduction de la doc. Lire [CONTRIBUTING.md](CONTRIBUTING.md) avant d'ouvrir une pull request. Pour une faille de sécurité, suivre [SECURITY.md](SECURITY.md) plutôt qu'une issue publique.

## Hors périmètre

Apple Santé (HealthKit) : impossible depuis une PWA, il faudrait une app iOS native. Pas de nutrition, de feed social, de classement ni de points.

## Licence

[MIT](LICENSE) © 2026 Noah Cherel
