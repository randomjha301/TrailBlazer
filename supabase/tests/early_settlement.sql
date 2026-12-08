-- Run the complete file on an approved test target. All changes roll back.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

insert into auth.users(id,email) values
  ('e6170000-07da-4959-8000-000000000101','early-owner@example.invalid'),
  ('e6170000-07da-4959-8000-000000000102','early-payer@example.invalid'),
  ('e6170000-07da-4959-8000-000000000103','early-outsider@example.invalid');
insert into public.profiles(id,username,display_name) values
  ('e6170000-07da-4959-8000-000000000101','early_owner','Early owner'),
  ('e6170000-07da-4959-8000-000000000102','early_payer','Early payer'),
  ('e6170000-07da-4959-8000-000000000103','early_outsider','Early outsider');
insert into public.trips(id,created_by,name,start_date,end_date,timezone,base_currency) values
  ('e6170000-07da-4959-8000-000000000201','e6170000-07da-4959-8000-000000000101','Early payment fixture',current_date-7,current_date+3,'Asia/Kolkata','INR');
insert into public.trip_members(id,trip_id,user_id,role,joined_at) values
  ('e6170000-07da-4959-8000-000000000301','e6170000-07da-4959-8000-000000000201','e6170000-07da-4959-8000-000000000101','admin',now()-interval '14 days'),
  ('e6170000-07da-4959-8000-000000000302','e6170000-07da-4959-8000-000000000201','e6170000-07da-4959-8000-000000000102','member',now()-interval '14 days');

set local role authenticated;
do $$
declare
  trip uuid := 'e6170000-07da-4959-8000-000000000201';
  owner_user uuid := 'e6170000-07da-4959-8000-000000000101';
  payer_user uuid := 'e6170000-07da-4959-8000-000000000102';
  outsider_user uuid := 'e6170000-07da-4959-8000-000000000103';
  owner_member uuid := 'e6170000-07da-4959-8000-000000000301';
  payer_member uuid := 'e6170000-07da-4959-8000-000000000302';
  expense jsonb; payload jsonb; result jsonb; data jsonb;
  paid uuid; rejected uuid; final_transfer uuid;
  first_key uuid := gen_random_uuid();
begin
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  expense := jsonb_build_object('title','Travel booking','category','food','nature','variable','amountMinor',800,
    'payerMemberId',owner_member,'occurredAt',to_char((now()-interval '2 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'split',jsonb_build_object('type','equal','participantIds',jsonb_build_array(owner_member,payer_member)));
  perform public.write_trip_ledger(trip,'create_expense',null,expense,gen_random_uuid());
  data := public.trip_settlement(trip);
  if data->>'status' is distinct from 'planning' or data->'live'->'transfers'->0->>'amountMinor' is distinct from '400'
    then raise exception 'Planning trip did not suggest the recorded debt'; end if;
  payload := jsonb_build_object('expectedFinancialSnapshot',data->'preview'->>'financialSnapshot','toMemberId',owner_member,'amountMinor','400');
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  begin
    perform public.write_trip_settlement(trip,'record-paid',null,payload||'{"amountMinor":"401"}',gen_random_uuid());
    raise exception 'Alternate payment amount was accepted';
  exception when sqlstate 'PT409' then null; end;
  result := public.write_trip_settlement(trip,'record-paid',null,payload,first_key);
  paid := (result->>'id')::uuid;
  if result->>'status' is distinct from 'marked_paid'
    or public.write_trip_settlement(trip,'record-paid',null,payload,first_key) is distinct from result
    or public.my_trip_balances()->0->>'netMinor' is distinct from '-400'
    or jsonb_array_length(public.trip_settlement(trip)->'live'->'transfers')<>0
    then raise exception 'Pending payment changed balances, was offered again, or failed retry'; end if;
  begin
    perform public.write_trip_settlement(trip,'record-paid',null,payload,gen_random_uuid());
    raise exception 'Stale payment suggestion submitted twice';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.write_trip_settlement(trip,'confirm',paid,'{"expectedVersion":1}',gen_random_uuid());
    raise exception 'Payer confirmed their own early payment';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',outsider_user::text,true);
  if public.trip_settlement(trip) is not null or exists(select 1 from public.settlements where id=paid)
    then raise exception 'Nonmember could read an early payment'; end if;
  begin
    perform public.write_trip_settlement(trip,'confirm',paid,'{"expectedVersion":1}',gen_random_uuid());
    raise exception 'Nonmember confirmed a payment';
  exception when sqlstate 'PT404' then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  result := public.write_trip_settlement(trip,'confirm',paid,'{"expectedVersion":1}',gen_random_uuid());
  if result->>'tripStatus' is distinct from 'planning' or jsonb_array_length(public.my_trip_balances())<>0
    then raise exception 'Early receipt failed to settle or changed the trip status'; end if;

  perform public.write_trip_settlement(trip,'start',null,'{}',gen_random_uuid());
  perform public.write_trip_ledger(trip,'create_expense',null,expense||'{"amountMinor":200}',gen_random_uuid());
  data := public.trip_settlement(trip);
  if data->'live'->'transfers'->0->>'amountMinor' is distinct from '100' then
    raise exception 'Running trip did not deduct the prior confirmed payment'; end if;
  payload := jsonb_build_object('expectedFinancialSnapshot',data->'preview'->>'financialSnapshot','toMemberId',owner_member,'amountMinor','100');
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  rejected := (public.write_trip_settlement(trip,'record-paid',null,payload,gen_random_uuid())->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  data := public.trip_settlement(trip);
  begin
    perform public.write_trip_settlement(trip,'close',null,jsonb_build_object('expectedFinancialSnapshot',data->'preview'->>'financialSnapshot'),gen_random_uuid());
    raise exception 'Trip closed with an unresolved early payment';
  exception when sqlstate 'PT409' then null; end;
  result := public.write_trip_settlement(trip,'reject',rejected,'{"expectedVersion":1,"reason":"Payment not received"}',gen_random_uuid());
  data := public.trip_settlement(trip);
  if result->>'status' is distinct from 'rejected' or data->'live'->'transfers'->0->>'amountMinor' is distinct from '100'
    or public.trip_analytics(trip,'group')->'settlementProgress'->>'totalMinor' is distinct from '400'
    then raise exception 'Rejection failed to release the reserved amount or affected metrics'; end if;
  perform public.write_trip_settlement(trip,'close',null,jsonb_build_object('expectedFinancialSnapshot',data->'preview'->>'financialSnapshot'),gen_random_uuid());
  select id into strict final_transfer from public.settlements where trip_id=trip and phase='final' and amount_minor=100;
  perform set_config('request.jwt.claim.sub',payer_user::text,true);
  perform public.write_trip_settlement(trip,'mark-paid',final_transfer,'{"expectedVersion":1}',gen_random_uuid());
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  result := public.write_trip_settlement(trip,'confirm',final_transfer,'{"expectedVersion":2}',gen_random_uuid());
  if result->>'tripStatus' is distinct from 'completed' or jsonb_array_length(public.my_trip_balances())<>0
    or public.trip_analytics(trip,'group')->'summary'->>'actualMinor' is distinct from '1000'
    then raise exception 'Final closure miscounted verified early payments or ledger spending'; end if;
end $$;
rollback;
