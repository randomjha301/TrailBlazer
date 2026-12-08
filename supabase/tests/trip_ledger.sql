-- Run this complete file as one query. All synthetic users, trips and assertions roll back.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

insert into auth.users(id,email) values
  ('ceae0000-07da-4959-8000-000000000101','ledger-admin@example.invalid'),
  ('ceae0000-07da-4959-8000-000000000102','ledger-member@example.invalid'),
  ('ceae0000-07da-4959-8000-000000000103','ledger-early@example.invalid'),
  ('ceae0000-07da-4959-8000-000000000104','ledger-outsider@example.invalid');
insert into public.profiles(id,username,display_name)
  select id,replace(split_part(email,'@',1),'-','_'),split_part(email,'@',1)
  from auth.users where id in ('ceae0000-07da-4959-8000-000000000101','ceae0000-07da-4959-8000-000000000102',
    'ceae0000-07da-4959-8000-000000000103','ceae0000-07da-4959-8000-000000000104');
insert into public.trips(id,created_by,name,start_date,end_date,timezone,base_currency,budget_minor) values
  ('ceae0000-07da-4959-8000-000000000201','ceae0000-07da-4959-8000-000000000101','Ledger fixture',current_date-14,current_date+2,'Asia/Kolkata','INR',20000),
  ('ceae0000-07da-4959-8000-000000000202','ceae0000-07da-4959-8000-000000000104','Other ledger fixture',current_date-14,current_date+2,'Asia/Kolkata','JPY',null);
insert into public.trip_members(id,trip_id,user_id,role,joined_at,left_at) values
  ('ceae0000-07da-4959-8000-000000000301','ceae0000-07da-4959-8000-000000000201','ceae0000-07da-4959-8000-000000000101','admin',now()-interval '14 days',null),
  ('ceae0000-07da-4959-8000-000000000302','ceae0000-07da-4959-8000-000000000201','ceae0000-07da-4959-8000-000000000102','member',now()-interval '7 days',null),
  ('ceae0000-07da-4959-8000-000000000303','ceae0000-07da-4959-8000-000000000201','ceae0000-07da-4959-8000-000000000103','member',now()-interval '14 days',now()-interval '3 days'),
  ('ceae0000-07da-4959-8000-000000000304','ceae0000-07da-4959-8000-000000000202','ceae0000-07da-4959-8000-000000000104','admin',now()-interval '14 days',null);
insert into public.trip_stops(id,trip_id,location_name,order_index) values
  ('ceae0000-07da-4959-8000-000000000401','ceae0000-07da-4959-8000-000000000201','Patna',1000),
  ('ceae0000-07da-4959-8000-000000000402','ceae0000-07da-4959-8000-000000000201','Gaya',2000),
  ('ceae0000-07da-4959-8000-000000000403','ceae0000-07da-4959-8000-000000000202','Tokyo',1000);
insert into public.travel_segments(id,trip_id,from_stop_id,to_stop_id) values
  ('ceae0000-07da-4959-8000-000000000501','ceae0000-07da-4959-8000-000000000201','ceae0000-07da-4959-8000-000000000401','ceae0000-07da-4959-8000-000000000402');

set local role authenticated;
do $$
declare
  trip uuid := 'ceae0000-07da-4959-8000-000000000201';
  other_trip uuid := 'ceae0000-07da-4959-8000-000000000202';
  owner_user uuid := 'ceae0000-07da-4959-8000-000000000101';
  member_user uuid := 'ceae0000-07da-4959-8000-000000000102';
  outsider_user uuid := 'ceae0000-07da-4959-8000-000000000104';
  owner_member uuid := 'ceae0000-07da-4959-8000-000000000301';
  late_member uuid := 'ceae0000-07da-4959-8000-000000000302';
  early_member uuid := 'ceae0000-07da-4959-8000-000000000303';
  outsider_member uuid := 'ceae0000-07da-4959-8000-000000000304';
  leg uuid := 'ceae0000-07da-4959-8000-000000000501';
  plan_id uuid; first_id uuid; second_id uuid; general_id uuid; other_plan uuid;
  key uuid := gen_random_uuid();
  second_key uuid := gen_random_uuid();
  void_key uuid := gen_random_uuid();
  result jsonb; initial jsonb; payload jsonb; exact jsonb; metadata jsonb; data jsonb; fingerprint text;
begin
  perform set_config('request.jwt.claim.sub',outsider_user::text,true);
  other_plan := (public.write_trip_ledger(other_trip,'create_plan',null,
    '{"title":"Outside estimate","category":"stay","nature":"fixed","estimateMinor":7}',gen_random_uuid())->>'id')::uuid;
  perform public.update_trip_settings(other_trip,'Other ledger fixture',current_date-14,current_date+2,'Asia/Kolkata','INR',null,1);
  data := public.trip_financials(other_trip);
  if data->'summary'->>'otherCurrencyPlans' is distinct from '1' or data->'summary'->>'estimateMinor' is distinct from '0'
    or data->'plans'->0->>'currency' is distinct from 'JPY' then raise exception 'A currency change re-denominated an estimate'; end if;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  plan_id := (public.write_trip_ledger(trip,'create_plan',null,jsonb_build_object('title','Train booking',
    'category','transport','nature','fixed','estimateMinor',12000,'segmentId',leg,'expectedShares',jsonb_build_array(
      jsonb_build_object('memberId',early_member,'amountMinor',5000),jsonb_build_object('memberId',late_member,'amountMinor',7000))),
    gen_random_uuid())->>'id')::uuid;
  data := public.trip_financials(trip);
  if data->'summary'->>'estimateMinor' is distinct from '12000' or data->'summary'->>'actualMinor' is distinct from '0' then
    raise exception 'The estimate was missing or contributed to actual spending';
  end if;
  payload := jsonb_build_object('title','First payment','category','transport','nature','fixed','amountMinor',10000,
    'payerMemberId',owner_member,'occurredAt',to_char((now()-interval '5 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'plannedCostId',plan_id,'split',jsonb_build_object('type','equal','participantIds',jsonb_build_array(early_member,late_member,owner_member)));
  initial := public.preview_trip_expense(trip,payload);
  if initial->'splits'->0->>'memberId' is distinct from owner_member::text or initial->'splits'->0->>'shareMinor' is distinct from '3334' then
    raise exception 'Remainder allocation is not deterministic';
  end if;
  payload := payload||jsonb_build_object('eligibilityFingerprint',initial->>'eligibilityFingerprint');
  initial := public.write_trip_ledger(trip,'create_expense',null,payload,key);
  first_id := (initial->>'id')::uuid;
  if public.write_trip_ledger(trip,'create_expense',null,payload,key) is distinct from initial then
    raise exception 'Idempotent create returned a different result';
  end if;
  begin
    perform public.write_trip_ledger(trip,'create_expense',null,payload||'{"title":"Different"}',key);
    raise exception 'An idempotency key was reused with another payload';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.write_trip_ledger(trip,'create_expense',null,(payload-'eligibilityFingerprint')||jsonb_build_object('plannedCostId',other_plan),gen_random_uuid());
    raise exception 'A cross-trip plan was accepted';
  exception when sqlstate 'PT422' then null; end;

  exact := (payload-'eligibilityFingerprint')||jsonb_build_object('title','Second payment','amountMinor',2000,
    'payerMemberId',late_member,'split',jsonb_build_object('type','exact','shares',jsonb_build_array(
      jsonb_build_object('memberId',owner_member,'amountMinor',1001),jsonb_build_object('memberId',early_member,'amountMinor',998))));
  begin
    perform public.write_trip_ledger(trip,'create_expense',null,exact,second_key);
    raise exception 'An invalid exact split was accepted';
  exception when sqlstate 'PT422' then null; end;
  if (select count(*) from public.expenses where trip_id=trip) <> 1 then raise exception 'Invalid split left a partial write'; end if;
  exact := jsonb_set(exact,'{split,shares,1,amountMinor}','999');
  second_id := (public.write_trip_ledger(trip,'create_expense',null,exact,second_key)->>'id')::uuid;

  data := public.trip_financials(trip);
  if data->'summary'->>'actualMinor' is distinct from '12000' or data->'summary'->>'remainingMinor' is distinct from '8000'
    or data->'plans'->0->>'estimateMinor' is distinct from '12000' or data->'plans'->0->>'actualMinor' is distinct from '12000'
    or data->'items'->0->>'actualMinor' is distinct from '12000' or data->'plans'->0->>'status' is distinct from 'open'
    or (select sum((b->>'netMinor')::numeric) from jsonb_array_elements(data->'balances') b) is distinct from 0::numeric
    or (select b->>'netMinor' from jsonb_array_elements(data->'balances') b where b->>'memberId'=owner_member::text) is distinct from '5665'
    then raise exception 'Linked payments, budget or balances did not reconcile'; end if;

  begin
    perform public.preview_trip_expense(trip,(payload-'eligibilityFingerprint')||jsonb_build_object(
      'occurredAt',to_char((now()-interval '10 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')));
    raise exception 'Late member was included automatically';
  exception when sqlstate 'PT422' then null; end;
  result := (payload-'eligibilityFingerprint'-'plannedCostId')||jsonb_build_object('amountMinor',1,
    'occurredAt',to_char((now()-interval '3 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  begin
    perform public.preview_trip_expense(trip,result);
    raise exception 'Member was included at the exact leave boundary';
  exception when sqlstate 'PT422' then null; end;
  result := result||'{"adminOverride":true,"overrideReason":"Prepaid group booking"}';
  perform set_config('request.jwt.claim.sub',member_user::text,true);
  begin
    perform public.write_trip_ledger(trip,'create_expense',null,result,gen_random_uuid());
    raise exception 'A regular member used an admin override';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.write_trip_ledger(trip,'void_expense',first_id,'{"expectedVersion":1}',gen_random_uuid());
    raise exception 'A member voided another member’s expense';
  exception when sqlstate 'PT403' then null; end;
  begin
    update public.expenses set title='Direct write' where id=first_id;
    raise exception 'Direct ledger mutation was accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  general_id := (public.write_trip_ledger(trip,'create_expense',null,result,gen_random_uuid())->>'id')::uuid;
  begin
    perform public.preview_trip_expense(trip,jsonb_set(result,'{split,participantIds,0}',to_jsonb(outsider_member)));
    raise exception 'An override allowed a cross-trip participant';
  exception when sqlstate 'PT422' then null; end;
  data := public.trip_financials(trip);
  if data->'summary'->>'actualMinor' is distinct from '12001' or data->'items'->0->>'actualMinor' is distinct from '12000'
    then raise exception 'General spending was incorrectly assigned to the itinerary'; end if;

  fingerprint := public.preview_trip_expense(trip,payload-'eligibilityFingerprint')->>'eligibilityFingerprint';
  perform public.set_trip_participation(trip,late_member,now()-interval '2 days',null,1);
  begin
    perform public.write_trip_ledger(trip,'create_expense',null,(payload-'eligibilityFingerprint')||
      jsonb_build_object('eligibilityFingerprint',fingerprint),gen_random_uuid());
    raise exception 'A stale split preview was accepted';
  exception when sqlstate 'PT409' then null; end;
  metadata := jsonb_build_object('title','Renamed ticket','category','transport','nature','fixed','plannedCostId',plan_id,'expectedVersion',1);
  result := public.write_trip_ledger(trip,'edit_expense',first_id,metadata,gen_random_uuid());
  if result->'splits' is distinct from initial->'splits' or result->>'version' is distinct from '2' then
    raise exception 'Historical allocations changed on a title edit';
  end if;
  begin
    perform public.write_trip_ledger(trip,'edit_expense',first_id,metadata,gen_random_uuid());
    raise exception 'A stale edit was accepted';
  exception when sqlstate 'PT409' then null; end;
  if public.write_trip_ledger(trip,'create_expense',null,payload,key) is distinct from initial then
    raise exception 'Retry after edit returned the edited expense';
  end if;
  result := public.write_trip_ledger(trip,'edit_expense',second_id,exact||'{"expectedVersion":1,"amountMinor":2100}' ||
    jsonb_build_object('split',jsonb_build_object('type','equal','participantIds',jsonb_build_array(owner_member,early_member))),gen_random_uuid());
  if result->>'version' is distinct from '2' or result->'splits'->0->>'shareMinor' is distinct from '1050' then
    raise exception 'Financial edit did not replace allocations';
  end if;
  perform public.write_trip_ledger(trip,'cancel_plan',plan_id,'{"expectedVersion":1}',gen_random_uuid());
  result := public.write_trip_ledger(trip,'void_expense',first_id,'{"expectedVersion":2}',void_key);
  if public.write_trip_ledger(trip,'void_expense',first_id,'{"expectedVersion":2}',void_key) is distinct from result then
    raise exception 'Void retry was not idempotent';
  end if;
  data := public.trip_financials(trip);
  if data->'summary'->>'actualMinor' is distinct from '2101' or data->'summary'->>'estimateMinor' is distinct from '0'
    or data->'plans'->0->>'estimateMinor' is distinct from '12000' or data->'plans'->0->>'actualMinor' is distinct from '2100'
    or (select count(*) from public.expense_splits where expense_id=first_id)<>3
    then raise exception 'Void or cancellation invalidated financial history'; end if;
  perform public.write_trip_itinerary(trip,'add_stop',null,
    '{"locationName":"Waypoint","expectedRouteVersion":1,"afterStopId":"ceae0000-07da-4959-8000-000000000401","beforeStopId":"ceae0000-07da-4959-8000-000000000402"}',
    gen_random_uuid());
  if not exists(select 1 from public.travel_segments where id=leg and archived_at is not null)
    or not exists(select 1 from public.expenses where id=second_id and planned_cost_id=plan_id)
    or jsonb_array_length(public.trip_expenses(trip,'{"link":"linked"}'))<>2
    then raise exception 'Itinerary archival lost linked ledger history'; end if;
  begin
    perform public.update_trip_settings(trip,'Ledger fixture',current_date-14,current_date+2,'Asia/Kolkata','JPY',20000,1);
    raise exception 'Trip currency was changed after recording payments';
  exception when sqlstate 'PT422' then null; end;
  if jsonb_array_length(public.trip_expenses(trip,jsonb_build_object('participant',early_member)))<>3
    or not exists(select 1 from public.expenses where id=general_id and eligibility_override_reason='Prepaid group booking')
    then raise exception 'Ledger filters or override audit were incorrect'; end if;
  perform set_config('request.jwt.claim.sub',outsider_user::text,true);
  if public.trip_financials(trip) is not null or exists(select 1 from public.expenses where trip_id=trip)
    or exists(select 1 from public.expense_splits where trip_id=trip) then raise exception 'Nonmember read financial rows'; end if;
  begin
    perform public.write_trip_ledger(trip,'void_expense',second_id,'{"expectedVersion":2}',gen_random_uuid());
    raise exception 'Nonmember wrote to the ledger';
  exception when sqlstate 'PT404' then null; end;
end $$;
rollback;
