-- Phase 4: fair group planning.
--  * trip_preferences: each traveller's taste-quiz answers for a trip (pace, budget, interests, dealbreakers)
--  * trip_proposals:   AI re-plans suggested by any member; only the owner can apply one (owner-approved edits)
--  * places gain for_whom (who a stop is for) and optional (skippable pricier extras)

alter table public.places
  add column if not exists for_whom text[] not null default '{}',
  add column if not exists optional boolean not null default false;

-- ---------------------------------------------------------------------------
-- Taste quiz answers
-- ---------------------------------------------------------------------------
create table public.trip_preferences (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  pace text not null default 'balanced' check (pace in ('relaxed', 'balanced', 'packed')),
  daily_budget numeric(14, 2) check (daily_budget is null or daily_budget >= 0),
  interests jsonb not null default '{}'::jsonb check (jsonb_typeof(interests) = 'object'),
  dealbreakers text[] not null default '{}' check (cardinality(dealbreakers) <= 8),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
alter table public.trip_preferences enable row level security;
create policy "members see the group's tastes" on public.trip_preferences for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members answer for themselves" on public.trip_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "members change their answers" on public.trip_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "members remove their answers" on public.trip_preferences for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Suggested re-plans
-- ---------------------------------------------------------------------------
create table public.trip_proposals (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  instruction text check (instruction is null or char_length(instruction) <= 300),
  itinerary jsonb not null,
  fairness_before int,
  fairness_after int,
  status text not null default 'pending' check (status in ('pending', 'applied', 'dismissed')),
  created_at timestamptz not null default now()
);
create index trip_proposals_trip_idx on public.trip_proposals (trip_id, created_at desc);
alter table public.trip_proposals enable row level security;
create policy "members see suggestions" on public.trip_proposals for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members suggest" on public.trip_proposals for insert to authenticated
  with check (created_by = (select auth.uid()) and status = 'pending' and public.is_trip_member(trip_id));
-- Only dismissing goes through UPDATE; applying goes through apply_proposal() below.
create policy "author or owner dismisses" on public.trip_proposals for update to authenticated
  using (created_by = (select auth.uid()) or public.is_trip_owner(trip_id))
  with check (status = 'dismissed');

-- ---------------------------------------------------------------------------
-- Writing a plan's days and places (shared by save_trip and apply_proposal)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.insert_trip_days(p_trip uuid, itinerary jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day uuid;
  d jsonb;
  p jsonb;
  i int;
begin
  for d in select * from jsonb_array_elements(itinerary -> 'days') loop
    insert into public.trip_days (trip_id, day_number, summary)
    values (p_trip, (d ->> 'day')::int, d ->> 'title')
    returning id into v_day;

    i := 0;
    for p in select * from jsonb_array_elements(d -> 'places') loop
      insert into public.places (
        trip_day_id, position, name, category, notes, osm_id, location, coords_source,
        start_time, duration_minutes, est_cost, for_whom, optional
      ) values (
        v_day, i, p ->> 'name', p ->> 'category', p ->> 'note', p ->> 'osmId',
        case when jsonb_typeof(p -> 'coords') = 'array' then
          extensions.st_setsrid(
            extensions.st_makepoint((p -> 'coords' ->> 0)::float8, (p -> 'coords' ->> 1)::float8), 4326
          )::extensions.geography
        end,
        p ->> 'coordsSource',
        (p ->> 'time')::time,
        (p ->> 'durationMinutes')::int,
        (p ->> 'estCost')::numeric,
        coalesce(array(select jsonb_array_elements_text(
          case when jsonb_typeof(p -> 'forWhom') = 'array' then p -> 'forWhom' else '[]'::jsonb end)), '{}'),
        coalesce((p ->> 'optional')::boolean, false)
      );
      i := i + 1;
    end loop;
  end loop;
end;
$$;
revoke all on function private.insert_trip_days(uuid, jsonb) from public, anon;
grant execute on function private.insert_trip_days(uuid, jsonb) to authenticated;

create or replace function private.trip_extras(itinerary jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'tips', coalesce(itinerary -> 'tips', '[]'::jsonb),
    'center', itinerary -> 'center',
    'stats', itinerary -> 'stats',
    'countryCode', itinerary -> 'countryCode',
    'groupNote', itinerary -> 'groupNote'
  );
$$;
grant execute on function private.trip_extras(jsonb) to authenticated;

create or replace function public.save_trip(itinerary jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(itinerary -> 'days', '[]'::jsonb)) = 0 then
    raise exception 'itinerary has no days' using errcode = '22023';
  end if;

  insert into public.trips (title, destination, budget_amount, budget_currency, start_date, end_date, preferences)
  values (
    left(itinerary ->> 'title', 200),
    itinerary ->> 'destination',
    nullif(itinerary ->> 'budgetTotal', '')::numeric,
    itinerary ->> 'currency',
    nullif(itinerary ->> 'startDate', '')::date,
    nullif(itinerary ->> 'startDate', '')::date + (jsonb_array_length(itinerary -> 'days') - 1),
    private.trip_extras(itinerary)
  )
  returning id into v_trip;

  perform private.insert_trip_days(v_trip, itinerary);
  return v_trip;
end;
$$;

-- Owner applies a suggestion: the trip's days and places are replaced in one transaction.
-- Votes survive for stops that are still in the new plan (matched by name).
-- SECURITY DEFINER because it re-creates other members' votes; it checks ownership itself.
create or replace function public.apply_proposal(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
  v_it jsonb;
begin
  select trip_id, itinerary into v_trip, v_it
    from public.trip_proposals where id = p_id and status = 'pending';
  if v_trip is null then
    raise exception 'suggestion not found or already handled' using errcode = '22023';
  end if;
  if not exists (select 1 from public.trips t where t.id = v_trip and t.owner_id = (select auth.uid())) then
    raise exception 'only the trip owner can apply suggestions' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(v_it -> 'days', '[]'::jsonb)) = 0 then
    raise exception 'itinerary has no days' using errcode = '22023';
  end if;

  create temporary table kept_votes on commit drop as
    select lower(p.name) as name, v.user_id, v.value
      from public.place_votes v join public.places p on p.id = v.place_id
     where v.trip_id = v_trip;

  delete from public.trip_days where trip_id = v_trip; -- cascades to places and their votes

  update public.trips set
    title = left(v_it ->> 'title', 200),
    budget_amount = nullif(v_it ->> 'budgetTotal', '')::numeric,
    start_date = nullif(v_it ->> 'startDate', '')::date,
    end_date = nullif(v_it ->> 'startDate', '')::date + (jsonb_array_length(v_it -> 'days') - 1),
    preferences = private.trip_extras(v_it)
  where id = v_trip;

  perform private.insert_trip_days(v_trip, v_it);

  insert into public.place_votes (place_id, trip_id, user_id, value)
  select distinct on (p.id, k.user_id) p.id, v_trip, k.user_id, k.value
    from public.places p
    join public.trip_days d on d.id = p.trip_day_id and d.trip_id = v_trip
    join kept_votes k on k.name = lower(p.name)
    join public.trip_members m on m.trip_id = v_trip and m.user_id = k.user_id;

  update public.trip_proposals set status = 'applied' where id = p_id;
  return v_trip;
end;
$$;
revoke all on function public.apply_proposal(uuid) from public, anon;
grant execute on function public.apply_proposal(uuid) to authenticated;

create or replace function public.get_trip(trip_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id,
    'ownerId', t.owner_id,
    'createdAt', t.created_at,
    'title', t.title,
    'destination', t.destination,
    'currency', coalesce(t.budget_currency, 'USD'),
    'budgetTotal', t.budget_amount,
    'startDate', t.start_date,
    'countryCode', t.preferences -> 'countryCode',
    'tips', coalesce(t.preferences -> 'tips', '[]'::jsonb),
    'groupNote', t.preferences -> 'groupNote',
    'center', t.preferences -> 'center',
    'stats', t.preferences -> 'stats',
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day_number,
        'title', coalesce(d.summary, ''),
        'places', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'category', coalesce(p.category, 'sight'),
            'time', to_char(p.start_time, 'HH24:MI'),
            'durationMinutes', coalesce(p.duration_minutes, 60),
            'estCost', coalesce(p.est_cost, 0),
            'note', coalesce(p.notes, ''),
            'approxLat', coalesce(extensions.st_y(p.location::extensions.geometry), 0),
            'approxLng', coalesce(extensions.st_x(p.location::extensions.geometry), 0),
            'coords', case when p.location is null then null else jsonb_build_array(
              extensions.st_x(p.location::extensions.geometry), extensions.st_y(p.location::extensions.geometry)) end,
            'coordsSource', p.coords_source,
            'osmId', p.osm_id,
            'forWhom', to_jsonb(p.for_whom),
            'optional', p.optional
          ) order by p.position)
          from public.places p where p.trip_day_id = d.id
        ), '[]'::jsonb)
      ) order by d.day_number)
      from public.trip_days d where d.trip_id = t.id
    ), '[]'::jsonb)
  )
  from public.trips t
  where t.id = trip_id;
$$;

grant select, insert, update, delete on public.trip_preferences to authenticated;
grant select, insert, update on public.trip_proposals to authenticated;

alter publication supabase_realtime add table public.trip_preferences, public.trip_proposals;
alter table public.trip_preferences replica identity full;
alter table public.trip_proposals replica identity full;
