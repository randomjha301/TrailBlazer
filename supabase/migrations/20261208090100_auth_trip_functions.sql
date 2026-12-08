begin;

create function trailblazer_private.limit_requests(p_scope text, p_max int) returns void
language plpgsql set search_path = pg_catalog as $$
declare n int; bucket timestamptz := date_trunc('minute', statement_timestamp());
begin
  insert into trailblazer_private.request_limits as r values (auth.uid(), p_scope, bucket, 1)
  on conflict (actor_id, scope) do update
    set hits = case when r.minute_start = bucket then r.hits + 1 else 1 end, minute_start = bucket
  returning hits into n;
  if n > p_max then raise sqlstate 'PT429' using message = 'Rate limit exceeded'; end if;
end $$;

create function trailblazer_private.begin_request(p_key uuid, p_operation text, p_trip uuid, p_payload jsonb)
returns uuid language plpgsql set search_path = pg_catalog as $$
declare entry public.mutation_requests; fingerprint bytea := extensions.digest(p_payload::text, 'sha256');
begin
  if auth.uid() is null then raise sqlstate 'PT401'; end if;
  if p_key is null then raise sqlstate 'PT422'; end if;
  insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, payload_hash)
    values (auth.uid(), p_key, p_operation, p_trip, fingerprint) on conflict do nothing;
  select * into strict entry from public.mutation_requests
    where actor_user_id = auth.uid() and request_id = p_key for update;
  if entry.operation <> p_operation or entry.payload_hash <> fingerprint then raise sqlstate 'PT409'; end if;
  return entry.result_ref;
end $$;

create function trailblazer_private.finish_request(p_key uuid, p_trip uuid, p_result uuid) returns void
language sql set search_path = pg_catalog as $$
  update public.mutation_requests set trip_id = p_trip, result_ref = p_result
  where actor_user_id = auth.uid() and request_id = p_key;
$$;

create function trailblazer_private.lock_trip(p_trip uuid, p_admin boolean) returns public.trips
language plpgsql set search_path = pg_catalog as $$
declare t public.trips; m public.trip_members;
begin
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  select * into t from public.trips where id = p_trip for update;
  select * into m from public.trip_members where trip_id = p_trip and user_id = auth.uid();
  if m.id is null or (p_admin and m.role <> 'admin')
    or (m.left_at is not null and m.left_at <= now())
    or (t.status = 'ongoing' and m.joined_at > now())
    or t.status not in ('planning', 'ongoing') then raise sqlstate 'PT403'; end if;
  return t;
end $$;

create function public.save_profile(p_name text, p_username text, p_currency public.trailblazer_currency)
returns public.profiles language plpgsql security definer set search_path = pg_catalog as $$
declare result public.profiles; actor uuid := auth.uid();
begin
  if actor is null then raise sqlstate 'PT401'; end if;
  insert into public.profiles as p (id, username, display_name, preferred_currency)
  values (actor, lower(btrim(p_username)), btrim(p_name), p_currency)
  on conflict (id) do update set username = excluded.username, display_name = excluded.display_name,
    preferred_currency = excluded.preferred_currency
  returning * into result;
  return result;
end $$;

create function public.search_trip_users(p_prefix text)
returns table(id uuid, username text, display_name text, avatar_url text)
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not exists (select 1 from public.profiles where profiles.id = auth.uid()) then raise sqlstate 'PT403'; end if;
  if p_prefix is null or lower(p_prefix) !~ '^[a-z0-9_]{3,24}$' then raise sqlstate 'PT422'; end if;
  perform trailblazer_private.limit_requests('search', 30);
  return query select p.id, p.username, p.display_name, p.avatar_url from public.profiles p
  where p.id <> auth.uid() and p.username like replace(lower(p_prefix), '_', '!_') || '%' escape '!'
  order by p.username limit 10;
end $$;

create function public.create_trip(p_name text, p_origin text, p_destination text, p_start date, p_end date,
  p_timezone text, p_currency public.trailblazer_currency, p_budget bigint, p_key uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare t uuid; m uuid; a uuid; b uuid; actor uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles where id = actor) then raise sqlstate 'PT403'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone)
    or p_start < date '0001-01-01' or p_end > date '9999-12-31' then raise sqlstate 'PT422'; end if;
  t := trailblazer_private.begin_request(p_key, 'create_trip', null,
    jsonb_build_array(p_name,p_origin,p_destination,p_start,p_end,p_timezone,p_currency,p_budget));
  if t is null then
    insert into public.trips(created_by,name,start_date,end_date,timezone,base_currency,budget_minor)
      values (actor,btrim(p_name),p_start,p_end,p_timezone,p_currency,p_budget) returning id into t;
    insert into public.trip_members(trip_id,user_id,role,joined_at)
      values (t,actor,'admin',p_start::timestamp at time zone p_timezone) returning id into m;
    insert into public.trip_stops(trip_id,location_name,order_index) values (t,btrim(p_origin),1000) returning id into a;
    insert into public.trip_stops(trip_id,location_name,order_index) values (t,btrim(p_destination),2000) returning id into b;
    insert into public.travel_segments(trip_id,from_stop_id,to_stop_id) values (t,a,b);
    insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary)
      values(t,m,'created','trip',t,'Created the trip');
    perform trailblazer_private.finish_request(p_key,t,t);
  else
    select id into m from public.trip_members where trip_id = t and user_id = actor;
  end if;
  return jsonb_build_object('id',t,'status','planning','routeVersion',1,'memberId',m);
end $$;

create function public.update_trip_settings(p_trip uuid,p_name text,p_start date,p_end date,p_timezone text,
  p_currency public.trailblazer_currency,p_budget bigint,p_version bigint)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare t public.trips;
begin
  t := trailblazer_private.lock_trip(p_trip,true);
  if t.version is distinct from p_version then raise sqlstate 'PT409'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone)
    or p_start < date '0001-01-01' or p_end > date '9999-12-31'
    or (t.status <> 'planning' and (t.base_currency <> p_currency or t.timezone <> p_timezone)) then raise sqlstate 'PT422'; end if;
  update public.trips set name=btrim(p_name),start_date=p_start,end_date=p_end,timezone=p_timezone,
    base_currency=p_currency,budget_minor=p_budget,version=version+1 where id=p_trip;
end $$;

create function public.trip_roster(p_trip uuid)
returns table(id uuid, user_id uuid, role text, accepted_at timestamptz, joined_at timestamptz,
  left_at timestamptz, version bigint, username text, display_name text)
language sql stable security definer set search_path = pg_catalog as $$
  select m.id,m.user_id,m.role,m.accepted_at,m.joined_at,m.left_at,m.version,p.username,p.display_name
  from public.trip_members m join public.profiles p on p.id = m.user_id
  where m.trip_id = p_trip and trailblazer_private.is_member(p_trip)
  order by m.accepted_at,m.id
$$;

create function public.set_trip_participation(p_trip uuid,p_member uuid,p_joined timestamptz,p_left timestamptz,p_version bigint)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare before public.trip_members; actor_member uuid;
begin
  perform trailblazer_private.lock_trip(p_trip,true);
  select * into before from public.trip_members where trip_id=p_trip and id=p_member for update;
  if not found then raise sqlstate 'PT404'; end if;
  if before.version is distinct from p_version then raise sqlstate 'PT409'; end if;
  if before.role = 'admin' and p_left is not null then raise sqlstate 'PT422'; end if;
  update public.trip_members set joined_at=p_joined,left_at=p_left,version=version+1 where id=p_member;
  select id into actor_member from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary,metadata)
  values(p_trip,actor_member,'participation_updated','member',p_member,'Updated participation dates',
    jsonb_build_object('previousJoinedAt',before.joined_at,'previousLeftAt',before.left_at,'joinedAt',p_joined,'leftAt',p_left));
end $$;

create function public.create_trip_invite(p_trip uuid,p_kind text,p_target uuid,p_expires timestamptz,p_key uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare invite uuid; token text; m uuid; expiry timestamptz;
begin
  perform trailblazer_private.lock_trip(p_trip,true);
  invite := trailblazer_private.begin_request(p_key,'create_invite',p_trip,jsonb_build_array(p_trip,p_kind,p_target,p_expires));
  if invite is not null then return jsonb_build_object('id',invite); end if;
  perform trailblazer_private.limit_requests('invite',15);
  expiry := coalesce(p_expires,now() + interval '7 days');
  if expiry <= now() or expiry > now() + interval '30 days'
    or (p_target is not null and exists(select 1 from public.trip_members where trip_id=p_trip and user_id=p_target))
    then raise sqlstate 'PT422'; end if;
  select id into m from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  if p_kind = 'link' then token := encode(extensions.gen_random_bytes(32),'hex'); end if;
  insert into public.trip_invites(trip_id,created_by_member_id,target_user_id,token_hash,kind,expires_at)
  values(p_trip,m,p_target,extensions.digest(token,'sha256'),p_kind,expiry) returning id into invite;
  perform trailblazer_private.finish_request(p_key,p_trip,invite);
  return jsonb_strip_nulls(jsonb_build_object('id',invite,'token',token,'expiresAt',expiry));
end $$;

create function public.trip_invite_list(p_trip uuid)
returns table(id uuid,kind text,target_user_id uuid,expires_at timestamptz,revoked_at timestamptz,
  accepted_at timestamptz,declined_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select i.id,i.kind,i.target_user_id,i.expires_at,i.revoked_at,i.accepted_at,i.declined_at
  from public.trip_invites i where i.trip_id=p_trip and exists (
    select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=auth.uid() and m.role='admin'
  ) order by i.created_at desc limit 50
$$;

create function public.revoke_trip_invite(p_trip uuid,p_invite uuid) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform trailblazer_private.lock_trip(p_trip,true);
  update public.trip_invites set revoked_at=coalesce(revoked_at,now()) where id=p_invite and trip_id=p_trip;
  if not found then raise sqlstate 'PT404'; end if;
end $$;

create function public.incoming_trip_invites()
returns table(id uuid, trip_name text, inviter_username text, expires_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select i.id,t.name,p.username,i.expires_at from public.trip_invites i join public.trips t on t.id=i.trip_id
  join public.trip_members m on m.id=i.created_by_member_id join public.profiles p on p.id=m.user_id
  where i.target_user_id=auth.uid() and i.revoked_at is null and i.accepted_at is null and i.declined_at is null
    and i.expires_at > now() and t.status in ('planning','ongoing')
  order by i.created_at desc limit 50
$$;

create function public.preview_join(p_token text)
returns table(trip_name text, expires_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select t.name,i.expires_at from public.trip_invites i join public.trips t on t.id=i.trip_id
  where auth.uid() is not null and p_token ~ '^[0-9a-f]{64}$'
    and i.kind='link' and i.token_hash=extensions.digest(p_token,'sha256')
    and i.revoked_at is null and i.expires_at > now() and t.status in ('planning','ongoing')
$$;

create function public.respond_trip_invite(p_invite uuid,p_token text,p_accept boolean,p_key uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare i public.trip_invites; t public.trips; m uuid; replay uuid; actor uuid := auth.uid(); effective_join timestamptz;
begin
  if not exists (select 1 from public.profiles where id=actor) then raise sqlstate 'PT403'; end if;
  if p_accept is null or ((p_invite is null) = (p_token is null)) then raise sqlstate 'PT422'; end if;
  select * into i from public.trip_invites
    where (id=p_invite and kind='targeted' and target_user_id=actor)
       or (kind='link' and p_accept and p_token ~ '^[0-9a-f]{64}$' and token_hash=extensions.digest(p_token,'sha256'));
  if not found then raise sqlstate 'PT404'; end if;
  select * into strict t from public.trips where id=i.trip_id for update;
  select * into strict i from public.trip_invites where id=i.id for update;

  if not p_accept then
    if i.accepted_at is not null then raise sqlstate 'PT409'; end if;
    update public.trip_invites set declined_at=coalesce(declined_at,now()) where id=i.id;
    return null;
  end if;
  replay := trailblazer_private.begin_request(p_key,'accept_invite',t.id,jsonb_build_array(i.id));
  if replay is not null then return replay; end if;
  if i.revoked_at is not null or i.declined_at is not null or i.expires_at <= now()
    or t.status not in ('planning','ongoing') then raise sqlstate 'PT404'; end if;
  effective_join := case when t.status='planning' then t.start_date::timestamp at time zone t.timezone else now() end;
  insert into public.trip_members(trip_id,user_id,joined_at) values(t.id,actor,effective_join)
  on conflict (trip_id,user_id) do nothing returning id into m;
  if m is not null then
    insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary)
      values(t.id,m,'joined','member',m,'Joined the trip');
  end if;
  if i.kind='targeted' then update public.trip_invites set accepted_at=coalesce(accepted_at,now()) where id=i.id; end if;
  perform trailblazer_private.finish_request(p_key,t.id,t.id);
  return t.id;
end $$;

revoke all on all functions in schema trailblazer_private from public, anon, authenticated;
grant execute on function trailblazer_private.is_member(uuid) to authenticated;

revoke all on function
  public.save_profile(text,text,public.trailblazer_currency),
  public.search_trip_users(text),
  public.create_trip(text,text,text,date,date,text,public.trailblazer_currency,bigint,uuid),
  public.update_trip_settings(uuid,text,date,date,text,public.trailblazer_currency,bigint,bigint),
  public.trip_roster(uuid),
  public.set_trip_participation(uuid,uuid,timestamptz,timestamptz,bigint),
  public.create_trip_invite(uuid,text,uuid,timestamptz,uuid),
  public.trip_invite_list(uuid),
  public.revoke_trip_invite(uuid,uuid),
  public.incoming_trip_invites(),
  public.preview_join(text),
  public.respond_trip_invite(uuid,text,boolean,uuid)
from public, anon, authenticated;

grant execute on function
  public.save_profile(text,text,public.trailblazer_currency),
  public.search_trip_users(text),
  public.create_trip(text,text,text,date,date,text,public.trailblazer_currency,bigint,uuid),
  public.update_trip_settings(uuid,text,date,date,text,public.trailblazer_currency,bigint,bigint),
  public.trip_roster(uuid),
  public.set_trip_participation(uuid,uuid,timestamptz,timestamptz,bigint),
  public.create_trip_invite(uuid,text,uuid,timestamptz,uuid),
  public.trip_invite_list(uuid),
  public.revoke_trip_invite(uuid,uuid),
  public.incoming_trip_invites(),
  public.preview_join(text),
  public.respond_trip_invite(uuid,text,boolean,uuid)
to authenticated;

commit;
