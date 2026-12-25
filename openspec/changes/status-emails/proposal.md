# Proposal

## Why

A recruiter can set the status of an application, but the candidate never hears about it. Recruiters must write every email by hand.

## What Changes

- When a recruiter sets a status, the candidate gets an email with a fixed text for that status. This holds for all four, also for interviews without a job.
- When a recruiter approves an interview, the candidate gets an email with a link to it.
- A short dialog shows the text before it goes out, because an email cannot be taken back. The recruiter can also change the status without an email.
- The application page shows when the email was sent, or that it failed, with a button to send it again.
- The candidate also sees the status of an application on the dashboard as soon as it is set, with or without an email.
- Answers of the candidate go to the recruiter who set the status.

Out of scope:

- Editing the texts, other languages, and emails in bulk.

## Capabilities

### New Capabilities

- `status-emails`: which status change sends which email, who confirms it, and what happens when sending fails.

### Modified Capabilities

None in `openspec/specs`, which is still empty. The old rule that a candidate never sees the status in the app ends for applications. The owner decided this on 2026-12-26. Interviews without a job stay as they are.

## Impact

- `supabase/migrations`: a table for sent emails.
- `apps/api`: a mail sender for Resend and one new address to send again. `apps/web`: the dialog and the state of the email.
- Keys: a second Resend key, only for sending, in Google Secret Manager. The key in Supabase stays for login emails.
- Cost: none on Resend's free plan, which allows 100 emails a day and 3,000 a month together with the login emails.
