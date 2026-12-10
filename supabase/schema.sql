-- Huur in Hengelo — databaseschema voor Supabase (Postgres)
-- Uitvoeren in: Supabase dashboard → SQL Editor → New query → plakken → Run.
-- Veilig om opnieuw te draaien voor tabellen/functies (create or replace / if not exists).

-- ─────────────────────────────────────────────────────────────
-- Profielen
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone        text,
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Automatisch een profiel aanmaken bij registratie
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- ─────────────────────────────────────────────────────────────
-- Panden
-- ─────────────────────────────────────────────────────────────
create table if not exists public.properties (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references auth.users(id) on delete cascade,
  title               text not null check (char_length(title) between 5 and 120),
  category            text not null check (category in
                        ('woning','appartement','kamer','kantoor','bedrijfsruimte','winkel','opslag','overig')),
  city                text not null default 'Hengelo',
  postcode            text,
  street              text,
  show_address        boolean not null default true,
  description         text not null check (char_length(description) <= 5000),
  selection_criteria  text check (char_length(selection_criteria) <= 2000),
  rent_price          numeric(10,2) check (rent_price is null or rent_price >= 0),
  price_note          text,                          -- bv. 'excl. servicekosten', 'excl. btw'
  surface_m2          integer check (surface_m2 is null or surface_m2 > 0),
  rooms               integer check (rooms is null or rooms >= 0),
  status              text not null default 'verhuurd'
                        check (status in ('beschikbaar','binnenkort','verhuurd')),
  available_from      date,
  photos              text[] not null default '{}',
  exterior_only       boolean not null default false,  -- verhuurder verklaart: alleen buitenfoto's (bewoonde woning)
  moderation          text not null default 'pending'
                        check (moderation in ('pending','approved','rejected')),
  moderation_note     text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- bewoonde woonruimte: alleen buitenfoto's (privacy zittende huurder)
  constraint exterior_photos_when_occupied check (
    category not in ('woning','appartement','kamer') or status = 'beschikbaar'
    or cardinality(photos) = 0 or exterior_only
  ),
  -- woonruimte: selectiecriteria verplicht (Wet goed verhuurderschap)
  constraint criteria_required_for_housing check (
    category not in ('woning','appartement','kamer')
    or char_length(coalesce(selection_criteria,'')) >= 10
  )
);

create index if not exists properties_public_idx on public.properties (moderation, city, category, status);
create index if not exists properties_owner_idx  on public.properties (owner_id);

-- Moderatieregels: alleen de beheerder bepaalt 'moderation'.
-- Nieuw pand → pending. Inhoud (tekst/foto's) gewijzigd → opnieuw pending.
-- Alleen status/datum/prijs wijzigen → blijft goedgekeurd.
create or replace function public.properties_moderation_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.moderation := 'pending';
    new.moderation_note := null;
    new.owner_id := auth.uid();
  else
    new.owner_id := old.owner_id;
    new.moderation := old.moderation;
    new.moderation_note := old.moderation_note;
    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.photos is distinct from old.photos
       or new.selection_criteria is distinct from old.selection_criteria
       or new.category is distinct from old.category then
      new.moderation := 'pending';
      new.moderation_note := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists properties_moderation on public.properties;
create trigger properties_moderation
  before insert or update on public.properties
  for each row execute function public.properties_moderation_guard();

-- ─────────────────────────────────────────────────────────────
-- Shortlist (interesses)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.interests (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  contact_name  text not null check (char_length(contact_name) between 2 and 100),
  contact_email text not null,
  contact_phone text,
  message       text check (char_length(message) <= 1000),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default (now() + interval '6 months'),
  unique (property_id, user_id)
);

create index if not exists interests_property_idx on public.interests (property_id, created_at);

-- Publiek aantal actieve geïnteresseerden (zonder persoonsgegevens)
create or replace function public.interest_counts(ids uuid[])
returns table (property_id uuid, n bigint)
language sql stable security definer set search_path = public as $$
  select i.property_id, count(*)
  from public.interests i
  join public.properties p on p.id = i.property_id and p.moderation = 'approved'
  where i.property_id = any(ids) and i.expires_at > now()
  group by i.property_id;
$$;

-- Interesse verlengen met 6 maanden
create or replace function public.renew_interest(interest_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.interests set expires_at = now() + interval '6 months'
  where id = interest_id and user_id = auth.uid();
$$;

-- ─────────────────────────────────────────────────────────────
-- Meldingen
-- ─────────────────────────────────────────────────────────────
create table if not exists public.reports (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references public.properties(id) on delete cascade,
  reporter_id  uuid references auth.users(id) on delete set null default auth.uid(),
  reason       text not null check (reason in ('klopt_niet','oplichting','discriminatie','ongepast','anders')),
  details      text check (char_length(details) <= 1000),
  handled      boolean not null default false,
  created_at   timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
alter table public.profiles   enable row level security;
alter table public.properties enable row level security;
alter table public.interests  enable row level security;
alter table public.reports    enable row level security;

-- profiles
drop policy if exists "profiel lezen"   on public.profiles;
drop policy if exists "profiel wijzigen" on public.profiles;
create policy "profiel lezen" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy "profiel wijzigen" on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and is_admin = public.is_admin());

-- properties
drop policy if exists "panden lezen"     on public.properties;
drop policy if exists "pand toevoegen"   on public.properties;
drop policy if exists "pand wijzigen"    on public.properties;
drop policy if exists "pand verwijderen" on public.properties;
create policy "panden lezen" on public.properties for select
  using (moderation = 'approved' or owner_id = auth.uid() or public.is_admin());
create policy "pand toevoegen" on public.properties for insert
  to authenticated with check (owner_id = auth.uid());
create policy "pand wijzigen" on public.properties for update
  using (owner_id = auth.uid() or public.is_admin());
create policy "pand verwijderen" on public.properties for delete
  using (owner_id = auth.uid() or public.is_admin());

-- interests
drop policy if exists "interesse lezen"     on public.interests;
drop policy if exists "interesse toevoegen" on public.interests;
drop policy if exists "interesse wijzigen"  on public.interests;
drop policy if exists "interesse intrekken" on public.interests;
create policy "interesse lezen" on public.interests for select
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid())
  );
create policy "interesse toevoegen" on public.interests for insert
  to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.properties p
                where p.id = property_id and p.moderation = 'approved' and p.owner_id <> auth.uid())
  );
create policy "interesse wijzigen" on public.interests for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "interesse intrekken" on public.interests for delete
  using (user_id = auth.uid() or public.is_admin());

-- reports
drop policy if exists "melding doen"   on public.reports;
drop policy if exists "meldingen lezen" on public.reports;
drop policy if exists "melding afhandelen" on public.reports;
create policy "melding doen" on public.reports for insert
  to authenticated with check (reporter_id = auth.uid());
create policy "meldingen lezen" on public.reports for select using (public.is_admin());
create policy "melding afhandelen" on public.reports for update using (public.is_admin());

-- ─────────────────────────────────────────────────────────────
-- Opslag voor foto's
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "foto uploaden"   on storage.objects;
drop policy if exists "foto verwijderen" on storage.objects;
create policy "foto uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "foto verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────
-- Na je eerste login: maak jezelf beheerder (vervang het e-mailadres)
-- update public.profiles set is_admin = true
--   where id = (select id from auth.users where email = 'jouw@email.nl');
-- ─────────────────────────────────────────────────────────────
