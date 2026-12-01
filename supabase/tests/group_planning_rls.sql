-- Security test for Phase 4 (run inside a transaction that is ROLLED BACK; leaves no data).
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
  trip uuid; tok uuid; place uuid; prop uuid; n int; j jsonb;
  newplan jsonb := '{"title":"Fair Kyoto","destination":"Kyoto, Japan","currency":"JPY","budgetTotal":null,"startDate":null,"countryCode":"JP","groupNote":"Alice gets temples, Bob gets food.","tips":[],"center":[135.76,35.01],"stats":{"places":2,"located":2,"approximate":0,"estTotal":2500},"days":[{"day":1,"title":"D1","places":[{"name":"kinkaku-ji","category":"sight","time":"09:00","durationMinutes":60,"estCost":500,"note":"","approxLat":35.04,"approxLng":135.73,"coords":[135.73,35.04],"coordsSource":"osm","osmId":null,"forWhom":["Alice"]},{"name":"Nishiki Market","category":"food","time":"12:00","durationMinutes":90,"estCost":2000,"note":"","approxLat":35.005,"approxLng":135.765,"coords":[135.765,35.005],"coordsSource":"osm","osmId":null,"forWhom":["Bob"],"optional":true}]}]}';
begin
  -- A saves a trip, B joins with an invite
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  trip := public.save_trip('{"title":"Group trip","destination":"Kyoto, Japan","currency":"JPY","budgetTotal":null,"tips":[],"center":[135.76,35.01],"stats":{"places":1,"located":1,"approximate":0,"estTotal":500},"days":[{"day":1,"title":"D1","places":[{"name":"Kinkaku-ji","category":"sight","time":"09:00","durationMinutes":60,"estCost":500,"note":"","approxLat":35.04,"approxLng":135.73,"coords":[135.73,35.04],"coordsSource":"osm","osmId":null}]}]}'::jsonb);
  insert into public.trip_invites (trip_id) values (trip) returning token into tok;
  select p.id into place from public.places p join public.trip_days d on d.id = p.trip_day_id where d.trip_id = trip;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_trip(tok);

  -- 1. B answers the quiz for themselves
  insert into public.trip_preferences (trip_id, pace, daily_budget, interests, dealbreakers)
  values (trip, 'relaxed', 3000, '{"food":2,"culture":1,"nature":0,"nightlife":1,"shopping":1,"activity":0,"relax":2}', '{Vegetarian}');
  -- 2. B can't answer for A
  begin
    insert into public.trip_preferences (trip_id, user_id, pace) values (trip, a, 'packed');
    raise exception 'FAIL: member answered the quiz for someone else';
  exception when insufficient_privilege then null;
  end;
  -- 3. B votes for Kinkaku-ji
  insert into public.place_votes (place_id, trip_id, value) values (place, trip, 1);
  -- 4. B suggests a re-plan
  insert into public.trip_proposals (trip_id, itinerary, fairness_before, fairness_after)
  values (trip, newplan, 40, 75) returning id into prop;
  -- 5. B can't apply it, and can't mark it applied by hand
  begin
    perform public.apply_proposal(prop);
    raise exception 'FAIL: editor applied a suggestion';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.trip_proposals set status = 'applied' where id = prop;
    raise exception 'FAIL: editor marked a suggestion applied';
  exception when insufficient_privilege then null;
  end;

  -- 6. C (stranger) sees no tastes or suggestions and can't add any
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.trip_preferences where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: stranger sees quiz answers'; end if;
  select count(*) into n from public.trip_proposals where trip_id = trip;
  if n <> 0 then raise exception 'FAIL: stranger sees suggestions'; end if;
  begin
    insert into public.trip_preferences (trip_id, pace) values (trip, 'packed');
    raise exception 'FAIL: stranger answered the quiz';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.trip_proposals (trip_id, itinerary) values (trip, newplan);
    raise exception 'FAIL: stranger suggested a plan';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.apply_proposal(prop);
    raise exception 'FAIL: stranger applied a suggestion';
  exception when insufficient_privilege then null;
  end;

  -- 7. A sees B's answers, A also votes, then applies the suggestion
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.trip_preferences where trip_id = trip and user_id = b;
  if n <> 1 then raise exception 'FAIL: owner cannot see member answers'; end if;
  insert into public.place_votes (place_id, trip_id, value) values (place, trip, -1);
  perform public.apply_proposal(prop);
end $$;

-- Separate statement so get_trip sees the applied plan.
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000a001';
  trip uuid; j jsonb; n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select id into trip from public.trips where owner_id = a;
  j := public.get_trip(trip);
  if j ->> 'title' <> 'Fair Kyoto' then raise exception 'FAIL: plan not replaced %', j ->> 'title'; end if;
  if jsonb_array_length(j -> 'days' -> 0 -> 'places') <> 2 then raise exception 'FAIL: wrong number of stops'; end if;
  if j ->> 'groupNote' is null then raise exception 'FAIL: groupNote not saved'; end if;
  if (j -> 'days' -> 0 -> 'places' -> 1 ->> 'optional')::boolean is not true then raise exception 'FAIL: optional not saved'; end if;
  if j -> 'days' -> 0 -> 'places' -> 1 -> 'forWhom' <> '["Bob"]'::jsonb then raise exception 'FAIL: forWhom not saved'; end if;
  -- Both votes on Kinkaku-ji survived (matched by name, case-insensitive)
  select count(*) into n from public.place_votes v join public.places p on p.id = v.place_id
   where v.trip_id = trip and p.name = 'kinkaku-ji';
  if n <> 2 then raise exception 'FAIL: votes not carried over (%)', n; end if;
  select count(*) into n from public.trip_proposals where trip_id = trip and status = 'applied';
  if n <> 1 then raise exception 'FAIL: suggestion not marked applied'; end if;
  begin
    perform public.apply_proposal((select id from public.trip_proposals where trip_id = trip));
    raise exception 'FAIL: applied the same suggestion twice';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'PASS: all group planning checks';
end $$;
rollback;
