-- Tables, constraints and indexes for the authentication module.

create table public.users (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid not null unique references auth.users (id) on delete cascade,
  email         text not null check (char_length(email) between 3 and 254 and email = lower(email)),
  full_name     text not null check (char_length(full_name) between 1 and 120),
  role          text not null check (role in ('CANDIDATE', 'RECRUITER', 'PLATFORM_ADMIN')),
  status        text not null default 'ACTIVE' check (status in ('INVITED', 'ACTIVE', 'DISABLED')),
  -- Sessions started before this moment are rejected. Set when an account is disabled.
  sessions_revoked_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint users_email_key unique (email),
  -- Only staff accounts are invited; candidates register themselves.
  constraint users_invited_is_staff check (status <> 'INVITED' or role <> 'CANDIDATE')
);
create index users_role_status_idx on public.users (role, status);
create index users_created_at_idx on public.users (created_at desc);

create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  status      text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED')),
  created_at  timestamptz not null default now()
);
create unique index organizations_name_key on public.organizations (lower(name));

create table public.organization_members (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  user_id            uuid not null references public.users (id) on delete cascade,
  organization_role  text not null default 'RECRUITER' check (organization_role in ('ORG_ADMIN', 'RECRUITER')),
  created_at         timestamptz not null default now(),
  constraint organization_members_org_user_key unique (organization_id, user_id)
);
create index organization_members_user_id_idx on public.organization_members (user_id);

create table public.candidates (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references public.users (id) on delete cascade,
  phone         text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  profile_data  jsonb not null default '{}'::jsonb
                check (jsonb_typeof(profile_data) = 'object' and pg_column_size(profile_data) <= 8192),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Append-only log of security-sensitive operations. No foreign keys, so history
-- survives when an account is deleted.
create table public.audit_logs (
  id              bigint generated always as identity primary key,
  action          text not null check (char_length(action) between 1 and 80),
  actor_user_id   uuid,
  target_user_id  uuid,
  ip              inet,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_target_idx on public.audit_logs (target_user_id, created_at desc);

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.set_updated_at() from public;

create trigger users_set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger candidates_set_updated_at before update on public.candidates
  for each row execute function public.set_updated_at();
