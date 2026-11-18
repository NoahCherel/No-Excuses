-- Lecture seule de sa propre consommation journalière d'IA (Paramètres > Fournisseur d'IA).
-- Aucune politique client n'est ouverte sur public.ai_usage : seule cette fonction lit le compteur du jour.

create or replace function public.get_my_ai_usage()
returns integer
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select count from public.ai_usage where user_id = auth.uid() and day = (now() at time zone 'utc')::date),
    0
  );
$$;

revoke all on function public.get_my_ai_usage() from public, anon;
grant execute on function public.get_my_ai_usage() to authenticated;
