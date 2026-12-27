# Proposal

## Why

Every applicant can take the AI interview at once and for free, and each one costs money. The owner decided on 2026-12-27 that applicants choose: pay for the AI interview and be judged sooner, or wait for free until the hiring team interviews them.

## What Changes

- After applying, the candidate chooses: the AI interview now for 299 rupees, or no payment and a manual interview by the hiring team.
- Nothing has to be chosen for the manual interview. Who does not pay waits for it, and can still pay later.
- The payment uses what exists for interviews without a job: the same price, page, order, signature check, webhook and refund rule.
- Recruiters see who waits for a manual interview.
- Applicants from before this change keep their free AI interview.

Out of scope:

- Appointments, calls or notes for manual interviews. The hiring team arranges them with the email address and phone number of the applicant.
- A price for each job or organization, and organizations that pay for their applicants.
- Automatic refunds.

## Capabilities

### New Capabilities

- `job-interview-payment`: what an applicant can choose, when the AI interview opens, and what recruiters see.

### Modified Capabilities

`openspec/specs` is still empty. This changes "An application opens the interview" from `interview-without-approval`: the interview still exists from the application on, but it starts only when it is paid.

## Impact

- One migration: a column on interviews, and payments can belong to any interview. It deletes no row.
- `apps/api`, `packages/contracts`, `apps/web`.
- `OPEN_INTERVIEWS=off` also stops new payments of applicants. They can then only wait.
- Needs from the owner before live keys: a lawyer's review. Asking applicants for money can be forbidden or need a license, and a paid faster way can be unfair to those who cannot pay.
