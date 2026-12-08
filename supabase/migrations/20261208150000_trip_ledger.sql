begin;

alter table public.travel_segments add unique (trip_id, id);
alter table public.mutation_requests add column result_data jsonb;

create table public.planned_costs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  stop_id uuid, segment_id uuid, activity_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  category text not null check (category in ('food','stay','transport','activities','shopping','other')),
  nature text not null check (nature in ('fixed','variable')),
  estimate_minor bigint not null check (estimate_minor between 0 and 9007199254740991),
  currency public.trailblazer_currency not null,
  status text not null default 'open' check (status in ('open','completed','cancelled')),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  check (num_nonnulls(stop_id, segment_id, activity_id) <= 1),
  unique (trip_id, id),
  foreign key (trip_id, stop_id) references public.trip_stops(trip_id,id),
  foreign key (trip_id, segment_id) references public.travel_segments(trip_id,id),
  foreign key (trip_id, activity_id) references public.activities(trip_id,id)
);

create table public.planned_cost_splits (
  trip_id uuid not null,
  planned_cost_id uuid not null,
  member_id uuid not null,
  estimated_share_minor bigint not null check (estimated_share_minor between 0 and 9007199254740991),
  primary key (planned_cost_id, member_id),
  foreign key (trip_id, planned_cost_id) references public.planned_costs(trip_id,id),
  foreign key (trip_id, member_id) references public.trip_members(trip_id,id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  created_by_member_id uuid not null,
  payer_member_id uuid not null,
  planned_cost_id uuid,
  stop_id uuid, segment_id uuid, activity_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  category text not null check (category in ('food','stay','transport','activities','shopping','other')),
  nature text not null check (nature in ('fixed','variable')),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  occurred_at timestamptz not null,
  split_type text not null check (split_type in ('equal','exact')),
  eligibility_override_reason text check (char_length(btrim(eligibility_override_reason)) between 1 and 500),
  version bigint not null default 1,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(planned_cost_id,stop_id,segment_id,activity_id) <= 1),
  unique (trip_id, id),
  foreign key (trip_id, created_by_member_id) references public.trip_members(trip_id,id),
  foreign key (trip_id, payer_member_id) references public.trip_members(trip_id,id),
  foreign key (trip_id, planned_cost_id) references public.planned_costs(trip_id,id),
  foreign key (trip_id, stop_id) references public.trip_stops(trip_id,id),
  foreign key (trip_id, segment_id) references public.travel_segments(trip_id,id),
  foreign key (trip_id, activity_id) references public.activities(trip_id,id)
);
create index expenses_trip_occurrence on public.expenses(trip_id, occurred_at desc, id desc);
create index expenses_planned on public.expenses(trip_id, planned_cost_id) where voided_at is null;

create table public.expense_splits (
  trip_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  share_minor bigint not null check (share_minor between 0 and 9007199254740991),
  primary key (expense_id, member_id),
  foreign key (trip_id, expense_id) references public.expenses(trip_id,id),
  foreign key (trip_id, member_id) references public.trip_members(trip_id,id)
);
create index expense_splits_trip_member on public.expense_splits(trip_id,member_id);

do $$
declare relation text;
begin
  foreach relation in array array['planned_costs','planned_cost_splits','expenses','expense_splits'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public, anon, authenticated',relation);
    execute format('grant select on public.%I to authenticated',relation);
    execute format('create policy ledger_member_read on public.%I for select to authenticated using (trailblazer_private.is_member(trip_id))',relation);
  end loop;
end $$;

create function trailblazer_private.guard_ledger_currency() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  if new.base_currency is distinct from old.base_currency
    and exists(select 1 from public.expenses where trip_id=old.id) then
    raise sqlstate 'PT422' using message='The trip currency is locked after the first recorded expense.';
  end if;
  return new;
end $$;
create trigger guard_ledger_currency before update of base_currency on public.trips
  for each row execute function trailblazer_private.guard_ledger_currency();

-- The existing trip-create, invite-accept and participation RPCs already serialize on the trip.
create function trailblazer_private.invalidate_ledger_roster() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  update public.trips set itinerary_revision=itinerary_revision+1 where id=new.trip_id;
  return new;
end $$;
create trigger invalidate_ledger_roster after insert or update of joined_at,left_at on public.trip_members
  for each row execute function trailblazer_private.invalidate_ledger_roster();

create function trailblazer_private.check_cost_target(p_trip uuid,p_stop uuid,p_segment uuid,p_activity uuid)
returns void language plpgsql stable set search_path=pg_catalog as $$
begin
  if num_nonnulls(p_stop,p_segment,p_activity)>1
    or (p_stop is not null and not exists(select 1 from public.trip_stops where trip_id=p_trip and id=p_stop and archived_at is null))
    or (p_segment is not null and not exists(select 1 from public.travel_segments where trip_id=p_trip and id=p_segment and archived_at is null))
    or (p_activity is not null and not exists(select 1 from public.activities a join public.trip_stops s
      on (s.trip_id,s.id)=(a.trip_id,a.stop_id) where a.trip_id=p_trip and a.id=p_activity and a.archived_at is null and s.archived_at is null))
    then raise sqlstate 'PT422' using message='Choose an active itinerary item from this trip.'; end if;
end $$;

-- Exact shares are also used for optional planned allocations. Currency arithmetic stays integral.
create function trailblazer_private.cost_shares(p_amount bigint,p_split jsonb)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare
  kind text := p_split->>'type';
  selected jsonb := p_split->(case when kind='equal' then 'participantIds' else 'shares' end);
  result jsonb; total numeric; participants integer; distinct_ids integer;
begin
  if kind is null or kind not in ('equal','exact') or jsonb_typeof(selected) is distinct from 'array'
    or p_amount is null or p_amount not between 0 and 9007199254740991 then raise sqlstate 'PT422'; end if;
  if jsonb_array_length(selected) not between 1 and 1000 then
    raise sqlstate 'PT422' using message='Choose at least one participant.'; end if;
  if exists(select 1 from jsonb_array_elements(selected) item where
    (kind='equal' and jsonb_typeof(item)<>'string') or (kind='exact' and
      (jsonb_typeof(item)<>'object' or jsonb_typeof(item->'memberId') is distinct from 'string'
      or jsonb_typeof(item->'amountMinor') is distinct from 'number'
      or (item->>'amountMinor') !~ '^[0-9]+$'))) then raise sqlstate 'PT422'; end if;
  with members as (
    select case when kind='equal' then (item#>>'{}')::uuid else (item->>'memberId')::uuid end as id,
      case when kind='exact' then (item->>'amountMinor')::bigint end as entered
    from jsonb_array_elements(selected) item
  ), shares as (
    select id,coalesce(entered,p_amount/count(*) over() +
      (row_number() over(order by id)<=p_amount%count(*) over())::int) as amount from members
  )
  select jsonb_agg(jsonb_build_object('memberId',id,'shareMinor',amount) order by id),
    sum(amount),count(*),count(distinct id) into result,total,participants,distinct_ids from shares;
  if total<>p_amount or participants<>distinct_ids then
    raise sqlstate 'PT422' using message='Choose distinct participants and make sure their shares add up to the amount.'; end if;
  return result;
end $$;

create function trailblazer_private.expense_preview(p_trip uuid,p_input jsonb,p_admin boolean)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare
  amount bigint := (p_input->>'amountMinor')::bigint;
  occurred timestamptz := trailblazer_private.itinerary_time(p_input->>'occurredAt');
  payer uuid := (p_input->>'payerMemberId')::uuid;
  override_dates boolean := coalesce((p_input->>'adminOverride')::boolean,false);
  reason text := nullif(btrim(p_input->>'overrideReason'),'');
  shares jsonb; signature text; code public.trailblazer_currency;
begin
  select base_currency into code from public.trips where id=p_trip;
  if p_input ? 'expectedCurrency' and p_input->>'expectedCurrency' is distinct from code::text then
    raise sqlstate 'PT409' using message='The trip currency changed. Review the amount in the new currency.'; end if;
  if amount is null or amount<=0 or jsonb_typeof(p_input->'amountMinor') is distinct from 'number'
    or occurred is null or occurred>statement_timestamp()
    then raise sqlstate 'PT422' using message='Enter a positive amount and a date and time that has already occurred.'; end if;
  if override_dates and not p_admin then raise sqlstate 'PT403'; end if;
  if (override_dates and (reason is null or char_length(reason)>500)) or (not override_dates and reason is not null) then
    raise sqlstate 'PT422' using message='Enter a reason for the participation override.'; end if;
  if not exists(select 1 from public.trip_members where trip_id=p_trip and id=payer) then
    raise sqlstate 'PT422' using message='Choose a payer from this trip.'; end if;
  shares := trailblazer_private.cost_shares(amount,p_input->'split');
  select encode(extensions.digest(jsonb_build_array(code,occurred,payer,amount,shares,p_input->'split'->>'type',
    override_dates,reason,(select jsonb_agg(jsonb_build_array(id,version) order by id)
    from public.trip_members where trip_id=p_trip))::text,'sha256'),'hex') into signature;
  if p_input ? 'eligibilityFingerprint' and p_input->>'eligibilityFingerprint' is distinct from signature then
    raise sqlstate 'PT409' using message='Participation or the split changed. Preview it again.'; end if;
  if exists(select 1 from jsonb_array_elements(shares) s left join public.trip_members m
    on m.trip_id=p_trip and m.id=(s->>'memberId')::uuid where m.id is null
      or (not override_dates and (m.joined_at>occurred or m.left_at<=occurred))) then
    raise sqlstate 'PT422' using message='Choose trip members who participated at the expense time, or review the admin override.'; end if;
  return jsonb_build_object('currency',code,'amountMinor',amount,'splits',shares,'eligibilityFingerprint',signature);
end $$;

create function public.preview_trip_expense(p_trip uuid,p_input jsonb) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare admin boolean;
begin
  select m.role='admin' into admin from public.trip_members m join public.trips t on t.id=m.trip_id
  where m.trip_id=p_trip and m.user_id=auth.uid();
  if not found then raise sqlstate 'PT404'; end if;
  return trailblazer_private.expense_preview(p_trip,p_input,admin);
exception when invalid_text_representation or numeric_value_out_of_range then raise sqlstate 'PT422';
end $$;

create function public.write_trip_ledger(p_trip uuid,p_operation text,p_id uuid,p_input jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  t public.trips; actor public.trip_members; cost public.planned_costs; expense public.expenses;
  replay uuid; target uuid; result jsonb; preview jsonb; shares jsonb;
  version_expected bigint := (p_input->>'expectedVersion')::bigint;
  title_value text := btrim(p_input->>'title');
  category_value text := p_input->>'category'; nature_value text := p_input->>'nature';
  status_value text := p_input->>'status';
  stop_value uuid := (p_input->>'stopId')::uuid; segment_value uuid := (p_input->>'segmentId')::uuid;
  activity_value uuid := (p_input->>'activityId')::uuid; plan_value uuid := (p_input->>'plannedCostId')::uuid;
  is_plan boolean := p_operation in ('create_plan','edit_plan','cancel_plan');
  is_create boolean := p_operation in ('create_plan','create_expense');
  replaces_splits boolean; estimate bigint; code public.trailblazer_currency;
begin
  if p_operation is null or p_operation not in ('create_plan','edit_plan','cancel_plan','create_expense','edit_expense','void_expense')
    or jsonb_typeof(p_input) is distinct from 'object' or is_create<>(p_id is null) then raise sqlstate 'PT422'; end if;
  if not trailblazer_private.is_member(p_trip) then raise sqlstate 'PT404'; end if;
  select * into t from public.trips where id=p_trip for update;
  replay := trailblazer_private.begin_request(p_key,'ledger:'||p_operation,p_trip,jsonb_build_array(p_trip,p_id,p_input));
  if replay is not null then
    return (select result_data from public.mutation_requests where actor_user_id=auth.uid() and request_id=p_key);
  end if;
  perform trailblazer_private.lock_trip(p_trip,false);
  perform trailblazer_private.limit_requests('ledger',60);
  select * into strict actor from public.trip_members where trip_id=p_trip and user_id=auth.uid();
  if p_input ? 'expectedCurrency' and p_input->>'expectedCurrency' is distinct from t.base_currency::text then
    raise sqlstate 'PT409' using message='The trip currency changed. Review the amount in the new currency.'; end if;

  if is_plan then
    if not is_create then
      select * into cost from public.planned_costs where trip_id=p_trip and id=p_id for update;
      if not found then raise sqlstate 'PT404'; end if;
      if cost.version is distinct from version_expected then raise sqlstate 'PT409'; end if;
    end if;
    if p_operation='cancel_plan' then
      update public.planned_costs set status='cancelled',version=version+1 where id=p_id returning * into cost;
    elsif not is_create and p_input ? 'status' and not (p_input ? 'estimateMinor') then
      update public.planned_costs set status=status_value,version=version+1 where id=p_id returning * into cost;
    else
      if not is_create and cost.status<>'open' then
        raise sqlstate 'PT422' using message='Reopen this estimate before editing its details.'; end if;
      if is_create or (cost.stop_id,cost.segment_id,cost.activity_id) is distinct from (stop_value,segment_value,activity_value) then
        if not is_create and exists(select 1 from public.expenses where trip_id=p_trip and planned_cost_id=p_id) then
          raise sqlstate 'PT422' using message='Keep the itinerary association once a payment has been recorded.'; end if;
        perform trailblazer_private.check_cost_target(p_trip,stop_value,segment_value,activity_value);
      end if;
      estimate := (p_input->>'estimateMinor')::bigint;
      code := t.base_currency;
      if not is_create and cost.currency<>code then
        raise sqlstate 'PT422' using message='This estimate uses the previous trip currency. Create a new estimate in the current currency.'; end if;
      if jsonb_typeof(p_input->'estimateMinor') is distinct from 'number' then raise sqlstate 'PT422'; end if;
      if jsonb_typeof(p_input->'expectedShares') is distinct from 'null' and p_input ? 'expectedShares' then
        shares := trailblazer_private.cost_shares(estimate,jsonb_build_object('type','exact','shares',p_input->'expectedShares'));
      end if;
      if is_create then
        insert into public.planned_costs(trip_id,stop_id,segment_id,activity_id,title,category,nature,estimate_minor,currency)
          values(p_trip,stop_value,segment_value,activity_value,title_value,category_value,nature_value,estimate,code) returning * into cost;
      else
        update public.planned_costs set stop_id=stop_value,segment_id=segment_value,activity_id=activity_value,
          title=title_value,category=category_value,nature=nature_value,estimate_minor=estimate,version=version+1 where id=p_id returning * into cost;
        delete from public.planned_cost_splits where planned_cost_id=p_id;
      end if;
      insert into public.planned_cost_splits(trip_id,planned_cost_id,member_id,estimated_share_minor)
        select p_trip,cost.id,(s->>'memberId')::uuid,(s->>'shareMinor')::bigint from jsonb_array_elements(shares) s;
    end if;
    target := cost.id;
    result := jsonb_build_object('id',target,'version',cost.version,'status',cost.status);
  else
    if not is_create then
      select * into expense from public.expenses where trip_id=p_trip and id=p_id for update;
      if not found then raise sqlstate 'PT404'; end if;
      if actor.role<>'admin' and expense.created_by_member_id<>actor.id then raise sqlstate 'PT403'; end if;
      if expense.version is distinct from version_expected or expense.voided_at is not null then raise sqlstate 'PT409'; end if;
    end if;
    if p_operation='void_expense' then
      update public.expenses set voided_at=statement_timestamp(),version=version+1 where id=p_id returning * into expense;
    else
      if is_create or (expense.stop_id,expense.segment_id,expense.activity_id,expense.planned_cost_id)
        is distinct from (stop_value,segment_value,activity_value,plan_value) then
        perform trailblazer_private.check_cost_target(p_trip,stop_value,segment_value,activity_value);
        if plan_value is not null and not exists(select 1 from public.planned_costs
          where trip_id=p_trip and id=plan_value and status<>'cancelled' and currency=t.base_currency) then
          raise sqlstate 'PT422' using message='Choose a planned cost in the current trip currency that has not been cancelled.'; end if;
      end if;
      replaces_splits := p_input ? 'split';
      if is_create or replaces_splits then
        preview := trailblazer_private.expense_preview(p_trip,p_input,actor.role='admin');
        shares := preview->'splits';
        expense.amount_minor := (p_input->>'amountMinor')::bigint;
        expense.payer_member_id := (p_input->>'payerMemberId')::uuid;
        expense.occurred_at := trailblazer_private.itinerary_time(p_input->>'occurredAt');
        expense.split_type := p_input->'split'->>'type';
        expense.eligibility_override_reason := nullif(btrim(p_input->>'overrideReason'),'');
      elsif p_input ?| array['amountMinor','payerMemberId','occurredAt','adminOverride','overrideReason','eligibilityFingerprint'] then
        raise sqlstate 'PT422';
      end if;
      if is_create then
        insert into public.expenses(trip_id,created_by_member_id,payer_member_id,planned_cost_id,stop_id,segment_id,activity_id,
          title,category,nature,amount_minor,occurred_at,split_type,eligibility_override_reason)
        values(p_trip,actor.id,expense.payer_member_id,plan_value,stop_value,segment_value,activity_value,
          title_value,category_value,nature_value,expense.amount_minor,expense.occurred_at,expense.split_type,expense.eligibility_override_reason)
        returning * into expense;
      else
        update public.expenses set title=title_value,category=category_value,nature=nature_value,planned_cost_id=plan_value,stop_id=stop_value,
          segment_id=segment_value,activity_id=activity_value,payer_member_id=expense.payer_member_id,
          occurred_at=expense.occurred_at,amount_minor=expense.amount_minor,split_type=expense.split_type,
          eligibility_override_reason=expense.eligibility_override_reason,version=version+1 where id=p_id returning * into expense;
      end if;
      if replaces_splits then
        delete from public.expense_splits where expense_id=expense.id;
        insert into public.expense_splits(trip_id,expense_id,member_id,share_minor)
          select p_trip,expense.id,(s->>'memberId')::uuid,(s->>'shareMinor')::bigint from jsonb_array_elements(shares) s;
      end if;
    end if;
    target := expense.id;
    result := jsonb_build_object('id',target,'currency',t.base_currency,'amountMinor',expense.amount_minor,
      'splits',(select jsonb_agg(jsonb_build_object('memberId',member_id,'shareMinor',share_minor) order by member_id)
        from public.expense_splits where expense_id=target),'version',expense.version,'voidedAt',expense.voided_at);
  end if;

  insert into public.activity_logs(trip_id,actor_member_id,action,entity_type,entity_id,summary,metadata)
  values(p_trip,actor.id,p_operation,case when is_plan then 'planned_cost' else 'expense' end,target,
    initcap(replace(p_operation,'_',' '))||': '||coalesce(cost.title,expense.title),
    jsonb_strip_nulls(jsonb_build_object('overrideReason',case when replaces_splits then expense.eligibility_override_reason end,
      'status',cost.status,'version',result->'version')));
  update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
  perform trailblazer_private.finish_request(p_key,p_trip,target);
  update public.mutation_requests set result_data=result where actor_user_id=auth.uid() and request_id=p_key;
  return result;
exception when invalid_text_representation or numeric_value_out_of_range then raise sqlstate 'PT422';
end $$;

revoke all on function trailblazer_private.guard_ledger_currency(),trailblazer_private.invalidate_ledger_roster(),
  trailblazer_private.check_cost_target(uuid,uuid,uuid,uuid),
  trailblazer_private.cost_shares(bigint,jsonb),trailblazer_private.expense_preview(uuid,jsonb,boolean),
  public.preview_trip_expense(uuid,jsonb),public.write_trip_ledger(uuid,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.preview_trip_expense(uuid,jsonb),public.write_trip_ledger(uuid,text,uuid,jsonb,uuid) to authenticated;

create function trailblazer_private.cost_target_label(p_trip uuid,p_stop uuid,p_segment uuid,p_activity uuid)
returns text language sql stable set search_path=pg_catalog as $$
  select coalesce((select location_name from public.trip_stops where trip_id=p_trip and id=p_stop),
    (select a.location_name||' to '||b.location_name from public.travel_segments s
      join public.trip_stops a on (a.trip_id,a.id)=(s.trip_id,s.from_stop_id)
      join public.trip_stops b on (b.trip_id,b.id)=(s.trip_id,s.to_stop_id) where s.trip_id=p_trip and s.id=p_segment),
    (select title from public.activities where trip_id=p_trip and id=p_activity))
$$;

create function public.trip_financials(p_trip uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with scope as (
    select t.*,m.id as member_id,m.role,
      t.status in ('planning','ongoing') and (m.left_at is null or m.left_at>now())
        and (t.status<>'ongoing' or m.joined_at<=now()) as can_edit
    from public.trips t join public.trip_members m on m.trip_id=t.id and m.user_id=auth.uid() where t.id=p_trip
  ), active_expenses as (
    select e.* from public.expenses e join scope t on e.trip_id=t.id where e.voided_at is null
  ), paid as (
    select payer_member_id as id,sum(amount_minor) as total from active_expenses group by payer_member_id
  ), consumed as (
    select s.member_id as id,sum(s.share_minor) as total from public.expense_splits s
    join active_expenses e on (e.trip_id,e.id)=(s.trip_id,s.expense_id) group by s.member_id
  ), plan_payments as (
    select planned_cost_id,sum(amount_minor) as total from active_expenses where planned_cost_id is not null group by planned_cost_id
  ), plan_shares as (
    select s.planned_cost_id,jsonb_agg(jsonb_build_object('memberId',s.member_id,'amountMinor',s.estimated_share_minor)
      order by s.member_id) as shares from public.planned_cost_splits s join scope t on t.id=s.trip_id group by s.planned_cost_id
  ), plans as (
    select p.*,coalesce(a.total,0) as actual,ps.shares
    from public.planned_costs p join scope t on t.id=p.trip_id
    left join plan_payments a on a.planned_cost_id=p.id left join plan_shares ps on ps.planned_cost_id=p.id
  ), item_costs as (
    select coalesce(p.stop_id,p.segment_id,p.activity_id) as id,p.estimate_minor::numeric as estimate,0::numeric as actual
    from plans p join scope t on t.id=p.trip_id where p.status<>'cancelled' and p.currency=t.base_currency
    union all
    select coalesce(e.stop_id,e.segment_id,e.activity_id,p.stop_id,p.segment_id,p.activity_id),0,e.amount_minor
    from active_expenses e left join plans p on p.id=e.planned_cost_id
  ), items as (
    select id,sum(estimate)::text as "estimateMinor",sum(actual)::text as "actualMinor"
    from item_costs where id is not null group by id
  ), totals as (
    select coalesce((select sum(total) from paid),0) as actual,
      coalesce((select sum(estimate_minor) from plans p where p.status<>'cancelled' and p.currency=t.base_currency),0) as estimate
    from scope t
  )
  select jsonb_build_object('currency',t.base_currency,'timezone',t.timezone,'memberId',t.member_id,'isAdmin',t.role='admin',
    'canEdit',t.can_edit,'currencyLocked',exists(select 1 from public.expenses where trip_id=t.id),
    'summary',jsonb_build_object('actualMinor',totals.actual::text,'estimateMinor',totals.estimate::text,
      'budgetMinor',t.budget_minor,'remainingMinor',(t.budget_minor-totals.actual)::text,
      'otherCurrencyPlans',(select count(*) from plans where status<>'cancelled' and currency<>t.base_currency)),
    'items',coalesce((select jsonb_agg(to_jsonb(i)) from items i),'[]'::jsonb),
    'plans',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.category,'nature',p.nature,
      'estimateMinor',p.estimate_minor,'actualMinor',p.actual::text,'currency',p.currency,'status',p.status,'version',p.version,
      'stopId',p.stop_id,'segmentId',p.segment_id,'activityId',p.activity_id,
      'targetLabel',trailblazer_private.cost_target_label(t.id,p.stop_id,p.segment_id,p.activity_id),
      'expectedShares',p.shares,'hasPayments',exists(select 1 from public.expenses where trip_id=t.id and planned_cost_id=p.id))
      order by p.created_at desc,p.id desc) from plans p),'[]'::jsonb),
    'recent',coalesce((select jsonb_agg(to_jsonb(event) order by event."createdAt" desc,event.id desc)
      from (select l.id,l.summary,p.display_name as actor,l.created_at as "createdAt" from public.activity_logs l
        join public.trip_members m on (m.trip_id,m.id)=(l.trip_id,l.actor_member_id) join public.profiles p on p.id=m.user_id
        where l.trip_id=t.id and l.entity_type in ('planned_cost','expense') order by l.created_at desc,l.id desc limit 6) event),'[]'::jsonb),
    'balances',coalesce((select jsonb_agg(jsonb_build_object('memberId',m.id,'name',p.display_name,
      'paidMinor',coalesce(a.total,0)::text,'shareMinor',coalesce(c.total,0)::text,
      'netMinor',(coalesce(a.total,0)-coalesce(c.total,0))::text) order by m.accepted_at,m.id)
      from public.trip_members m join public.profiles p on p.id=m.user_id left join paid a on a.id=m.id
      left join consumed c on c.id=m.id where m.trip_id=t.id),'[]'::jsonb))
  from scope t cross join totals
$$;

create function public.trip_expenses(p_trip uuid,p_filters jsonb) returns jsonb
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
    and (payer is null or x.payer_member_id=payer)
    and (participant is null or exists(select 1 from public.expense_splits s where s.expense_id=x.id and s.member_id=participant))
    and (start_date is null or x.occurred_at>=(start_date::timestamp at time zone zone))
    and (end_date is null or x.occurred_at<((end_date+1)::timestamp at time zone zone))
    and (linked is null or
      (coalesce(x.stop_id,x.segment_id,x.activity_id,plan.stop_id,plan.segment_id,plan.activity_id) is not null)=linked)
    order by x.occurred_at desc,x.id desc limit 26) e left join public.planned_costs p on p.id=e.planned_cost_id);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise sqlstate 'PT422';
end $$;

revoke all on function trailblazer_private.cost_target_label(uuid,uuid,uuid,uuid), public.trip_financials(uuid),
  public.trip_expenses(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.trip_financials(uuid),public.trip_expenses(uuid,jsonb) to authenticated;

commit;
