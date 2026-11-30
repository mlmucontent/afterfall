-- AFTERFALL: základná schéma. Všetok prístup ide cez Edge Function "game" (service role).
-- RLS je zapnuté bez politík pre anon/authenticated → priamy prístup z klienta je zakázaný.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower on public.profiles (lower(username));

create table public.settlements (
  id text primary key,
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  territory_x int not null,
  territory_y int not null,
  faction text not null,
  state jsonb not null,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  unique (territory_x, territory_y)
);

create table public.processed_commands (
  user_id uuid not null references auth.users (id) on delete cascade,
  command_id text not null,
  status int not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, command_id)
);
create index processed_commands_created on public.processed_commands (created_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  settlement_id text,
  entry jsonb not null
);
create index audit_log_user_at on public.audit_log (user_id, at desc);

alter table public.profiles enable row level security;
alter table public.settlements enable row level security;
alter table public.processed_commands enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.profiles, public.settlements, public.processed_commands, public.audit_log from anon, authenticated;
