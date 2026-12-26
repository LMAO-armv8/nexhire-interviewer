-- Platform admins can play recordings, but only of candidates whose consent text said so.
-- The access rules of the tables stay as they are. Rules: openspec/changes/platform-interview-overview.

-- Every consent text since 2026-12-30 names the platform admins. A later text must name them too.
create function app_private.consent_names_platform_admins(p_version text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(substring(p_version from '^(?:open-)?(\d{4}-\d{2}-\d{2})$') >= '2026-12-30', false)
$$;

-- The entry in the audit log is part of the same transaction, so there is no recording without it.
create function app_private.open_platform_recordings(p_actor_id uuid, p_interview_id uuid, p_ip inet)
returns table (
  status text, uploads_until timestamptz, id uuid, interview_id uuid, segment smallint, content_type text,
  started_at timestamptz, expires_at timestamptz, expected_parts smallint, joined_parts smallint)
language plpgsql security definer set search_path = '' as $$
declare v_organization_id uuid; v_user_id uuid;
begin
  select e.organization_id, c.user_id into v_organization_id, v_user_id
  from app_private.platform_interviews(p_actor_id) e join public.candidates c on c.id = e.candidate_id
  where e.interview_id = p_interview_id;
  if not found then raise exception 'INTERVIEW_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (
    select 1 from public.interview_consents c
    where c.interview_id = p_interview_id and app_private.consent_names_platform_admins(c.text_version)) then
    raise exception 'RECORDING_NOT_SHARED' using errcode = 'P0001';
  end if;
  perform app_private.write_audit('platform.recording_opened', p_actor_id, v_user_id, p_ip,
    jsonb_build_object('interviewId', p_interview_id, 'organizationId', v_organization_id));
  return query
  select i.status, i.uploads_until, r.id, r.interview_id, r.segment, r.content_type, r.started_at, r.expires_at, r.expected_parts, r.joined_parts
  from public.interviews i join public.interview_recordings r on r.interview_id = i.id
  where i.id = p_interview_id order by r.segment;
end $$;

revoke execute on function app_private.consent_names_platform_admins(text), app_private.open_platform_recordings(uuid, uuid, inet) from public;
grant execute on function app_private.open_platform_recordings(uuid, uuid, inet) to app_api;
