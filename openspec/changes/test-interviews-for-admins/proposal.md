# Proposal

## Why

Recruiters of all organizations saw every scored interview without a job in "Talent". The owner decided on 2026-12-28 that only platform admins see these interviews, and that recruiters see only candidates who applied to their organization.

## What Changes

- "Talent" is removed: its pages, its addresses in the API, and the access rules and functions in the database.
- Platform admins see these interviews as before, under "AI interviews" with the type "Paid, without a job": name, email, status, score, points and recording.
- The candidate reads a new consent text and new sentences before the payment: administrators see the interview, recruiters do not.
- This replaces the capability `talent-pool` of `paid-open-interviews`.

Not changed: no stored interview, result, decision or email is deleted. Decisions that organizations made in "Talent" stay in `open_interview_statuses`, where nobody can read them through the app.

## Impact

- `supabase/migrations`: policies and functions for recruiters go. No table and no row changes.
- `apps/api/src/open-interviews`, `apps/web`, `packages/contracts`.
- Candidates who agreed to an earlier text agreed to more access than there is now, so nothing has to be asked again.
- The candidate still does not see a score, and nobody of the platform promises a contact. What a candidate gets for the payment is a question for the owner before live keys.
