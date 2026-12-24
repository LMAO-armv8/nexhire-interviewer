-- The NestJS API logs in as app_api. This role has no table access of its own:
--   * user-facing queries switch to `authenticated`, so RLS applies;
--   * privileged work goes through the functions below and nothing else.
-- Set the password outside version control:  alter role app_api login password '...';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_api') then
    create role app_api nologin noinherit;
  end if;
end $$;
grant authenticated to app_api;

create schema app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to app_api;

create table app_private.rate_limits (
  key           text primary key,
  hits          integer not null,
  window_start  timestamptz not null,
  expires_at    timestamptz not null
);
create index rate_limits_expires_at_idx on app_private.rate_limits (expires_at);
alter table app_private.rate_limits enable row level security;

-- Current account state, plus whether the Supabase session behind the token
-- still exists. Lets the API reject a token right after logout or disabling.
create function app_private.get_auth_context(p_auth_user_id uuid, p_session_id uuid)
returns table (user_id uuid, email text, full_name text, role text, status text, session_active boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email, u.full_name, u.role, u.status,
         exists (select 1 from auth.sessions s
                 where s.id = p_session_id and s.user_id = p_auth_user_id
                   and (s.not_after is null or s.not_after > now())
                   and (u.sessions_revoked_at is null or s.created_at > u.sessions_revoked_at))
  from public.users u where u.auth_user_id = p_auth_user_id
$$;

create function app_private.find_account(p_email text)
returns table (user_id uuid, auth_user_id uuid, role text, status text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.auth_user_id, u.role, u.status from public.users u where u.email = lower(p_email)
$$;

create function app_private.create_candidate(p_auth_user_id uuid, p_email text, p_full_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  -- The role is fixed here. There is no parameter through which it could be set.
  insert into public.users (auth_user_id, email, full_name, role, status)
  values (p_auth_user_id, lower(p_email), p_full_name, 'CANDIDATE', 'ACTIVE')
  returning id into v_id;
  insert into public.candidates (user_id) values (v_id);
  return v_id;
end $$;

create function app_private.create_staff(
  p_actor_id uuid, p_auth_user_id uuid, p_email text, p_full_name text,
  p_role text, p_organization_id uuid, p_organization_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.users
                 where id = p_actor_id and role = 'PLATFORM_ADMIN' and status = 'ACTIVE') then
    raise exception 'NOT_PLATFORM_ADMIN' using errcode = 'P0001';
  end if;
  if p_role is null or p_role not in ('PLATFORM_ADMIN', 'RECRUITER') then
    raise exception 'INVALID_STAFF_ROLE' using errcode = 'P0001';
  end if;
  if (p_role = 'RECRUITER') <> (p_organization_id is not null) then
    raise exception 'ORGANIZATION_REQUIRED_FOR_RECRUITER_ONLY' using errcode = 'P0001';
  end if;

  insert into public.users (auth_user_id, email, full_name, role, status)
  values (p_auth_user_id, lower(p_email), p_full_name, p_role, 'INVITED')
  returning id into v_id;

  if p_role = 'RECRUITER' then
    if not exists (select 1 from public.organizations
                   where id = p_organization_id and status = 'ACTIVE') then
      raise exception 'ORGANIZATION_NOT_FOUND' using errcode = 'P0001';
    end if;
    insert into public.organization_members (organization_id, user_id, organization_role)
    values (p_organization_id, v_id, coalesce(p_organization_role, 'RECRUITER'));
  end if;
  return v_id;
end $$;

-- First administrator only. Refuses as soon as any platform admin exists.
create function app_private.bootstrap_platform_admin(p_auth_user_id uuid, p_email text, p_full_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('platform_admins'));
  if exists (select 1 from public.users where role = 'PLATFORM_ADMIN') then
    raise exception 'PLATFORM_ADMIN_EXISTS' using errcode = 'P0001';
  end if;
  insert into public.users (auth_user_id, email, full_name, role, status)
  values (p_auth_user_id, lower(p_email), p_full_name, 'PLATFORM_ADMIN', 'INVITED')
  returning id into v_id;
  return v_id;
end $$;

-- Called after an invited staff member has set a password.
create function app_private.activate_invited(p_auth_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.users set status = 'ACTIVE'
  where auth_user_id = p_auth_user_id and status = 'INVITED';
  return found;
end $$;

create function app_private.set_user_status(p_actor_id uuid, p_target_id uuid, p_status text)
returns table (user_id uuid, auth_user_id uuid, previous_status text, status text)
language plpgsql security definer set search_path = '' as $$
declare v_target public.users;
begin
  perform pg_advisory_xact_lock(hashtext('platform_admins'));
  if not exists (select 1 from public.users u
                 where u.id = p_actor_id and u.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE') then
    raise exception 'NOT_PLATFORM_ADMIN' using errcode = 'P0001';
  end if;
  if p_status is null or p_status not in ('ACTIVE', 'DISABLED') then
    raise exception 'INVALID_STATUS' using errcode = 'P0001';
  end if;
  select * into v_target from public.users u where u.id = p_target_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_actor_id = p_target_id then
    raise exception 'CANNOT_CHANGE_OWN_STATUS' using errcode = 'P0001';
  end if;
  if v_target.status = 'INVITED' and p_status = 'ACTIVE' then
    raise exception 'INVITE_NOT_ACCEPTED' using errcode = 'P0001';
  end if;
  update public.users u
  set status = p_status,
      sessions_revoked_at = case when p_status = 'DISABLED' then now() else u.sessions_revoked_at end
  where u.id = p_target_id;
  return query select v_target.id, v_target.auth_user_id, v_target.status, p_status;
end $$;

create function app_private.write_audit(
  p_action text, p_actor_id uuid, p_target_id uuid, p_ip inet, p_metadata jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (action, actor_user_id, target_user_id, ip, metadata)
  values (p_action, p_actor_id, p_target_id, p_ip, coalesce(p_metadata, '{}'::jsonb))
$$;

-- Fixed-window counter shared by all API instances.
-- Returns 0 when allowed, otherwise the number of seconds to wait.
create function app_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_hits integer; v_expires timestamptz;
begin
  if random() < 0.01 then
    delete from app_private.rate_limits where expires_at < now() - interval '1 hour';
  end if;
  insert into app_private.rate_limits as r (key, hits, window_start, expires_at)
  values (p_key, 1, now(), now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    hits         = case when r.expires_at <= now() then 1 else r.hits + 1 end,
    window_start = case when r.expires_at <= now() then now() else r.window_start end,
    expires_at   = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
  returning hits, expires_at into v_hits, v_expires;
  if v_hits <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from v_expires - now()))::integer);
end $$;

create function app_private.clear_rate_limit(p_key text)
returns void language sql security definer set search_path = '' as $$
  delete from app_private.rate_limits where key = p_key
$$;

revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema app_private to app_api;
