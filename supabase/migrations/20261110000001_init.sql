-- No Excuses : schéma initial. Une ligne par utilisateur, et chacun ne voit que ses données (RLS).
-- Les objets métier (séance, élément du fil, observation…) sont stockés tels quels en JSON (`data`),
-- avec quelques colonnes en clair pour les requêtes du serveur (relances, transitions automatiques).

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  first_name text not null default '',
  sport_goal text not null default 'Autre',
  gym text not null default '',
  duration_min integer not null default 60,
  signup_date date,
  timezone text not null default 'Europe/Paris',
  onboarded boolean not null default false,
  first_day boolean not null default true,
  commitment jsonb,
  program jsonb not null default '[]',
  goals jsonb not null default '[]',
  pauses jsonb not null default '[]',
  pause jsonb,
  coach jsonb,
  notifications jsonb,
  verification jsonb,
  updated_at timestamptz not null default now()
);

create table public.sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  date date not null,
  status text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index sessions_user_date on public.sessions (user_id, date);

create table public.thread_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  at text not null,
  data jsonb not null,
  primary key (user_id, id)
);
create index thread_items_user_at on public.thread_items (user_id, at);

create table public.memories (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null,
  primary key (user_id, id)
);

create table public.templates (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  position integer not null default 0,
  data jsonb not null,
  primary key (user_id, id)
);

create table public.custom_exercises (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null,
  primary key (user_id, id)
);

-- Appareils qui reçoivent les relances (Web Push).
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Relances déjà parties : jamais deux fois la même.
create table public.sent_reminders (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, session_id, key)
);

-- Sécurité : chacun ne lit et n'écrit que ses lignes.
do $$
declare t text;
begin
  foreach t in array array['profiles','sessions','thread_items','memories','templates','custom_exercises','push_subscriptions','sent_reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "propriétaire" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Un profil vide est créé à l'inscription ; l'onboarding le remplit.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Suppression du compte par l'utilisateur lui-même : tout part en cascade.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
