-- A recording is closed only when all of it is in storage. Until then the browser can
-- send what is missing. Rules: openspec/changes/reliable-recordings.

alter table public.interview_recordings
  drop constraint interview_recordings_segment_check,
  drop constraint interview_recordings_expected_parts_check,
  add constraint interview_recordings_segment_check check (segment between 1 and 10),
  add constraint interview_recordings_expected_parts_check check (expected_parts between 0 and 720),
  -- All parts are in the joined file and checked. Nothing more is taken.
  add column closed_at   timestamptz,
  -- The page was closed or the camera was lost, so the last seconds are missing.
  add column cut_off     boolean not null default false,
  -- What the browser recorded, and what is in storage. Empty when unknown.
  add column captured_ms integer check (captured_ms >= 0),
  add column duration_ms integer check (duration_ms >= 0),
  add column size_bytes  bigint check (size_bytes >= 0);
-- Their parts were deleted when they were joined.
update public.interview_recordings set closed_at = joined_at where joined_at is not null;

-- How long a browser can send what is missing after the interview.
create function app_private.takes_uploads(p_status text, p_completed_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_status = 'IN_PROGRESS' or (p_status = 'COMPLETED' and p_completed_at > now() - interval '2 days')
$$;

-- As before, but up to 10 segments, so that a few reloads do not lock the candidate out.
create or replace function app_private.start_recording_segment(p_user_id uuid, p_interview_id uuid, p_content_type text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_segment integer;
begin
  if (app_private.lock_own_interview(p_user_id, p_interview_id)).status not in ('PENDING', 'IN_PROGRESS') then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  if not app_private.is_paid(p_interview_id) then raise exception 'PAYMENT_REQUIRED' using errcode = 'P0001'; end if;
  select count(*) + 1 into v_segment from public.interview_recordings r where r.interview_id = p_interview_id;
  if v_segment > 10 then raise exception 'SEGMENT_LIMIT' using errcode = 'P0001'; end if;
  insert into public.interview_recordings (interview_id, segment, content_type)
  values (p_interview_id, v_segment, p_content_type);
  update public.interviews set status = 'IN_PROGRESS', started_at = coalesce(started_at, now()) where id = p_interview_id;
  return v_segment;
end $$;

-- Neither the end of the interview nor somebody who opens the recording stops the upload any more.
create or replace function app_private.open_recording_segment(p_user_id uuid, p_interview_id uuid, p_segment integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
  v_recording public.interview_recordings;
begin
  if not app_private.takes_uploads(v_interview.status, v_interview.completed_at) then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  select r.* into v_recording from public.interview_recordings r where r.interview_id = p_interview_id and r.segment = p_segment;
  if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_recording.closed_at is not null then raise exception 'SEGMENT_CLOSED' using errcode = 'P0001'; end if;
  return v_recording.content_type;
end $$;

-- As before, but a browser that cannot say the number does not remove an earlier one.
create or replace function app_private.complete_interview(p_user_id uuid, p_interview_id uuid, p_segment integer, p_expected_parts integer)
returns setof public.interview_recordings language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.status not in ('IN_PROGRESS', 'COMPLETED') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if v_interview.status = 'IN_PROGRESS' or v_interview.uploads_until > now() then
    update public.interview_recordings set expected_parts = coalesce(p_expected_parts, expected_parts)
    where interview_id = p_interview_id and segment = p_segment;
    if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
    update public.interviews set status = 'COMPLETED', completed_at = coalesce(completed_at, now()), uploads_until = null where id = p_interview_id;
  end if;
  return query select * from public.interview_recordings r where r.interview_id = p_interview_id order by r.segment;
end $$;

-- What the browser recorded in one segment. The interview goes on. Safe to repeat.
create function app_private.end_recording_segment(p_user_id uuid, p_interview_id uuid, p_segment integer, p_parts integer, p_captured_ms integer, p_cut_off boolean)
returns setof public.interview_recordings language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if not app_private.takes_uploads(v_interview.status, v_interview.completed_at) then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  update public.interview_recordings set expected_parts = p_parts, captured_ms = p_captured_ms, cut_off = p_cut_off
  where interview_id = p_interview_id and segment = p_segment and closed_at is null;
  return query select * from public.interview_recordings r where r.interview_id = p_interview_id and r.segment = p_segment;
  if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
end $$;

-- One caller at a time may join the parts, again and again until the recording is closed.
create or replace function app_private.claim_recording_join(p_recording_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.interview_recordings r set join_started_at = now()
  from public.interviews i
  where r.id = p_recording_id and i.id = r.interview_id and i.status <> 'WITHDRAWN' and r.closed_at is null
    and (r.join_started_at is null or r.join_started_at < now() - interval '2 minutes');
  return found;
end $$;

-- A join that failed can be tried again at once.
create function app_private.release_recording_join(p_recording_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.interview_recordings set join_started_at = null where id = p_recording_id and closed_at is null
$$;

-- CLOSED: all parts are in the file, so the caller deletes them. OPEN: some are missing, keep
-- them. WITHDRAWN: the caller must delete its file.
create function app_private.store_recording_file(p_recording_id uuid, p_parts integer, p_size_bytes bigint, p_duration_ms integer)
returns text language plpgsql security definer set search_path = '' as $$
declare v_closed boolean;
begin
  perform 1 from public.interviews i join public.interview_recordings r on r.interview_id = i.id
  where r.id = p_recording_id and i.status <> 'WITHDRAWN' for share of i;
  if not found then return 'WITHDRAWN'; end if;
  update public.interview_recordings r set
    joined_at = now(), joined_parts = p_parts, size_bytes = p_size_bytes, duration_ms = p_duration_ms, join_started_at = null,
    closed_at = case when r.expected_parts = p_parts then now() end
  where r.id = p_recording_id returning r.closed_at is not null into v_closed;
  return case when v_closed then 'CLOSED' else 'OPEN' end;
end $$;

-- Unused from now on. The API of the version before calls it during a deployment, and deletes the parts then.
create or replace function app_private.finish_recording_join(p_recording_id uuid, p_parts integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.interviews i join public.interview_recordings r on r.interview_id = i.id
  where r.id = p_recording_id and i.status <> 'WITHDRAWN' for share of i;
  if not found then return false; end if;
  update public.interview_recordings set joined_at = now(), joined_parts = p_parts, closed_at = now() where id = p_recording_id;
  return true;
end $$;

-- As before, with the new columns.
drop function app_private.open_platform_recordings(uuid, uuid, inet);
create function app_private.open_platform_recordings(p_actor_id uuid, p_interview_id uuid, p_ip inet)
returns table (
  status text, uploads_until timestamptz, completed_at timestamptz, id uuid, interview_id uuid, segment smallint, content_type text,
  started_at timestamptz, expires_at timestamptz, expected_parts smallint, joined_parts smallint,
  closed_at timestamptz, cut_off boolean, captured_ms integer, duration_ms integer)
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
  select i.status, i.uploads_until, i.completed_at, r.id, r.interview_id, r.segment, r.content_type, r.started_at, r.expires_at, r.expected_parts, r.joined_parts,
    r.closed_at, r.cut_off, r.captured_ms, r.duration_ms
  from public.interviews i join public.interview_recordings r on r.interview_id = i.id
  where i.id = p_interview_id order by r.segment;
end $$;

revoke execute on function app_private.takes_uploads(text, timestamptz), app_private.end_recording_segment(uuid, uuid, integer, integer, integer, boolean),
  app_private.release_recording_join(uuid), app_private.store_recording_file(uuid, integer, bigint, integer), app_private.open_platform_recordings(uuid, uuid, inet) from public;
grant execute on function app_private.end_recording_segment(uuid, uuid, integer, integer, integer, boolean),
  app_private.release_recording_join(uuid), app_private.store_recording_file(uuid, integer, bigint, integer), app_private.open_platform_recordings(uuid, uuid, inet) to app_api;
