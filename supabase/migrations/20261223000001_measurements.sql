-- Poids et mensurations (facultatif) : une ligne par jour et par personne, chacun ne voit que les siennes.
-- Les photos du physique n'ont pas de table : elles restent sur l'appareil.
-- La suppression du compte emporte ces lignes (cascade). Aucune fonction serveur ne les lit.
create table public.measurements (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  date date not null,
  data jsonb not null,
  primary key (user_id, id)
);
create index measurements_user_date on public.measurements (user_id, date);

alter table public.measurements enable row level security;
create policy "propriétaire" on public.measurements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.measurements from public, anon;
grant select, insert, update, delete on public.measurements to authenticated;
