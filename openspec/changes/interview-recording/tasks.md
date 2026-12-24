# Tasks

## 1. Database

- [x] 1.1 Add the migration with `interviews`, `interview_consents`, `interview_recordings`, policies and functions; verify with RLS tests for the owner, another candidate, both organizations, a platform admin and a disabled account
- [x] 1.2 Verify with tests that a consent cannot be changed or replaced and that withdrawal blocks new recordings

## 2. Storage

- [x] 2.1 Add `fake-gcs-server` to the test stack; verify that `npm run stack` starts and stops it
- [x] 2.2 Add the storage port and the Google Cloud adapter; verify with integration tests for upload, join of 1, 33 and 150 parts, a missing part, read and delete
- [ ] 2.3 Document the bucket setup in `README.md` (private access, CORS, 90 day rule, soft delete off, service account rights); verify that each command is accepted by the current `gcloud` reference

## 3. API

- [x] 3.1 Add the versioned consent text and shared types to `packages/contracts`; verify with a test that every required point and provider is named
- [x] 3.2 Add consent and withdrawal routes; verify with integration tests for each scenario in the consent spec, including a storage failure
- [x] 3.3 Add routes to start a segment, get upload links and finish; verify with integration tests for limits, closed interviews and 409 without consent
- [x] 3.4 Add the recruiter link route with late joining, expiry and the audit entry; verify with integration tests for every role and for day 91

## 4. Web

- [ ] 4.1 Add the consent page; verify with a browser test that nothing is captured before consent, plus an accessibility check
- [ ] 4.2 Add the recorder with mixed sound, retry and queue limit; verify in real Chrome with a test camera and a tone as the interviewer
- [ ] 4.3 Add the recruiter player with segments and the deleted and incomplete states; verify with a browser test
- [ ] 4.4 Verify in a browser test that closing the tab after 60 seconds leaves at least 45 playable seconds, and that a reload gives two segments

## 5. Final checks

- [ ] 5.1 Update `CLAUDE.md` and `README.md`, then pass all checks listed in `README.md`

## Workflow follow-up

- On a real bucket: check that expired and altered links are refused and that the 90 day rule is active.
- Check recording by hand in Safari on a Mac and an iPhone.
