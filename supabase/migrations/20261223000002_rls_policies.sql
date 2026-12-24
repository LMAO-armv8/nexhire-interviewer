-- Row Level Security. Supabase grants broad table privileges to anon and
-- authenticated by default, so revoke first and then grant only what is needed.

revoke all on public.users, public.organizations, public.organization_members,
              public.candidates, public.audit_logs
  from anon, authenticated;
revoke all on sequence public.audit_logs_id_seq from anon, authenticated;

alter table public.users                enable row level security;
alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;
alter table public.candidates           enable row level security;
alter table public.audit_logs           enable row level security;

-- Helpers used inside policies. SECURITY DEFINER avoids recursive policy checks.
-- Every helper requires an ACTIVE account, so a disabled user sees nothing even
-- with a token that has not expired yet.
create schema authz;
revoke all on schema authz from public;
grant usage on schema authz to authenticated;

create function authz.jwt_subject() returns uuid
language sql stable set search_path = '' as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

create function authz.current_user_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from public.users u
  where u.auth_user_id = authz.jwt_subject() and u.status = 'ACTIVE'
$$;

create function authz.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u
    where u.auth_user_id = authz.jwt_subject()
      and u.status = 'ACTIVE' and u.role = 'PLATFORM_ADMIN')
$$;

-- Active recruiter that belongs to an active organization.
create function authz.is_org_member(p_organization_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_members m
    join public.users u on u.id = m.user_id
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization_id
      and u.auth_user_id = authz.jwt_subject()
      and u.status = 'ACTIVE' and u.role = 'RECRUITER'
      and o.status = 'ACTIVE')
$$;

create function authz.shares_organization_with(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.user_id = p_user_id and authz.is_org_member(m.organization_id))
$$;

revoke execute on all functions in schema authz from public;
grant execute on all functions in schema authz to authenticated;

-- Column-level UPDATE grants: role, status, email and ownership columns can
-- never be changed by a signed-in user, whatever the policies say.
grant select on public.users, public.organizations, public.organization_members,
                public.candidates, public.audit_logs to authenticated;
grant update (full_name) on public.users to authenticated;
grant update (phone, profile_data) on public.candidates to authenticated;
grant insert (name) on public.organizations to authenticated;

create policy users_select on public.users for select to authenticated
  using (
    id = (select authz.current_user_id())
    or (select authz.is_platform_admin())
    or authz.shares_organization_with(id)
  );
create policy users_update_self on public.users for update to authenticated
  using (id = (select authz.current_user_id()))
  with check (id = (select authz.current_user_id()));

create policy organizations_select on public.organizations for select to authenticated
  using ((select authz.is_platform_admin()) or authz.is_org_member(id));
create policy organizations_insert on public.organizations for insert to authenticated
  with check ((select authz.is_platform_admin()));

create policy organization_members_select on public.organization_members for select to authenticated
  using ((select authz.is_platform_admin()) or authz.is_org_member(organization_id));

-- Recruiters get no access here. Add a policy tied to applications when that
-- module exists, so an organization only sees candidates who applied to it.
create policy candidates_select on public.candidates for select to authenticated
  using (user_id = (select authz.current_user_id()) or (select authz.is_platform_admin()));
create policy candidates_update_self on public.candidates for update to authenticated
  using (user_id = (select authz.current_user_id()))
  with check (user_id = (select authz.current_user_id()));

create policy audit_logs_select on public.audit_logs for select to authenticated
  using ((select authz.is_platform_admin()));
