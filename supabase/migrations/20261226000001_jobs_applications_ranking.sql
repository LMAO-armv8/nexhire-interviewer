-- Jobs, applications and interview results. Rows are written only by the
-- functions below; signed-in users can read what the policies allow.

create table public.jobs (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  title                text not null check (char_length(title) between 3 and 120),
  description          text not null check (char_length(description) between 1 and 20000),
  -- The engine refuses fewer than 4 and more than 12 questions.
  skills               text[] not null check (cardinality(skills) between 1 and 12),
  questions_per_skill  smallint not null check (questions_per_skill between 1 and 12),
  status               text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  created_at           timestamptz not null default now(),
  -- Hidden from everyone. The row goes once its files are deleted.
  deleted_at           timestamptz,
  constraint jobs_question_count check (cardinality(skills) * questions_per_skill between 4 and 12),
  constraint jobs_organization_key unique (id, organization_id)
);
create index jobs_organization_id_idx on public.jobs (organization_id, created_at desc);

create table public.applications (
  id                 uuid primary key,
  job_id             uuid not null,
  organization_id    uuid not null,
  candidate_id       uuid not null references public.candidates (id) on delete cascade,
  -- Set by a recruiter and never by a score.
  status             text not null default 'NEW' check (status in ('NEW', 'SHORTLISTED', 'REJECTED', 'HIRED')),
  status_changed_by  uuid references public.users (id) on delete set null,
  status_changed_at  timestamptz,
  resume_name        text not null check (char_length(resume_name) between 1 and 120),
  created_at         timestamptz not null default now(),
  withdrawn_at       timestamptz,
  -- When the files of a withdrawn application were last deleted. Empty: still to do.
  files_deleted_at   timestamptz,
  constraint applications_job_fkey foreign key (job_id, organization_id) references public.jobs (id, organization_id) on delete cascade,
  constraint applications_job_candidate_key unique (job_id, candidate_id),
  constraint applications_owner_key unique (id, candidate_id, organization_id)
);
create index applications_candidate_id_idx on public.applications (candidate_id, created_at desc);

-- Only tests created interviews before this migration, so the table is empty.
-- If it is not, this statement fails and nothing changes.
alter table public.interviews
  add column application_id uuid not null,
  add constraint interviews_application_key unique (application_id),
  add constraint interviews_application_fkey foreign key (application_id, candidate_id, organization_id)
    references public.applications (id, candidate_id, organization_id) on delete cascade;

-- The assessment of the engine, as it came.
create table public.interview_results (
  interview_id   uuid primary key references public.interviews (id) on delete cascade,
  score          double precision not null check (score between 0 and 100),
  points         double precision not null check (points >= 0),
  max_points     double precision not null check (max_points > 0),
  level_reached  text check (level_reached in ('basic', 'intermediate', 'advanced', 'expert')),
  finished       boolean not null,
  questions      jsonb not null check (jsonb_typeof(questions) = 'array'),
  created_at     timestamptz not null default now()
);

-- Access rules ---------------------------------------------------------------

revoke all on public.jobs, public.applications, public.interview_results from anon, authenticated;
alter table public.jobs              enable row level security;
alter table public.applications      enable row level security;
alter table public.interview_results enable row level security;
grant select on public.jobs, public.applications, public.interview_results to authenticated;

-- Only recruiters read these tables. Candidates get their own applications and
-- the public part of a job from functions, without skills, status or score.
create policy jobs_select on public.jobs for select to authenticated
  using (deleted_at is null and authz.is_org_member(organization_id));
create policy applications_select on public.applications for select to authenticated
  using (withdrawn_at is null and exists (select 1 from public.jobs j where j.id = job_id));

create function authz.job_exists_for(p_application_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.id = p_application_id and j.deleted_at is null)
$$;
revoke execute on function authz.job_exists_for(uuid) from public;
grant execute on function authz.job_exists_for(uuid) to authenticated;

-- Consents and recordings follow this policy.
drop policy interviews_select on public.interviews;
create policy interviews_select on public.interviews for select to authenticated
  using (
    (candidate_id = (select authz.current_candidate_id()) and authz.job_exists_for(application_id))
    or exists (select 1 from public.applications a where a.id = application_id));

-- A withdrawn consent also hides the score.
create policy interview_results_select on public.interview_results for select to authenticated
  using (exists (
    select 1 from public.interviews i
    where i.id = interview_id and i.status = 'COMPLETED' and authz.is_org_member(i.organization_id)));

create policy candidates_select_applicants on public.candidates for select to authenticated
  using (exists (select 1 from public.applications a where a.candidate_id = candidates.id));
create policy users_select_applicants on public.users for select to authenticated
  using (exists (
    select 1 from public.candidates c join public.applications a on a.candidate_id = c.id
    where c.user_id = users.id));

-- Jobs -----------------------------------------------------------------------

-- Active recruiter that belongs to an active organization.
create function app_private.is_recruiter_of(p_user_id uuid, p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    join public.users u on u.id = m.user_id
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization_id and u.id = p_user_id
      and u.status = 'ACTIVE' and u.role = 'RECRUITER' and o.status = 'ACTIVE')
$$;

create function app_private.create_job(
  p_user_id uuid, p_organization_id uuid, p_title text, p_description text, p_skills text[], p_questions_per_skill integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app_private.is_recruiter_of(p_user_id, p_organization_id) then
    raise exception 'ORGANIZATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.jobs (organization_id, title, description, skills, questions_per_skill)
  values (p_organization_id, p_title, p_description, p_skills, p_questions_per_skill) returning id into v_id;
  return v_id;
end $$;

-- Locks the job if this user is a recruiter of its organization.
create function app_private.lock_own_job(p_user_id uuid, p_job_id uuid)
returns public.jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs;
begin
  select j.* into v_job from public.jobs j where j.id = p_job_id and j.deleted_at is null for update;
  if not found or not app_private.is_recruiter_of(p_user_id, v_job.organization_id) then
    raise exception 'JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  return v_job;
end $$;

-- After the first approved interview only the title can change, so that every
-- candidate gets the same test.
create function app_private.update_job(
  p_user_id uuid, p_job_id uuid, p_title text, p_description text, p_skills text[], p_questions_per_skill integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs := app_private.lock_own_job(p_user_id, p_job_id);
begin
  if (v_job.description, v_job.skills, v_job.questions_per_skill::integer) is distinct from (p_description, p_skills, p_questions_per_skill)
    and exists (select 1 from public.interviews i join public.applications a on a.id = i.application_id where a.job_id = p_job_id) then
    raise exception 'JOB_LOCKED' using errcode = 'P0001';
  end if;
  update public.jobs set title = p_title, description = p_description, skills = p_skills, questions_per_skill = p_questions_per_skill
  where id = p_job_id;
end $$;

create function app_private.set_job_status(p_user_id uuid, p_job_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.lock_own_job(p_user_id, p_job_id);
  update public.jobs set status = p_status where id = p_job_id;
end $$;

-- Hides the job. The API then deletes the files and calls finish_job_deletion.
create function app_private.delete_job(p_user_id uuid, p_job_id uuid, p_ip inet)
returns void language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs := app_private.lock_own_job(p_user_id, p_job_id);
begin
  if v_job.status <> 'CLOSED' then raise exception 'JOB_OPEN' using errcode = 'P0001'; end if;
  update public.jobs set deleted_at = now() where id = p_job_id;
  perform app_private.write_audit('job.deleted', p_user_id, null, p_ip, jsonb_build_object('jobId', p_job_id, 'title', v_job.title));
end $$;

create function app_private.jobs_to_delete(p_user_id uuid)
returns table (job_id uuid, interview_ids uuid[]) language sql stable security definer set search_path = '' as $$
  select j.id, coalesce(array_agg(i.id) filter (where i.id is not null), '{}')
  from public.jobs j
  left join public.applications a on a.job_id = j.id
  left join public.interviews i on i.application_id = a.id
  where j.deleted_at is not null and app_private.is_recruiter_of(p_user_id, j.organization_id)
  group by j.id
$$;

create function app_private.finish_job_deletion(p_job_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.jobs where id = p_job_id and deleted_at is not null
$$;

-- What anyone with the link may see.
create function app_private.get_public_job(p_job_id uuid)
returns table (id uuid, title text, description text, organization_name text)
language sql stable security definer set search_path = '' as $$
  select j.id, j.title, j.description, o.name
  from public.jobs j join public.organizations o on o.id = j.organization_id
  where j.id = p_job_id and j.status = 'OPEN' and j.deleted_at is null and o.status = 'ACTIVE'
$$;

-- Applications ---------------------------------------------------------------

create function app_private.apply_to_job(p_user_id uuid, p_job_id uuid, p_application_id uuid, p_resume_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_organization_id uuid;
begin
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
end $$;

create function app_private.list_own_applications(p_user_id uuid)
returns table (
  id uuid, job_id uuid, job_title text, organization_name text, created_at timestamptz,
  withdrawn_at timestamptz, files_deleted_at timestamptz, interview_id uuid, interview_status text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.job_id, j.title, o.name, a.created_at, a.withdrawn_at, a.files_deleted_at, i.id, i.status
  from public.applications a
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id and j.deleted_at is null
  join public.organizations o on o.id = a.organization_id
  left join public.interviews i on i.application_id = a.id
  where c.user_id = p_user_id
  order by a.created_at desc, a.id
$$;

-- Ends the access of the organization and closes the interview.
create function app_private.withdraw_application(p_user_id uuid, p_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.applications a
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id
  where a.id = p_application_id and c.user_id = p_user_id and j.deleted_at is null
  for update of a;
  if not found then raise exception 'APPLICATION_NOT_FOUND' using errcode = 'P0001'; end if;
  update public.applications set withdrawn_at = now() where id = p_application_id and withdrawn_at is null;
  update public.interviews set status = 'WITHDRAWN', withdrawn_at = now()
  where application_id = p_application_id and status <> 'WITHDRAWN';
end $$;

create function app_private.mark_application_files_deleted(p_application_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.applications set files_deleted_at = now() where id = p_application_id and withdrawn_at is not null
$$;

-- Locks the application if this user is a recruiter of its organization. The job
-- comes first, because a change of its skills must wait for an approval.
create function app_private.lock_applicant(p_user_id uuid, p_application_id uuid)
returns public.applications language plpgsql security definer set search_path = '' as $$
declare v_application public.applications;
begin
  perform 1 from public.jobs j
  where j.id = (select a.job_id from public.applications a where a.id = p_application_id) and j.deleted_at is null
  for share;
  if found then
    select a.* into v_application from public.applications a
    where a.id = p_application_id and a.withdrawn_at is null for update;
  end if;
  if v_application.id is null or not app_private.is_recruiter_of(p_user_id, v_application.organization_id) then
    raise exception 'APPLICATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  return v_application;
end $$;

-- Safe to repeat. Two approvals at once give one interview.
create function app_private.approve_interview(p_user_id uuid, p_application_id uuid, p_ip inet)
returns void language plpgsql security definer set search_path = '' as $$
declare v_application public.applications := app_private.lock_applicant(p_user_id, p_application_id);
begin
  insert into public.interviews (application_id, candidate_id, organization_id)
  values (v_application.id, v_application.candidate_id, v_application.organization_id)
  on conflict on constraint interviews_application_key do nothing;
  if found then
    perform app_private.write_audit('application.interview_approved', p_user_id,
      (select c.user_id from public.candidates c where c.id = v_application.candidate_id), p_ip,
      jsonb_build_object('applicationId', p_application_id));
  end if;
end $$;

create function app_private.set_application_status(p_user_id uuid, p_application_id uuid, p_status text, p_ip inet)
returns void language plpgsql security definer set search_path = '' as $$
declare v_application public.applications := app_private.lock_applicant(p_user_id, p_application_id);
begin
  if v_application.status = p_status then return; end if;
  update public.applications set status = p_status, status_changed_by = p_user_id, status_changed_at = now()
  where id = p_application_id;
  perform app_private.write_audit('application.status_changed', p_user_id,
    (select c.user_id from public.candidates c where c.id = v_application.candidate_id), p_ip,
    jsonb_build_object('applicationId', p_application_id, 'from', v_application.status, 'to', p_status));
end $$;

-- Interviews -----------------------------------------------------------------

-- The first result of a completed interview stays. False when nothing was stored.
create function app_private.save_interview_result(p_interview_id uuid, p_assessment jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.interviews i where i.id = p_interview_id and i.status = 'COMPLETED' for share;
  if not found then return false; end if;
  insert into public.interview_results (interview_id, score, points, max_points, level_reached, finished, questions)
  values (
    p_interview_id, (p_assessment ->> 'score')::double precision, (p_assessment ->> 'points')::double precision,
    (p_assessment ->> 'max_points')::double precision, p_assessment ->> 'level_reached',
    (p_assessment ->> 'finished')::boolean, p_assessment -> 'questions')
  on conflict do nothing;
  return found;
end $$;

-- As before, and an interview of a deleted job is gone.
create or replace function app_private.lock_own_interview(p_user_id uuid, p_interview_id uuid)
returns public.interviews language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews;
begin
  select i.* into v_interview from public.interviews i
  join public.candidates c on c.id = i.candidate_id
  where i.id = p_interview_id and c.user_id = p_user_id and authz.job_exists_for(i.application_id)
  for update of i;
  if not found then raise exception 'INTERVIEW_NOT_FOUND' using errcode = 'P0001'; end if;
  return v_interview;
end $$;

revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema app_private to app_api;
-- Only for use inside the functions above.
revoke execute on function app_private.lock_own_interview(uuid, uuid) from app_api;
revoke execute on function app_private.lock_own_job(uuid, uuid) from app_api;
revoke execute on function app_private.lock_applicant(uuid, uuid) from app_api;
revoke execute on function app_private.is_recruiter_of(uuid, uuid) from app_api;
