begin;

create function public.list_my_trips(p_scope text, p_page integer)
returns table (trip public.trips, role text)
language sql stable security invoker set search_path = pg_catalog as $$
  select t, m.role
  from public.trips t
  join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid()
  cross join lateral (select (now() at time zone t.timezone)::date as today) local_date
  where p_scope='all'
    or (p_scope='upcoming' and t.status not in ('settlement_pending','completed') and t.start_date > local_date.today)
    or (p_scope='past' and (t.end_date < local_date.today or t.status in ('settlement_pending','completed')))
  order by t.start_date desc,t.id
  limit 26 offset (greatest(1,least(p_page,10000))-1)*25
$$;

revoke all on function public.list_my_trips(text,integer) from public, anon, authenticated;
grant execute on function public.list_my_trips(text,integer) to authenticated;

commit;
