-- Phase 2: include place ids (for votes) and the owner id in get_trip.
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
    'ownerId', t.owner_id,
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

