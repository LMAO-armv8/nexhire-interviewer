-- An application gives access to the interview at once, without an approval.
-- Rules: openspec/changes/interview-without-approval.

-- Returns the interview now, so it has to be created again.
drop function app_private.apply_to_job(uuid, uuid, uuid, text);
-- The application and its interview are stored together or not at all.
create function app_private.apply_to_job(p_user_id uuid, p_job_id uuid, p_application_id uuid, p_resume_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_organization_id uuid; v_interview_id uuid;
begin
  -- A change of the skills waits for this, or this waits for the change.
  select j.organization_id into v_organization_id
  from public.jobs j join public.organizations o on o.id = j.organization_id
  where j.id = p_job_id and j.status = 'OPEN' and j.deleted_at is null and o.status = 'ACTIVE'
  for share of j;
  if not found then raise exception 'JOB_NOT_OPEN' using errcode = 'P0001'; end if;
  insert into public.applications (id, job_id, organization_id, candidate_id, resume_name)
  select p_application_id, p_job_id, v_organization_id, c.id, p_resume_name
  from public.candidates c where c.user_id = p_user_id
  on conflict on constraint applications_job_candidate_key do nothing;
  if not found then raise exception 'ALREADY_APPLIED' using errcode = 'P0001'; end if;
  insert into public.interviews (application_id, candidate_id, organization_id)
  select a.id, a.candidate_id, a.organization_id from public.applications a where a.id = p_application_id
  returning id into v_interview_id;
  return v_interview_id;
end $$;
revoke execute on function app_private.apply_to_job(uuid, uuid, uuid, text) from public;
grant execute on function app_private.apply_to_job(uuid, uuid, uuid, text) to app_api;

-- Applicants who still wait for an approval would wait forever.
insert into public.interviews (application_id, candidate_id, organization_id)
select a.id, a.candidate_id, a.organization_id
from public.applications a join public.jobs j on j.id = a.job_id
where a.withdrawn_at is null and j.deleted_at is null
on conflict on constraint interviews_application_key do nothing;

-- Unused from now on. It stays because the API of the version before still calls it during a deployment.
comment on function app_private.approve_interview(uuid, uuid, inet) is 'Unused since interviews start without an approval.';
