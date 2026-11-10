-- Relances et transitions automatiques : la fonction `tick` est appelée toutes les 5 minutes.
-- Prérequis, une seule fois dans l'éditeur SQL (valeurs à ne jamais committer) :
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<un secret long et aléatoire>', 'cron_secret');
-- puis le même `cron_secret` en secret de fonction : CRON_SECRET.

-- Extensions pg_cron et pg_net : à activer dans le tableau de bord (Database → Extensions).

select cron.schedule(
  'no-excuses-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
