-- Interviews without a job, which the candidate pays for. All recruiters see them
-- once they are scored. Rules: openspec/changes/paid-open-interviews.

create table public.open_interviews (
  -- The same id as its interview.
  id            uuid primary key,
  candidate_id  uuid not null references public.candidates (id) on delete cascade,
  -- Part of the path in storage. Another resume gets another id.
  resume_id     uuid not null,
  resume_name   text not null check (char_length(resume_name) between 1 and 120),
  created_at    timestamptz not null default now(),
  constraint open_interviews_owner_key unique (id, candidate_id)
);

-- An interview belongs to an application or to an open interview, never to both or none.
alter table public.interviews
  alter column application_id drop not null,
  alter column organization_id drop not null,
  add column open_interview_id uuid,
  add constraint interviews_open_interview_key unique (open_interview_id),
  add constraint interviews_open_interview_fkey foreign key (open_interview_id, candidate_id)
    references public.open_interviews (id, candidate_id) on delete cascade,
  add constraint interviews_open_interview_same_id check (open_interview_id = id),
  add constraint interviews_one_owner check (
    (application_id is null) = (organization_id is null) and (application_id is null) <> (open_interview_id is null));
create unique index interviews_one_unfinished_open on public.interviews (candidate_id)
  where open_interview_id is not null and status in ('PENDING', 'IN_PROGRESS');

-- One order of the payment service for each interview. No details of cards, banks or UPI.
create table public.interview_payments (
  order_id      text primary key,
  -- The record stays when the account is deleted.
  interview_id  uuid references public.open_interviews (id) on delete set null,
  amount        integer not null check (amount > 0),
  currency      text not null check (currency = 'INR'),
  created_at    timestamptz not null default now(),
  payment_id    text,
  paid_at       timestamptz,
  -- Only a full refund.
  refunded_at   timestamptz,
  constraint interview_payments_interview_key unique (interview_id)
);

create table app_private.payment_events (
  id           text primary key,
  received_at  timestamptz not null default now()
);
create index payment_events_received_at_idx on app_private.payment_events (received_at);
alter table app_private.payment_events enable row level security;

-- Each organization decides for itself. No row means New.
create table public.open_interview_statuses (
  interview_id     uuid not null references public.open_interviews (id) on delete cascade,
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  status           text not null check (status in ('NEW', 'SHORTLISTED', 'REJECTED', 'HIRED')),
  changed_by       uuid references public.users (id) on delete set null,
  changed_at       timestamptz not null default now(),
  primary key (interview_id, organization_id)
);

alter table public.status_emails
  alter column application_id drop not null,
  add column interview_id uuid,
  add column organization_id uuid,
  add constraint status_emails_open_fkey foreign key (interview_id, organization_id)
    references public.open_interview_statuses (interview_id, organization_id) on delete cascade,
  add constraint status_emails_open_once unique (interview_id, organization_id, status),
  add constraint status_emails_one_owner check (
    (interview_id is null) = (organization_id is null) and (application_id is null) <> (interview_id is null)),
  -- The candidate did not apply to that organization.
  add constraint status_emails_open_no_rejection check (interview_id is null or status <> 'REJECTED');

-- Access rules ---------------------------------------------------------------

revoke all on public.open_interviews, public.interview_payments, public.open_interview_statuses from anon, authenticated;
alter table public.open_interviews         enable row level security;
alter table public.interview_payments      enable row level security;
alter table public.open_interview_statuses enable row level security;
grant select on public.open_interviews, public.open_interview_statuses to authenticated;
grant select (interview_id, paid_at, refunded_at) on public.interview_payments to authenticated;

-- An interview without an application has no job that could be gone.
create or replace function authz.job_exists_for(p_application_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_application_id is null or exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.id = p_application_id and j.deleted_at is null)
$$;

-- Completed, scored and agreed to. The consent of an open interview has a text of its own.
create function app_private.is_talent(p_interview_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.interviews i
    join public.interview_results r on r.interview_id = i.id
    join public.interview_consents c on c.interview_id = i.id
    where i.id = p_interview_id and i.open_interview_id is not null and i.status = 'COMPLETED')
$$;

-- Active recruiter of any active organization.
create function authz.is_recruiter() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.user_id = authz.current_user_id() and authz.is_org_member(m.organization_id))
$$;
create function authz.sees_talent(p_interview_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.is_talent(p_interview_id) and authz.is_recruiter()
$$;
create function authz.sees_talent_of(p_candidate_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.interviews i where i.candidate_id = p_candidate_id and app_private.is_talent(i.id)) and authz.is_recruiter()
$$;

-- What the candidate may know about the engine's work. It never has the score.
create function authz.own_open_interview(p_interview_id uuid)
returns table (skills text[], scored boolean, no_answers boolean, can_score boolean)
language sql stable security definer set search_path = '' as $$
  select
    (select array_agg(q.skill order by q.first) from (
      select e.q ->> 'target_competency' as skill, min(e.n) as first
      from jsonb_array_elements(s.context -> 'plan' -> 'questions') with ordinality e (q, n) group by 1) q),
    exists (select 1 from public.interview_results r where r.interview_id = i.id), s.status = 'no_answers', app_private.can_score(i.id)
  from public.interviews i join engine.sessions s on s.id = i.id
  where i.id = p_interview_id and i.open_interview_id is not null and i.candidate_id = authz.current_candidate_id()
$$;
revoke execute on function authz.is_recruiter(), authz.sees_talent(uuid), authz.sees_talent_of(uuid), authz.own_open_interview(uuid) from public;
grant execute on function authz.is_recruiter(), authz.sees_talent(uuid), authz.sees_talent_of(uuid), authz.own_open_interview(uuid) to authenticated;

create policy open_interviews_select on public.open_interviews for select to authenticated
  using (candidate_id = (select authz.current_candidate_id()) or authz.sees_talent(id));
create policy interview_payments_select on public.interview_payments for select to authenticated
  using (exists (select 1 from public.open_interviews o where o.id = interview_id and o.candidate_id = (select authz.current_candidate_id())));
create policy open_interview_statuses_select on public.open_interview_statuses for select to authenticated
  using (authz.is_org_member(organization_id) and authz.sees_talent(interview_id));

-- These come on top of the rules for job interviews.
create policy interviews_select_talent on public.interviews for select to authenticated using (authz.sees_talent(id));
create policy interview_results_select_talent on public.interview_results for select to authenticated using (authz.sees_talent(interview_id));
create policy interview_recordings_select_talent on public.interview_recordings for select to authenticated using (authz.sees_talent(interview_id));
create policy candidates_select_talent on public.candidates for select to authenticated using (authz.sees_talent_of(id));
create policy users_select_talent on public.users for select to authenticated
  using (exists (select 1 from public.candidates c where c.user_id = users.id and authz.sees_talent_of(c.id)));
create policy status_emails_select_talent on public.status_emails for select to authenticated
  using (exists (select 1 from public.open_interview_statuses s where s.interview_id = status_emails.interview_id and s.organization_id = status_emails.organization_id));

-- Starting -------------------------------------------------------------------

-- Returns the unfinished open interview if there is one, and else the new one.
create function app_private.start_open_interview(p_user_id uuid, p_id uuid, p_resume_id uuid, p_resume_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_candidate_id uuid; v_unfinished uuid;
begin
  -- One at a time for each candidate.
  select c.id into strict v_candidate_id from public.candidates c where c.user_id = p_user_id for update;
  select i.id into v_unfinished from public.interviews i
  where i.candidate_id = v_candidate_id and i.open_interview_id is not null and i.status in ('PENDING', 'IN_PROGRESS');
  if found then return v_unfinished; end if;
  insert into public.open_interviews (id, candidate_id, resume_id, resume_name) values (p_id, v_candidate_id, p_resume_id, p_resume_name);
  insert into public.interviews (id, open_interview_id, candidate_id) values (p_id, p_id, v_candidate_id);
  return p_id;
end $$;

-- Locks the open interview if it belongs to this candidate and is not over.
create function app_private.lock_unfinished_open_interview(p_user_id uuid, p_interview_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.open_interview_id is null then raise exception 'INTERVIEW_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_interview.status not in ('PENDING', 'IN_PROGRESS') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
end $$;

-- Only until there are questions. Returns the id of the old resume.
create function app_private.replace_open_resume(p_user_id uuid, p_interview_id uuid, p_resume_id uuid, p_resume_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_old uuid;
begin
  perform app_private.lock_unfinished_open_interview(p_user_id, p_interview_id);
  delete from engine.sessions s where s.id = p_interview_id and s.context is null and s.status in ('rejected', 'error');
  if exists (select 1 from engine.sessions s where s.id = p_interview_id) then raise exception 'RESUME_IN_USE' using errcode = 'P0001'; end if;
  select o.resume_id into v_old from public.open_interviews o where o.id = p_interview_id;
  update public.open_interviews set resume_id = p_resume_id, resume_name = p_resume_name where id = p_interview_id;
  return v_old;
end $$;

-- Payment --------------------------------------------------------------------

-- A job interview costs nothing.
create function app_private.is_paid(p_interview_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.interviews i left join public.interview_payments p on p.interview_id = i.id
    where i.id = p_interview_id and (i.open_interview_id is null or p.paid_at is not null))
$$;

-- What is needed to pay. Only after consent.
create function app_private.get_open_payment(p_user_id uuid, p_interview_id uuid)
returns table (order_id text, amount integer, currency text, paid boolean, full_name text, email text, phone text)
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.lock_unfinished_open_interview(p_user_id, p_interview_id);
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  return query
    select p.order_id, p.amount, p.currency, p.paid_at is not null, u.full_name, u.email::text, c.phone
    from public.users u join public.candidates c on c.user_id = u.id
    left join public.interview_payments p on p.interview_id = p_interview_id
    where u.id = p_user_id;
end $$;

-- The first order stays, so two tabs use the same one. Returns the order that counts.
create function app_private.save_payment_order(p_interview_id uuid, p_order_id text, p_amount integer, p_currency text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  insert into public.interview_payments (order_id, interview_id, amount, currency)
  values (p_order_id, p_interview_id, p_amount, p_currency)
  on conflict on constraint interview_payments_interview_key do nothing;
  return (select p.order_id from public.interview_payments p where p.interview_id = p_interview_id);
end $$;

-- The only way to a paid interview. Safe to repeat. CLOSED: paid, but the interview is over
-- or was withdrawn meanwhile, so the owner has to look at it.
create function app_private.mark_order_paid(p_order_id text, p_payment_id text, p_amount integer, p_currency text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_payment public.interview_payments;
begin
  select p.* into v_payment from public.interview_payments p where p.order_id = p_order_id for update;
  if not found then return 'UNKNOWN_ORDER'; end if;
  if (v_payment.amount, v_payment.currency) is distinct from (p_amount, p_currency) then return 'WRONG_AMOUNT'; end if;
  if v_payment.paid_at is not null then return 'PAID'; end if;
  update public.interview_payments set paid_at = now(), payment_id = p_payment_id where order_id = p_order_id;
  if v_payment.refunded_at is null and not exists (
    select 1 from public.interviews i where i.id = v_payment.interview_id and i.status = 'PENDING') then
    return 'CLOSED';
  end if;
  return 'PAID';
end $$;

-- A full refund closes an interview that has not started, and is only noted otherwise.
create function app_private.mark_order_refunded(p_order_id text, p_payment_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_payment public.interview_payments;
begin
  select p.* into v_payment from public.interview_payments p where p.order_id = p_order_id for update;
  if not found then return 'UNKNOWN_ORDER'; end if;
  update public.interview_payments set refunded_at = coalesce(refunded_at, now()), payment_id = coalesce(payment_id, p_payment_id) where order_id = p_order_id;
  update public.interviews set status = 'WITHDRAWN', withdrawn_at = now() where id = v_payment.interview_id and status = 'PENDING';
  return 'REFUNDED';
end $$;

-- An event and its effect are stored together, so a failed one can be repeated.
-- Names the interview when it is closed, so that its files can be deleted.
create function app_private.take_payment_event(p_event_id text, p_kind text, p_order_id text, p_payment_id text, p_amount integer, p_currency text)
returns table (outcome text, closed_interview_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_outcome text;
begin
  delete from app_private.payment_events where received_at < now() - interval '30 days';
  insert into app_private.payment_events (id) values (p_event_id) on conflict do nothing;
  if not found then v_outcome := 'REPEATED';
  elsif p_kind = 'PAID' then v_outcome := app_private.mark_order_paid(p_order_id, p_payment_id, p_amount, p_currency);
  elsif p_kind = 'REFUNDED' then v_outcome := app_private.mark_order_refunded(p_order_id, p_payment_id);
  else raise exception 'unknown kind of payment event';
  end if;
  return query select v_outcome, (
    select i.id from public.interview_payments p join public.interviews i on i.id = p.interview_id
    where p.order_id = p_order_id and i.status = 'WITHDRAWN');
end $$;

-- The interview ----------------------------------------------------------------

-- As before, and each kind of interview has consent texts of its own.
create or replace function app_private.give_interview_consent(p_user_id uuid, p_interview_id uuid, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.status not in ('PENDING', 'IN_PROGRESS') then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  if (p_version like 'open-%') <> (v_interview.open_interview_id is not null) then
    raise exception 'CONSENT_OUTDATED' using errcode = 'P0001';
  end if;
  -- The first consent stays as it was given.
  insert into public.interview_consents (interview_id, user_id, text_version)
  values (p_interview_id, p_user_id, p_version) on conflict do nothing;
end $$;

-- As before, and an open interview can be deleted before consent, because its resume is already here.
create or replace function app_private.withdraw_interview_consent(p_user_id uuid, p_interview_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.open_interview_id is null and not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  update public.interviews set status = 'WITHDRAWN', withdrawn_at = now()
  where id = p_interview_id and status <> 'WITHDRAWN';
end $$;

-- As before, and the decisions of recruiters go too.
create or replace function app_private.delete_withdrawn_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from engine.sessions where id = new.id;
  delete from public.interview_results where interview_id = new.id;
  delete from public.open_interview_statuses where interview_id = new.id;
  return null;
end $$;

-- As before, and only when it is paid.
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
  if v_segment > 5 then raise exception 'SEGMENT_LIMIT' using errcode = 'P0001'; end if;
  insert into public.interview_recordings (interview_id, segment, content_type)
  values (p_interview_id, v_segment, p_content_type);
  update public.interviews set status = 'IN_PROGRESS', started_at = coalesce(started_at, now()) where id = p_interview_id;
  return v_segment;
end $$;

-- As before, and only when it is paid.
create or replace function app_private.check_new_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.interviews i join public.interview_consents c on c.interview_id = i.id
  where i.id = new.id and i.status in ('PENDING', 'IN_PROGRESS') and authz.job_exists_for(i.application_id) and app_private.is_paid(i.id)
  for share of i;
  if not found then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  return new;
end $$;

-- As before, only when it is paid, and without a job the resume decides about the skills.
drop function app_private.get_interview_order(uuid, uuid);
create function app_private.get_interview_order(p_user_id uuid, p_interview_id uuid)
returns table (
  candidate_name text, application_id uuid, job_id uuid, organization_name text, title text, description text, skills text[], questions_per_skill integer,
  resume_id uuid, resume_refused boolean)
language plpgsql security definer set search_path = '' as $$
declare v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
begin
  if v_interview.status not in ('PENDING', 'IN_PROGRESS') then raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  if not app_private.is_paid(p_interview_id) then raise exception 'PAYMENT_REQUIRED' using errcode = 'P0001'; end if;
  return query
    select u.full_name, a.id, j.id, o.name, j.title, j.description, j.skills, j.questions_per_skill::integer,
      w.resume_id, w.id is not null and exists (select 1 from engine.sessions s where s.id = p_interview_id and s.status = 'rejected')
    from public.users u
    left join public.applications a on a.id = v_interview.application_id
    left join public.jobs j on j.id = a.job_id
    left join public.organizations o on o.id = a.organization_id
    left join public.open_interviews w on w.id = v_interview.open_interview_id
    where u.id = p_user_id;
end $$;

-- Recruiters see an open interview only with a score, so its candidate repeats a failed scoring.
create function app_private.check_open_scoring(p_user_id uuid, p_interview_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (app_private.lock_own_interview(p_user_id, p_interview_id)).open_interview_id is null or not app_private.can_score(p_interview_id) then
    raise exception 'CANNOT_SCORE' using errcode = 'P0001';
  end if;
end $$;

-- Recruiters -------------------------------------------------------------------

-- Keeps the entry visible while a recruiter changes something. Returns the user of the candidate.
create function app_private.lock_talent(p_user_id uuid, p_interview_id uuid, p_organization_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_candidate_user uuid;
begin
  select c.user_id into v_candidate_user from public.interviews i join public.candidates c on c.id = i.candidate_id
  where i.id = p_interview_id for share of i;
  if v_candidate_user is null or not app_private.is_talent(p_interview_id) or not app_private.is_recruiter_of(p_user_id, p_organization_id) then
    raise exception 'TALENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  return v_candidate_user;
end $$;

create function app_private.set_open_interview_status(p_user_id uuid, p_interview_id uuid, p_organization_id uuid, p_status text, p_ip inet)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_candidate_user uuid := app_private.lock_talent(p_user_id, p_interview_id, p_organization_id);
  v_from text;
begin
  -- Two first decisions at the same time must not both start from New.
  perform pg_advisory_xact_lock(hashtextextended('open_status:' || p_interview_id::text || p_organization_id::text, 0));
  v_from := coalesce((select s.status from public.open_interview_statuses s where s.interview_id = p_interview_id and s.organization_id = p_organization_id), 'NEW');
  if v_from = p_status then return; end if;
  insert into public.open_interview_statuses as s (interview_id, organization_id, status, changed_by)
  values (p_interview_id, p_organization_id, p_status, p_user_id)
  on conflict (interview_id, organization_id) do update set status = excluded.status, changed_by = excluded.changed_by, changed_at = now();
  perform app_private.write_audit('open_interview.status_changed', p_user_id, v_candidate_user, p_ip,
    jsonb_build_object('interviewId', p_interview_id, 'organizationId', p_organization_id, 'from', v_from, 'to', p_status));
end $$;

-- What both kinds of status emails share. Null when it was sent or is being sent.
create function app_private.reserve_status_email(p_user_id uuid, p_application_id uuid, p_interview_id uuid, p_organization_id uuid, p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select e.id into v_id from public.status_emails e
  where (e.application_id, e.interview_id, e.organization_id, e.status) is not distinct from (p_application_id, p_interview_id, p_organization_id, p_status);
  if not found then
    -- One at a time for each recruiter, so that the count is right.
    perform pg_advisory_xact_lock(hashtextextended('status_emails:' || p_user_id::text, 0));
    if (select count(*) from public.status_emails e where e.requested_by = p_user_id and e.requested_at > now() - interval '1 hour') >= 60 then
      raise exception 'EMAIL_LIMIT' using errcode = 'P0001';
    end if;
    insert into public.status_emails (application_id, interview_id, organization_id, status, requested_by)
    values (p_application_id, p_interview_id, p_organization_id, p_status, p_user_id) returning id into v_id;
  end if;
  update public.status_emails e set taken_at = now(), requested_by = p_user_id
  where e.id = v_id and e.sent_at is null and (e.taken_at is null or e.taken_at < now() - interval '1 minute');
  return case when found then v_id end;
end $$;

-- As before.
create or replace function app_private.take_status_email(p_user_id uuid, p_application_id uuid, p_status text)
returns table (id uuid, recipient text, reply_to text, candidate_name text, job_title text, organization_name text)
language plpgsql security definer set search_path = '' as $$
declare v_application public.applications := app_private.lock_applicant(p_user_id, p_application_id); v_id uuid;
begin
  if v_application.status <> p_status or p_status = 'NEW' then raise exception 'STATUS_CHANGED' using errcode = 'P0001'; end if;
  v_id := app_private.reserve_status_email(p_user_id, p_application_id, null, null, p_status);
  return query
    select v_id, u.email::text, r.email::text, u.full_name, j.title, o.name
    from public.candidates c
    join public.users u on u.id = c.user_id
    join public.jobs j on j.id = v_application.job_id
    join public.organizations o on o.id = v_application.organization_id
    join public.users r on r.id = p_user_id
    where c.id = v_application.candidate_id and v_id is not null;
end $$;

create function app_private.take_open_status_email(p_user_id uuid, p_interview_id uuid, p_organization_id uuid, p_status text)
returns table (id uuid, recipient text, reply_to text, candidate_name text, organization_name text)
language plpgsql security definer set search_path = '' as $$
declare v_candidate_user uuid := app_private.lock_talent(p_user_id, p_interview_id, p_organization_id); v_id uuid;
begin
  perform 1 from public.open_interview_statuses s
  where s.interview_id = p_interview_id and s.organization_id = p_organization_id and s.status = p_status and p_status in ('SHORTLISTED', 'HIRED')
  for update;
  if not found then raise exception 'STATUS_CHANGED' using errcode = 'P0001'; end if;
  v_id := app_private.reserve_status_email(p_user_id, null, p_interview_id, p_organization_id, p_status);
  return query
    select v_id, u.email::text, r.email::text, u.full_name, o.name
    from public.users u, public.users r, public.organizations o
    where u.id = v_candidate_user and r.id = p_user_id and o.id = p_organization_id and v_id is not null;
end $$;

revoke execute on all functions in schema app_private from public;
grant execute on function app_private.start_open_interview(uuid, uuid, uuid, text), app_private.replace_open_resume(uuid, uuid, uuid, text),
  app_private.get_open_payment(uuid, uuid), app_private.save_payment_order(uuid, text, integer, text),
  app_private.mark_order_paid(text, text, integer, text), app_private.take_payment_event(text, text, text, text, integer, text),
  app_private.get_interview_order(uuid, uuid), app_private.check_open_scoring(uuid, uuid),
  app_private.set_open_interview_status(uuid, uuid, uuid, text, inet), app_private.take_open_status_email(uuid, uuid, uuid, text) to app_api;
