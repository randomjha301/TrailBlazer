-- Rollback-only assertions for an approved test database with the Phase 3 migration applied.
begin;
insert into auth.users (id,email) values
  ('f8e02a50-03b7-4f02-bfb6-c6345c000001','route-admin@example.invalid'),
  ('f8e02a50-03b7-4f02-bfb6-c6345c000002','route-guest@example.invalid');
set local role authenticated;

do $$
declare
  owner_id uuid := 'f8e02a50-03b7-4f02-bfb6-c6345c000001';
  guest_id uuid := 'f8e02a50-03b7-4f02-bfb6-c6345c000002';
  request_key uuid := gen_random_uuid();
  trip uuid; origin uuid; destination uuid; middle_stop uuid; nearest uuid;
  first_leg uuid; kept_leg uuid; activity uuid; membership uuid;
  invite_token text; payload jsonb; snapshot jsonb; result jsonb;
  route_version bigint; i integer;
begin
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform public.save_profile('Route guest','route_guest','INR');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.save_profile('Route admin','route_admin','INR');
  trip := (public.create_trip('Route test','Mumbai','Goa',current_date+1,current_date+2,'Asia/Kolkata','INR',null,gen_random_uuid())->>'id')::uuid;

  snapshot := public.trip_itinerary(trip);
  origin := (snapshot->'stops'->0->>'id')::uuid;
  destination := (snapshot->'stops'->1->>'id')::uuid;
  first_leg := (snapshot->'segments'->0->>'id')::uuid;
  payload := jsonb_build_object('locationName','Pune','afterStopId',origin,'beforeStopId',destination,'expectedRouteVersion',1);
  result := public.write_trip_itinerary(trip,'add_stop',null,payload,request_key);
  middle_stop := (result->>'id')::uuid;
  if public.write_trip_itinerary(trip,'add_stop',null,payload,request_key) is distinct from result then
    raise exception 'Idempotent retry changed the result';
  end if;
  begin
    perform public.write_trip_itinerary(trip,'add_stop',null,payload,gen_random_uuid());
    raise exception 'A second writer succeeded with the stale gap';
  exception when sqlstate 'PT409' then null; end;
  if not exists(select 1 from public.travel_segments where id=first_leg and archived_at is not null) then
    raise exception 'Original edge was not archived';
  end if;
  select id into strict kept_leg from public.travel_segments where trip_id=trip and from_stop_id=middle_stop and to_stop_id=destination and archived_at is null;
  perform public.write_trip_itinerary(trip,'edit_segment',kept_leg,
    '{"expectedVersion":1,"expectedRouteVersion":2,"mode":"train","notes":"Keep this edge"}',gen_random_uuid());
  perform public.write_trip_itinerary(trip,'edit_stop',origin,'{"expectedVersion":1,"locationName":"Mumbai South"}',gen_random_uuid());
  perform public.write_trip_itinerary(trip,'edit_stop',destination,'{"expectedVersion":1,"locationName":"South Goa"}',gen_random_uuid());
  begin
    perform public.write_trip_itinerary(trip,'edit_stop',origin,'{"expectedVersion":1,"locationName":"Stale name"}',gen_random_uuid());
    raise exception 'A stale detail edit succeeded';
  exception when sqlstate 'PT409' then null; end;
  activity := (public.write_trip_itinerary(trip,'add_activity',null,jsonb_build_object('stopId',middle_stop,'title','Museum'),gen_random_uuid())->>'id')::uuid;

  -- Repeatedly subdivide one integer gap to force a rebalance without privileged fixture updates.
  nearest := middle_stop;
  route_version := 2;
  for i in 1..12 loop
    result := public.write_trip_itinerary(trip,'add_stop',null,jsonb_build_object('locationName','Waypoint '||i,
      'afterStopId',origin,'beforeStopId',nearest,'expectedRouteVersion',route_version),gen_random_uuid());
    nearest := (result->>'id')::uuid;
    route_version := (result->>'routeVersion')::bigint;
  end loop;
  if not exists(select 1 from public.travel_segments where id=kept_leg and archived_at is null and mode='train' and notes='Keep this edge') then
    raise exception 'A preserved edge lost its ID or edited details';
  end if;
  result := public.write_trip_itinerary(trip,'move_stop',nearest,jsonb_build_object('afterStopId',destination,
    'beforeStopId',null,'expectedRouteVersion',route_version),gen_random_uuid());
  route_version := (result->>'routeVersion')::bigint;
  perform public.write_trip_itinerary(trip,'archive_stop',middle_stop,
    jsonb_build_object('expectedVersion',1,'expectedRouteVersion',route_version),gen_random_uuid());
  if not exists(select 1 from public.activities where id=activity and archived_at is not null) then
    raise exception 'Archiving a stop lost the activity history';
  end if;
  if (select count(*) from public.travel_segments where trip_id=trip and archived_at is null)
    <> (select count(*)-1 from public.trip_stops where trip_id=trip and archived_at is null) then
    raise exception 'Wrong number of active edges';
  end if;
  begin
    perform public.write_trip_itinerary(trip,'edit_segment',kept_leg,jsonb_build_object('expectedVersion',2,
      'expectedRouteVersion',route_version+1,'mode','bus'),gen_random_uuid());
    raise exception 'An archived segment could still be edited';
  exception when sqlstate 'PT409' then null; end;
  if (select count(*) from jsonb_array_elements(public.trip_route_activity(trip)) item
      where item->>'summary'='Added stop: Pune') <> 1 then raise exception 'Duplicate or missing add event'; end if;

  invite_token := public.create_trip_invite(trip,'link',null,null,gen_random_uuid())->>'token';
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  if public.trip_itinerary(trip) is not null or exists(select 1 from public.activities a where a.trip_id=trip) then
    raise exception 'A nonmember can read the itinerary';
  end if;
  begin
    perform public.trip_route_activity(trip);
    raise exception 'A nonmember can see route history';
  exception when sqlstate 'PT404' then null; end;
  perform public.respond_trip_invite(null,invite_token,true,gen_random_uuid());
  if public.trip_itinerary(trip)->>'canEdit' is distinct from 'true' then raise exception 'Active member cannot edit'; end if;
  perform public.write_trip_itinerary(trip,'edit_stop',origin,'{"expectedVersion":2,"locationName":"Mumbai Terminal"}',gen_random_uuid());
  select id into strict membership from public.trip_members where trip_id=trip and user_id=guest_id;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.set_trip_participation(trip,membership,now()-interval '2 days',now()-interval '1 day',1);
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  if public.trip_itinerary(trip)->>'canEdit' is distinct from 'false' then raise exception 'Inactive member lost read-only access'; end if;
  begin
    perform public.write_trip_itinerary(trip,'edit_stop',origin,'{"expectedVersion":3,"locationName":"Forbidden"}',gen_random_uuid());
    raise exception 'An inactive member edited the itinerary';
  exception when sqlstate 'PT403' then null; end;
end $$;

rollback;
