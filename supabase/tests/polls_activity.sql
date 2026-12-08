-- Run the entire file on an approved test target. All changes roll back.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

insert into auth.users(id,email) values
  ('f6700000-07da-4959-8000-000000000101','poll-owner@example.invalid'),
  ('f6700000-07da-4959-8000-000000000102','poll-member@example.invalid'),
  ('f6700000-07da-4959-8000-000000000103','poll-outsider@example.invalid'),
  ('f6700000-07da-4959-8000-000000000104','poll-inactive@example.invalid');
insert into public.profiles(id,username,display_name) values
  ('f6700000-07da-4959-8000-000000000101','poll_owner','Poll owner'),
  ('f6700000-07da-4959-8000-000000000102','poll_member','Poll member'),
  ('f6700000-07da-4959-8000-000000000103','poll_outsider','Poll outsider'),
  ('f6700000-07da-4959-8000-000000000104','poll_inactive','Poll inactive');
insert into public.trips(id,created_by,name,start_date,end_date,timezone,base_currency,status) values
  ('f6700000-07da-4959-8000-000000000201','f6700000-07da-4959-8000-000000000101','Poll fixture',current_date-5,current_date+1,'Asia/Kolkata','INR','ongoing'),
  ('f6700000-07da-4959-8000-000000000202','f6700000-07da-4959-8000-000000000103','Other poll',current_date-5,current_date+1,'Asia/Kolkata','INR','ongoing');
insert into public.trip_members(id,trip_id,user_id,role,joined_at,left_at) values
  ('f6700000-07da-4959-8000-000000000301','f6700000-07da-4959-8000-000000000201','f6700000-07da-4959-8000-000000000101','admin',now()-interval '5 days',null),
  ('f6700000-07da-4959-8000-000000000302','f6700000-07da-4959-8000-000000000201','f6700000-07da-4959-8000-000000000102','member',now()-interval '5 days',null),
  ('f6700000-07da-4959-8000-000000000303','f6700000-07da-4959-8000-000000000202','f6700000-07da-4959-8000-000000000103','admin',now()-interval '5 days',null),
  ('f6700000-07da-4959-8000-000000000304','f6700000-07da-4959-8000-000000000201','f6700000-07da-4959-8000-000000000104','member',now()-interval '5 days',now()-interval '1 day');

set local role authenticated;
do $$
declare
  trip uuid := 'f6700000-07da-4959-8000-000000000201'; other uuid := 'f6700000-07da-4959-8000-000000000202';
  owner_user uuid := 'f6700000-07da-4959-8000-000000000101'; member_user uuid := 'f6700000-07da-4959-8000-000000000102';
  outsider uuid := 'f6700000-07da-4959-8000-000000000103'; inactive uuid := 'f6700000-07da-4959-8000-000000000104';
  payload jsonb := '{"question":"Where for lunch?","options":["Cafe","Market"]}';
  idem uuid := gen_random_uuid(); poll uuid; first_option uuid; second_option uuid; foreign_option uuid; result jsonb;
begin
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.write_trip_poll(other,'create',null,payload,gen_random_uuid());
  foreign_option := (public.trip_polls(other)->'polls'->0->'options'->0->>'id')::uuid;
  if public.trip_polls(trip) is not null then raise exception 'Nonmember read polls'; end if;
  begin
    perform public.trip_activity(trip,null,null);
    raise exception 'Nonmember read trip activity';
  exception when sqlstate 'PT404' then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  result := public.write_trip_poll(trip,'create',null,payload,idem);
  poll := (result->>'id')::uuid;
  if public.write_trip_poll(trip,'create',null,payload,idem) is distinct from result then raise exception 'Create retry duplicated a poll'; end if;
  result := public.trip_polls(trip)->'polls'->0;
  first_option := (result->'options'->0->>'id')::uuid;
  second_option := (result->'options'->1->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',inactive::text,true);
  begin
    perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',first_option),gen_random_uuid());
    raise exception 'Inactive member voted';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',member_user::text,true);
  begin
    perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',foreign_option),gen_random_uuid());
    raise exception 'Cross-trip option accepted';
  exception when sqlstate 'PT422' then null; end;
  perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',first_option),gen_random_uuid());
  perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',second_option),gen_random_uuid());
  perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',second_option),gen_random_uuid());
  result := public.trip_polls(trip)->'polls'->0;
  if result->>'myVote' is distinct from second_option::text or result->'options'->0->>'votes' is distinct from '0'
    or result->'options'->1->>'votes' is distinct from '1' then raise exception 'Vote change duplicated the count'; end if;
  begin
    perform public.write_trip_poll(trip,'close',poll,'{}',gen_random_uuid());
    raise exception 'A regular member closed someone else''s poll';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform option_id from public.poll_votes;
    raise exception 'Raw private ballots were exposed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  if public.trip_polls(trip)->'polls'->0->'myVote' is distinct from 'null'::jsonb then raise exception 'The owner received another member''s ballot'; end if;
  perform public.write_trip_poll(trip,'close',poll,'{}',gen_random_uuid());
  perform set_config('request.jwt.claim.sub',member_user::text,true);
  begin
    perform public.write_trip_poll(trip,'vote',poll,jsonb_build_object('optionId',first_option),gen_random_uuid());
    raise exception 'Closed poll received a vote';
  exception when sqlstate 'PT409' then null; end;
  result := public.trip_activity(trip,null,'polls');
  if jsonb_array_length(result)<>2 or result->0 ? 'metadata' then raise exception 'Poll activity was missing or showed private metadata'; end if;
  if jsonb_array_length(public.trip_activity(trip,(result->0->>'id')::uuid,'polls'))<>1
    then raise exception 'Activity cursor skipped or repeated a poll event'; end if;
  poll := (public.write_trip_poll(trip,'create',null,payload,gen_random_uuid())->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  perform public.write_trip_settlement(trip,'close',null,
    jsonb_build_object('expectedFinancialSnapshot',public.trip_settlement(trip)->'preview'->>'financialSnapshot'),gen_random_uuid());
  if exists(select 1 from jsonb_array_elements(public.trip_polls(trip)->'polls') p where p->>'closed'<>'true')
    then raise exception 'Closing the trip left an open poll'; end if;
end $$;
rollback;
