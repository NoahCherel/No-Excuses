# Déployer sa propre instance

Sans configuration, No Excuses tourne en démo, entièrement dans le navigateur. Ce guide met en service un vrai compte : connexion par code e-mail, données synchronisées, relances push et coach IA. Tout tient dans les offres gratuites de Supabase, Vercel et NanoGPT.

| Service | Rôle |
|---|---|
| [Supabase](https://supabase.com) | Comptes (code à 6 chiffres par e-mail), base Postgres avec sécurité par utilisateur, fonctions serveur `tick` et `coach`, tâche planifiée `pg_cron` |
| [Vercel](https://vercel.com) | Hébergement de la PWA (un push sur `main` redéploie) |
| [NanoGPT](https://nano-gpt.com) | Modèle d'IA du coach (GLM par défaut), appelé uniquement par la fonction `coach` |

Les secrets ne passent jamais dans le code : ils vivent dans des fichiers ignorés par git et dans les secrets Supabase.

## 1. Supabase, tableau de bord

Créer un projet, puis :

- **Database → Extensions** : activer `pg_cron` et `pg_net`.
- **Authentication → URL Configuration** : Site URL = l'adresse du site (Vercel).
- **Authentication → Emails → SMTP Settings** : activer un SMTP personnel. Sans lui, Supabase ne laisse pas modifier les modèles d'e-mail, et la connexion envoie un lien au lieu d'un code. Avec Gmail : hôte `smtp.gmail.com`, port `465`, identifiant = l'adresse Gmail, mot de passe = un mot de passe d'application Google (validation en deux étapes requise).
- **Authentication → Emails → Templates**, modèles « Magic Link » et « Confirm signup » : remplacer le lien par le code `{{ .Token }}`, dans le sujet et dans le corps.
- **Authentication → Sign In / Providers → Email** : « Email OTP Length » = 6.

## 2. Clés et secrets

```bash
npm run setup:secrets -- "mailto:toi@exemple.fr"
```

Le script génère, sans les afficher :

- `supabase/functions/.env` : clés VAPID, secret du cron, modèle d'IA ;
- `supabase/.cron-setup.sql` : l'URL du projet et le secret du cron, à ranger dans le Vault ;
- la clé VAPID publique, ajoutée à `.env.local`.

Ensuite :

1. Compléter `NANOGPT_API_KEY` dans `supabase/functions/.env`.
2. Coller le contenu de `supabase/.cron-setup.sql` dans l'éditeur SQL de Supabase, l'exécuter, puis **supprimer le fichier**.

## 3. Variables de l'app

Copier `.env.example` en `.env.local` et renseigner l'URL du projet et sa clé publiable (Project Settings → API).

| Variable | Où | Rôle |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local`, Vercel | Adresse du projet Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env.local`, Vercel | Clé publiable (côté client, protégée par la sécurité par ligne) |
| `VITE_VAPID_PUBLIC_KEY` | `.env.local`, Vercel | Clé publique des relances push |
| `VITE_AI_MODEL_LABEL` | facultatif | Nom du modèle affiché dans Paramètres |
| `NANOGPT_API_KEY` | secret Supabase | Clé de l'API NanoGPT |
| `NANOGPT_MODEL` | secret Supabase | Modèle utilisé par le coach (défaut `z-ai/glm-5.3`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | secrets Supabase | Signature des relances Web Push |
| `CRON_SECRET` | secret Supabase et Vault | Authentifie l'appel du cron à `tick` |
| `ALLOWED_ORIGIN` | facultatif, secret Supabase | Origine autorisée à appeler `coach` (défaut `*`) |

`SUPABASE_URL` et la clé secrète du projet sont injectées par Supabase dans les fonctions : rien à faire.

## 4. CLI Supabase

```bash
npx supabase login
npx supabase link --project-ref <ref-du-projet>
npx supabase db push --remote                               # tables, sécurité, cron
npx supabase secrets set --env-file supabase/functions/.env
npm run deploy:functions                               # tick (relances) et coach (IA)
```

`deploy:functions` empaquette d'abord la logique partagée (`src/server/`, `src/domain/`) dans `supabase/functions/_shared/core.js`, fichier généré et ignoré par git.

## 5. Vercel

Importer le dépôt, puis **Settings → Environment Variables** : les variables `VITE_*` de `.env.local`. Redéployer : elles ne sont prises en compte qu'au déploiement suivant. Sans elles, le site reste en démo.

`vercel.json` règle déjà le build, la réécriture des routes vers `index.html` et les en-têtes de sécurité.

## 6. iPhone

Ouvrir le site dans Safari, Partager, « Sur l'écran d'accueil ». Ouvrir l'icône, se connecter, autoriser les relances.

## Mettre à jour

Un push sur `main` redéploie le site. Les fonctions serveur ne suivent pas : après un changement dans `src/server/`, `src/domain/` ou `supabase/functions/`, relancer `npm run deploy:functions`. Une nouvelle migration dans `supabase/migrations/` part avec `npx supabase db push --remote`.

Changer de modèle d'IA ne demande aucun redéploiement :

```bash
npx supabase secrets set NANOGPT_MODEL=…
```

## Limites des offres gratuites

- Le cron toutes les 5 minutes garde le projet Supabase actif (il se met en pause après 7 jours sans activité).
- Push iPhone : iOS 16.4 ou plus, et l'app ajoutée à l'écran d'accueil.
- Rien ne sonne quand l'iPhone est verrouillé : le minuteur de repos garde l'écran allumé pendant la séance.
- Le coach est limité à 50 messages par compte et par jour (`COACH_DAILY_LIMIT`, `src/server/coach.ts`), remis à zéro à minuit dans le fuseau du compte.

## Dépannage

- **Pas de code par e-mail** : vérifier le SMTP et les deux modèles d'e-mail (étape 1). Trop de demandes d'affilée donnent « Trop de codes demandés d'un coup » dans l'app.
- **Le site reste en démo** : les variables Vercel ne sont prises en compte qu'au déploiement suivant.
- **Aucune relance** : vérifier que `supabase/.cron-setup.sql` a été exécuté, puis lire les derniers passages :
  ```bash
  npx supabase db query --remote --read-only "select status_code, content::text, created from net._http_response order by created desc limit 3"
  ```
  Une réponse `{"ok":true,"comptes":1,…}` dit que le cron passe et voit le compte.
- **Le coach répond avec une phrase générique** : la fonction `coach` n'a pas répondu (clé NanoGPT absente ou refusée, délai dépassé) ; l'app a pris ses répliques de secours.
