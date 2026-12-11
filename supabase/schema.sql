-- Beta — šema baze (Supabase / PostgreSQL). Pokreće je tools/server.py; može se pokretati više puta.
-- Podaci: jedan dnevnik (porodica). Uloge: unos (pacijent), prati (porodica), admin (unos + prati, test).

create extension if not exists pg_net;

-- Članovi porodice (nalog = auth.users)
create table if not exists public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('unos', 'prati', 'admin')),
  prefs jsonb not null default '{}'::jsonb,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);

-- Dnevnik: jedan red po danu (isti oblik kao u aplikaciji: bg, ins, uh, extra, misc)
create table if not exists public.days (
  date date primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members(id) on delete set null
);

-- Ostali dokumenti: therapy, weeks, foods, profile
create table if not exists public.docs (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members(id) on delete set null
);

-- Push pretplate (jedan red po uređaju)
create table if not exists public.push_subs (
  endpoint text primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  last_ok timestamptz,
  fails int not null default 0
);

-- Šta se desilo (unosi, alarmi, podsetnici) — vidi cela porodica
create table if not exists public.activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  member_id uuid references public.members(id) on delete set null,
  kind text not null,
  title text,
  body text,
  data jsonb
);
create index if not exists activity_at on public.activity (at desc);

-- Interno: jednom poslata obaveštenja i tajne vrednosti za okidače (nedostupno aplikaciji)
create table if not exists public.sent_log (key text primary key, at timestamptz not null default now());
create table if not exists public.app_secrets (name text primary key, value text not null);
-- Obaveštenja zadržana tokom tihih sati (stižu zbirno kad tihi sati prođu)
create table if not exists public.push_held (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  at timestamptz not null default now(),
  kind text,
  title text not null,
  body text
);
create index if not exists push_held_member on public.push_held (member_id);

-- Uloga prijavljenog korisnika (null = nije član)
create or replace function public.beta_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where id = auth.uid()
$$;

-- Vreme i autor izmene
create or replace function public.beta_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
drop trigger if exists beta_stamp on public.days;
create trigger beta_stamp before insert or update on public.days for each row execute function public.beta_stamp();
drop trigger if exists beta_stamp on public.docs;
create trigger beta_stamp before insert or update on public.docs for each row execute function public.beta_stamp();

-- Pravila pristupa (RLS)
alter table public.members enable row level security;
alter table public.days enable row level security;
alter table public.docs enable row level security;
alter table public.push_subs enable row level security;
alter table public.activity enable row level security;
alter table public.sent_log enable row level security;
alter table public.app_secrets enable row level security;
alter table public.push_held enable row level security;

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.beta_role() is not null);
drop policy if exists members_self on public.members;
create policy members_self on public.members for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.members from authenticated, anon;
grant update (prefs, last_seen) on public.members to authenticated;

drop policy if exists days_read on public.days;
create policy days_read on public.days for select to authenticated using (public.beta_role() is not null);
drop policy if exists days_ins on public.days;
create policy days_ins on public.days for insert to authenticated with check (public.beta_role() in ('unos', 'admin'));
drop policy if exists days_upd on public.days;
create policy days_upd on public.days for update to authenticated using (public.beta_role() in ('unos', 'admin')) with check (public.beta_role() in ('unos', 'admin'));

drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated using (public.beta_role() is not null);
drop policy if exists docs_ins on public.docs;
create policy docs_ins on public.docs for insert to authenticated with check (public.beta_role() in ('unos', 'admin'));
drop policy if exists docs_upd on public.docs;
create policy docs_upd on public.docs for update to authenticated using (public.beta_role() in ('unos', 'admin')) with check (public.beta_role() in ('unos', 'admin'));

drop policy if exists subs_own on public.push_subs;
create policy subs_own on public.push_subs for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid() and public.beta_role() is not null);

drop policy if exists activity_read on public.activity;
create policy activity_read on public.activity for select to authenticated using (public.beta_role() is not null);

revoke all on public.sent_log, public.app_secrets, public.push_held from anon, authenticated;
revoke all on public.members, public.days, public.docs, public.push_subs, public.activity from anon;

-- Promena dana → funkcija „push" (alarmi i obaveštenja porodici)
create or replace function public.beta_day_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text; u text;
begin
  if tg_op = 'UPDATE' and old.data = new.data then return new; end if;
  select value into s from public.app_secrets where name = 'push_secret';
  select value into u from public.app_secrets where name = 'push_url';
  if s is null or u is null then return new; end if;
  perform net.http_post(
    url := u,
    body := jsonb_build_object('type', 'day', 'date', new.date, 'by', new.updated_by,
                               'old', case when tg_op = 'UPDATE' then old.data else null end, 'new', new.data),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-beta-secret', s),
    timeout_milliseconds := 8000);
  return new;
end $$;
drop trigger if exists beta_day_notify on public.days;
create trigger beta_day_notify after insert or update on public.days for each row execute function public.beta_day_notify();

-- Promene uživo u aplikaciji (Realtime)
do $$
declare t text;
begin
  foreach t in array array['days', 'docs', 'activity', 'members'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
