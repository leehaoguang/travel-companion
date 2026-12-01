-- Row Level Security only *narrows* access a role already has. Tables created through the
-- Management API got no grants for the API roles, so signed-in users could do nothing at all.
-- Grant the minimum; the RLS policies from the first migration still limit users to their own rows.

grant usage on schema public to anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, update, delete on public.trip_days to authenticated;
grant select, insert, update, delete on public.places to authenticated;

-- Guests get nothing on these tables (anon is intentionally absent).
