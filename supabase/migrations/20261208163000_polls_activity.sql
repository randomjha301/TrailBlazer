begin;

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  created_by_member_id uuid not null,
  question text not null check (char_length(btrim(question)) between 1 and 200),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (trip_id,id),
  foreign key (trip_id,created_by_member_id) references public.trip_members(trip_id,id)
);
create index polls_trip_order on public.polls(trip_id,created_at desc,id desc);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  poll_id uuid not null,
  label text not null check (char_length(btrim(label)) between 1 and 100),
  position smallint not null check (position between 1 and 10),
  unique (trip_id,poll_id,id),
  unique (poll_id,position),
  foreign key (trip_id,poll_id) references public.polls(trip_id,id)
);
create unique index poll_options_label on public.poll_options(poll_id,lower(label));

create table public.poll_votes (
  trip_id uuid not null,
  poll_id uuid not null,
  option_id uuid not null,
  member_id uuid not null,
  voted_at timestamptz not null default now(),
  primary key (poll_id,member_id),
  foreign key (trip_id,poll_id,option_id) references public.poll_options(trip_id,poll_id,id),
  foreign key (trip_id,member_id) references public.trip_members(trip_id,id)
);
create index poll_votes_option on public.poll_votes(poll_id,option_id);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
revoke all on public.polls,public.poll_options,public.poll_votes from public,anon,authenticated;

create function public.trip_polls(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with actor as (
    select m.id,m.role,t.status,
      t.status in ('planning','ongoing') and (m.left_at is null or m.left_at>now())
        and (t.status<>'ongoing' or m.joined_at<=now()) as active
    from public.trip_members m join public.trips t on t.id=m.trip_id
    where m.trip_id=p_trip and m.user_id=auth.uid()
  )
  select jsonb_build_object('canCreate',actor.active,'polls',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'question',p.question,'creator',profile.display_name,
      'closed',p.closed_at is not null or actor.status not in ('planning','ongoing'),
      'canClose',p.closed_at is null and actor.active and (actor.role='admin' or actor.id=p.created_by_member_id),
      'canVote',p.closed_at is null and actor.active,
      'myVote',(select v.option_id from public.poll_votes v where v.poll_id=p.id and v.member_id=actor.id),
      'options',(select jsonb_agg(jsonb_build_object('id',o.id,'text',o.label,'votes',
        (select count(*) from public.poll_votes v where v.poll_id=p.id and v.option_id=o.id)) order by o.position)
        from public.poll_options o where o.poll_id=p.id)) order by p.closed_at nulls first,p.created_at desc,p.id desc)
    from public.polls p join public.trip_members m on (m.trip_id,m.id)=(p.trip_id,p.created_by_member_id)
    join public.profiles profile on profile.id=m.user_id where p.trip_id=p_trip
  ),'[]'::jsonb)) from actor
$$;

create function public.write_trip_poll(p_trip uuid,p_action text,p_poll uuid,p_input jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor public.trip_members; poll public.polls; replay uuid; target uuid;
  label text; choices text[]; choice uuid;
begin
  if p_action is null or p_action not in ('create','vote','close') or
    (p_action='create')<>(p_poll is null) or jsonb_typeof(p_input) is distinct from 'object'
    then raise sqlstate 'PT422'; end if;
  perform trailblazer_private.lock_trip(p_trip,false);
  select * into strict actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  replay := trailblazer_private.begin_request(p_key,'poll:'||p_action,p_trip,jsonb_build_array(p_trip,p_poll,p_input));
  if replay is not null then return jsonb_build_object('id',replay); end if;
  if p_action='create' then
    label := btrim(p_input->>'question');
    if label is null or char_length(label) not between 1 and 200 or
      jsonb_typeof(p_input->'question') is distinct from 'string' or jsonb_typeof(p_input->'options') is distinct from 'array'
      then raise sqlstate 'PT422'; end if;
    if jsonb_array_length(p_input->'options') not between 2 and 10 or exists(
      select 1 from jsonb_array_elements(p_input->'options') item where jsonb_typeof(item)<>'string'
    ) then raise sqlstate 'PT422'; end if;
    select array_agg(btrim(item) order by position) into choices
      from jsonb_array_elements_text(p_input->'options') with ordinality items(item,position);
    if exists(select 1 from unnest(choices) item where char_length(item) not between 1 and 100) or
      (select count(distinct lower(item)) from unnest(choices) item)<>cardinality(choices)
      then raise sqlstate 'PT422'; end if;
    insert into public.polls(trip_id,created_by_member_id,question) values(p_trip,actor.id,label) returning id into target;
    insert into public.poll_options(trip_id,poll_id,label,position)
      select p_trip,target,item,position from unnest(choices) with ordinality items(item,position);
  else
    select * into poll from public.polls where id=p_poll and trip_id=p_trip for update;
    if not found then raise sqlstate 'PT404'; end if;
    if p_action='close' and actor.role<>'admin' and actor.id<>poll.created_by_member_id then raise sqlstate 'PT403'; end if;
    if poll.closed_at is not null then raise sqlstate 'PT409' using message='Voting on this poll has closed.'; end if;
    target := poll.id;
    if p_action='close' then
      update public.polls set closed_at=statement_timestamp() where id=target;
    else
      choice := (p_input->>'optionId')::uuid;
      if not exists(select 1 from public.poll_options where poll_id=target and trip_id=p_trip and id=choice)
        then raise sqlstate 'PT422'; end if;
      insert into public.poll_votes as v(trip_id,poll_id,option_id,member_id)
        values(p_trip,target,choice,actor.id) on conflict(poll_id,member_id) do update
        set option_id=excluded.option_id,voted_at=statement_timestamp() where v.option_id<>excluded.option_id;
      if not found then
        perform trailblazer_private.finish_request(p_key,p_trip,target);
        return jsonb_build_object('id',target);
      end if;
    end if;
  end if;
  if p_action<>'vote' then
    insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary)
      values(p_trip,actor.id,p_action,'poll',target,
        case p_action when 'create' then 'Created poll: '||label else 'Closed poll: '||poll.question end);
  end if;
  update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
  perform trailblazer_private.finish_request(p_key,p_trip,target);
  return jsonb_build_object('id',target);
exception when invalid_text_representation then raise sqlstate 'PT422';
end $$;

create function trailblazer_private.close_trip_polls() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  update public.polls set closed_at=statement_timestamp() where trip_id=new.id and closed_at is null;
  return new;
end $$;

create trigger close_trip_polls after update of status on public.trips for each row
  when (old.status in ('planning','ongoing') and new.status in ('settlement_pending','completed'))
  execute function trailblazer_private.close_trip_polls();

create index activity_logs_cursor on public.activity_logs(trip_id,created_at desc,id desc);

create function public.trip_activity(p_trip uuid,p_before uuid,p_category text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare before_time timestamptz;
begin
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  if p_category is not null and p_category not in ('route','expenses','members','settlement','polls') then raise sqlstate 'PT422'; end if;
  if p_before is not null then
    select created_at into before_time from public.activity_logs where trip_id=p_trip and id=p_before;
    if not found then raise sqlstate 'PT422'; end if;
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(event) order by event."createdAt" desc,event.id desc),'[]'::jsonb) from (
    select l.id,l.created_at as "createdAt",l.summary,p.display_name as actor
    from public.activity_logs l join public.trip_members m on (m.trip_id,m.id)=(l.trip_id,l.actor_member_id)
    join public.profiles p on p.id=m.user_id
    where l.trip_id=p_trip and (p_before is null or (l.created_at,l.id)<(before_time,p_before)) and (
      p_category is null or p_category=case
        when l.entity_type in ('stop','segment','activity') then 'route'
        when l.entity_type in ('expense','planned_cost') then 'expenses'
        when l.entity_type in ('member','invite') then 'members'
        when l.entity_type='settlement' or (l.entity_type='trip' and l.action='close') then 'settlement'
        when l.entity_type='poll' then 'polls' end)
    order by l.created_at desc,l.id desc limit 21
  ) event);
end $$;

revoke all on function public.trip_polls(uuid),public.write_trip_poll(uuid,text,uuid,jsonb,uuid),
  public.trip_activity(uuid,uuid,text),trailblazer_private.close_trip_polls() from public,anon,authenticated;
grant execute on function public.trip_polls(uuid),public.write_trip_poll(uuid,text,uuid,jsonb,uuid),
  public.trip_activity(uuid,uuid,text) to authenticated;

commit;
