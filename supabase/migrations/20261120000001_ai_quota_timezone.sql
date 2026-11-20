-- Le quota d'IA se remet à zéro à minuit dans le fuseau du profil (et non à minuit UTC).
-- Un fuseau illisible retombe sur Europe/Paris : le quota ne doit jamais bloquer le coach par erreur.

create or replace function public.user_today(p_user_id uuid) returns date
language plpgsql stable security definer set search_path = public as $$
declare
  tz text;
begin
  select timezone into tz from public.profiles where user_id = p_user_id;
  return (now() at time zone coalesce(nullif(tz, ''), 'Europe/Paris'))::date;
exception when others then
  return (now() at time zone 'Europe/Paris')::date;
end $$;

revoke all on function public.user_today(uuid) from public, anon, authenticated;

create or replace function public.consume_ai_quota(p_user_id uuid, p_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if p_limit <= 0 then
    return false;
  end if;
  insert into public.ai_usage (user_id, day, count)
  values (p_user_id, public.user_today(p_user_id), 1)
  on conflict (user_id, day)
  do update set count = public.ai_usage.count + 1
  where public.ai_usage.count < p_limit
  returning count into v_count;
  return v_count is not null;
end $$;

revoke all on function public.consume_ai_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer) to service_role;

create or replace function public.get_my_ai_usage()
returns integer
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select count from public.ai_usage where user_id = auth.uid() and day = public.user_today(auth.uid())),
    0
  );
$$;

revoke all on function public.get_my_ai_usage() from public, anon;
grant execute on function public.get_my_ai_usage() to authenticated;
