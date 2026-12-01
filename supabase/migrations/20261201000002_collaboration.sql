-- Phase 2: plan together. Trip members + invite links, votes on places, shared expenses,
-- and private Realtime channels. Every table is protected by Row Level Security.

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------
create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index trip_members_user_idx on public.trip_members (user_id);

-- Every trip's owner is a member. Backfill existing trips, then keep it true with a trigger.
insert into public.trip_members (trip_id, user_id, role)
select id, owner_id, 'owner' from public.trips
on conflict do nothing;

create function public.add_owner_as_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.trip_members (trip_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end; $$;
create trigger trips_add_owner after insert on public.trips
  for each row execute function public.add_owner_as_member();

-- Helpers used by policies. SECURITY DEFINER so they can read trip_members without recursing into its own RLS.
create function public.is_trip_member(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = (select auth.uid()));
$$;
create function public.is_trip_owner(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips t where t.id = p_trip and t.owner_id = (select auth.uid()));
$$;
create function public.shares_a_trip_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trip_members a join public.trip_members b on a.trip_id = b.trip_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user
  );
$$;

alter table public.trip_members enable row level security;
create policy "members see co-members" on public.trip_members for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "owner removes members, members can leave" on public.trip_members for delete to authenticated
  using ((public.is_trip_owner(trip_id) and role <> 'owner') or (user_id = (select auth.uid()) and role <> 'owner'));

-- Co-members can see each other's name and avatar.
create policy "see people you travel with" on public.profiles for select to authenticated
  using (public.shares_a_trip_with(id));

-- Members can READ the itinerary; only the owner changes it (unchanged "own trips" policies cover writes).
create policy "members read trips" on public.trips for select to authenticated
  using (public.is_trip_member(id));
create policy "members read days" on public.trip_days for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members read places" on public.places for select to authenticated
  using (exists (select 1 from public.trip_days d where d.id = trip_day_id and public.is_trip_member(d.trip_id)));

-- ---------------------------------------------------------------------------
-- Invite links
-- ---------------------------------------------------------------------------
create table public.trip_invites (
  token uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked boolean not null default false
);
alter table public.trip_invites enable row level security;
create policy "owner manages invites" on public.trip_invites for all to authenticated
  using (public.is_trip_owner(trip_id)) with check (public.is_trip_owner(trip_id));

-- What an invite link shows before joining (works signed-out). Reveals only title, destination, inviter.
create function public.invite_preview(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tripId', t.id, 'title', t.title, 'destination', t.destination,
    'invitedBy', coalesce(p.display_name, 'A friend'),
    'valid', not i.revoked and i.expires_at > now()
  )
  from public.trip_invites i
  join public.trips t on t.id = i.trip_id
  left join public.profiles p on p.id = i.created_by
  where i.token = p_token;
$$;

-- Accept an invite: adds the caller as an editor and returns the trip id.
create function public.join_trip(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_trip uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select trip_id into v_trip from public.trip_invites
   where token = p_token and not revoked and expires_at > now();
  if v_trip is null then raise exception 'invite is invalid or expired' using errcode = '22023'; end if;
  insert into public.trip_members (trip_id, user_id, role) values (v_trip, auth.uid(), 'editor')
  on conflict do nothing;
  return v_trip;
end; $$;

-- ---------------------------------------------------------------------------
-- Votes on places
-- ---------------------------------------------------------------------------
create table public.place_votes (
  place_id uuid not null references public.places (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  updated_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index place_votes_trip_idx on public.place_votes (trip_id);
alter table public.place_votes enable row level security;
create policy "members see votes" on public.place_votes for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members vote as themselves" on public.place_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id)
    and exists (select 1 from public.places p join public.trip_days d on d.id = p.trip_day_id
                where p.id = place_id and d.trip_id = place_votes.trip_id));
create policy "change own vote" on public.place_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id));
create policy "remove own vote" on public.place_votes for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Shared expenses
-- ---------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 120),
  category text not null default 'other'
    check (category in ('food', 'transport', 'stay', 'activity', 'shopping', 'other')),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- amount converted into the trip's currency at the time it was added (fx_rate = trip per 1 unit)
  amount_trip numeric(14, 2) not null check (amount_trip > 0),
  fx_rate numeric(18, 8) not null default 1,
  paid_by uuid not null references public.profiles (id),
  split_between uuid[] not null check (cardinality(split_between) > 0),
  spent_on date not null default current_date,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index expenses_trip_idx on public.expenses (trip_id, spent_on desc, created_at desc);
alter table public.expenses enable row level security;

-- Everyone involved (payer + each person splitting) must be a member of the trip.
create function public.all_trip_members(p_trip uuid, p_users uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from unnest(p_users) u
    where not exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = u)
  );
$$;

create policy "members see expenses" on public.expenses for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members add expenses" on public.expenses for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_trip_member(trip_id)
    and public.all_trip_members(trip_id, split_between || paid_by));
create policy "author or owner edits" on public.expenses for update to authenticated
  using (created_by = (select auth.uid()) or public.is_trip_owner(trip_id))
  with check (public.is_trip_member(trip_id) and public.all_trip_members(trip_id, split_between || paid_by));
create policy "author or owner deletes" on public.expenses for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_trip_owner(trip_id));

-- ---------------------------------------------------------------------------
-- Grants (RLS narrows these)
-- ---------------------------------------------------------------------------
grant select, delete on public.trip_members to authenticated;
grant select, insert, update, delete on public.trip_invites to authenticated;
grant select, insert, update, delete on public.place_votes to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;

revoke all on function public.invite_preview(uuid) from public;
grant execute on function public.invite_preview(uuid) to anon, authenticated;
revoke all on function public.join_trip(uuid) from public, anon;
grant execute on function public.join_trip(uuid) to authenticated;
revoke all on function public.is_trip_member(uuid), public.is_trip_owner(uuid), public.shares_a_trip_with(uuid),
  public.all_trip_members(uuid, uuid[]) from public, anon;
grant execute on function public.is_trip_member(uuid), public.is_trip_owner(uuid), public.shares_a_trip_with(uuid),
  public.all_trip_members(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: database changes + private "trip:<id>" channels for presence
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.place_votes, public.expenses, public.trip_members;
-- Deletes must carry the full old row so clients know which vote/expense disappeared.
alter table public.place_votes replica identity full;
alter table public.expenses replica identity full;
alter table public.trip_members replica identity full;

create policy "trip members use the trip channel" on realtime.messages for select to authenticated
  using (
    realtime.topic() like 'trip:%'
    and public.is_trip_member(nullif(split_part(realtime.topic(), ':', 2), '')::uuid)
  );
create policy "trip members send presence" on realtime.messages for insert to authenticated
  with check (
    realtime.topic() like 'trip:%'
    and public.is_trip_member(nullif(split_part(realtime.topic(), ':', 2), '')::uuid)
  );
