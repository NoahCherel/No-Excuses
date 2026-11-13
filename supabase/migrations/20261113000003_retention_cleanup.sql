-- Nettoyage quotidien : conversations de plus de 12 mois (promis dans Confidentialité),
-- traces de relances de plus de 30 jours et compteurs IA de plus de 7 jours.
select cron.schedule(
  'no-excuses-cleanup',
  '17 3 * * *',
  $$
  delete from public.thread_items where at < to_char(now() - interval '12 months', 'YYYY-MM-DD"T"HH24:MI');
  delete from public.sent_reminders where sent_at < now() - interval '30 days';
  delete from public.ai_usage where day < (now() at time zone 'utc')::date - 7;
  $$
);
