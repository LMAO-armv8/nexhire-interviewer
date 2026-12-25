-- An email for every status, each time it is set, and for an assigned interview.
-- Rules: openspec/changes/status-emails.

alter table public.status_emails
  drop constraint status_emails_status_check,
  drop constraint status_emails_once,
  drop constraint status_emails_open_once,
  drop constraint status_emails_open_no_rejection,
  add constraint status_emails_status_check check (
    status in ('NEW', 'SHORTLISTED', 'REJECTED', 'HIRED') or (status = 'INTERVIEW' and application_id is not null));
create index status_emails_application_idx on public.status_emails (application_id, status);
create index status_emails_open_idx on public.status_emails (interview_id, organization_id, status);

drop function app_private.reserve_status_email(uuid, uuid, uuid, uuid, text);
-- What all of these emails share. An email from before `p_since` was about an earlier change.
-- Null when it was sent or is being sent.
create function app_private.reserve_status_email(p_user_id uuid, p_application_id uuid, p_interview_id uuid, p_organization_id uuid, p_status text, p_since timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select e.id into v_id from public.status_emails e
  where (e.application_id, e.interview_id, e.organization_id, e.status) is not distinct from (p_application_id, p_interview_id, p_organization_id, p_status)
    and e.requested_at >= p_since;
  if not found then
    -- One at a time for each recruiter, so that the count is right.
    perform pg_advisory_xact_lock(hashtextextended('status_emails:' || p_user_id::text, 0));
    if (select count(*) from public.status_emails e where e.requested_by = p_user_id and e.requested_at > now() - interval '1 hour') >= 60 then
      raise exception 'EMAIL_LIMIT' using errcode = 'P0001';
    end if;
    insert into public.status_emails (application_id, interview_id, organization_id, status, requested_by, requested_at)
    values (p_application_id, p_interview_id, p_organization_id, p_status, p_user_id, clock_timestamp()) returning id into v_id;
  end if;
  update public.status_emails e set taken_at = now(), requested_by = p_user_id
  where e.id = v_id and e.sent_at is null and (e.taken_at is null or e.taken_at < now() - interval '1 minute');
  return case when found then v_id end;
end $$;

create or replace function app_private.take_status_email(p_user_id uuid, p_application_id uuid, p_status text)
returns table (id uuid, recipient text, reply_to text, candidate_name text, job_title text, organization_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_application public.applications := app_private.lock_applicant(p_user_id, p_application_id);
  v_since timestamptz;
  v_id uuid;
begin
  if p_status = 'INTERVIEW' then
    -- Only while the candidate can still start it.
    select i.created_at into v_since from public.interviews i where i.application_id = p_application_id and i.status = 'PENDING';
  elsif v_application.status = p_status then
    -- Empty as long as nobody has set a status.
    v_since := v_application.status_changed_at;
  end if;
  if v_since is null then raise exception 'STATUS_CHANGED' using errcode = 'P0001'; end if;
  v_id := app_private.reserve_status_email(p_user_id, p_application_id, null, null, p_status, v_since);
  return query
    select v_id, u.email::text, r.email::text, u.full_name, j.title, o.name
    from public.candidates c
    join public.users u on u.id = c.user_id
    join public.jobs j on j.id = v_application.job_id
    join public.organizations o on o.id = v_application.organization_id
    join public.users r on r.id = p_user_id
    where c.id = v_application.candidate_id and v_id is not null;
end $$;

create or replace function app_private.take_open_status_email(p_user_id uuid, p_interview_id uuid, p_organization_id uuid, p_status text)
returns table (id uuid, recipient text, reply_to text, candidate_name text, organization_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_candidate_user uuid := app_private.lock_talent(p_user_id, p_interview_id, p_organization_id);
  v_since timestamptz;
  v_id uuid;
begin
  select s.changed_at into v_since from public.open_interview_statuses s
  where s.interview_id = p_interview_id and s.organization_id = p_organization_id and s.status = p_status
  for update;
  if not found then raise exception 'STATUS_CHANGED' using errcode = 'P0001'; end if;
  v_id := app_private.reserve_status_email(p_user_id, null, p_interview_id, p_organization_id, p_status, v_since);
  return query
    select v_id, u.email::text, r.email::text, u.full_name, o.name
    from public.users u, public.users r, public.organizations o
    where u.id = v_candidate_user and r.id = p_user_id and o.id = p_organization_id and v_id is not null;
end $$;

revoke execute on all functions in schema app_private from public;
