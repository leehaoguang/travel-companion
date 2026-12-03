-- Phase 6: memory & after the trip.
--  1. travel_memories: what the app has learned about YOU (from your votes, quiz answers, trips, or notes you add),
--     each with an embedding (pgvector) so the planner can pull up the memories that matter for a request.
--  2. trips.embedding: search your trips by meaning ("temples", "street food").
--  3. trip_journals + trip_photos (+ a private Storage bucket): the travel journal written after the trip.
--  4. trip_shares + trip_copies: public, read-only trip pages that anyone can open and copy.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Travel-style memory (private to each person)
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists memory_enabled boolean not null default true;

create table public.travel_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('like', 'avoid', 'note')),
  text text not null check (char_length(text) between 2 and 200),
  -- where it came from: 'vote' | 'quiz' | 'trip' | 'you' (typed by the person)
  source text not null check (source in ('vote', 'quiz', 'trip', 'you')),
  trip_id uuid references public.trips (id) on delete cascade,
  embedding extensions.vector(768),
  created_at timestamptz not null default now(),
  unique (user_id, kind, text)
);
create index travel_memories_user_idx on public.travel_memories (user_id, created_at desc);
create index travel_memories_embedding_idx on public.travel_memories
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.travel_memories enable row level security;
create policy "own memories" on public.travel_memories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.travel_memories to authenticated;

-- The memories most related to a request (cosine similarity), only ever your own (security invoker → RLS).
create or replace function public.match_memories(query_embedding extensions.vector(768), match_count int default 8)
returns table (id uuid, kind text, text text, source text, similarity float)
language sql stable security invoker set search_path = ''
as $$
  select m.id, m.kind, m.text, m.source, 1 - (m.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.travel_memories m
  where m.user_id = (select auth.uid()) and m.embedding is not null
  order by m.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;
revoke all on function public.match_memories(extensions.vector, int) from public, anon;
grant execute on function public.match_memories(extensions.vector, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Search your trips by meaning
-- ---------------------------------------------------------------------------
alter table public.trips add column if not exists embedding extensions.vector(768);

create or replace function public.search_trips(query_embedding extensions.vector(768), match_count int default 10)
returns table (id uuid, similarity float)
language sql stable security invoker set search_path = ''
as $$
  select t.id, 1 - (t.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.trips t
  where t.embedding is not null
  order by t.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 30);
$$;
revoke all on function public.search_trips(extensions.vector, int) from public, anon;
grant execute on function public.search_trips(extensions.vector, int) to authenticated;

-- Members may store the trip's search embedding (computed on the server); nothing else changes.
create or replace function public.set_trip_embedding(p_trip uuid, p_embedding extensions.vector(768))
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_trip_member(p_trip) then raise exception 'not a member'; end if;
  update public.trips set embedding = p_embedding where id = p_trip;
end; $$;
revoke all on function public.set_trip_embedding(uuid, extensions.vector) from public, anon;
grant execute on function public.set_trip_embedding(uuid, extensions.vector) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Journal and photos (trip members only)
-- ---------------------------------------------------------------------------
create table public.trip_journals (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  content jsonb not null,
  written_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.trip_journals enable row level security;
create policy "members read the journal" on public.trip_journals for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members write the journal" on public.trip_journals for insert to authenticated
  with check (written_by = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "members rewrite the journal" on public.trip_journals for update to authenticated
  using (public.is_trip_member(trip_id)) with check (written_by = (select auth.uid()) and public.is_trip_member(trip_id));
grant select, insert, update on public.trip_journals to authenticated;

create table public.trip_photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  path text not null unique check (path like trip_id::text || '/%'),
  taken_at timestamptz,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  day int check (day is null or day > 0),
  place_name text check (place_name is null or char_length(place_name) <= 120),
  caption text check (caption is null or char_length(caption) <= 200),
  width int,
  height int,
  created_at timestamptz not null default now()
);
create index trip_photos_trip_idx on public.trip_photos (trip_id, taken_at);
alter table public.trip_photos enable row level security;
create policy "members see photos" on public.trip_photos for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members add their photos" on public.trip_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "uploader edits their photos" on public.trip_photos for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "uploader or owner removes photos" on public.trip_photos for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_trip_owner(trip_id));
grant select, insert, update, delete on public.trip_photos to authenticated;

-- Private bucket: files live at "<trip id>/<file>", readable only by that trip's members. Max 4 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 4194304, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy "trip members read trip photos" on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos'
    and public.is_trip_member(nullif(split_part(name, '/', 1), '')::uuid));
create policy "trip members upload trip photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-photos'
    and public.is_trip_member(nullif(split_part(name, '/', 1), '')::uuid));
create policy "uploader or owner deletes trip photos" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-photos'
    and (owner_id = (select auth.uid())::text or public.is_trip_owner(nullif(split_part(name, '/', 1), '')::uuid)));

-- ---------------------------------------------------------------------------
-- 4. Public trip pages
-- ---------------------------------------------------------------------------
-- A share is a moderated SNAPSHOT of the trip, not the live trip: later edits (and people's names, votes,
-- spending) never leak. Only the server writes snapshots, after its moderation check (service key);
-- the owner can always take a page down.
create table public.trip_shares (
  slug text primary key check (slug ~ '^[a-z0-9-]{6,80}$'),
  trip_id uuid not null unique references public.trips (id) on delete cascade,
  snapshot jsonb not null,
  journal jsonb,
  title text not null,
  destination text,
  days int not null,
  published_at timestamptz not null default now()
);
create index trip_shares_recent_idx on public.trip_shares (published_at desc);
alter table public.trip_shares enable row level security;
create policy "anyone reads public trips" on public.trip_shares for select to anon, authenticated using (true);
create policy "owner takes it down" on public.trip_shares for delete to authenticated
  using (public.is_trip_owner(trip_id));
grant select on public.trip_shares to anon, authenticated;
grant delete on public.trip_shares to authenticated;

-- Who copied which public trip (one row per person, so the count can't be inflated).
create table public.trip_copies (
  slug text not null references public.trip_shares (slug) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  copied_at timestamptz not null default now(),
  primary key (slug, user_id)
);
alter table public.trip_copies enable row level security;
create policy "see your own copies" on public.trip_copies for select to authenticated
  using (user_id = (select auth.uid()));
create policy "record your copy" on public.trip_copies for insert to authenticated
  with check (user_id = (select auth.uid()));
grant select, insert on public.trip_copies to authenticated;

create or replace function public.copy_count(p_slug text)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.trip_copies where slug = p_slug;
$$;
revoke all on function public.copy_count(text) from public;
grant execute on function public.copy_count(text) to anon, authenticated;

-- "Forget this": a learned memory the person removed stays forgotten (it isn't re-learned from the same votes).
alter table public.travel_memories add column if not exists dismissed boolean not null default false;
create or replace function public.match_memories(query_embedding extensions.vector(768), match_count int default 8)
returns table (id uuid, kind text, text text, source text, similarity float)
language sql stable security invoker set search_path = ''
as $$
  select m.id, m.kind, m.text, m.source, 1 - (m.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.travel_memories m
  where m.user_id = (select auth.uid()) and m.embedding is not null and not m.dismissed
  order by m.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

-- Explore page and sitemap: recent public trips with how many people copied each (counts only, never who).
create or replace function public.list_public_trips(p_limit int default 30, p_query text default null)
returns table (slug text, title text, destination text, days int, published_at timestamptz, copies int)
language sql stable security definer set search_path = '' as $$
  select s.slug, s.title, s.destination, s.days, s.published_at,
    (select count(*)::int from public.trip_copies c where c.slug = s.slug)
  from public.trip_shares s
  where p_query is null or p_query = ''
    or s.title ilike '%' || p_query || '%' or s.destination ilike '%' || p_query || '%'
  order by s.published_at desc
  limit least(greatest(p_limit, 1), 1000);
$$;
revoke all on function public.list_public_trips(int, text) from public;
grant execute on function public.list_public_trips(int, text) to anon, authenticated;

-- The server publishes moderated pages with the secret key (service_role). Tables made through the
-- Management API get no grants by default, so give it exactly what publishing needs.
grant select, insert, update, delete on public.trip_shares to service_role;
