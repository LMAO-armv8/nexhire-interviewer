-- A read-only overview of all interviews for platform admins. The access rules of the
-- tables stay as they are. Rules: openspec/changes/platform-interview-overview.

-- Interviews, applications without one, and candidates with neither. No phone, resume,
-- recording or answers.
create function app_private.platform_interviews(p_actor_id uuid)
returns table (
  id uuid, interview_id uuid, candidate_id uuid, candidate_name text, candidate_email text, organization_id uuid, organization_name text,
  job_title text, type text, status text, score double precision, finished boolean, created_at timestamptz, completed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.users u where u.id = p_actor_id and u.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE') then
    raise exception 'NOT_PLATFORM_ADMIN' using errcode = 'P0001';
  end if;
  return query
  with visible as (
    select a.id, a.candidate_id, a.created_at, j.title, o.id as organization_id, o.name as organization_name
    from public.applications a
    join public.jobs j on j.id = a.job_id and j.deleted_at is null
    join public.organizations o on o.id = a.organization_id
    where a.withdrawn_at is null),
  entries as (
    select coalesce(i.id, v.id) as id, i.id as interview_id, v.candidate_id, v.organization_id, v.organization_name, v.title,
           'JOB' as type, i.status, coalesce(i.created_at, v.created_at) as created_at, i.completed_at
    from visible v left join public.interviews i on i.application_id = v.id
    union all
    select i.id, i.id, i.candidate_id, null, null, null, 'OPEN', i.status, i.created_at, i.completed_at
    from public.interviews i where i.open_interview_id is not null
    union all
    select c.id, null, c.id, null, null, null, null, null, c.created_at, null
    from public.candidates c
    where not exists (select 1 from visible v where v.candidate_id = c.id)
      and not exists (select 1 from public.interviews i where i.candidate_id = c.id and i.open_interview_id is not null))
  select e.id, e.interview_id, e.candidate_id, u.full_name, u.email, e.organization_id, e.organization_name,
         e.title, e.type, e.status, r.score, r.finished, e.created_at, e.completed_at
  from entries e
  join public.candidates c on c.id = e.candidate_id
  join public.users u on u.id = c.user_id
  left join public.interview_results r on r.interview_id = e.interview_id and e.status = 'COMPLETED';
end $$;

-- The points without the reasons, because those repeat what the candidate said.
-- The entry in the audit log is part of the same transaction.
create function app_private.open_platform_result(p_actor_id uuid, p_interview_id uuid, p_ip inet)
returns table (score double precision, points double precision, max_points double precision, level_reached text, finished boolean, questions jsonb)
language plpgsql security definer set search_path = '' as $$
declare v_organization_id uuid; v_user_id uuid;
begin
  select e.organization_id, c.user_id into v_organization_id, v_user_id
  from app_private.platform_interviews(p_actor_id) e join public.candidates c on c.id = e.candidate_id
  where e.interview_id = p_interview_id and e.score is not null;
  if not found then raise exception 'RESULT_NOT_FOUND' using errcode = 'P0001'; end if;
  perform app_private.write_audit('platform.result_opened', p_actor_id, v_user_id, p_ip,
    jsonb_build_object('interviewId', p_interview_id, 'organizationId', v_organization_id));
  return query
  select r.score, r.points, r.max_points, r.level_reached, r.finished,
    (select coalesce(jsonb_agg(jsonb_build_object(
       'id', q.e -> 'question_id', 'skill', q.e -> 'skill', 'level', q.e -> 'level', 'answered', q.e -> 'answered',
       'score', q.e -> 'score', 'points', q.e -> 'points') order by q.n), '[]')
     from jsonb_array_elements(r.questions) with ordinality q (e, n))
  from public.interview_results r where r.interview_id = p_interview_id;
end $$;

revoke execute on function app_private.platform_interviews(uuid), app_private.open_platform_result(uuid, uuid, inet) from public;
grant execute on function app_private.platform_interviews(uuid), app_private.open_platform_result(uuid, uuid, inet) to app_api;
