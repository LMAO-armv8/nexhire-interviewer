-- Interviews, consent and recordings. Rows are written only by the functions
-- below; signed-in users can read what the policies allow.

create table public.interviews (
  id                uuid primary key default gen_random_uuid(),
  candidate_id      uuid not null references public.candidates (id) on delete cascade,
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  status            text not null default 'PENDING' check (status in ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'WITHDRAWN')),
  created_at        timestamptz not null default now(),
  started_at        timestamptz,
  completed_at      timestamptz,
  withdrawn_at      timestamptz,
  -- When the files of a withdrawn interview were last deleted. Empty: still to do.
  files_deleted_at  timestamptz,
  constraint interviews_withdrawn_has_time check ((status = 'WITHDRAWN') = (withdrawn_at is not null))
);
create index interviews_candidate_id_idx on public.interviews (candidate_id);
create index interviews_organization_id_idx on public.interviews (organization_id, created_at desc);

-- Proof of consent. One per interview and never changed: a withdrawal is stored
-- on the interview.
create table public.interview_consents (
  interview_id  uuid primary key references public.interviews (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  text_version  text not null check (char_length(text_version) between 1 and 40),
  given_at      timestamptz not null default now()
);

create function public.reject_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'CONSENT_IS_FINAL' using errcode = 'P0001';
end $$;
revoke execute on function public.reject_change() from public;
create trigger interview_consents_final before update on public.interview_consents
  for each row execute function public.reject_change();

-- One row per segment. A page reload starts a new segment.
create table public.interview_recordings (
  id               uuid primary key default gen_random_uuid(),
  interview_id     uuid not null references public.interviews (id) on delete cascade,
  segment          smallint not null check (segment between 1 and 5),
  content_type     text not null check (content_type in ('video/webm', 'video/mp4')),
  started_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '90 days',
  -- Number of parts the browser recorded. Empty when it could not say, for
  -- example after a closed tab, so the end may be missing.
  expected_parts   smallint check (expected_parts between 0 and 150),
  join_started_at  timestamptz,
  joined_at        timestamptz,
  joined_parts     smallint,
  constraint interview_recordings_segment_key unique (interview_id, segment),
  constraint interview_recordings_joined check ((joined_at is null) = (joined_parts is null))
);

-- Access rules ---------------------------------------------------------------

revoke all on public.interviews, public.interview_consents, public.interview_recordings from anon, authenticated;
alter table public.interviews           enable row level security;
alter table public.interview_consents   enable row level security;
alter table public.interview_recordings enable row level security;

create function authz.current_candidate_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.candidates c where c.user_id = authz.current_user_id()
$$;
revoke execute on function authz.current_candidate_id() from public;
grant execute on function authz.current_candidate_id() to authenticated;

grant select on public.interviews, public.interview_consents, public.interview_recordings to authenticated;

-- Platform admins are left out on purpose: they manage accounts, not interviews.
create policy interviews_select on public.interviews for select to authenticated
  using (candidate_id = (select authz.current_candidate_id()) or authz.is_org_member(organization_id));
create policy interview_consents_select on public.interview_consents for select to authenticated
  using (exists (select 1 from public.interviews i where i.id = interview_id));
create policy interview_recordings_select on public.interview_recordings for select to authenticated
  using (exists (select 1 from public.interviews i where i.id = interview_id and authz.is_org_member(i.organization_id)));

-- The consent page names the organization that will see the recording.
create policy organizations_select_interviewing on public.organizations for select to authenticated
  using (exists (
    select 1 from public.interviews i
    where i.organization_id = organizations.id and i.candidate_id = (select authz.current_candidate_id())));

-- Functions for the API ------------------------------------------------------

-- Locks the interview if it belongs to this candidate.
create function app_private.lock_own_interview(p_user_id uuid, p_interview_id uuid)
returns public.interviews language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews;
begin
  select i.* into v_interview from public.interviews i
  join public.candidates c on c.id = i.candidate_id
  where i.id = p_interview_id and c.user_id = p_user_id
  for update of i;
  if not found then raise exception 'INTERVIEW_NOT_FOUND' using errcode = 'P0001'; end if;
  return v_interview;
end $$;

create function app_private.give_interview_consent(p_user_id uuid, p_interview_id uuid, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (app_private.lock_own_interview(p_user_id, p_interview_id)).status not in ('PENDING', 'IN_PROGRESS') then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  -- The first consent stays as it was given.
  insert into public.interview_consents (interview_id, user_id, text_version)
  values (p_interview_id, p_user_id, p_version) on conflict do nothing;
end $$;

create function app_private.withdraw_interview_consent(p_user_id uuid, p_interview_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.lock_own_interview(p_user_id, p_interview_id);
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  update public.interviews set status = 'WITHDRAWN', withdrawn_at = now()
  where id = p_interview_id and status <> 'WITHDRAWN';
end $$;

create function app_private.mark_interview_files_deleted(p_interview_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.interviews set files_deleted_at = now() where id = p_interview_id and status = 'WITHDRAWN'
$$;

create function app_private.start_recording_segment(p_user_id uuid, p_interview_id uuid, p_content_type text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_segment integer;
begin
  if (app_private.lock_own_interview(p_user_id, p_interview_id)).status not in ('PENDING', 'IN_PROGRESS') then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  select count(*) + 1 into v_segment from public.interview_recordings r where r.interview_id = p_interview_id;
  if v_segment > 5 then raise exception 'SEGMENT_LIMIT' using errcode = 'P0001'; end if;
  insert into public.interview_recordings (interview_id, segment, content_type)
  values (p_interview_id, v_segment, p_content_type);
  update public.interviews set status = 'IN_PROGRESS', started_at = coalesce(started_at, now()) where id = p_interview_id;
  return v_segment;
end $$;

-- Returns the content type if this candidate may upload to the segment now.
create function app_private.open_recording_segment(p_user_id uuid, p_interview_id uuid, p_segment integer)
returns text language plpgsql security definer set search_path = '' as $$
declare v_recording public.interview_recordings;
begin
  if (app_private.lock_own_interview(p_user_id, p_interview_id)).status <> 'IN_PROGRESS' then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  select r.* into v_recording from public.interview_recordings r where r.interview_id = p_interview_id and r.segment = p_segment;
  if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_recording.join_started_at is not null then raise exception 'SEGMENT_CLOSED' using errcode = 'P0001'; end if;
  return v_recording.content_type;
end $$;

-- Safe to repeat, because the browser may not get the first answer.
create function app_private.complete_interview(p_user_id uuid, p_interview_id uuid, p_segment integer, p_expected_parts integer)
returns setof public.interview_recordings language plpgsql security definer set search_path = '' as $$
declare v_status text := (app_private.lock_own_interview(p_user_id, p_interview_id)).status;
begin
  if v_status not in ('IN_PROGRESS', 'COMPLETED') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if v_status = 'IN_PROGRESS' then
    update public.interview_recordings set expected_parts = p_expected_parts
    where interview_id = p_interview_id and segment = p_segment;
    if not found then raise exception 'SEGMENT_NOT_FOUND' using errcode = 'P0001'; end if;
    update public.interviews set status = 'COMPLETED', completed_at = now() where id = p_interview_id;
  end if;
  return query select * from public.interview_recordings r where r.interview_id = p_interview_id order by r.segment;
end $$;

-- One caller at a time may join the parts. A claim ends after 2 minutes, in case
-- the server stopped halfway.
create function app_private.claim_recording_join(p_recording_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.interview_recordings r set join_started_at = now()
  from public.interviews i
  where r.id = p_recording_id and i.id = r.interview_id and i.status <> 'WITHDRAWN' and r.joined_at is null
    and (r.join_started_at is null or r.join_started_at < now() - interval '2 minutes');
  return found;
end $$;

-- False when consent was withdrawn meanwhile. The caller must then delete its file.
create function app_private.finish_recording_join(p_recording_id uuid, p_parts integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.interviews i join public.interview_recordings r on r.interview_id = i.id
  where r.id = p_recording_id and i.status <> 'WITHDRAWN' for share of i;
  if not found then return false; end if;
  update public.interview_recordings set joined_at = now(), joined_parts = p_parts where id = p_recording_id;
  return true;
end $$;

revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema app_private to app_api;
-- Only for use inside the functions above.
revoke execute on function app_private.lock_own_interview(uuid, uuid) from app_api;
