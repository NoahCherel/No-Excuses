# No Excuses

PWA iPhone qui fait tenir ses engagements de salle de sport, avec un coach au centre. Version ordinateur à partir de 1024 px.

- Règles du projet : `CLAUDE.md`
- Produit : `docs/BRIEF.md`
- Décisions, architecture et état actuel : `docs/HANDOFF.md` (la section 8 décrit ce qui a changé depuis la mise en ligne)
- Maquette de référence : `docs/prototype/`

## Ce que fait l'app

- **Tenir ses séances** : programme de la semaine, relances push avant chaque séance, écran d'interpellation (« J'y vais », « Je reporte », « Je n'irai pas »), reports avec raison, séance manquée sans réponse.
- **Un chiffre** : l'assiduité sur 8 semaines, avec la série de semaines tenues. Une séance sans saisie compte comme tenue.
- **Un coach** (IA GLM via NanoGPT) qui répond, explique un exercice, et peut tout régler à ta place : contenu d'une séance, charges, programme, réglages. Il passe par les mêmes règles que les boutons. Sans IA, les réponses rapides et toutes les actions de séance marchent quand même.
- **Le contenu des séances** : une centaine d'exercices animés, des séances types, sept programmes prêts, un mode séance (un exercice à la fois, repos, coach en direct) et une progression des charges calculée sur les séances saisies.
- **Hors ligne** : l'app s'ouvre sur une copie locale du compte et envoie les changements au retour du réseau.

## Lancer

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest : domaine et parcours (Testing Library)
npm run build      # vérification TypeScript stricte + build de production
npm run preview    # build servi en local
```

Sans fichier `.env.local`, l'app tourne en démo. Avec lui (voir « Mise en service »), elle se connecte au vrai compte ; `?demo=1` rouvre la démo sans toucher aux vraies données.

`node scripts/icons.mjs` régénère les icônes de la PWA depuis le monogramme.

## Démo

La démo s'ouvre le lundi 9 novembre 2026 à 18 h 12, semaine 46, avec les données de `src/data/mock.ts`.
La pastille « Démo » en haut de l'écran ouvre le panneau : les six parcours du brief, l'heure simulée, les neuf statuts de la séance du jour, les situations, les conditions (IA indisponible, hors ligne, notifications refusées, session expirée, limite d'usage, mise à jour, chargement, erreur) et les écrans hors navigation.
Une minute réelle fait avancer l'heure simulée d'une minute. Code de connexion de démo : `123456` (`000000` a expiré).
En démo, le coach n'appelle pas l'IA : il répond avec ses répliques de secours et ses actions locales (« allège ma séance », « trop lourd », l'explication d'un exercice nommé).

## Organisation

```
src/
  app/          routes, cadre iPhone et ordinateur, couches communes (feuilles, modales, bandeau, moments forts)
  config/       brand.ts : le nom, et nulle part ailleurs
  styles/       tokens de rôle et polices
  domain/       logique métier pure et testée :
                  statuts, transitions, assiduité, série, reports, excuses, relances, programme, historique,
                  content (séances), progression (charges réelles, niveau, recalage), programs (programmes prêts),
                  coachActions (ce que le coach peut changer), workout (séance en cours), conversations
  data/         mock.ts : les données fictives de la démo
                library.ts : la bibliothèque d'exercices (vaut pour tous les comptes)
                programs.ts : les programmes prêts à l'emploi
  api/          interfaces, adaptateur de démo, Supabase (compte, données), copie locale, push
  coach/        répliques de secours, intentions (mots-clés), réglages, adaptateur IA
  server/       logique des fonctions serveur : passage du cron (tick), push, prompt et lecture des réponses du coach
  store/        état (Zustand) qui orchestre le domaine : app, account, sync, cache, coach, planning, workout…
  features/     accueil, interpellation, coach, séances, mode séance, historique, paramètres, entrée
  components/   StatusBadge, WeekCases, CoachText, ExerciseMedia (illustrations animées), BodyMap, HoldToSign…
  demo/         panneau de démo
public/         sw.js (coquille hors ligne, push), icônes
supabase/
  migrations/   tables, sécurité par utilisateur, tâche planifiée
  functions/    tick (relances et transitions, toutes les 5 minutes) et coach (IA)
scripts/        setup-secrets, build-functions, icons
```

## Mise en service (vrai compte, gratuit)

Hors démo, l'app utilise Supabase (comptes, données, fonctions serveur), Vercel (hébergement) et NanoGPT (IA).
Les secrets ne passent jamais dans le code : ils vivent dans des fichiers ignorés par git et dans les secrets Supabase.

1. **Supabase, tableau de bord**
   - Database → Extensions : activer `pg_cron` et `pg_net`.
   - Authentication → URL Configuration : Site URL = l'adresse Vercel.
   - Authentication → Emails → SMTP Settings : activer un SMTP personnel. Sans lui, Supabase ne laisse pas modifier les modèles d'e-mail, et la connexion envoie un lien au lieu d'un code. Avec Gmail : hôte `smtp.gmail.com`, port `465`, identifiant = l'adresse Gmail, mot de passe = un mot de passe d'application Google (validation en deux étapes requise).
   - Authentication → Emails → Templates, modèles « Magic Link » et « Confirm signup » : remplacer le lien par le code `{{ .Token }}`, dans le sujet et dans le corps.
   - Authentication → Sign In / Providers → Email : « Email OTP Length » = 6.
2. **Clés et secrets** : `npm run setup:secrets -- "mailto:toi@exemple.fr"`.
   Le script crée `supabase/functions/.env` (clés VAPID, secret du cron, modèle d'IA) et `supabase/.cron-setup.sql`, et ajoute la clé VAPID publique à `.env.local`.
   - Compléter `NANOGPT_API_KEY` dans `supabase/functions/.env`.
   - Coller le contenu de `supabase/.cron-setup.sql` dans l'éditeur SQL de Supabase, l'exécuter, puis supprimer le fichier.
3. **`.env.local`** à la racine : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (et `VITE_VAPID_PUBLIC_KEY`, ajoutée par le script).
4. **CLI Supabase** :
   ```bash
   npx supabase login
   npx supabase link --project-ref aanigypolqlwxnaxmfmn
   npx supabase db push                                   # tables, sécurité, cron
   npx supabase secrets set --env-file supabase/functions/.env
   npm run deploy:functions                               # tick (relances) et coach (IA)
   ```
5. **Vercel → Settings → Environment Variables** : les trois variables de `.env.local`, puis redéployer. Sans elles, le site reste en démo.
6. **iPhone** : ouvrir le site dans Safari, Partager, « Sur l'écran d'accueil », ouvrir l'icône, se connecter, autoriser les relances.

Un push sur `main` redéploie le site sur Vercel. Les fonctions serveur ne suivent pas : après un changement dans `src/server/`, `src/domain/` ou `supabase/functions/`, relancer `npm run deploy:functions`.

### Limites des offres gratuites
- Le cron toutes les 5 minutes garde le projet Supabase actif (il se met en pause après 7 jours sans activité).
- Push iPhone : iOS 16.4 ou plus, et l'app ajoutée à l'écran d'accueil.
- Rien ne sonne quand l'iPhone est verrouillé : le minuteur de repos garde l'écran allumé pendant la séance.

### Dépannage
- **Pas de code par e-mail** : vérifier le SMTP et les deux modèles d'e-mail (étape 1). Trop de demandes d'affilée donnent « Trop de codes demandés d'un coup » dans l'app.
- **Le site reste en démo** : les variables Vercel ne sont prises en compte qu'au déploiement suivant.
- **Aucune relance** : vérifier que `supabase/.cron-setup.sql` a été exécuté, puis lire les derniers passages :
  `npx supabase db query --remote --read-only "select status_code, content::text, created from net._http_response order by created desc limit 3"`.
  Une réponse `{"ok":true,"comptes":1,…}` dit que le cron passe et voit le compte.
- **Le coach répond avec une phrase générique** : la fonction `coach` n'a pas répondu (clé NanoGPT absente ou refusée, délai dépassé) ; l'app a pris ses répliques de secours.

## Faire évoluer

- **Ajouter un exercice** : une ligne dans `src/data/library.ts` (nom, muscle, matériel, niveau, charge de référence, conseil) et son illustration dans `src/components/exercise/figures.ts` (deux poses, ou `like("…")` pour reprendre un mouvement existant). Un test échoue si un exercice n'a pas d'illustration ou de charge de référence.
- **Ajouter un programme** : une entrée dans `src/data/programs.ts`. Un test vérifie les exercices, la durée de chaque séance et la couverture des muscles.
- **Donner une nouvelle action au coach** : son type et sa validation dans `src/domain/coachActions.ts` (avec un test), sa description dans le prompt (`src/server/coach.ts`), son effet dans `applyReply` (`src/store/coach.ts`), puis `npm run deploy:functions`.
- **Changer de modèle d'IA** : le secret `NANOGPT_MODEL` (`npx supabase secrets set NANOGPT_MODEL=…`), sans redéployer.

## Hors périmètre pour l'instant

Preuve photo et GPS (V2) : prévus derrière des interfaces, non branchés. Supersets, calcul des disques, Apple Santé, limite d'usage de l'IA par jour : pas commencés.
