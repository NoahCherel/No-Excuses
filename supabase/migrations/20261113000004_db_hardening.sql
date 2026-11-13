-- Durcissement de la base :
-- 1. sent_reminders n'est lue et écrite que par l'Edge Function tick (service_role).
--    Sans politique RLS client, un utilisateur ne peut pas supprimer ses lignes pour redéclencher des relances.
-- 2. Révocation explicite sur la fonction trigger security definer handle_new_user().

drop policy if exists "propriétaire" on public.sent_reminders;
revoke all on function public.handle_new_user() from public, anon, authenticated;
