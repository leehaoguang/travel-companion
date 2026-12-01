-- Phase 0 schema: profiles, trips, trip_days, places.
-- Every table has Row Level Security: users only ever see their own rows.

create extension if not exists postgis with schema extensions;

-- Profiles: one row per auth user, created automatically on sign-up.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  home_currency text not null default 'USD',
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trips
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  destination text,
  start_date date,
  end_date date,
  budget_amount numeric(12, 2),
  budget_currency text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index trips_owner_idx on public.trips (owner_id, updated_at desc);

create table public.trip_days (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day_number int not null check (day_number > 0),
  date date,
  summary text,
  unique (trip_id, day_number)
);

create table public.places (
  id uuid primary key default gen_random_uuid(),
  trip_day_id uuid not null references public.trip_days (id) on delete cascade,
  position int not null default 0,
  name text not null,
  category text,
  notes text,
  osm_id text,
  location extensions.geography(point, 4326),
  start_time time,
  duration_minutes int check (duration_minutes is null or duration_minutes >= 0),
  est_cost numeric(12, 2)
);
create index places_day_idx on public.places (trip_day_id, position);
create index places_location_idx on public.places using gist (location);

-- updated_at bookkeeping
create function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create trigger trips_touch before update on public.trips
  for each row execute function public.touch_updated_at();

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_days enable row level security;
alter table public.places enable row level security;

create policy "own profile: read" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "own trips" on public.trips for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "days of own trips" on public.trip_days for all to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())));

create policy "places of own trips" on public.places for all to authenticated
  using (exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.owner_id = (select auth.uid())))
  with check (exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.owner_id = (select auth.uid())));

-- Keep-alive target for the scheduled GitHub Action (free projects pause after ~7 idle days).
create table public.heartbeat (id int primary key default 1 check (id = 1), beat_at timestamptz not null default now());
insert into public.heartbeat default values;
alter table public.heartbeat enable row level security;
create function public.heartbeat() returns timestamptz
language sql security definer set search_path = '' as $$
  update public.heartbeat set beat_at = now() where id = 1 returning beat_at;
$$;
revoke all on function public.heartbeat() from public, anon, authenticated;
grant execute on function public.heartbeat() to anon;
