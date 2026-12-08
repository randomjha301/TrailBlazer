begin;

create function public.preview_join_status(p_token text)
returns table(trip_name text, member_trip_id uuid)
language sql stable security definer set search_path = pg_catalog as $$
  select trip.name, member.trip_id
  from public.trip_invites invite
  join public.trips trip on trip.id = invite.trip_id
  left join public.trip_members member
    on member.trip_id = trip.id and member.user_id = auth.uid()
  where auth.uid() is not null
    and p_token ~ '^[0-9a-f]{64}$'
    and invite.kind = 'link'
    and invite.token_hash = extensions.digest(p_token, 'sha256')
    and (
      member.trip_id is not null
      or (invite.revoked_at is null and invite.expires_at > now() and trip.status in ('planning', 'ongoing'))
    )
$$;

revoke all on function public.preview_join_status(text) from public, anon, authenticated;
grant execute on function public.preview_join_status(text) to authenticated;

commit;
