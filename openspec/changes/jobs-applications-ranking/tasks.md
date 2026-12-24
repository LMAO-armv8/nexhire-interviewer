# Tasks

## 1. Database

- [x] 1.1 Add the migration with `jobs`, `applications`, `interview_results`, `interviews.application_id`, policies and functions; verify with RLS tests for the owner, another candidate, both organizations, a platform admin, a disabled account and a suspended organization
- [x] 1.2 Add the policies that let recruiters read applicants' profiles; verify with tests that access starts with an application and ends with its withdrawal
- [x] 1.3 Verify with tests that parallel approvals give one interview, that skills lock on the first approval, and that a result is stored once and never after a withdrawal

## 2. Storage

- [x] 2.1 Move the shared storage code to `apps/api/src/storage`; verify that all existing recording tests pass unchanged
- [x] 2.2 Add resume upload, check, copy, download link and removal; verify with integration tests for PDF, DOCX, a renamed file, an empty file, a file over 5 MB and a reused upload link
- [x] 2.3 Limit the lifecycle rules to their folders and update the bucket steps in `README.md`; verify the file against the current Google Cloud reference

## 3. API

- [x] 3.1 Add shared types and the assessment schema to `packages/contracts`; verify with a real assessment produced by the engine's own scoring code
- [x] 3.2 Add the job routes and the public job route; verify with integration tests for each scenario in the job spec, including storage failure during deletion
- [x] 3.3 Add the application routes for applying, withdrawing, approving and opening a resume; verify with integration tests for each scenario in the application spec
- [x] 3.4 Add the ranking, the application details and the status route; verify with integration tests for each scenario in the ranking spec, and with 120 applicants over three pages

## 4. Web

- [x] 4.1 Add the public job page, the return after sign-in and the application form; verify in a browser test from the link to a submitted application, plus an accessibility check
- [x] 4.2 Add applications, interview links and withdrawal to the candidate dashboard; verify in a browser test that no score or status is shown
- [x] 4.3 Add the recruiter's job list, job form, closing and deleting; verify in a browser test
- [x] 4.4 Add the ranking and the application page, which replaces the recruiter interview page; verify in a browser test with ranked, unfinished and unscored applicants, and update the recording tests to the new page

## 5. Final checks

- [x] 5.1 Verify in one browser test the whole path: create a job, apply, approve, consent, record, store a result, see the ranking
- [x] 5.2 Update `CLAUDE.md` and `README.md`, then pass all checks listed in `README.md`

## Workflow follow-up

- On a real bucket: check that resumes stay after 90 days, and that unsubmitted uploads disappear.
- Ask the lawyer to review the resume notice together with the consent text.
