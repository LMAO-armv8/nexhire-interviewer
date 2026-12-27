-- Applicants pay for the AI interview, or wait for a manual one.
-- Rules: openspec/changes/paid-job-interviews.

-- Interviews with a job that exist stay free.
alter table public.interviews add column payment_required boolean not null default false;
update public.interviews set payment_required = true where open_interview_id is not null;
alter table public.interviews add constraint interviews_open_is_paid check (open_interview_id is null or payment_required);

alter table public.interview_payments
  drop constraint interview_payments_interview_id_fkey,
  add constraint interview_payments_interview_id_fkey foreign key (interview_id) references public.interviews (id) on delete set null;

create or replace function app_private.is_paid(p_interview_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.interviews i left join public.interview_payments p on p.interview_id = i.id
    where i.id = p_interview_id and (not i.payment_required or p.paid_at is not null))
$$;

-- As before, and recruiters see whether an applicant has paid.
drop policy interview_payments_select on public.interview_payments;
create policy interview_payments_select on public.interview_payments for select to authenticated
  using (exists (
    select 1 from public.interviews i where i.id = interview_id
      and (i.candidate_id = (select authz.current_candidate_id()) or authz.is_org_member(i.organization_id))));

-- As before, and the new interview has to be paid.
create or replace function app_private.start_open_interview(p_user_id uuid, p_id uuid, p_resume_id uuid, p_resume_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_candidate_id uuid; v_unfinished uuid;
begin
  -- One at a time for each candidate.
  select c.id into strict v_candidate_id from public.candidates c where c.user_id = p_user_id for update;
  select i.id into v_unfinished from public.interviews i
  where i.candidate_id = v_candidate_id and i.open_interview_id is not null and i.status in ('PENDING', 'IN_PROGRESS');
  if found then return v_unfinished; end if;
  insert into public.open_interviews (id, candidate_id, resume_id, resume_name) values (p_id, v_candidate_id, p_resume_id, p_resume_name);
  insert into public.interviews (id, open_interview_id, candidate_id, payment_required) values (p_id, p_id, v_candidate_id, true);
  return p_id;
end $$;

-- As before, and the new interview has to be paid.
create or replace function app_private.apply_to_job(p_user_id uuid, p_job_id uuid, p_application_id uuid, p_resume_name text)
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
  insert into public.interviews (application_id, candidate_id, organization_id, payment_required)
  select a.id, a.candidate_id, a.organization_id, true from public.applications a where a.id = p_application_id
  returning id into v_interview_id;
  return v_interview_id;
end $$;

-- What is needed to pay, for both kinds of interview. Only after consent, and not for a rejected applicant.
create or replace function app_private.get_open_payment(p_user_id uuid, p_interview_id uuid)
returns table (order_id text, amount integer, currency text, paid boolean, full_name text, email text, phone text)
language plpgsql security definer set search_path = '' as $$
declare
  v_interview public.interviews := app_private.lock_own_interview(p_user_id, p_interview_id);
  v_paid boolean := app_private.is_paid(p_interview_id);
begin
  if v_interview.status not in ('PENDING', 'IN_PROGRESS') or (not v_paid and exists (
    select 1 from public.applications a where a.id = v_interview.application_id and a.status = 'REJECTED')) then
    raise exception 'INTERVIEW_CLOSED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.interview_consents c where c.interview_id = p_interview_id) then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  return query
    select p.order_id, p.amount, p.currency, v_paid, u.full_name, u.email::text, c.phone
    from public.users u join public.candidates c on c.user_id = u.id
    left join public.interview_payments p on p.interview_id = p_interview_id
    where u.id = p_user_id;
end $$;

-- As before, with the payment.
drop function app_private.list_own_applications(uuid);
create function app_private.list_own_applications(p_user_id uuid)
returns table (
  id uuid, job_id uuid, job_title text, organization_name text, created_at timestamptz, status text,
  withdrawn_at timestamptz, files_deleted_at timestamptz, interview_id uuid, interview_status text,
  payment_required boolean, paid_at timestamptz, refunded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.job_id, j.title, o.name, a.created_at, a.status, a.withdrawn_at, a.files_deleted_at, i.id, i.status,
    i.payment_required, p.paid_at, p.refunded_at
  from public.applications a
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id and j.deleted_at is null
  join public.organizations o on o.id = a.organization_id
  left join public.interviews i on i.application_id = a.id
  left join public.interview_payments p on p.interview_id = i.id
  where c.user_id = p_user_id
  order by a.created_at desc, a.id
$$;
revoke execute on function app_private.list_own_applications(uuid) from public;
grant execute on function app_private.list_own_applications(uuid) to app_api;
