-- Emails that tell a candidate about a decision. Rules: openspec/changes/status-emails.

create table public.status_emails (
  -- Also the key by which the mail service recognizes a repeated request.
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications (id) on delete cascade,
  status          text not null check (status in ('SHORTLISTED', 'REJECTED', 'HIRED')),
  -- The recruiter who confirmed it last. Answers of the candidate go there.
  requested_by    uuid references public.users (id) on delete set null,
  requested_at    timestamptz not null default now(),
  -- Set while a request is sending it.
  taken_at        timestamptz,
  sent_at         timestamptz,
  constraint status_emails_once unique (application_id, status)
);
create index status_emails_requested_by_idx on public.status_emails (requested_by, requested_at);

revoke all on public.status_emails from anon, authenticated;
alter table public.status_emails enable row level security;
grant select on public.status_emails to authenticated;
-- Only recruiters of the organization see applications, so the same holds here.
create policy status_emails_select on public.status_emails for select to authenticated
  using (exists (select 1 from public.applications a where a.id = application_id));

-- Returns the email to send now, or nothing if it was sent or is being sent. The status is
-- the one that the recruiter saw, because a colleague may have changed it since.
create function app_private.take_status_email(p_user_id uuid, p_application_id uuid, p_status text)
returns table (id uuid, recipient text, reply_to text, candidate_name text, job_title text, organization_name text)
language plpgsql security definer set search_path = '' as $$
declare v_application public.applications := app_private.lock_applicant(p_user_id, p_application_id);
begin
  if v_application.status <> p_status or p_status = 'NEW' then raise exception 'STATUS_CHANGED' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.status_emails e where e.application_id = p_application_id and e.status = p_status) then
    -- One at a time for each recruiter, so that the count is right.
    perform pg_advisory_xact_lock(hashtextextended('status_emails:' || p_user_id::text, 0));
    if (select count(*) from public.status_emails e where e.requested_by = p_user_id and e.requested_at > now() - interval '1 hour') >= 60 then
      raise exception 'EMAIL_LIMIT' using errcode = 'P0001';
    end if;
    insert into public.status_emails (application_id, status, requested_by) values (p_application_id, p_status, p_user_id);
  end if;
  return query
    with taken as (
      update public.status_emails e set taken_at = now(), requested_by = p_user_id
      where e.application_id = p_application_id and e.status = p_status and e.sent_at is null
        and (e.taken_at is null or e.taken_at < now() - interval '1 minute')
      returning e.id, e.requested_by)
    select t.id, u.email::text, r.email::text, u.full_name, j.title, o.name
    from taken t
    join public.candidates c on c.id = v_application.candidate_id
    join public.users u on u.id = c.user_id
    join public.jobs j on j.id = v_application.job_id
    join public.organizations o on o.id = v_application.organization_id
    left join public.users r on r.id = t.requested_by;
end $$;

-- A failed email can be taken again at once.
create function app_private.finish_status_email(p_id uuid, p_sent boolean)
returns void language sql security definer set search_path = '' as $$
  update public.status_emails set taken_at = null, sent_at = case when p_sent then now() end where id = p_id and sent_at is null
$$;

revoke execute on all functions in schema app_private from public;
grant execute on function app_private.take_status_email(uuid, uuid, text), app_private.finish_status_email(uuid, boolean) to app_api;
