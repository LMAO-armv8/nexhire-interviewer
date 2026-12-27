-- The jobs of all organizations for platform admins, with numbers only. The access rules of
-- the tables stay as they are. Rules: openspec/changes/dashboard-workspaces.
create function app_private.platform_jobs(p_actor_id uuid)
returns table (
  id uuid, title text, organization_id uuid, organization_name text, status text, skills text[],
  applicants integer, completed integer, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.users u where u.id = p_actor_id and u.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE') then
    raise exception 'NOT_PLATFORM_ADMIN' using errcode = 'P0001';
  end if;
  return query
  select j.id, j.title, o.id, o.name, j.status, j.skills, n.applicants, n.completed, j.created_at
  from public.jobs j
  join public.organizations o on o.id = j.organization_id
  cross join lateral (
    select count(*)::integer as applicants, (count(*) filter (where i.status = 'COMPLETED'))::integer as completed
    from public.applications a left join public.interviews i on i.application_id = a.id
    where a.job_id = j.id and a.withdrawn_at is null) n
  where j.deleted_at is null;
end $$;
revoke execute on function app_private.platform_jobs(uuid) from public;
grant execute on function app_private.platform_jobs(uuid) to app_api;
