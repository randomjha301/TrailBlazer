-- Execute only after applying the Phase 2 migrations to an approved development database.
-- Synthetic data and assertions are rolled back.
begin;
insert into auth.users(id, email) values
 ('1c120000-10af-4cc1-ac00-000000000001','owner@example.invalid'),
 ('1c120000-10af-4cc1-ac00-000000000002','guest@example.invalid'),
 ('1c120000-10af-4cc1-ac00-000000000003','outsider@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub','1c120000-10af-4cc1-ac00-000000000001',true);
select public.save_profile('Owner','fixture_owner','INR');
select set_config('request.jwt.claim.sub','1c120000-10af-4cc1-ac00-000000000002',true);
select public.save_profile('Guest','fixture_guest','INR');

do $$
declare
  owner_id uuid := '1c120000-10af-4cc1-ac00-000000000001';
  guest_id uuid := '1c120000-10af-4cc1-ac00-000000000002';
  key1 uuid := gen_random_uuid();
  key2 uuid := gen_random_uuid();
  key3 uuid := gen_random_uuid();
  trip uuid;
  invite uuid;
  raw_token text;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result := public.create_trip('Test trip','Mumbai','Alibaug','2026-12-08','2026-12-09','Asia/Kolkata','INR',20000,key1);
  trip := (result->>'id')::uuid;
  if (select count(*) from public.trip_stops where trip_id=trip) <> 2 then raise exception 'Missing endpoint'; end if;
  if (select count(*) from public.travel_segments where trip_id=trip) <> 1 then raise exception 'Missing segment'; end if;
  if public.create_trip('Test trip','Mumbai','Alibaug','2026-12-08','2026-12-09','Asia/Kolkata','INR',20000,key1) <> result
    then raise exception 'Create failed idempotency'; end if;
  begin
    perform public.create_trip('Changed','Mumbai','Alibaug','2026-12-08','2026-12-09','Asia/Kolkata','INR',20000,key1);
    raise exception 'Conflicting idempotency key was accepted';
  exception when sqlstate 'PT409' then null; end;
  result := public.create_trip_invite(trip,'link',null,null,key2);
  raw_token := result->>'token';
  invite := (result->>'id')::uuid;

  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  if exists(select 1 from public.trips where id=trip) or exists(select 1 from public.trip_stops where trip_id=trip)
    then raise exception 'Nonmember can read private rows'; end if;
  if exists(select 1 from public.list_my_trips('all',1)) then raise exception 'Trip list leaked a private trip'; end if;
  if (select count(*) from public.preview_join_status(raw_token) where trip_name='Test trip' and member_trip_id is null) <> 1
    then raise exception 'A valid invite must preview without exposing the trip ID to a nonmember'; end if;
  if public.respond_trip_invite(null,raw_token,true,key3) is distinct from trip then raise exception 'Link join failed'; end if;
  if public.respond_trip_invite(null,raw_token,true,key3) is distinct from trip then raise exception 'Join retry failed'; end if;
  if not exists(select 1 from public.trips where id=trip) then raise exception 'Member cannot read trip'; end if;
  if (select count(*) from public.list_my_trips('all',1)) <> 1 then raise exception 'Joined trip missing from list'; end if;
  if (select count(*) from public.trip_roster(trip)) <> 2 then raise exception 'Roster did not reconcile'; end if;
  if (select member_trip_id from public.preview_join_status(raw_token)) is distinct from trip
    then raise exception 'A returning member must see their joined trip'; end if;
  if exists(select 1 from public.profiles where id=owner_id) then raise exception 'Profile policy leaked'; end if;
  begin
    perform public.revoke_trip_invite(trip,invite);
    raise exception 'Member can revoke an invite';
  exception when sqlstate 'PT403' then null; end;
  begin
    update public.trips set name='Forbidden' where id=trip;
    raise exception 'Direct table write permitted';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.revoke_trip_invite(trip,invite);
  if exists(select 1 from public.preview_join(raw_token)) then raise exception 'Revoked token still previews'; end if;
  if (select member_trip_id from public.preview_join_status(raw_token)) is distinct from trip
    then raise exception 'Revocation must preserve the existing member view'; end if;
  perform set_config('request.jwt.claim.sub','1c120000-10af-4cc1-ac00-000000000003',true);
  if exists(select 1 from public.preview_join_status(raw_token)) then raise exception 'Revoked invite still visible to a nonmember'; end if;
end
$$;
rollback;

-- Run in the same invocation as the test. A failed assertion aborts the
-- fixture transaction, and this check detects any persisted fixture users.
do $$
begin
  if exists (
    select 1 from auth.users
    where id in ('1c120000-10af-4cc1-ac00-000000000001','1c120000-10af-4cc1-ac00-000000000002',
                 '1c120000-10af-4cc1-ac00-000000000003')
  ) then raise exception 'Fixture users persisted after rollback'; end if;
end
$$;
