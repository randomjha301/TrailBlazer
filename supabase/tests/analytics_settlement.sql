-- Run the complete file on an approved test target. All changes roll back.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

insert into auth.users(id,email) values
  ('a7a60000-07da-4959-8000-000000000101','reporting-owner@example.invalid'),
  ('a7a60000-07da-4959-8000-000000000102','reporting-payer@example.invalid'),
  ('a7a60000-07da-4959-8000-000000000103','reporting-outsider@example.invalid');
insert into public.profiles(id,username,display_name) values
  ('a7a60000-07da-4959-8000-000000000101','reporting_owner','Reporting owner'),
  ('a7a60000-07da-4959-8000-000000000102','reporting_payer','Reporting payer'),
  ('a7a60000-07da-4959-8000-000000000103','reporting_outsider','Reporting outsider');
insert into public.trips(id,created_by,name,start_date,end_date,timezone,base_currency,budget_minor) values
  ('a7a60000-07da-4959-8000-000000000201','a7a60000-07da-4959-8000-000000000101','Reporting fixture',current_date-7,current_date-3,'Asia/Kolkata','INR',1000),
  ('a7a60000-07da-4959-8000-000000000202','a7a60000-07da-4959-8000-000000000103','Empty reporting fixture',current_date-7,current_date-3,'Asia/Kolkata','INR',null);
insert into public.trip_members(id,trip_id,user_id,role,joined_at,left_at) values
  ('a7a60000-07da-4959-8000-000000000301','a7a60000-07da-4959-8000-000000000201','a7a60000-07da-4959-8000-000000000101','admin',now()-interval '14 days',null),
  ('a7a60000-07da-4959-8000-000000000302','a7a60000-07da-4959-8000-000000000201','a7a60000-07da-4959-8000-000000000102','member',now()-interval '14 days',now()-interval '1 day'),
  ('a7a60000-07da-4959-8000-000000000303','a7a60000-07da-4959-8000-000000000202','a7a60000-07da-4959-8000-000000000103','admin',now()-interval '14 days',null);
insert into public.trips(id,created_by,name,start_date,end_date,timezone,base_currency,status) values
  ('a7a60000-07da-4959-8000-000000000203','a7a60000-07da-4959-8000-000000000103','Early start fixture',current_date+1,current_date+2,'Asia/Kolkata','INR','ongoing');
insert into public.trip_members(id,trip_id,user_id,role,joined_at,left_at) values
  ('a7a60000-07da-4959-8000-000000000304','a7a60000-07da-4959-8000-000000000203','a7a60000-07da-4959-8000-000000000103','admin',now()+interval '1 day',null);

set local role authenticated;
do $$
declare
  trip uuid := 'a7a60000-07da-4959-8000-000000000201';
  empty_trip uuid := 'a7a60000-07da-4959-8000-000000000202';
  empty_admin uuid := 'a7a60000-07da-4959-8000-000000000303';
  early_trip uuid := 'a7a60000-07da-4959-8000-000000000203';
  early_admin uuid := 'a7a60000-07da-4959-8000-000000000304';
  owner_user uuid := 'a7a60000-07da-4959-8000-000000000101';
  payer_user uuid := 'a7a60000-07da-4959-8000-000000000102';
  outsider uuid := 'a7a60000-07da-4959-8000-000000000103';
  creditor uuid := 'a7a60000-07da-4959-8000-000000000301';
  debtor uuid := 'a7a60000-07da-4959-8000-000000000302';
  transfer uuid; close_key uuid := gen_random_uuid(); confirm_key uuid := gen_random_uuid();
  initial_snapshot text; preview jsonb; result jsonb; closure jsonb; totals jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  perform public.write_trip_settlement(trip,'start',null,'{}',gen_random_uuid());
  initial_snapshot := public.trip_settlement(trip)->'preview'->>'financialSnapshot';
  perform public.write_trip_ledger(trip,'create_plan',null,
    '{"title":"Stay estimate","category":"stay","nature":"fixed","estimateMinor":250}',gen_random_uuid());
  perform public.write_trip_ledger(trip,'create_expense',null,jsonb_build_object(
    'title','Food paid','category','food','nature','variable','amountMinor',400,'payerMemberId',creditor,
    'occurredAt',to_char((now()-interval '9 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'split',jsonb_build_object('type','equal','participantIds',jsonb_build_array(creditor,debtor))),gen_random_uuid());

  begin
    perform public.write_trip_settlement(trip,'close',null,jsonb_build_object('expectedFinancialSnapshot',initial_snapshot),close_key);
    raise exception 'Stale trip preview could close the changed ledger';
  exception when sqlstate 'PT409' then null; end;
  preview := public.trip_settlement(trip)->'preview';
  if preview->>'algorithm' is distinct from 'exact' or preview->>'openPlannedCostCount' is distinct from '1'
    or preview->'transfers'->0->>'amountMinor' is distinct from '200' or jsonb_array_length(preview->'transfers')<>1
    then raise exception 'Settlement preview does not reconcile'; end if;
  totals := public.trip_analytics(trip,'group');
  if totals->'summary'->>'actualMinor' is distinct from '400' or totals->'summary'->>'estimateMinor' is distinct from '250'
    or totals->'summary'->>'remainingMinor' is distinct from '600' or totals->'categoryBreakdown'->0->>'category' is distinct from 'food'
    or totals->'dailyExpenditure'->0->>'amountMinor' is distinct from '400'
    then raise exception 'Analytics totals do not match the ledger'; end if;

  closure := jsonb_build_object('expectedFinancialSnapshot',preview->>'financialSnapshot');
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  if public.trip_analytics(trip,'personal')->'summary'->>'actualMinor' is distinct from '200'
    then raise exception 'Inactive traveler could not see their own allocated analytics'; end if;
  begin
    perform public.write_trip_settlement(trip,'close',null,closure,gen_random_uuid());
    raise exception 'A non-admin closed a trip';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  result := public.write_trip_settlement(trip,'close',null,closure,close_key);
  if result->>'status' is distinct from 'settlement_pending'
    or public.write_trip_settlement(trip,'close',null,closure,close_key) is distinct from result
    then raise exception 'Closure failed or repeated the transfer generation'; end if;
  select id into strict transfer from public.settlements where trip_id=trip;
  begin
    perform public.write_trip_ledger(trip,'create_plan',null,
      '{"title":"After close","category":"stay","nature":"fixed","estimateMinor":1}',gen_random_uuid());
    raise exception 'A closed ledger accepted changes';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.write_trip_settlement(trip,'mark-paid',transfer,'{"expectedVersion":1}',gen_random_uuid());
    raise exception 'A creditor marked payment for the debtor';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  perform public.write_trip_settlement(trip,'mark-paid',transfer,'{"expectedVersion":1}',gen_random_uuid());
  if public.my_trip_balances()->0->>'netMinor' is distinct from '-200'
    then raise exception 'Marking paid changed balances before confirmation'; end if;
  begin
    perform public.write_trip_settlement(trip,'confirm',transfer,'{"expectedVersion":2}',gen_random_uuid());
    raise exception 'A debtor confirmed their own payment';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  perform public.write_trip_settlement(trip,'reject',transfer,'{"expectedVersion":2,"reason":"Payment not received"}',gen_random_uuid());
  if public.trip_settlement(trip)->'transfers'->0->>'rejectionReason' is distinct from 'Payment not received'
    then raise exception 'Rejection reason was lost'; end if;
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  perform public.write_trip_settlement(trip,'mark-paid',transfer,'{"expectedVersion":3}',gen_random_uuid());
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  result := public.write_trip_settlement(trip,'confirm',transfer,'{"expectedVersion":4}',confirm_key);
  if result->>'status' is distinct from 'confirmed' or result->>'tripStatus' is distinct from 'completed'
    or public.write_trip_settlement(trip,'confirm',transfer,'{"expectedVersion":4}',confirm_key) is distinct from result
    then raise exception 'Confirmation or its retry failed'; end if;
  totals := public.trip_analytics(trip,'group');
  if totals->'summary'->>'actualMinor' is distinct from '400' or totals->'summary'->>'outstandingMinor' is distinct from '0'
    or totals->'settlementProgress'->>'confirmedMinor' is distinct from '200'
    or jsonb_array_length(public.my_trip_balances())<>0
    then raise exception 'Confirmation changed spend or failed to clear balances'; end if;
  begin
    update public.settlements set status='pending' where id=transfer;
    raise exception 'Direct transfer writes were allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.trip_settlement(trip) is not null or public.trip_analytics(trip,'group') is not null
    or exists(select 1 from public.settlements where trip_id=trip)
    then raise exception 'An outsider could read trip reporting'; end if;
  perform public.set_trip_participation(empty_trip,empty_admin,now()+interval '1 day',null,1);
  begin
    perform public.write_trip_settlement(empty_trip,'start',null,'{}',gen_random_uuid());
    raise exception 'Trip started before its admin could log expenses';
  exception when sqlstate 'PT422' then null; end;
  preview := public.trip_settlement(empty_trip)->'preview';
  result := public.write_trip_settlement(empty_trip,'close',null,
    jsonb_build_object('expectedFinancialSnapshot',preview->>'financialSnapshot'),gen_random_uuid());
  if result->>'status' is distinct from 'completed' or exists(select 1 from public.settlements where trip_id=empty_trip)
    then raise exception 'A zero-balance closure generated a transfer'; end if;
  if public.trip_financials(early_trip)->>'canEdit' is distinct from 'false'
    then raise exception 'A future participant could edit expenses'; end if;
  begin
    perform public.set_trip_participation(early_trip,early_admin,now()+interval '2 days',null,1);
    raise exception 'A stranded admin moved their start into the future';
  exception when sqlstate 'PT422' then null; end;
  perform public.set_trip_participation(early_trip,early_admin,now(),null,1);
  if public.trip_financials(early_trip)->>'canEdit' is distinct from 'true'
    then raise exception 'Correcting the participation start did not restore expense entry'; end if;
end $$;
rollback;
