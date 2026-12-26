# Proposal

## Why

Candidates apply and then wait until a recruiter approves the interview. This costs days and candidates. The owner decided on 2026-12-27 that candidates take the interview directly after applying.

## What Changes

- A successful application creates the interview at once, and the candidate is taken to it.
- The approval is gone: the button, the address `POST /applications/:id/approval`, the state "Not approved", and the email that the approval sent.
- Applicants who still wait for an approval get their interview when this goes live.
- Recruiters see the state of the interview and of the evaluation in columns of their own, next to the application status that they set.
- "To read" in the job list becomes "to review": new applicants whose interview is finished.
- Recruiters still decide alone about Shortlisted, Rejected and Hired.

Out of scope:

- A limit on interviews for each job or month. Each application can now cost one interview, see the design.
- An email with a link to the interview after applying. The candidate finds it on the dashboard.
- Interviews without a job.

## Capabilities

### Modified Capabilities

`openspec/specs` is still empty, so the changes below refer to the changes that introduced them:

- `job-application` and `candidate-ranking` from `jobs-applications-ranking`, `status-emails` from `status-emails`.

## Impact

- One migration: it replaces a function and adds interviews. It deletes no row.
- `apps/api/src/applications`, `apps/api/src/jobs`, `packages/contracts`, `apps/web`, text of `apps/landing`.
- Cost: every applicant can take an interview, not only the approved ones.
