-- Security test for Phase 2 (run inside a transaction that is ROLLED BACK; leaves no data).
-- A = owner, B = invited friend, C = stranger. Fails loudly on the first broken rule.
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
  trip uuid; tok uuid; place uuid; n int; j jsonb; ok boolean;
  procedure_as text;
begin
  -- A saves a trip and creates an invite
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  trip := public.save_trip('{"title":"Group trip","destination":"Kyoto, Japan","currency":"JPY","budgetTotal":null,"tips":[],"center":[135.76,35.01],"stats":{"places":1,"located":1,"approximate":0,"estTotal":500},"days":[{"day":1,"title":"D1","places":[{"name":"Kinkaku-ji","category":"sight","time":"09:00","durationMinutes":60,"estCost":500,"note":"","approxLat":35.04,"approxLng":135.73,"coords":[135.73,35.04],"coordsSource":"osm","osmId":null}]}]}'::jsonb);
  select count(*) into n from public.trip_members where trip_id = trip and user_id = a and role = 'owner';
  if n <> 1 then raise exception 'FAIL: owner not auto-added as member'; end if;
  insert into public.trip_invites (trip_id) values (trip) returning token into tok;
  select p.id into place from public.places p join public.trip_days d on d.id = p.trip_day_id where d.trip_id = trip;

  -- Invite preview works and reveals only the basics
  j := public.invite_preview(tok);
  if j ->> 'title' <> 'Group trip' or (j ->> 'valid')::boolean is not true then raise exception 'FAIL: invite preview %', j; end if;

  -- C (stranger) sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if public.get_trip(trip) is not null then raise exception 'FAIL: stranger can read trip'; end if;
  select count(*) into n from public.profiles where id = a;
  if n <> 0 then raise exception 'FAIL: stranger can see owner profile'; end if;
  begin
    insert into public.place_votes (place_id, trip_id, value) values (place, trip, 1);
    raise exception 'FAIL: stranger could vote';
  exception when insufficient_privilege then null; -- RLS violation, as expected
  end;
  select count(*) into n from public.trip_invites where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: stranger can list invites'; end if;

  -- B joins with the link and can read, vote and add expenses
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.join_trip(tok) <> trip then raise exception 'FAIL: join_trip returned wrong trip'; end if;
  if public.get_trip(trip) is null then raise exception 'FAIL: member cannot read trip'; end if;
  select count(*) into n from public.profiles where id = a;
  if n <> 1 then raise exception 'FAIL: member cannot see co-member profile'; end if;
  insert into public.place_votes (place_id, trip_id, value) values (place, trip, 1);
  update public.place_votes set value = -1 where place_id = place and user_id = b;
  insert into public.expenses (trip_id, description, amount, currency, amount_trip, paid_by, split_between)
    values (trip, 'Ramen', 2400, 'JPY', 2400, b, array[a, b]);

  -- ...but cannot split with a non-member, vote as someone else, edit the itinerary, or see invites
  begin
    insert into public.expenses (trip_id, description, amount, currency, amount_trip, paid_by, split_between)
      values (trip, 'Sneaky', 100, 'JPY', 100, b, array[b, c]);
    raise exception 'FAIL: could split with a non-member';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.place_votes (place_id, trip_id, user_id, value) values (place, trip, a, 1);
    raise exception 'FAIL: could vote as another user';
  exception when insufficient_privilege then null;
  end;
  update public.trips set title = 'Hijacked' where id = trip;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: member edited the itinerary'; end if;
  select count(*) into n from public.trip_invites where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: member can see invite tokens'; end if;

  -- A sees B's vote and expense; A can remove B; B then loses access
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.place_votes where trip_id = trip and value = -1;
  if n <> 1 then raise exception 'FAIL: owner cannot see member vote'; end if;
  select count(*) into n from public.expenses where trip_id = trip;
  if n <> 1 then raise exception 'FAIL: owner cannot see member expense'; end if;
  delete from public.trip_members where trip_id = trip and user_id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.get_trip(trip) is not null then raise exception 'FAIL: removed member still reads trip'; end if;

  -- Revoked invites stop working
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.trip_invites set revoked = true where token = tok;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.join_trip(tok);
    raise exception 'FAIL: revoked invite still works';
  exception when invalid_parameter_value then null;
  end;
end $$;
select 'ALL 14 SECURITY CHECKS PASSED' as result;
rollback;
