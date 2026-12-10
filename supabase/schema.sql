-- Huur in Hengelo — databaseschema voor Supabase (Postgres)
-- Uitvoeren in: Supabase dashboard → SQL Editor → New query → plakken → Run.
-- Bedoeld voor een nieuw, leeg project.

-- ─────────────────────────────────────────────────────────────
-- Profielen en rollen
--   role = 'huurder'    : reageren en op shortlists staan
--   role = 'verhuurder' : daarnaast panden plaatsen (vereist naam, telefoon, akkoord huisregels)
--   is_admin = true     : beheerder (moderatie). Alleen via SQL te zetten.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  email             text,
  display_name      text,
  phone             text,
  role              text not null default 'huurder' check (role in ('huurder','verhuurder')),
  company_name      text,
  kvk               text check (kvk is null or kvk ~ '^[0-9]{8}$'),
  accepted_rules_at timestamptz,
  is_admin          boolean not null default false,
  created_at        timestamptz not null default now(),
  constraint verhuurder_complete check (
    role <> 'verhuurder'
    or (char_length(coalesce(display_name,'')) >= 2 and char_length(coalesce(phone,'')) >= 6 and accepted_rules_at is not null)
  )
);

-- Bij registratie: profiel vullen met de gegevens uit het formulier (user metadata).
-- Verhuurder wordt je alleen als naam, telefoon en akkoord huisregels zijn ingevuld; anders huurder.
-- Beheerder wordt niemand bij registratie.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wants_landlord boolean := m->>'role' = 'verhuurder'
    and char_length(coalesce(m->>'display_name','')) >= 2
    and char_length(coalesce(m->>'phone','')) >= 6
    and coalesce((m->>'accepted_rules')::boolean, false);
begin
  insert into public.profiles (id, email, display_name, phone, role, company_name, kvk, accepted_rules_at)
  values (
    new.id, new.email,
    coalesce(nullif(m->>'display_name',''), split_part(new.email, '@', 1)),
    nullif(m->>'phone',''),
    case when wants_landlord then 'verhuurder' else 'huurder' end,
    case when wants_landlord then nullif(m->>'company_name','') end,
    case when wants_landlord and (m->>'kvk') ~ '^[0-9]{8}$' then m->>'kvk' end,
    case when wants_landlord then now() end
  )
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

create or replace function public.is_verhuurder()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'verhuurder' or is_admin from public.profiles where id = auth.uid()), false);
$$;

-- Gebruikers mogen hun eigen profiel wijzigen, maar nooit zichzelf beheerder maken of hun e-mail hier aanpassen
-- en niet terug van verhuurder naar huurder (dan zouden hun panden zonder eigenaar-rol staan).
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is leeg in de SQL Editor van Supabase: daar mag alles (zo maak je jezelf beheerder)
  if auth.uid() is not null and not public.is_admin() then
    new.is_admin := old.is_admin;
    new.email := old.email;
    if old.role = 'verhuurder' then new.role := 'verhuurder'; end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ─────────────────────────────────────────────────────────────
-- Panden
-- ─────────────────────────────────────────────────────────────
create table if not exists public.properties (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references auth.users(id) on delete cascade,
  title               text not null check (char_length(title) between 3 and 200),   -- automatisch: type + adres
  category            text not null check (category in
                        ('woning','appartement','kamer','kantoor','bedrijfsruimte','winkel','opslag','overig')),
  subtype             text not null,                                                  -- bv. twee_onder_een_kap
  status              text not null default 'verhuurd' check (status in ('beschikbaar','binnenkort','verhuurd')),
  available_from      date,
  -- adres (verplicht)
  street              text not null check (char_length(street) >= 2),
  house_number        text not null check (house_number ~ '^[0-9]{1,5}$'),
  house_addition      text,
  postcode            text not null check (postcode ~ '^[1-9][0-9]{3} [A-Z]{2}$'),
  city                text not null,
  -- huur
  rent_price          numeric(10,2) check (rent_price is null or rent_price >= 0),
  price_on_request    boolean not null default false,
  service_costs       numeric(10,2) check (service_costs is null or service_costs >= 0),
  vat_applicable      boolean not null default false,
  -- kenmerken waarop gezocht/gesorteerd kan worden
  surface_m2          integer check (surface_m2 is null or surface_m2 > 0),
  plot_m2             integer check (plot_m2 is null or plot_m2 > 0),
  rooms               integer check (rooms is null or rooms >= 0),
  build_year          integer check (build_year is null or build_year between 1000 and 2100),
  energy_label        text,
  -- overige kenmerken (slaapkamers, buitenruimte, voorzieningen, ...) — zie js/fields.js
  features            jsonb not null default '{}'::jsonb,
  description         text check (char_length(description) <= 5000),
  selection_criteria  text check (char_length(selection_criteria) <= 2000),
  photos              text[] not null default '{}',
  exterior_only       boolean not null default false,
  moderation          text not null default 'pending' check (moderation in ('pending','approved','rejected')),
  moderation_note     text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint price_given check (price_on_request or rent_price is not null),
  -- bewoonde woonruimte: alleen buitenfoto's (privacy zittende huurder)
  constraint exterior_photos_when_occupied check (
    category not in ('woning','appartement','kamer') or status = 'beschikbaar'
    or cardinality(photos) = 0 or exterior_only
  )
);

create index if not exists properties_public_idx on public.properties (moderation, category, status);
create index if not exists properties_owner_idx  on public.properties (owner_id);
create index if not exists properties_postcode_idx on public.properties (postcode);

-- Moderatie: alleen de beheerder bepaalt 'moderation'.
-- Nieuw pand → pending. Adres, omschrijving of foto's gewijzigd → opnieuw pending.
-- Alleen status/prijs/kenmerken wijzigen → blijft goedgekeurd.
create or replace function public.properties_moderation_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is null or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.moderation := 'pending';
    new.moderation_note := null;
    new.owner_id := auth.uid();
  else
    new.owner_id := old.owner_id;
    new.moderation := old.moderation;
    new.moderation_note := old.moderation_note;
    if row(new.street, new.house_number, new.house_addition, new.postcode, new.city, new.category, new.subtype,
           new.description, new.photos, new.selection_criteria)
       is distinct from
       row(old.street, old.house_number, old.house_addition, old.postcode, old.city, old.category, old.subtype,
           old.description, old.photos, old.selection_criteria) then
      new.moderation := 'pending';
      new.moderation_note := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists properties_moderation on public.properties;
create trigger properties_moderation before insert or update on public.properties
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

create or replace function public.interest_counts(ids uuid[])
returns table (property_id uuid, n bigint)
language sql stable security definer set search_path = public as $$
  select i.property_id, count(*)
  from public.interests i
  join public.properties p on p.id = i.property_id and p.moderation = 'approved'
  where i.property_id = any(ids) and i.expires_at > now()
  group by i.property_id;
$$;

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

-- profiles: eigen profiel lezen/wijzigen; beheerder ziet alles
drop policy if exists "profiel lezen"    on public.profiles;
drop policy if exists "profiel wijzigen" on public.profiles;
create policy "profiel lezen" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiel wijzigen" on public.profiles for update using (id = auth.uid() or public.is_admin());

-- properties: iedereen ziet goedgekeurde panden; alleen verhuurders plaatsen
drop policy if exists "panden lezen"     on public.properties;
drop policy if exists "pand toevoegen"   on public.properties;
drop policy if exists "pand wijzigen"    on public.properties;
drop policy if exists "pand verwijderen" on public.properties;
create policy "panden lezen" on public.properties for select
  using (moderation = 'approved' or owner_id = auth.uid() or public.is_admin());
create policy "pand toevoegen" on public.properties for insert to authenticated
  with check (owner_id = auth.uid() and public.is_verhuurder());
create policy "pand wijzigen" on public.properties for update
  using (owner_id = auth.uid() or public.is_admin());
create policy "pand verwijderen" on public.properties for delete
  using (owner_id = auth.uid() or public.is_admin());

-- interests: iedere ingelogde gebruiker mag reageren (niet op eigen pand)
drop policy if exists "interesse lezen"     on public.interests;
drop policy if exists "interesse toevoegen" on public.interests;
drop policy if exists "interesse wijzigen"  on public.interests;
drop policy if exists "interesse intrekken" on public.interests;
create policy "interesse lezen" on public.interests for select
  using (user_id = auth.uid() or public.is_admin()
         or exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()));
create policy "interesse toevoegen" on public.interests for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from public.properties p
                          where p.id = property_id and p.moderation = 'approved' and p.owner_id <> auth.uid()));
create policy "interesse wijzigen" on public.interests for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "interesse intrekken" on public.interests for delete
  using (user_id = auth.uid() or public.is_admin());

-- reports
drop policy if exists "melding doen"       on public.reports;
drop policy if exists "meldingen lezen"    on public.reports;
drop policy if exists "melding afhandelen" on public.reports;
create policy "melding doen" on public.reports for insert to authenticated with check (reporter_id = auth.uid());
create policy "meldingen lezen" on public.reports for select using (public.is_admin());
create policy "melding afhandelen" on public.reports for update using (public.is_admin());

-- ─────────────────────────────────────────────────────────────
-- Opslag voor foto's (alleen verhuurders uploaden, in hun eigen map)
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "foto uploaden"    on storage.objects;
drop policy if exists "foto verwijderen" on storage.objects;
create policy "foto uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_verhuurder());
create policy "foto verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────
-- Eenmalig, na het aanmaken van je eigen account: maak jezelf beheerder (vervang het e-mailadres).
-- Daarna wijs je andere beheerders aan via Beheer → Gebruikers op de site.
-- update public.profiles set is_admin = true where email = 'jouw@email.nl';
-- ─────────────────────────────────────────────────────────────
