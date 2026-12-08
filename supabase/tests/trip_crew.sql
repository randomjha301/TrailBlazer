-- Run after the Trip Crew migration on an approved test database. All fixtures roll back.
begin;
insert into auth.users(id, email) values
  ('7bb1b0f4-ab1c-492f-afaa-f6145c000001','crew-admin@example.invalid'),
  ('7bb1b0f4-ab1c-492f-afaa-f6145c000002','crew-guest@example.invalid'),
  ('7bb1b0f4-ab1c-492f-afaa-f6145c000003','crew-outsider@example.invalid');

set local role authenticated;
do $$
declare
  owner_id uuid := '7bb1b0f4-ab1c-492f-afaa-f6145c000001';
  guest_id uuid := '7bb1b0f4-ab1c-492f-afaa-f6145c000002';
  outsider_id uuid := '7bb1b0f4-ab1c-492f-afaa-f6145c000003';
  request_key uuid := gen_random_uuid();
  trip uuid;
  first_invite uuid;
  crew jsonb;
  raw_token text;
begin
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform public.save_profile('Crew guest','trip_crew_guest','INR');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.save_profile('Crew admin','trip_crew_admin','INR');
  trip := (public.create_trip('Crew test','Mumbai','Alibaug',current_date+1,current_date+2,'Asia/Kolkata','INR',null,gen_random_uuid())->>'id')::uuid;
  first_invite := (public.create_trip_invite(trip,'targeted',guest_id,null,request_key)->>'id')::uuid;
  if (public.create_trip_invite(trip,'targeted',guest_id,null,request_key)->>'id')::uuid is distinct from first_invite
    then raise exception 'Idempotent invite retry failed'; end if;
  begin
    perform public.create_trip_invite(trip,'targeted',guest_id,null,gen_random_uuid());
    raise exception 'Duplicate personal invite permitted';
  exception when sqlstate 'PT409' then null; end;

  raw_token := public.create_trip_invite(trip,'link',null,null,gen_random_uuid())->>'token';
  crew := public.trip_crew(trip);
  if crew->>'pendingCount' is distinct from '1' or crew->>'canManage' is distinct from 'true'
    or (crew->'recipientStates'->>(guest_id::text)) is distinct from 'Pending' then
    raise exception 'Incorrect pending count or recipient state';
  end if;
  if not exists (select 1 from jsonb_array_elements(crew->'invites') item
    where item->>'id'=first_invite::text and item->>'username'='trip_crew_guest') then
    raise exception 'Admin is missing recipient summary';
  end if;
  perform public.revoke_trip_invite(trip,first_invite);
  if public.trip_crew(trip)->>'pendingCount' is distinct from '0' then raise exception 'Revoked invite counted'; end if;
  perform public.create_trip_invite(trip,'targeted',guest_id,null,gen_random_uuid());

  perform set_config('request.jwt.claim.sub',outsider_id::text,true);
  begin
    perform public.trip_crew(trip);
    raise exception 'Nonmember accessed crew';
  exception when sqlstate 'PT404' then null; end;
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform public.respond_trip_invite(null,raw_token,true,gen_random_uuid());
  crew := public.trip_crew(trip);
  if crew->>'canManage' is distinct from 'false' or crew->>'pendingCount' is not null
    or crew->'invites' <> '[]'::jsonb or crew->'recipientStates' <> '{}'::jsonb
    then raise exception 'Member can read admin invitation data'; end if;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  crew := public.trip_crew(trip);
  if crew->>'pendingCount' is distinct from '0' or (crew->'recipientStates'->>(guest_id::text)) is distinct from 'Joined'
    then raise exception 'Joining by link did not clear the pending recipient state'; end if;
end $$;
rollback;
