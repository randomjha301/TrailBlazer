begin;

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  from_member_id uuid not null,
  to_member_id uuid not null,
  amount_minor numeric not null check (amount_minor > 0 and amount_minor = trunc(amount_minor) and amount_minor < 'Infinity'::numeric),
  status text not null default 'pending' check (status in ('pending','marked_paid','confirmed')),
  algorithm text not null check (algorithm in ('exact','greedy')),
  version bigint not null default 1 check (version > 0),
  marked_paid_at timestamptz,
  confirmed_at timestamptz,
  rejection_reason text check (char_length(rejection_reason) between 1 and 500),
  check (from_member_id <> to_member_id),
  check ((status = 'pending') = (marked_paid_at is null)),
  check ((status = 'confirmed') = (confirmed_at is not null)),
  unique (trip_id,from_member_id,to_member_id),
  foreign key (trip_id,from_member_id) references public.trip_members(trip_id,id),
  foreign key (trip_id,to_member_id) references public.trip_members(trip_id,id)
);
create index settlements_open on public.settlements(trip_id) where status<>'confirmed';
alter table public.settlements enable row level security;
revoke all on public.settlements from public,anon,authenticated;
grant select on public.settlements to authenticated;
create policy settlement_member_read on public.settlements for select to authenticated
  using (trailblazer_private.is_member(trip_id));

create function trailblazer_private.trip_balances(p_trip uuid)
returns table(member_id uuid,name text,paid numeric,share numeric,outgoing numeric,incoming numeric,net numeric)
language sql stable set search_path=pg_catalog as $$
  with paid as (
    select payer_member_id as member_id,sum(amount_minor) as total from public.expenses
    where trip_id=p_trip and voided_at is null group by payer_member_id
  ), shared as (
    select s.member_id,sum(s.share_minor) as total from public.expense_splits s
    join public.expenses e on (e.trip_id,e.id)=(s.trip_id,s.expense_id)
    where s.trip_id=p_trip and e.voided_at is null group by s.member_id
  ), settled as (
    select from_member_id,to_member_id,amount_minor from public.settlements where trip_id=p_trip and status='confirmed'
  ), sent as (
    select from_member_id,sum(amount_minor) as total from settled group by from_member_id
  ), received as (
    select to_member_id,sum(amount_minor) as total from settled group by to_member_id
  )
  select m.id,p.display_name,coalesce(a.total,0),coalesce(b.total,0),coalesce(s.total,0),coalesce(r.total,0),
    coalesce(a.total,0)-coalesce(b.total,0)+coalesce(s.total,0)-coalesce(r.total,0)
  from public.trip_members m join public.profiles p on p.id=m.user_id
  left join paid a on a.member_id=m.id left join shared b on b.member_id=m.id
  left join sent s on s.from_member_id=m.id left join received r on r.to_member_id=m.id
  where m.trip_id=p_trip
$$;

create function trailblazer_private.balance_rows(p_trip uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('memberId',member_id,'name',name,'paidMinor',paid::text,'shareMinor',share::text,
    'confirmedOutgoingMinor',outgoing::text,'confirmedIncomingMinor',incoming::text,'netMinor',net::text) order by name,member_id),'[]'::jsonb)
  from trailblazer_private.trip_balances(p_trip)
$$;

alter function public.trip_financials(uuid) rename to trip_ledger_financials;
revoke all on function public.trip_ledger_financials(uuid) from public,anon,authenticated;
create function public.trip_financials(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_set(public.trip_ledger_financials(p_trip),'{balances}',trailblazer_private.balance_rows(p_trip))
  where trailblazer_private.is_member(p_trip)
$$;

-- Removing one member per state yields an ordering with the maximum number of
-- zero-sum prefixes. Consecutive prefixes partition the graph into the maximum
-- number of independent components, which minimizes transfers (n - components).
create function trailblazer_private.settlement_plan(p_trip uuid) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare
  ids uuid[]; balances numeric[]; components integer[];
  sums numeric[]; best integer[]; selected integer[]; bits integer[];
  n integer; size integer; mask integer; previous integer; bit integer; score integer;
  component integer := 1; next_component integer; i integer; j integer; amount numeric;
  result jsonb := '[]';
begin
  select array_agg(member_id order by member_id),array_agg(net order by member_id)
    into ids,balances from trailblazer_private.trip_balances(p_trip) where net<>0;
  n := coalesce(cardinality(ids),0);
  if n=0 then return jsonb_build_object('algorithm','exact','transfers',result); end if;
  if (select sum(x) from unnest(balances) x)<>0 then raise sqlstate 'PT422' using message='Trip balances do not reconcile.'; end if;
  components := array_fill(1,array[n]);
  if n<=10 then
    size := 1 << n;
    sums := array_fill(0::numeric,array[size],array[0]);
    best := array_fill(-1,array[size],array[0]);
    selected := array_fill(0,array[size],array[0]);
    bits := array(select (1 << k) from generate_series(0,n-1) k);
    best[0] := 0;
    for mask in 1..size-1 loop
      bit := mask & (-mask);
      sums[mask] := sums[mask-bit]+balances[array_position(bits,bit)];
      for i in 1..n loop
        bit := 1 << (i-1);
        if (mask & bit)=0 then continue; end if;
        previous := mask-bit;
        score := best[previous]+(sums[mask]=0)::integer;
        if score>best[mask] then
          best[mask] := score;
          selected[mask] := i;
        end if;
      end loop;
    end loop;
    mask := size-1;
    while mask>0 loop
      i := selected[mask];
      components[i] := component;
      mask := mask-(1 << (i-1));
      if sums[mask]=0 and mask>0 then component := component+1; end if;
    end loop;
  end if;
  for next_component in 1..component loop
    j := 1;
    for i in 1..n loop
      if components[i]<>next_component or balances[i]>=0 then continue; end if;
      while j<=n and balances[i]<0 loop
        if components[j]<>next_component or balances[j]<=0 then j := j+1; continue; end if;
        amount := least(-balances[i],balances[j]);
        result := result||jsonb_build_array(jsonb_build_object('fromMemberId',ids[i],'toMemberId',ids[j],'amountMinor',amount::text));
        balances[i] := balances[i]+amount;
        balances[j] := balances[j]-amount;
      end loop;
    end loop;
  end loop;
  return jsonb_build_object('algorithm',case when n<=10 then 'exact' else 'greedy' end,'transfers',result);
end $$;

create function trailblazer_private.financial_snapshot(t public.trips) returns text
language sql immutable set search_path=pg_catalog as $$
  select encode(extensions.digest(jsonb_build_array(t.id,t.status,t.version,t.itinerary_revision)::text,'sha256'),'hex')
$$;

create function public.trip_settlement(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('currency',t.base_currency,'memberId',m.id,'status',t.status,'isAdmin',m.role='admin',
    'canManage',m.role='admin' and (m.left_at is null or m.left_at>now()) and (t.status<>'ongoing' or m.joined_at<=now()),
    'balances',trailblazer_private.balance_rows(t.id),
    'preview',case when t.status in ('planning','ongoing') then trailblazer_private.settlement_plan(t.id)||
      jsonb_build_object('financialSnapshot',trailblazer_private.financial_snapshot(t),'openPlannedCostCount',
        (select count(*) from public.planned_costs where trip_id=t.id and status='open')) end,
    'transfers',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'fromMemberId',s.from_member_id,'toMemberId',s.to_member_id,
      'amountMinor',s.amount_minor::text,'status',s.status,'algorithm',s.algorithm,'version',s.version,
      'markedPaidAt',s.marked_paid_at,'confirmedAt',s.confirmed_at,'rejectionReason',s.rejection_reason) order by s.from_member_id,s.to_member_id)
      from public.settlements s where s.trip_id=t.id),'[]'::jsonb))
  from public.trips t join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid() where t.id=p_trip
$$;

create function public.write_trip_settlement(p_trip uuid,p_action text,p_id uuid,p_input jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  t public.trips; actor public.trip_members; transfer public.settlements;
  plan jsonb; saved jsonb; replay uuid; target uuid; next_status text; reason text;
begin
  if p_action is null or p_action not in ('start','close','mark-paid','confirm','reject')
    or jsonb_typeof(p_input) is distinct from 'object' or (p_action in ('start','close'))<>(p_id is null)
    then raise sqlstate 'PT422'; end if;
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  select * into strict t from public.trips where id=p_trip for update;
  select * into strict actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  replay := trailblazer_private.begin_request(p_key,'settlement:'||p_action,p_trip,jsonb_build_array(p_trip,p_id,p_input));
  if replay is not null then
    return (select result_data from public.mutation_requests where actor_user_id=auth.uid() and request_id=p_key);
  end if;
  target := coalesce(p_id,p_trip);
  if p_action in ('start','close') then
    if actor.role<>'admin' or (actor.left_at is not null and actor.left_at<=now()) or
      (t.status='ongoing' and actor.joined_at>now()) then raise sqlstate 'PT403'; end if;
    if p_action='start' then
      if t.status<>'planning' then raise sqlstate 'PT409'; end if;
      update public.trips set status='ongoing',version=version+1,itinerary_revision=itinerary_revision+1 where id=p_trip returning * into t;
    else
      if t.status not in ('planning','ongoing') or
        p_input->>'expectedFinancialSnapshot' is distinct from trailblazer_private.financial_snapshot(t)
        then raise sqlstate 'PT409' using message='The trip changed. Refresh and review the current settlement before closing.'; end if;
      if exists (
        select e.id from public.expenses e left join public.expense_splits s on (s.trip_id,s.expense_id)=(e.trip_id,e.id)
        where e.trip_id=p_trip and e.voided_at is null
        group by e.id,e.amount_minor having sum(s.share_minor) is distinct from e.amount_minor::numeric
      ) then raise sqlstate 'PT422' using message='An expense does not reconcile with its recorded shares.'; end if;
      plan := trailblazer_private.settlement_plan(p_trip);
      insert into public.settlements(trip_id,from_member_id,to_member_id,amount_minor,algorithm)
        select p_trip,(item->>'fromMemberId')::uuid,(item->>'toMemberId')::uuid,
          (item->>'amountMinor')::numeric,plan->>'algorithm' from jsonb_array_elements(plan->'transfers') item;
      next_status := case when jsonb_array_length(plan->'transfers')=0 then 'completed' else 'settlement_pending' end;
      update public.trips set status=next_status,closed_at=statement_timestamp(),
        completed_at=case when next_status='completed' then statement_timestamp() end,
        version=version+1,itinerary_revision=itinerary_revision+1 where id=p_trip returning * into t;
    end if;
    saved := jsonb_build_object('id',target,'status',t.status,'version',t.version);
  else
    select * into transfer from public.settlements where trip_id=p_trip and id=p_id for update;
    if not found then raise sqlstate 'PT404'; end if;
    if actor.id <> (case when p_action='mark-paid' then transfer.from_member_id else transfer.to_member_id end)
      then raise sqlstate 'PT403'; end if;
    if t.status<>'settlement_pending' or transfer.version is distinct from (p_input->>'expectedVersion')::bigint
      or transfer.status <> (case when p_action='mark-paid' then 'pending' else 'marked_paid' end)
      then raise sqlstate 'PT409'; end if;
    reason := nullif(btrim(p_input->>'reason'),'');
    if p_action<>'reject' and reason is not null then raise sqlstate 'PT422'; end if;
    next_status := case p_action when 'mark-paid' then 'marked_paid' when 'confirm' then 'confirmed' else 'pending' end;
    update public.settlements set status=next_status,version=version+1,
      marked_paid_at=case p_action when 'mark-paid' then statement_timestamp() when 'confirm' then transfer.marked_paid_at end,
      confirmed_at=case when p_action='confirm' then statement_timestamp() end,rejection_reason=reason
      where id=p_id returning * into transfer;
    if p_action='confirm' and not exists(select 1 from public.settlements where trip_id=p_trip and status<>'confirmed') then
      update public.trips set status='completed',completed_at=statement_timestamp(),version=version+1,
        itinerary_revision=itinerary_revision+1 where id=p_trip returning * into t;
    else
      update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
    end if;
    saved := jsonb_build_object('id',target,'status',transfer.status,'version',transfer.version,'tripStatus',t.status);
  end if;
  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary,metadata)
    values(p_trip,actor.id,p_action,case when p_id is null then 'trip' else 'settlement' end,target,
      case p_action when 'start' then 'Started the trip' when 'close' then 'Closed the expense ledger'
        when 'mark-paid' then 'Marked a transfer paid' when 'confirm' then 'Confirmed a transfer' else 'Returned a transfer to pending' end,
      jsonb_strip_nulls(jsonb_build_object('status',saved->>'status','reason',reason)));
  perform trailblazer_private.finish_request(p_key,p_trip,target);
  update public.mutation_requests set result_data=saved where actor_user_id=auth.uid() and request_id=p_key;
  return saved;
exception when invalid_text_representation or numeric_value_out_of_range then raise sqlstate 'PT422';
end $$;

create function public.my_trip_balances() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('tripId',t.id,'name',t.name,'currency',t.base_currency,
    'status',t.status,'netMinor',b.net::text) order by t.end_date desc,t.id),'[]'::jsonb)
  from public.trip_members m join public.trips t on t.id=m.trip_id
  join lateral (select net from trailblazer_private.trip_balances(t.id) where member_id=m.id and net<>0) b on true
  where m.user_id=auth.uid()
$$;

create function public.trip_analytics(p_trip uuid,p_scope text) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with context as (
    select t.*,m.id as member_id,(statement_timestamp() at time zone t.timezone)::date as today
    from public.trips t join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid()
    where t.id=p_trip and p_scope in ('group','personal')
  ), posted as (
    select e.*, (e.occurred_at at time zone t.timezone)::date as local_date,
      case when p_scope='group' then e.amount_minor else coalesce(s.share_minor,0) end as scoped_amount,
      coalesce(e.stop_id,p.stop_id) as phase_stop,coalesce(e.segment_id,p.segment_id) as phase_segment,
      coalesce(e.activity_id,p.activity_id) as phase_activity
    from context t join public.expenses e on e.trip_id=t.id and e.voided_at is null and e.occurred_at<=statement_timestamp()
    left join public.expense_splits s on s.expense_id=e.id and s.member_id=t.member_id
    left join public.planned_costs p on p.id=e.planned_cost_id
    where p_scope='group' or s.member_id is not null
  ), plans as (
    select p.*,case when p_scope='group' then p.estimate_minor else s.estimated_share_minor end as scoped_estimate
    from context t join public.planned_costs p on p.trip_id=t.id
    left join public.planned_cost_splits s on s.planned_cost_id=p.id and s.member_id=t.member_id
    where (p_scope='group' or s.member_id is not null or exists(select 1 from posted e where e.planned_cost_id=p.id))
  ), amounts_by_category as (
    select category,sum(scoped_amount)::text as "amountMinor" from posted group by category
  ), amounts_by_day as (
    select local_date as date,sum(scoped_amount)::text as "amountMinor" from posted group by local_date
  ), comparisons as (
    select p.id,p.title,p.status,p.currency,p.scoped_estimate::text as "estimateMinor",
      coalesce((select sum(e.scoped_amount) from posted e where e.planned_cost_id=p.id),0)::text as "actualMinor"
    from plans p
  ), phase_rows as (
    select stop_id,segment_id,activity_id,scoped_estimate::numeric as estimate,0::numeric as actual
    from plans p join context t on t.id=p.trip_id where p.status<>'cancelled' and p.currency=t.base_currency
    union all
    select phase_stop,phase_segment,phase_activity,null::numeric,scoped_amount from posted
  ), phases as (
    select coalesce(p.stop_id,p.segment_id,p.activity_id) as id,
      coalesce(trailblazer_private.cost_target_label(p_trip,p.stop_id,p.segment_id,p.activity_id),'General') as title,
      sum(estimate)::text as "estimateMinor",sum(actual)::text as "actualMinor"
    from phase_rows p group by p.stop_id,p.segment_id,p.activity_id
  ), totals as (
    select coalesce((select sum(scoped_amount) from posted),0) as actual,
      (select sum(scoped_estimate) from plans p where p.currency=t.base_currency and p.status<>'cancelled') as estimate,
      (select count(*) from public.trip_members where trip_id=t.id) as member_count from context t
  ), balances as (
    select b.* from context t cross join lateral trailblazer_private.trip_balances(t.id) b
  ), outstanding as (
    select count(*) as transfers,count(*) filter(where s.status='confirmed') as confirmed,
      coalesce(sum(s.amount_minor),0)::text as "totalMinor",
      coalesce(sum(s.amount_minor) filter(where s.status='confirmed'),0)::text as "confirmedMinor"
    from context t join public.settlements s on s.trip_id=t.id
    where p_scope='group' or t.member_id in (s.from_member_id,s.to_member_id)
  )
  select jsonb_build_object('scope',p_scope,'currency',t.base_currency,'timezone',t.timezone,
    'startDate',t.start_date,'endDate',t.end_date,'today',t.today,'asOf',statement_timestamp(),'memberId',t.member_id,
    'summary',jsonb_build_object('actualMinor',x.actual::text,'estimateMinor',
      (case when p_scope='group' then coalesce(x.estimate,0) else x.estimate end)::text,
      'budgetMinor',case when p_scope='group' then t.budget_minor::text end,
      'remainingMinor',case when p_scope='group' then (t.budget_minor-x.actual)::text end,
      'averageMinor',case when p_scope='group' then round(x.actual/nullif(x.member_count,0))::text end,
      'outstandingMinor',(select coalesce(sum(case when p_scope='group' then greatest(net,0) else abs(net) end),0)::text
        from balances where p_scope='group' or member_id=t.member_id)),
    'categoryBreakdown',coalesce((select jsonb_agg(to_jsonb(a) order by category) from amounts_by_category a),'[]'::jsonb),
    'dailyExpenditure',coalesce((select jsonb_agg(to_jsonb(d) order by date) from amounts_by_day d),'[]'::jsonb),
    'memberBreakdown',case when p_scope='group' then trailblazer_private.balance_rows(t.id) else
      (select coalesce(jsonb_agg(j),'[]'::jsonb) from jsonb_array_elements(trailblazer_private.balance_rows(t.id)) j
        where j->>'memberId'=t.member_id::text) end,
    'plannedCostComparison',coalesce((select jsonb_agg(to_jsonb(c) order by title,id) from comparisons c),'[]'::jsonb),
    'phaseComparison',coalesce((select jsonb_agg(to_jsonb(p) order by title,id) from phases p),'[]'::jsonb),
    'settlementProgress',to_jsonb(o))
  from context t cross join totals x cross join outstanding o
$$;

create or replace function public.trip_expenses(p_trip uuid,p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  zone text; cursor_id uuid := (p_filters->>'before')::uuid; cursor_time timestamptz;
  payer uuid := (p_filters->>'payer')::uuid; participant uuid := (p_filters->>'participant')::uuid;
  start_date date := (p_filters->>'from')::date; end_date date := (p_filters->>'to')::date;
  search text := nullif(btrim(p_filters->>'q'),''); category_value text := p_filters->>'category';
  link_value text := p_filters->>'link'; linked boolean;
begin
  select timezone into zone from public.trips where id=p_trip and trailblazer_private.is_member(p_trip);
  if not found then raise sqlstate 'PT404'; end if;
  if cursor_id is not null then
    select occurred_at into cursor_time from public.expenses where trip_id=p_trip and id=cursor_id;
    if not found then raise sqlstate 'PT422'; end if;
  end if;
  linked := case link_value when 'linked' then true when 'general' then false end;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'category',e.category,'nature',e.nature,
    'amountMinor',e.amount_minor,'occurredAt',e.occurred_at,'payerMemberId',e.payer_member_id,'creatorMemberId',e.created_by_member_id,
    'plannedCostId',e.planned_cost_id,'stopId',e.stop_id,'segmentId',e.segment_id,'activityId',e.activity_id,
    'linkLabel',coalesce(p.title,trailblazer_private.cost_target_label(p_trip,e.stop_id,e.segment_id,e.activity_id)),
    'voidedAt',e.voided_at,'version',e.version,'splitType',e.split_type,'overrideReason',e.eligibility_override_reason,
    'splits',(select jsonb_agg(jsonb_build_object('memberId',member_id,'shareMinor',share_minor) order by member_id)
      from public.expense_splits where expense_id=e.id)) order by e.occurred_at desc,e.id desc),'[]'::jsonb)
  from (select x.* from public.expenses x left join public.planned_costs plan on plan.id=x.planned_cost_id where x.trip_id=p_trip
    and (cursor_id is null or (x.occurred_at,x.id)<(cursor_time,cursor_id))
    and (search is null or strpos(lower(x.title),lower(search))>0 or strpos(lower(plan.title),lower(search))>0)
    and (category_value is null or x.category=category_value)
    and (p_filters->>'status' is null or (p_filters->>'status'='voided')=(x.voided_at is not null))
    and (payer is null or x.payer_member_id=payer)
    and (participant is null or exists(select 1 from public.expense_splits s where s.expense_id=x.id and s.member_id=participant))
    and (start_date is null or x.occurred_at>=(start_date::timestamp at time zone zone))
    and (end_date is null or x.occurred_at<((end_date+1)::timestamp at time zone zone))
    and (linked is null or
      (coalesce(x.stop_id,x.segment_id,x.activity_id,plan.stop_id,plan.segment_id,plan.activity_id) is not null)=linked)
    order by x.occurred_at desc,x.id desc limit 26) e left join public.planned_costs p on p.id=e.planned_cost_id);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise sqlstate 'PT422';
end $$;

revoke all on function trailblazer_private.trip_balances(uuid),trailblazer_private.balance_rows(uuid),
  trailblazer_private.settlement_plan(uuid),trailblazer_private.financial_snapshot(public.trips),
  public.trip_financials(uuid),public.trip_settlement(uuid),public.write_trip_settlement(uuid,text,uuid,jsonb,uuid),
  public.my_trip_balances(),public.trip_analytics(uuid,text) from public,anon,authenticated;
grant execute on function public.trip_financials(uuid),public.trip_settlement(uuid),
  public.write_trip_settlement(uuid,text,uuid,jsonb,uuid),public.my_trip_balances(),public.trip_analytics(uuid,text) to authenticated;

commit;
