# Proposal

Since 2026-12-28 recruiters do not see these interviews any more. `test-interviews-for-admins` replaces everything below about "Talent".

## Why

A person can only take the interview when a recruiter has a matching job. People without a job link should be able to show what they can do, and recruiters should be able to find them.

## What Changes

- A signed-in candidate can upload a resume without a job, agree to the interview, pay 299 rupees and take one interview.
- The questions come from the resume: the engine picks 3 skills from it and asks 2 questions for each, with the same levels and points as in job interviews.
- Payment runs through Razorpay. Our API creates the order, and the interview opens only after our API has checked Razorpay's signature or received Razorpay's webhook.
- Recruiters of all organizations see finished open interviews in a new list "Talent": name, contact details, resume, score with reasons, and recording.
- Each organization gives its own status to such a candidate. Shortlisted and Hired can send the email of the change `status-emails`. The recruiter also sees the email address and the phone number.
- The candidate can withdraw at any time. Then the entry disappears for all recruiters and the files, answers and scores are deleted.
- **BREAKING** for the project rule "Recruiters may only see candidates who applied to their organization": open interviews are the exception, and the candidate agrees to it in a consent text of their own.

Out of scope:

- Automatic refunds, discount codes, subscriptions, and invoices with GST.
- Messages inside the app. Contact is by email and phone.
- A ranking of open interviews. Their skills differ, so the scores cannot be compared.

## Capabilities

### New Capabilities

- `open-interview`: how a candidate gets an interview without a job, and what is tested.
- `interview-payment`: when an interview counts as paid, and what happens with late, repeated or refunded payments.
- `talent-pool`: who sees open interviews, the status of each organization, and withdrawal.

### Modified Capabilities

None in `openspec/specs`, which is still empty. The rules for jobs, applications and their ranking stay the same.

## Impact

- `supabase/migrations`: tables for open interviews, payments, webhook events and statuses. An interview belongs either to an application or to an open interview.
- `apps/api`: new modules `open-interviews` and `payments`. The webhook address is the only one that accepts writes without our web origin.
- `apps/web`: pages for start and payment, the list "Talent" and its detail page. The payment page alone may load Razorpay's script.
- `engine`: `PrepRequest` can ask for skills from the resume. `packages/shared` and `shared_models.py` change together.
- Keys: Razorpay key id, key secret and webhook secret in Google Secret Manager.
- Depends on `status-emails`.
- Cost: no fixed cost. Razorpay's page names 2 percent plus 18 percent GST on that fee, about 7 rupees of each 299.
- Needs from the owner: a Razorpay account with finished identity check, and a lawyer's review of the texts, the refund rule and charging candidates.
