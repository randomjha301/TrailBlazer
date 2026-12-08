begin;

alter table public.trips add column itinerary_revision bigint not null default 1 check (itinerary_revision > 0);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  stop_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  starts_at timestamptz,
  ends_at timestamptz check (ends_at >= starts_at),
  notes text,
  archived_at timestamptz,
  version bigint not null default 1,
  foreign key (trip_id, stop_id) references public.trip_stops(trip_id, id),
  unique (trip_id, id)
);
create index activities_stop on public.activities(trip_id, stop_id) where archived_at is null;
alter table public.activities enable row level security;
revoke all on public.activities from public, anon, authenticated;
grant select on public.activities to authenticated;
create policy member_activities on public.activities for select to authenticated using (trailblazer_private.is_member(trip_id));

-- All structural callers hold the trip lock. The moving stop is excluded when locating the gap.
create function trailblazer_private.route_position(p_trip uuid,p_moving uuid,p_after uuid,p_before uuid)
returns bigint language plpgsql set search_path=pg_catalog as $$
declare lower_position bigint; upper_position bigint; pass integer;
begin
  for pass in 1..2 loop
    lower_position := 0;
    if p_after is not null then
      select order_index into lower_position from public.trip_stops where trip_id=p_trip and id=p_after
        and archived_at is null and id is distinct from p_moving;
      if not found then raise sqlstate 'PT409'; end if;
    end if;
    select order_index into upper_position from public.trip_stops where trip_id=p_trip and archived_at is null
      and id is distinct from p_moving and order_index>lower_position order by order_index limit 1;
    if p_before is null then
      if upper_position is not null then raise sqlstate 'PT409'; end if;
      if lower_position <= 9223372036854774807 then return lower_position + 1000; end if;
    else
      if upper_position is null or not exists(select 1 from public.trip_stops where trip_id=p_trip and id=p_before
        and order_index=upper_position and id is distinct from p_moving and archived_at is null) then raise sqlstate 'PT409'; end if;
      if upper_position-lower_position>1 then return lower_position+(upper_position-lower_position)/2; end if;
    end if;
    if pass=1 then
      set constraints public.trip_stops_trip_id_order_index_key deferred;
      update public.trip_stops s set order_index = positions.position
      from (select id, row_number() over (order by order_index)*1000 as position from public.trip_stops
            where trip_id=p_trip and archived_at is null) positions
      where s.trip_id=p_trip and s.id=positions.id;
    end if;
  end loop;
  raise sqlstate 'PT409';
end $$;

create function trailblazer_private.reconcile_route(p_trip uuid) returns void
language sql set search_path=pg_catalog as $$
  with edges as (
    select id as origin, lead(id) over (order by order_index) as destination
    from public.trip_stops where trip_id=p_trip and archived_at is null
  ), archived as (
    update public.travel_segments s set archived_at=statement_timestamp(), version=version+1
    where s.trip_id=p_trip and s.archived_at is null
      and not exists (select 1 from edges e where e.origin=s.from_stop_id and e.destination=s.to_stop_id)
  )
  insert into public.travel_segments(trip_id,from_stop_id,to_stop_id)
  select p_trip,e.origin,e.destination from edges e where e.destination is not null
    and not exists(select 1 from public.travel_segments s where s.trip_id=p_trip and s.from_stop_id=e.origin
      and s.to_stop_id=e.destination and s.archived_at is null)
$$;

create function trailblazer_private.itinerary_time(value text) returns timestamptz
language plpgsql stable set search_path=pg_catalog as $$
begin
  if value is null then return null; end if;
  if value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,9})?)?(Z|[+-][0-9]{2}:[0-9]{2})$'
    then raise sqlstate 'PT422'; end if;
  return value::timestamptz;
exception when invalid_datetime_format or datetime_field_overflow then raise sqlstate 'PT422';
end $$;

create function public.trip_itinerary(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('routeVersion',t.route_version,'revision',t.itinerary_revision,'timezone',t.timezone,
    'canEdit',t.status in ('planning','ongoing') and (m.left_at is null or m.left_at>now())
      and (t.status<>'ongoing' or m.joined_at<=now()),
    'stops',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.location_name,'arrivalAt',s.arrival_at,
      'departureAt',s.departure_at,'notes',s.notes,'version',s.version) order by s.order_index)
      from public.trip_stops s where s.trip_id=t.id and s.archived_at is null),'[]'::jsonb),
    'segments',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'fromStopId',s.from_stop_id,'toStopId',s.to_stop_id,
      'mode',s.mode,'notes',s.notes,'version',s.version) order by s.id)
      from public.travel_segments s where s.trip_id=t.id and s.archived_at is null),'[]'::jsonb),
    'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'stopId',a.stop_id,'title',a.title,'startsAt',a.starts_at,
      'endsAt',a.ends_at,'notes',a.notes,'version',a.version) order by a.starts_at nulls last,a.id)
      from public.activities a join public.trip_stops s on s.trip_id=a.trip_id and s.id=a.stop_id and s.archived_at is null
      where a.trip_id=t.id and a.archived_at is null),'[]'::jsonb))
  from public.trips t join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid()
  where t.id=p_trip
$$;

create function public.trip_route_activity(p_trip uuid,p_before uuid default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare before_time timestamptz;
begin
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  if p_before is not null then
    select created_at into before_time from public.activity_logs where trip_id=p_trip and id=p_before
      and entity_type in ('stop','segment','activity');
    if not found then raise sqlstate 'PT422'; end if;
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(event) order by event."createdAt" desc,event.id desc),'[]'::jsonb)
    from (select l.id,l.created_at as "createdAt",l.summary,p.display_name as actor
      from public.activity_logs l join public.trip_members m on m.trip_id=l.trip_id and m.id=l.actor_member_id
      join public.profiles p on p.id=m.user_id
      where l.trip_id=p_trip and l.entity_type in ('stop','segment','activity')
        and (p_before is null or (l.created_at,l.id)<(before_time,p_before))
      order by l.created_at desc,l.id desc limit 21) event);
end $$;

create function public.write_trip_itinerary(p_trip uuid,p_operation text,p_id uuid,p_input jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  t public.trips;
  actor uuid; target uuid; replay uuid;
  structural boolean; entity text; action text; summary text;
  label text; new_notes text; start_time timestamptz; end_time timestamptz;
  expected bigint; new_position bigint; parent_stop uuid; new_mode text;
begin
  if p_operation is null or p_operation not in ('add_stop','edit_stop','move_stop','archive_stop','edit_segment',
    'add_activity','edit_activity','archive_activity') or jsonb_typeof(p_input) is distinct from 'object'
    or ((p_operation in ('add_stop','add_activity')) <> (p_id is null)) then
    raise sqlstate 'PT422';
  end if;
  t := trailblazer_private.lock_trip(p_trip,false);
  replay := trailblazer_private.begin_request(p_key,'itinerary:'||p_operation,p_trip,jsonb_build_array(p_trip,p_id,p_input));
  if replay is not null then return jsonb_build_object('id',replay,'routeVersion',t.route_version,'revision',t.itinerary_revision); end if;
  select id into strict actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  structural := p_operation in ('add_stop','move_stop','archive_stop');
  if (structural or p_operation='edit_segment') and t.route_version is distinct from (p_input->>'expectedRouteVersion')::bigint then
    raise sqlstate 'PT409';
  end if;
  expected := (p_input->>'expectedVersion')::bigint;
  if p_operation in ('add_stop','edit_stop','add_activity','edit_activity') then
    label := btrim(p_input->>case when p_operation in ('add_stop','edit_stop') then 'locationName' else 'title' end);
    if label is null or char_length(label) not between 1 and 100 then raise sqlstate 'PT422'; end if;
    start_time := trailblazer_private.itinerary_time(p_input->>case when p_operation in ('add_stop','edit_stop') then 'arrivalAt' else 'startsAt' end);
    end_time := trailblazer_private.itinerary_time(p_input->>case when p_operation in ('add_stop','edit_stop') then 'departureAt' else 'endsAt' end);
    if end_time < start_time then raise sqlstate 'PT422'; end if;
  end if;
  new_notes := nullif(btrim(p_input->>'notes'),'');
  if char_length(new_notes)>2000 then raise sqlstate 'PT422'; end if;
  if p_operation in ('add_stop','move_stop') then
    if p_operation='move_stop' and not exists(select 1 from public.trip_stops s where s.id=p_id and s.trip_id=p_trip and s.archived_at is null) then raise sqlstate 'PT409'; end if;
    new_position := trailblazer_private.route_position(p_trip,p_id,(p_input->>'afterStopId')::uuid,(p_input->>'beforeStopId')::uuid);
  end if;

  case p_operation
    when 'add_stop' then
      insert into public.trip_stops(trip_id,location_name,order_index,arrival_at,departure_at,notes)
      values(p_trip,label,new_position,start_time,end_time,new_notes) returning id into target;
      entity := 'stop'; action := 'added'; summary := 'Added stop: '||label;
    when 'move_stop' then
      update public.trip_stops set order_index=new_position where trip_id=p_trip and id=p_id and archived_at is null returning id,location_name into target,label;
      entity := 'stop'; action := 'moved'; summary := 'Moved stop: '||label;
    when 'edit_stop' then
      update public.trip_stops set location_name=label,arrival_at=start_time,departure_at=end_time,notes=new_notes,version=version+1
      where trip_id=p_trip and id=p_id and archived_at is null and version=expected returning id into target;
      entity := 'stop'; action := 'edited'; summary := 'Edited stop: '||label;
    when 'archive_stop' then
      if (select count(*) from public.trip_stops where trip_id=p_trip and archived_at is null)<=2 then
        raise sqlstate 'PT422' using message='Keep at least two stops on the route.';
      end if;
      update public.trip_stops set order_index=null,archived_at=statement_timestamp(),version=version+1
      where trip_id=p_trip and id=p_id and archived_at is null and version=expected returning id,location_name into target,label;
      if target is not null then
        update public.activities a set archived_at=statement_timestamp(),version=version+1
        where a.trip_id=p_trip and a.stop_id=target and a.archived_at is null;
      end if;
      entity := 'stop'; action := 'archived'; summary := 'Archived stop: '||label;
    when 'edit_segment' then
      new_mode := p_input->>'mode';
      if new_mode is not null and new_mode not in ('car','bus','train','flight','bike','walking') then raise sqlstate 'PT422'; end if;
      update public.travel_segments seg set mode=new_mode,notes=new_notes,version=version+1
      where seg.trip_id=p_trip and seg.id=p_id and seg.archived_at is null and seg.version=expected
        and exists(select 1 from public.trip_stops s where s.trip_id=p_trip and s.id=seg.from_stop_id and s.archived_at is null
          and seg.to_stop_id=(select next.id from public.trip_stops next where next.trip_id=p_trip and next.archived_at is null
            and next.order_index>s.order_index order by next.order_index limit 1)) returning id into target;
      entity := 'segment'; action := 'edited'; summary := 'Edited travel segment';
    when 'add_activity' then
      parent_stop := (p_input->>'stopId')::uuid;
      insert into public.activities(trip_id,stop_id,title,starts_at,ends_at,notes)
      select p_trip,s.id,label,start_time,end_time,new_notes from public.trip_stops s where s.trip_id=p_trip and s.id=parent_stop and s.archived_at is null
      returning id into target;
      entity := 'activity'; action := 'added'; summary := 'Added activity: '||label;
    when 'edit_activity' then
      update public.activities a set title=label,starts_at=start_time,ends_at=end_time,notes=new_notes,version=version+1
      where a.trip_id=p_trip and a.id=p_id and a.archived_at is null and a.version=expected
        and exists(select 1 from public.trip_stops s where s.trip_id=p_trip and s.id=a.stop_id and s.archived_at is null) returning id into target;
      entity := 'activity'; action := 'edited'; summary := 'Edited activity: '||label;
    when 'archive_activity' then
      update public.activities a set archived_at=statement_timestamp(),version=version+1
      where a.trip_id=p_trip and a.id=p_id and a.archived_at is null and a.version=expected returning id,title into target,label;
      entity := 'activity'; action := 'archived'; summary := 'Archived activity: '||label;
  end case;
  if target is null then raise sqlstate 'PT409'; end if;
  if structural then perform trailblazer_private.reconcile_route(p_trip); end if;
  update public.trips set route_version=route_version+(case when structural then 1 else 0 end), itinerary_revision=itinerary_revision+1
    where id=p_trip returning * into t;
  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary)
    values(p_trip,actor,action,entity,target,summary);
  perform trailblazer_private.finish_request(p_key,p_trip,target);
  return jsonb_build_object('id',target,'routeVersion',t.route_version,'revision',t.itinerary_revision);
exception when invalid_text_representation or numeric_value_out_of_range then raise sqlstate 'PT422';
end $$;

revoke all on function trailblazer_private.route_position(uuid,uuid,uuid,uuid),
  trailblazer_private.reconcile_route(uuid),trailblazer_private.itinerary_time(text) from public, anon, authenticated;
revoke all on function public.trip_itinerary(uuid),public.trip_route_activity(uuid,uuid),
  public.write_trip_itinerary(uuid,text,uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.trip_itinerary(uuid),public.trip_route_activity(uuid,uuid),
  public.write_trip_itinerary(uuid,text,uuid,jsonb,uuid) to authenticated;

do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='trips'
  ) then alter publication supabase_realtime add table public.trips; end if;
end $$;

commit;
