begin;

create function trailblazer_private.check_trip_start_participation() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  if old.status='planning' and new.status='ongoing' and not exists (
    select 1 from public.trip_members m where m.trip_id=old.id and m.role='admin'
      and m.joined_at<=now() and (m.left_at is null or m.left_at>now())
  ) then
    raise sqlstate 'PT422' using message='Your participation has not started. Check your participation date in Members before starting the trip.';
  end if;
  return new;
end $$;

revoke all on function trailblazer_private.check_trip_start_participation() from public,anon,authenticated;
create trigger check_trip_start_participation before update of status on public.trips
  for each row execute function trailblazer_private.check_trip_start_participation();

create or replace function public.set_trip_participation(p_trip uuid,p_member uuid,p_joined timestamptz,p_left timestamptz,p_version bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare t public.trips; actor public.trip_members; before public.trip_members;
begin
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  select * into strict t from public.trips where id=p_trip for update;
  select * into strict actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  -- Recover an already-started trip whose sole admin is waiting to join.
  -- This exception permits correcting only the admin's own start date.
  if t.status='ongoing' and actor.role='admin' and actor.id=p_member
    and actor.joined_at>now() and actor.left_at is null then
    if p_joined is null or p_joined>now() or p_left is not null then
      raise sqlstate 'PT422' using message='Choose a participation start time at or before now.';
    end if;
  else
    perform trailblazer_private.lock_trip(p_trip,true);
  end if;
  select * into before from public.trip_members where trip_id=p_trip and id=p_member for update;
  if not found then raise sqlstate 'PT404'; end if;
  if before.version is distinct from p_version then raise sqlstate 'PT409'; end if;
  if before.role='admin' and p_left is not null then raise sqlstate 'PT422'; end if;
  update public.trip_members set joined_at=p_joined,left_at=p_left,version=version+1 where id=p_member;
  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary,metadata)
  values(p_trip,actor.id,'participation_updated','member',p_member,'Updated participation dates',
    jsonb_build_object('previousJoinedAt',before.joined_at,'previousLeftAt',before.left_at,'joinedAt',p_joined,'leftAt',p_left));
end $$;

commit;
