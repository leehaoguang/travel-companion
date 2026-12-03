-- Security test for Phase 6 (run inside a transaction that is ROLLED BACK; leaves no data).
-- A = owner, B = invited friend, C = stranger, plus an anonymous visitor. Fails loudly on the first broken rule.
begin;
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-00000000a001','rls-a@example.com','{"full_name":"Alice"}','authenticated','authenticated'),
  ('00000000-0000-0000-0000-00000000b002','rls-b@example.com','{"full_name":"Bob"}','authenticated','authenticated'),
  ('00000000-0000-0000-0000-00000000c003','rls-c@example.com','{"full_name":"Carol"}','authenticated','authenticated');
set local role authenticated;
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000a001';
  b uuid := '00000000-0000-0000-0000-00000000b002';
  c uuid := '00000000-0000-0000-0000-00000000c003';
  v extensions.vector := array_fill(0.1::real, array[768])::extensions.vector;
  trip uuid; tok uuid; n int;
begin
  -- A saves a trip and a memory; B joins with an invite
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  trip := public.save_trip('{"title":"Kyoto","destination":"Kyoto, Japan","currency":"JPY","budgetTotal":null,"tips":[],"center":[135.76,35.01],"stats":{"places":1,"located":1,"approximate":0,"estTotal":500},"days":[{"day":1,"title":"D1","places":[{"name":"Kinkaku-ji","category":"sight","time":"09:00","durationMinutes":60,"estCost":500,"note":"","approxLat":35.04,"approxLng":135.73,"coords":[135.73,35.04],"coordsSource":"osm","osmId":null}]}]}'::jsonb);
  insert into public.travel_memories (kind, text, source, embedding) values ('note', 'Eats vegetarian', 'you', v);
  perform public.set_trip_embedding(trip, v);
  insert into public.trip_invites (trip_id) values (trip) returning token into tok;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_trip(tok);

  -- 1. Memories are private: B sees none of A's, can't recall them, and can't write one for A
  select count(*) into n from public.travel_memories;
  if n <> 0 then raise exception 'FAIL: someone else''s memories are visible'; end if;
  select count(*) into n from public.match_memories(v, 5);
  if n <> 0 then raise exception 'FAIL: match_memories returned someone else''s memories'; end if;
  begin
    insert into public.travel_memories (user_id, kind, text, source) values (a, 'like', 'Planted', 'you');
    raise exception 'FAIL: wrote a memory for someone else';
  exception when insufficient_privilege then null;
  end;

  -- 2. B (member) writes the journal, adds a photo row and file
  insert into public.trip_journals (trip_id, content) values (trip, '{"title":"Our trip"}');
  insert into public.trip_photos (trip_id, path, day) values (trip, trip::text || '/b.jpg', 1);
  insert into storage.objects (bucket_id, name, owner_id) values ('trip-photos', trip::text || '/b.jpg', b::text);
  -- ...but can't file a photo under another trip's folder
  begin
    insert into public.trip_photos (trip_id, path) values (trip, gen_random_uuid()::text || '/x.jpg');
    raise exception 'FAIL: photo path outside the trip folder';
  exception when check_violation then null;
  end;

  -- 3. C (stranger) sees nothing and can change nothing
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.trip_journals where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: stranger reads the journal'; end if;
  select count(*) into n from public.trip_photos where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: stranger sees photo rows'; end if;
  select count(*) into n from storage.objects where bucket_id = 'trip-photos' and name like trip::text || '/%';
  if n <> 0 then raise exception 'FAIL: stranger sees photo files'; end if;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('trip-photos', trip::text || '/c.jpg', c::text);
    raise exception 'FAIL: stranger uploaded into the trip folder';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.trip_journals (trip_id, content) values (trip, '{}') on conflict (trip_id) do update set content = '{}';
    raise exception 'FAIL: stranger wrote the journal';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_trip_embedding(trip, v);
    raise exception 'FAIL: stranger changed the trip embedding';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  select count(*) into n from public.search_trips(v, 10) s where s.id = trip;
  if n <> 0 then raise exception 'FAIL: stranger found the trip by search'; end if;

  -- 4. Public pages: even the owner can't write one directly (only the server can, after moderation)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.trip_shares (slug, trip_id, snapshot, title, days) values ('kyoto-abc123', trip, '{}', 'Kyoto', 1);
    raise exception 'FAIL: owner wrote a public page without moderation';
  exception when insufficient_privilege then null;
  end;
  -- (the server publishes it with the secret key)
  perform set_config('role', 'service_role', true);
  insert into public.trip_shares (slug, trip_id, snapshot, title, days) values ('kyoto-abc123', trip, '{"title":"Kyoto"}', 'Kyoto', 1);

  -- 5. Anyone can read it, logged out too; nobody can inflate the copy count
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  select count(*) into n from public.trip_shares where slug = 'kyoto-abc123';
  if n <> 1 then raise exception 'FAIL: visitor can''t read the public page'; end if;
  begin
    select count(*) into n from public.trips where id = trip;
    if n <> 0 then raise exception 'FAIL: visitor reads the private trip'; end if;
  exception when insufficient_privilege then null; -- even better: no access at all
  end;
  begin
    insert into public.trip_copies (slug, user_id) values ('kyoto-abc123', c);
    raise exception 'FAIL: visitor recorded a copy';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.trip_copies (slug) values ('kyoto-abc123');
  begin
    insert into public.trip_copies (slug) values ('kyoto-abc123');
    raise exception 'FAIL: same person counted twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.trip_copies (slug, user_id) values ('kyoto-abc123', b);
    raise exception 'FAIL: recorded a copy for someone else';
  exception when insufficient_privilege then null;
  end;
  if public.copy_count('kyoto-abc123') <> 1 then raise exception 'FAIL: copy count wrong'; end if;

  -- 6. Only the owner can take the page down
  delete from public.trip_shares where slug = 'kyoto-abc123';
  select count(*) into n from public.list_public_trips(10, null) where slug = 'kyoto-abc123';
  if n <> 1 then raise exception 'FAIL: stranger took the page down'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  delete from public.trip_shares where slug = 'kyoto-abc123';
  select count(*) into n from public.list_public_trips(10, null) where slug = 'kyoto-abc123';
  if n <> 0 then raise exception 'FAIL: owner couldn''t take the page down'; end if;

  raise notice 'PASS: all memory, journal and sharing checks';
end $$;
rollback;
