-- The data of the interview engine: prepared questions, transcript, scorecard.
-- The engine logs in as app_engine, which reaches this one table and nothing else.
-- Set the password outside version control:  alter role app_engine login password '...';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_engine') then
    create role app_engine nologin noinherit;
  end if;
end $$;

create schema engine;
revoke all on schema engine from public;
grant usage on schema engine to app_engine;

create table engine.sessions (
  id             uuid primary key references public.interviews (id) on delete cascade,
  status         text not null default 'prep' check (status in ('prep', 'ready', 'rejected', 'error', 'complete', 'no_answers')),
  context        jsonb,
  scorecard      jsonb,
  transcript     jsonb,
  progress       jsonb not null default '[]',
  prep_warnings  jsonb not null default '[]',
  created_at     timestamptz not null default now(),
  -- Set by the engine with every change.
  updated_at     timestamptz not null default now()
);
revoke all on engine.sessions from public;
alter table engine.sessions enable row level security;
grant select, insert, update on engine.sessions to app_engine;
create policy sessions_engine on engine.sessions to app_engine using (true) with check (true);

-- Set when the server completed the interview and the browser may still be
-- sending the last recording parts. Empty once the browser has finished.
alter table public.interviews add column uploads_until timestamptz;

-- Rules between the engine's data and the interview --------------------------

-- A request that comes late must not store anything after a withdrawal.
create function app_private.check_new_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.interviews i join public.interview_consents c on c.interview_id = i.id
  where i.id = new.id and i.status in ('PENDING', 'IN_PROGRESS') and authz.job_exists_for(i.application_id)
  for share of i;
  if not found then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger sessions_check before insert on engine.sessions
  for each row execute function app_private.check_new_session();

-- Stores the score. The candidate's browser may be gone, so the interview is
-- completed here too. An error without questions is a failed preparation.
create function app_private.take_session_result() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.context is not null then
    update public.interviews set status = 'COMPLETED', completed_at = now(), uploads_until = now() + interval '5 minutes'
    where id = new.id and status = 'IN_PROGRESS';
  end if;
  if new.status = 'complete' then
    perform app_private.save_interview_result(new.id, new.scorecard -> 'assessment');
  end if;
  return null;
end $$;
create trigger sessions_result after update of status on engine.sessions
  for each row when (new.status in ('complete', 'error')) execute function app_private.take_session_result();

-- Withdrawing consent or the application both end here.
create function app_private.delete_withdrawn_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from engine.sessions where id = new.id;
  delete from public.interview_results where interview_id = new.id;
  return null;
end $$;
create trigger interviews_withdrawn after update of status on public.interviews
  for each row when (new.status = 'WITHDRAWN') execute function app_private.delete_withdrawn_answers();

-- Recording ------------------------------------------------------------------

-- As before, and also shortly after the server completed the interview.
create or replace function app_private.open_recording_segment(p_user_id uuid, p_interview_id uuid, p_segment integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
  v_recording public.interview_recordings;
begin
  if v_interview.status <> 'IN_PROGRESS' and (v_interview.status <> 'COMPLETED' or coalesce(v_interview.uploads_until < now(), true)) then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  select r.* into v_recording from public.interview_recordings r where r.interview_id = p_interview_id and r.segment = p_segment;
  if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_recording.join_started_at is not null then raise exception 'SEGMENT_CLOSED' using errcode = 'P0001'; end if;
  return v_recording.content_type;
end $$;

-- As before, and the browser can still report its parts after the server completed the interview.
create or replace function app_private.complete_interview(p_user_id uuid, p_interview_id uuid, p_segment integer, p_expected_parts integer)
returns setof public.interview_recordings language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.status not in ('IN_PROGRESS', 'COMPLETED') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if v_interview.status = 'IN_PROGRESS' or v_interview.uploads_until > now() then
    update public.interview_recordings set expected_parts = p_expected_parts
    where interview_id = p_interview_id and segment = p_segment;
    if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
    update public.interviews set status = 'COMPLETED', completed_at = coalesce(completed_at, now()), uploads_until = null where id = p_interview_id;
  end if;
  return query select * from public.interview_recordings r where r.interview_id = p_interview_id order by r.segment;
end $$;

-- Functions for the API ------------------------------------------------------

-- What the engine needs to prepare the interview. Only after consent.
create function app_private.get_interview_order(p_user_id uuid, p_interview_id uuid)
returns table (application_id uuid, job_id uuid, candidate_name text, organization_name text, title text, description text, skills text[], questions_per_skill integer)
language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.status not in ('PENDING', 'IN_PROGRESS') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  return query
    select a.id, j.id, u.full_name, o.name, j.title, j.description, j.skills, j.questions_per_skill::integer
    from public.applications a
    join public.jobs j on j.id = a.job_id
    join public.organizations o on o.id = a.organization_id
    join public.users u on u.id = p_user_id
    where a.id = v_interview.application_id;
end $$;

-- Fails unless this candidate may join the call now.
create function app_private.check_interview_call(p_user_id uuid, p_interview_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text := (app_private.lock_own_interview(p_user_id, p_interview_id)).status;
begin
  if v_status = 'PENDING' then raise exception 'RECORDING_REQUIRED' using errcode = 'P0001'; end if;
  if v_status <> 'IN_PROGRESS' then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if not exists (select 1 from engine.sessions s where s.id = p_interview_id and s.context is not null and s.status in ('ready', 'no_answers')) then
    raise exception 'NOT_PREPARED' using errcode = 'P0001';
  end if;
end $$;

-- True when the answers are saved but nobody is scoring them: scoring failed, or
-- nothing has changed for a while.
create function app_private.can_score(p_interview_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.interviews i join engine.sessions s on s.id = i.id
    where i.id = p_interview_id and s.context is not null and (
      (s.status = 'error' and i.status = 'COMPLETED')
      or (s.status = 'ready' and i.status = 'COMPLETED' and greatest(s.updated_at, i.completed_at) < now() - interval '2 minutes')
      or (s.status = 'ready' and i.status = 'IN_PROGRESS' and greatest(s.updated_at, i.started_at) < now() - interval '10 minutes')))
$$;

-- Returns the interview if this recruiter may have it scored now.
create function app_private.check_scoring(p_user_id uuid, p_application_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_interview_id uuid;
begin
  perform app_private.lock_applicant(p_user_id, p_application_id);
  select i.id into v_interview_id from public.interviews i where i.application_id = p_application_id;
  if v_interview_id is null or not app_private.can_score(v_interview_id) then
    raise exception 'CANNOT_SCORE' using errcode = 'P0001';
  end if;
  return v_interview_id;
end $$;

-- What recruiters of the organization may know about the engine's work.
create function authz.interview_processing(p_interview_id uuid)
returns table (no_answers boolean, can_score boolean, notes jsonb)
language sql stable security definer set search_path = '' as $$
  select s.status = 'no_answers', app_private.can_score(i.id), s.prep_warnings
  from public.interviews i join engine.sessions s on s.id = i.id
  where i.id = p_interview_id and authz.is_org_member(i.organization_id)
$$;
revoke execute on function authz.interview_processing(uuid) from public;
grant execute on function authz.interview_processing(uuid) to authenticated;

revoke execute on all functions in schema app_private from public;
grant execute on function app_private.get_interview_order(uuid, uuid), app_private.check_interview_call(uuid, uuid),
  app_private.check_scoring(uuid, uuid) to app_api;
-- Only the trigger stores results now.
revoke execute on function app_private.save_interview_result(uuid, jsonb) from app_api;
