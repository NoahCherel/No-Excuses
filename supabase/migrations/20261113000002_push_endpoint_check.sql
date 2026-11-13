-- Validation des adresses de notification Web Push (NOT VALID pour ne pas bloquer sur d'anciennes lignes).
alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_check
  check (endpoint ~ '^https://([a-z0-9.-]+\.push\.apple\.com|fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/')
  not valid;
