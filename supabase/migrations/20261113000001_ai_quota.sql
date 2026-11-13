-- Quota journalier d'appels IA par utilisateur.
-- RLS activée sans aucune règle d'accès : aucun client (anon ou authenticated) ne peut lire ou modifier ses lignes.
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  count integer not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;

-- Incrémente le compteur du jour s'il est sous la limite ; réservé au serveur (service_role).
create function public.consume_ai_quota(p_user_id uuid, p_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if p_limit <= 0 then
    return false;
  end if;
  insert into public.ai_usage (user_id, day, count)
  values (p_user_id, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day)
  do update set count = public.ai_usage.count + 1
  where public.ai_usage.count < p_limit
  returning count into v_count;
  return v_count is not null;
end $$;

revoke all on function public.consume_ai_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer) to service_role;
