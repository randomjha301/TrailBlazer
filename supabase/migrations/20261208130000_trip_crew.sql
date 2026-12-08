begin;

create function trailblazer_private.crew_avatar(p_user uuid, p_avatar text) returns text
language sql stable set search_path = pg_catalog as $$
  select coalesce(p_avatar, (
    select coalesce(i.identity_data->>'avatar_url', i.identity_data->>'picture')
    from auth.identities i where i.user_id = p_user and i.provider = 'google'
    order by i.created_at, i.id limit 1
  ))
$$;
revoke all on function trailblazer_private.crew_avatar(uuid,text) from public, anon, authenticated;

create function public.trip_crew(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare actor public.trip_members; trip_status text;
begin
  select * into actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  if not found then raise sqlstate 'PT404'; end if;
  select status::text into strict trip_status from public.trips where id=p_trip;

  return (
    with members as (
      select r.*, trailblazer_private.crew_avatar(r.user_id,p.avatar_url) as avatar_url
      from public.trip_roster(p_trip) r join public.profiles p on p.id=r.user_id
    ), invitation_status as (
      select i.id, i.kind, i.target_user_id, i.created_at, i.expires_at,
        case when i.revoked_at is not null then 'Revoked'
             when i.accepted_at is not null then 'Accepted'
             when i.declined_at is not null then 'Declined'
             when i.kind='targeted' and exists(select 1 from members m where m.user_id=i.target_user_id) then 'Joined'
             when i.expires_at <= now() then 'Expired'
             when i.kind='targeted' then 'Pending'
             else 'Active' end as state
      from public.trip_invites i where i.trip_id=p_trip and actor.role='admin'
    ), recent as (
      select i.*, p.display_name, p.username, trailblazer_private.crew_avatar(p.id,p.avatar_url) as avatar_url
      from (select * from invitation_status order by created_at desc,id desc limit 50) i
      left join public.profiles p on p.id=i.target_user_id
    ), recipient_states as (
      select distinct on (target_user_id) target_user_id, state
      from invitation_status where kind='targeted'
      order by target_user_id,(state='Pending') desc,created_at desc,id desc
    )
    select jsonb_build_object(
      'asOf',now(),
      'canManage',actor.role='admin' and trip_status in ('planning','ongoing')
        and (actor.left_at is null or actor.left_at > now())
        and (trip_status <> 'ongoing' or actor.joined_at <= now()),
      'members',coalesce((select jsonb_agg(to_jsonb(m) order by m.accepted_at,m.id) from members m),'[]'::jsonb),
      'invites',coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc,i.id desc) from recent i),'[]'::jsonb),
      'recipientStates',coalesce((select jsonb_object_agg(target_user_id::text,state) from recipient_states),'{}'::jsonb),
      'pendingCount',case when actor.role='admin' then (select count(*) from invitation_status where state='Pending') end
    )
  );
end $$;

revoke all on function public.trip_crew(uuid) from public, anon, authenticated;
grant execute on function public.trip_crew(uuid) to authenticated;

create or replace function public.create_trip_invite(p_trip uuid,p_kind text,p_target uuid,p_expires timestamptz,p_key uuid)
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
  if p_kind='targeted' and exists (
    select 1 from public.trip_invites i where i.trip_id=p_trip and i.kind='targeted' and i.target_user_id=p_target
      and i.revoked_at is null and i.accepted_at is null and i.declined_at is null and i.expires_at > now()
  ) then raise sqlstate 'PT409' using message='An invitation is already pending for this user.'; end if;
  select id into m from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  if p_kind = 'link' then token := encode(extensions.gen_random_bytes(32),'hex'); end if;
  insert into public.trip_invites(trip_id,created_by_member_id,target_user_id,token_hash,kind,expires_at)
    values(p_trip,m,p_target,extensions.digest(token,'sha256'),p_kind,expiry) returning id into invite;
  perform trailblazer_private.finish_request(p_key,p_trip,invite);
  return jsonb_strip_nulls(jsonb_build_object('id',invite,'token',token,'expiresAt',expiry));
end $$;

commit;
