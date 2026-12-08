begin;

create schema trailblazer_private;
revoke all on schema trailblazer_private from public;
grant usage on schema trailblazer_private to authenticated;
create extension if not exists pgcrypto with schema extensions;

create domain public.trailblazer_currency as text check (value in
  ('INR','USD','EUR','GBP','AED','SGD','THB','JPY','AUD','CAD','CHF','CNY','MYR','IDR','KRW'));

create table public.profiles (
  id uuid primary key references auth.users(id),
  username text not null check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  avatar_url text,
  preferred_currency public.trailblazer_currency not null default 'INR',
  created_at timestamptz not null default now()
);
create unique index profiles_username_unique on public.profiles (lower(username));
create index profiles_username_prefix on public.profiles (username text_pattern_ops);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  timezone text not null,
  base_currency public.trailblazer_currency not null,
  budget_minor bigint check (budget_minor between 0 and 9007199254740991),
  status text not null default 'planning' check (status in ('planning','ongoing','settlement_pending','completed')),
  route_version bigint not null default 1,
  version bigint not null default 1,
  closed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  user_id uuid not null references public.profiles(id),
  role text not null default 'member' check (role in ('admin','member')),
  accepted_at timestamptz not null default now(),
  joined_at timestamptz not null,
  left_at timestamptz check (left_at > joined_at),
  version bigint not null default 1,
  unique (trip_id, user_id),
  unique (trip_id, id)
);
create unique index trip_one_admin on public.trip_members (trip_id) where role = 'admin';
create index trip_members_user on public.trip_members (user_id, trip_id);

create table public.trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  location_name text not null check (char_length(btrim(location_name)) between 1 and 100),
  order_index bigint check (order_index > 0),
  arrival_at timestamptz,
  departure_at timestamptz check (departure_at >= arrival_at),
  notes text,
  archived_at timestamptz,
  version bigint not null default 1,
  check ((order_index is null) = (archived_at is not null)),
  unique (trip_id, order_index) deferrable initially immediate,
  unique (trip_id, id)
);
create table public.travel_segments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  from_stop_id uuid not null,
  to_stop_id uuid not null,
  mode text check (mode in ('car','bus','train','flight','bike','walking')),
  notes text,
  archived_at timestamptz,
  version bigint not null default 1,
  check (from_stop_id <> to_stop_id),
  foreign key (trip_id, from_stop_id) references public.trip_stops(trip_id, id),
  foreign key (trip_id, to_stop_id) references public.trip_stops(trip_id, id)
);
create unique index travel_segment_active_pair on public.travel_segments(trip_id, from_stop_id, to_stop_id)
  where archived_at is null;

create table public.trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  created_by_member_id uuid not null,
  target_user_id uuid references public.profiles(id),
  token_hash bytea unique,
  kind text not null check (kind in ('link','targeted')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  accepted_at timestamptz,
  declined_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (trip_id, created_by_member_id) references public.trip_members(trip_id, id),
  check ((kind = 'link' and token_hash is not null and target_user_id is null)
      or (kind = 'targeted' and token_hash is null and target_user_id is not null)),
  check (accepted_at is null or declined_at is null)
);
create index trip_invites_target on public.trip_invites(target_user_id, created_at desc);
create index trip_invites_trip on public.trip_invites(trip_id, created_at desc);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id),
  actor_member_id uuid not null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  summary text not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (trip_id, actor_member_id) references public.trip_members(trip_id, id)
);
create index activity_logs_trip on public.activity_logs (trip_id, created_at desc);

create table public.mutation_requests (
  actor_user_id uuid not null references public.profiles(id),
  request_id uuid not null,
  trip_id uuid references public.trips(id),
  operation text not null,
  payload_hash bytea not null,
  result_ref uuid,
  created_at timestamptz not null default now(),
  primary key (actor_user_id, request_id)
);
create table trailblazer_private.request_limits (
  actor_id uuid not null references public.profiles(id),
  scope text not null,
  minute_start timestamptz not null,
  hits integer not null,
  primary key (actor_id, scope)
);

create function trailblazer_private.is_member(p_trip uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = auth.uid());
$$;
revoke all on function trailblazer_private.is_member(uuid) from public, anon, authenticated;
grant execute on function trailblazer_private.is_member(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_stops enable row level security;
alter table public.travel_segments enable row level security;
alter table public.trip_invites enable row level security;
alter table public.activity_logs enable row level security;
alter table public.mutation_requests enable row level security;
alter table trailblazer_private.request_limits enable row level security;

revoke all on public.profiles, public.trips, public.trip_members, public.trip_stops, public.travel_segments,
  public.trip_invites, public.activity_logs, public.mutation_requests from public, anon, authenticated;
grant select on public.profiles, public.trips, public.trip_members, public.trip_stops, public.travel_segments to authenticated;
create policy own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy member_trips on public.trips for select to authenticated using (trailblazer_private.is_member(id));
create policy member_roster on public.trip_members for select to authenticated using (trailblazer_private.is_member(trip_id));
create policy member_stops on public.trip_stops for select to authenticated using (trailblazer_private.is_member(trip_id));
create policy member_segments on public.travel_segments for select to authenticated using (trailblazer_private.is_member(trip_id));

commit;
