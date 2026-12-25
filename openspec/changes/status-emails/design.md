# Design

## Context

Login emails are sent by Supabase through Resend. Our API sends nothing itself. It runs on Cloud Run, which gives it CPU only while a request is open, so it has no background jobs. See proposal.md for the motivation.

Facts from Resend's pages, read on 2026-12-25: 10 requests a second for each team, 100 emails a day and 3,000 a month on the free plan. Above that a request fails with 429 and Resend does not send it later. An `Idempotency-Key` stops a repeated request from sending twice for 24 hours.

## Goals / Non-Goals

**Goals:** no email without a person's click, no silent failure, no second copy by accident.

**Non-Goals:** marketing emails, tracking of openings.

## Decisions

**1. The recruiter confirms in a dialog** that shows the exact text. A wrong click on Rejected would otherwise reach the candidate. "Change without email" is the second button. The page then says that no email was sent, and the email can still be sent later.

**2. The status is stored first, the email follows in the same request.** The row in `status_emails` is written together with the status. If Resend fails, the status stays, the page says that the email was not sent and offers "Send again".
Not chosen: a queue. It needs a program that runs all the time or a paid scheduler.

**3. Resend's web interface instead of SMTP.** It needs no new package and knows the idempotency key. The key is the id of the row.

**4. Fixed texts in `packages/contracts`,** so that the dialog and the email cannot differ. The rejection is polite and gives no score and no reason from the AI. Names are escaped.

**5. Sender `no-reply@nexhire.space`, reply address of the recruiter.** The dialog says that the candidate will see the recruiter's address.

**6. Limits.** One email for each change of a status and one for an interview. A candidate who was rejected by mistake must also hear of the change back. "Send again" is only there for an email that was not sent. 60 emails an hour for each recruiter.

**7. The email about an interview goes out with the approval,** without a dialog: it is good news and the click already says so. It links to the dashboard, because a candidate who has to sign in first gets there anyway.

**8. Every status has an email, decided by the owner on 2026-12-26.** Before, New sent none, and Rejected sent none after an interview without a job.

## Risks / Trade-offs

- [The free plan's 100 emails a day are shared with login emails] -> Many status changes on one day can stop registrations. The page shows the failure. Resend's paid plan solves it.
- [A candidate withdraws while the email is being sent] -> The status can only be set on an active application, as today. The email may still arrive.

## Migration Plan

Add the table, store the key, deploy. Applications that already have a status or an interview get no email by themselves. The recruiter can send it from their page.
