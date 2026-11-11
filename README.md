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
                relances, programme, contenu des séances, historique, moments forts, progression des charges,
                actions du coach, séance en cours)
  data/         mock.ts : toutes les données fictives
  api/          interfaces, adaptateur mock, Supabase (compte, données), copie locale, push
  coach/        répliques de secours, intentions, réglages, adaptateur IA
  server/       logique des fonctions serveur (passage du cron, push, prompt et réponse du coach)
  store/        état (Zustand) qui orchestre le domaine
  features/     accueil, interpellation, coach, séances, mode séance, historique, paramètres, entrée
  components/   StatusBadge, WeekCases, ExerciseMedia, BodyMap, HoldToSign, Stepper…
  demo/         panneau de démo
public/         sw.js (coquille hors ligne, push), icônes
```

## Mise en service (vrai compte, gratuit)

Hors démo, l'app utilise Supabase (comptes, données, fonctions serveur) et Vercel (hébergement).
Les secrets ne passent jamais dans le code : ils vivent dans des fichiers ignorés par git et dans les secrets Supabase.

1. **Supabase, tableau de bord**
   - Authentication → Emails → modèle « Magic Link » : remplacer le lien par le code `{{ .Token }}` (connexion par code à 6 chiffres).
   - Authentication → URL Configuration : Site URL = l'adresse Vercel.
   - Database → Extensions : activer `pg_cron` et `pg_net`.
2. **Clés et secrets** : `npm run setup:secrets -- "mailto:toi@exemple.fr"`.
   Le script crée `supabase/functions/.env` (VAPID, secret du cron, modèle) et `supabase/.cron-setup.sql`, et ajoute la clé VAPID publique à `.env.local`.
   - Compléter `NANOGPT_API_KEY` dans `supabase/functions/.env`.
   - Coller le contenu de `supabase/.cron-setup.sql` dans l'éditeur SQL de Supabase, l'exécuter, puis supprimer le fichier.
3. **CLI Supabase** :
   ```bash
   npx supabase login
   npx supabase link --project-ref aanigypolqlwxnaxmfmn
   npx supabase db push                                   # tables, sécurité, cron
   npx supabase secrets set --env-file supabase/functions/.env
   npm run deploy:functions                               # tick (relances) et coach (IA)
   ```
4. **Vercel → Settings → Environment Variables** : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_VAPID_PUBLIC_KEY` (mêmes valeurs que `.env.local`), puis redéployer.
5. **iPhone** : ouvrir le site dans Safari, Partager, « Sur l'écran d'accueil », ouvrir l'icône, se connecter, autoriser les relances.

Limites des offres gratuites : quelques e-mails de connexion par heure (suffisant pour un compte perso) ; le cron toutes les 5 minutes garde le projet Supabase actif.

## Hors du premier passage

Preuve photo et GPS (V2) : prévus derrière des interfaces, non branchés.
