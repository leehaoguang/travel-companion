-- Phase 1: save an AI itinerary as a trip, and load it back, in single database calls.
-- Both functions are SECURITY INVOKER, so Row Level Security still decides what the caller can touch.

alter table public.places add column if not exists coords_source text
  check (coords_source is null or coords_source in ('osm', 'ai'));

-- Save a whole itinerary (the app's `Itinerary` JSON) atomically. Returns the new trip id.
create or replace function public.save_trip(itinerary jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip uuid;
  v_day uuid;
  d jsonb;
  p jsonb;
  i int;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(itinerary -> 'days', '[]'::jsonb)) = 0 then
    raise exception 'itinerary has no days' using errcode = '22023';
  end if;

  insert into public.trips (title, destination, budget_amount, budget_currency, preferences)
  values (
    left(itinerary ->> 'title', 200),
    itinerary ->> 'destination',
    nullif(itinerary ->> 'budgetTotal', '')::numeric,
    itinerary ->> 'currency',
    jsonb_build_object(
      'tips', coalesce(itinerary -> 'tips', '[]'::jsonb),
      'center', itinerary -> 'center',
      'stats', itinerary -> 'stats'
    )
  )
  returning id into v_trip;

  for d in select * from jsonb_array_elements(itinerary -> 'days') loop
    insert into public.trip_days (trip_id, day_number, summary)
    values (v_trip, (d ->> 'day')::int, d ->> 'title')
    returning id into v_day;

    i := 0;
    for p in select * from jsonb_array_elements(d -> 'places') loop
      insert into public.places (
        trip_day_id, position, name, category, notes, osm_id, location, coords_source,
        start_time, duration_minutes, est_cost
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
        (p ->> 'estCost')::numeric
      );
      i := i + 1;
    end loop;
  end loop;

  return v_trip;
end;
$$;

-- Load a trip back in the app's `Itinerary` JSON shape (null if it doesn't exist or isn't yours).
create or replace function public.get_trip(trip_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id,
    'createdAt', t.created_at,
    'title', t.title,
    'destination', t.destination,
    'currency', coalesce(t.budget_currency, 'USD'),
    'budgetTotal', t.budget_amount,
    'tips', coalesce(t.preferences -> 'tips', '[]'::jsonb),
    'center', t.preferences -> 'center',
    'stats', t.preferences -> 'stats',
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day_number,
        'title', coalesce(d.summary, ''),
        'places', coalesce((
          select jsonb_agg(jsonb_build_object(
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
            'osmId', p.osm_id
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

revoke all on function public.save_trip(jsonb) from public, anon;
grant execute on function public.save_trip(jsonb) to authenticated;
revoke all on function public.get_trip(uuid) from public, anon;
grant execute on function public.get_trip(uuid) to authenticated;
