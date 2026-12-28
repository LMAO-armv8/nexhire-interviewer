-- Interviews without a job are only for platform admins, who see them through the functions
-- of the overview. Recruiters see only who applied to their organization.
-- No row changes. Rules: openspec/changes/test-interviews-for-admins.

drop policy interviews_select_talent on public.interviews;
drop policy interview_results_select_talent on public.interview_results;
drop policy interview_recordings_select_talent on public.interview_recordings;
drop policy candidates_select_talent on public.candidates;
drop policy users_select_talent on public.users;
drop policy status_emails_select_talent on public.status_emails;
drop policy open_interview_statuses_select on public.open_interview_statuses;
revoke select on public.open_interview_statuses from authenticated;

drop policy open_interviews_select on public.open_interviews;
create policy open_interviews_select on public.open_interviews for select to authenticated
  using (candidate_id = (select authz.current_candidate_id()));

drop function app_private.set_open_interview_status(uuid, uuid, uuid, text, inet);
drop function app_private.take_open_status_email(uuid, uuid, uuid, text);
drop function app_private.lock_talent(uuid, uuid, uuid);
drop function authz.sees_talent(uuid);
drop function authz.sees_talent_of(uuid);
drop function authz.is_recruiter();
drop function app_private.is_talent(uuid);
