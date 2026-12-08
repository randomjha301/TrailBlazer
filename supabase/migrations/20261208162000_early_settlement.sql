begin;

alter table public.settlements
  add column phase text not null default 'final' check (phase in ('early','final')),
  drop constraint settlements_status_check,
  drop constraint settlements_trip_id_from_member_id_to_member_id_key,
  add constraint settlements_status_check check (status in ('pending','marked_paid','confirmed','rejected')),
  add constraint settlements_phase_status_check check (
    (phase='final' and status<>'rejected') or (phase='early' and status<>'pending')
  );

create unique index settlements_final_pair on public.settlements(trip_id,from_member_id,to_member_id)
  where phase='final';
create unique index settlements_early_awaiting_pair on public.settlements(trip_id,from_member_id,to_member_id)
  where phase='early' and status='marked_paid';

-- Pending early payments reserve amounts for live suggestions. Canonical balances
-- and the closing plan include confirmed payments only.
create function trailblazer_private.settlement_plan(p_trip uuid,p_reserve boolean) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare
  ids uuid[]; balances numeric[]; components integer[];
  sums numeric[]; best integer[]; selected integer[]; bits integer[];
  n integer; size integer; mask integer; previous integer; bit integer; score integer;
  component integer := 1; next_component integer; i integer; j integer; amount numeric;
  result jsonb := '[]';
begin
  with reservations as (
    select from_member_id as member_id,amount_minor as delta from public.settlements
    where p_reserve and trip_id=p_trip and phase='early' and status='marked_paid'
    union all
    select to_member_id,-amount_minor from public.settlements
    where p_reserve and trip_id=p_trip and phase='early' and status='marked_paid'
  ), reserved as (
    select member_id,sum(delta) as delta from reservations group by member_id
  ), available as (
    select b.member_id,b.net+coalesce(r.delta,0) as net
    from trailblazer_private.trip_balances(p_trip) b left join reserved r on r.member_id=b.member_id
  )
  select array_agg(member_id order by member_id),array_agg(net order by member_id)
    into ids,balances from available where net<>0;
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

create or replace function trailblazer_private.settlement_plan(p_trip uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
  select trailblazer_private.settlement_plan(p_trip,false)
$$;

create function trailblazer_private.early_settlement_plan(p_trip uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
  with plan as (select trailblazer_private.settlement_plan(p_trip,true) as value),
    balances as (select member_id,net from trailblazer_private.trip_balances(p_trip)),
    available as (
      select item, ordinal from plan cross join lateral
        jsonb_array_elements(plan.value->'transfers') with ordinality entries(item,ordinal)
      join balances payer on payer.member_id=(item->>'fromMemberId')::uuid
      join balances payee on payee.member_id=(item->>'toMemberId')::uuid
      where (item->>'amountMinor')::numeric<=least(-payer.net,payee.net)
        and not exists(select 1 from public.settlements s where s.trip_id=p_trip and s.phase='early'
          and s.status='marked_paid' and s.from_member_id=payer.member_id and s.to_member_id=payee.member_id)
    )
  select jsonb_set(value,'{transfers}',coalesce((select jsonb_agg(item order by ordinal) from available),'[]'::jsonb))
  from plan
$$;

revoke all on function trailblazer_private.settlement_plan(uuid,boolean),trailblazer_private.early_settlement_plan(uuid)
  from public,anon,authenticated;

create or replace function public.trip_settlement(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('currency',t.base_currency,'memberId',m.id,'status',t.status,'isAdmin',m.role='admin',
    'canManage',m.role='admin' and (m.left_at is null or m.left_at>now()) and (t.status<>'ongoing' or m.joined_at<=now()),
    'balances',trailblazer_private.balance_rows(t.id),
    'preview',case when t.status in ('planning','ongoing') then trailblazer_private.settlement_plan(t.id)||
      jsonb_build_object('financialSnapshot',trailblazer_private.financial_snapshot(t),'openPlannedCostCount',
        (select count(*) from public.planned_costs where trip_id=t.id and status='open')) end,
    'live',case when t.status in ('planning','ongoing') then
      trailblazer_private.early_settlement_plan(t.id) end,
    'transfers',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'fromMemberId',s.from_member_id,'toMemberId',s.to_member_id,
      'amountMinor',s.amount_minor::text,'status',s.status,'phase',s.phase,'algorithm',s.algorithm,'version',s.version,
      'markedPaidAt',s.marked_paid_at,'confirmedAt',s.confirmed_at,'rejectionReason',s.rejection_reason)
      order by (s.status in ('pending','marked_paid')) desc,s.marked_paid_at desc nulls last,s.id)
      from public.settlements s where s.trip_id=t.id),'[]'::jsonb))
  from public.trips t join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid() where t.id=p_trip
$$;

create or replace function public.write_trip_settlement(p_trip uuid,p_action text,p_id uuid,p_input jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  t public.trips; actor public.trip_members; transfer public.settlements;
  plan jsonb; saved jsonb; replay uuid; target uuid; next_status text; reason text; candidate jsonb;
begin
  if p_action is null or p_action not in ('start','close','record-paid','mark-paid','confirm','reject')
    or jsonb_typeof(p_input) is distinct from 'object' or (p_action in ('start','close','record-paid'))<>(p_id is null)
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
      if exists(select 1 from public.settlements where trip_id=p_trip and phase='early' and status='marked_paid') then
        raise sqlstate 'PT409' using message='Confirm or reject payments awaiting receipt before closing the trip.';
      end if;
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
  elsif p_action='record-paid' then
    if t.status not in ('planning','ongoing') or
      p_input->>'expectedFinancialSnapshot' is distinct from trailblazer_private.financial_snapshot(t)
      then raise sqlstate 'PT409' using message='The trip changed. Refresh and review the payment before recording it.'; end if;
    plan := trailblazer_private.early_settlement_plan(p_trip);
    select item into candidate from jsonb_array_elements(plan->'transfers') item
      where (item->>'fromMemberId')::uuid=actor.id and item->>'toMemberId'=p_input->>'toMemberId'
        and item->>'amountMinor'=p_input->>'amountMinor';
    if not found then raise sqlstate 'PT409' using message='This payment is no longer suggested for your balance.'; end if;
    insert into public.settlements(trip_id,from_member_id,to_member_id,amount_minor,algorithm,phase,status,marked_paid_at)
      values(p_trip,actor.id,(candidate->>'toMemberId')::uuid,(candidate->>'amountMinor')::numeric,
        plan->>'algorithm','early','marked_paid',statement_timestamp()) returning * into transfer;
    target := transfer.id;
    update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
    saved := jsonb_build_object('id',target,'status',transfer.status,'version',transfer.version,'tripStatus',t.status);
  else
    select * into transfer from public.settlements where trip_id=p_trip and id=p_id for update;
    if not found then raise sqlstate 'PT404'; end if;
    if actor.id <> (case when p_action='mark-paid' then transfer.from_member_id else transfer.to_member_id end)
      then raise sqlstate 'PT403'; end if;
    if (transfer.phase='final' and t.status<>'settlement_pending') or
      (transfer.phase='early' and (t.status not in ('planning','ongoing') or p_action='mark-paid')) or transfer.version is distinct from (p_input->>'expectedVersion')::bigint
      or transfer.status <> (case when p_action='mark-paid' then 'pending' else 'marked_paid' end)
      then raise sqlstate 'PT409'; end if;
    reason := nullif(btrim(p_input->>'reason'),'');
    if p_action<>'reject' and reason is not null then raise sqlstate 'PT422'; end if;
    next_status := case p_action when 'mark-paid' then 'marked_paid' when 'confirm' then 'confirmed'
      else case when transfer.phase='early' then 'rejected' else 'pending' end end;
    update public.settlements set status=next_status,version=version+1,
      marked_paid_at=case when p_action='mark-paid' then statement_timestamp()
        when next_status<>'pending' then transfer.marked_paid_at end,
      confirmed_at=case when p_action='confirm' then statement_timestamp() end,rejection_reason=reason
      where id=p_id returning * into transfer;
    if p_action='confirm' and transfer.phase='final' and not exists(
      select 1 from public.settlements where trip_id=p_trip and phase='final' and status<>'confirmed') then
      update public.trips set status='completed',completed_at=statement_timestamp(),version=version+1,
        itinerary_revision=itinerary_revision+1 where id=p_trip returning * into t;
    else
      update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
    end if;
    saved := jsonb_build_object('id',target,'status',transfer.status,'version',transfer.version,'tripStatus',t.status);
  end if;
  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary,metadata)
    values(p_trip,actor.id,p_action,case when p_action in ('start','close') then 'trip' else 'settlement' end,target,
      case p_action when 'start' then 'Started the trip' when 'close' then 'Closed the expense ledger'
        when 'mark-paid' then 'Marked a transfer paid' when 'record-paid' then 'Recorded an early payment'
        when 'confirm' then 'Confirmed a transfer' when 'reject' then 'Rejected a payment' end,
      jsonb_strip_nulls(jsonb_build_object('status',saved->>'status','reason',reason)));
  perform trailblazer_private.finish_request(p_key,p_trip,target);
  update public.mutation_requests set result_data=saved where actor_user_id=auth.uid() and request_id=p_key;
  return saved;
exception when invalid_text_representation or numeric_value_out_of_range then raise sqlstate 'PT422';
end $$;

create or replace function public.trip_analytics(p_trip uuid,p_scope text) returns jsonb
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
    where s.status<>'rejected' and (p_scope='group' or t.member_id in (s.from_member_id,s.to_member_id))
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

commit;
