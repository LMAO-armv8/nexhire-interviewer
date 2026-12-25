-- The candidate sees the status of an application as soon as a recruiter sets it.
-- Rules: openspec/changes/status-emails.

drop function app_private.list_own_applications(uuid);
create function app_private.list_own_applications(p_user_id uuid)
returns table (
  id uuid, job_id uuid, job_title text, organization_name text, created_at timestamptz, status text,
  withdrawn_at timestamptz, files_deleted_at timestamptz, interview_id uuid, interview_status text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.job_id, j.title, o.name, a.created_at, a.status, a.withdrawn_at, a.files_deleted_at, i.id, i.status
  from public.applications a
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id and j.deleted_at is null
  join public.organizations o on o.id = a.organization_id
  left join public.interviews i on i.application_id = a.id
  where c.user_id = p_user_id
  order by a.created_at desc, a.id
$$;

revoke execute on function app_private.list_own_applications(uuid) from public;
grant execute on function app_private.list_own_applications(uuid) to app_api;
