# Tasks

## 1. Database and texts

- [x] 1.1 Table `status_emails` with rights and functions. Verify: tests that other organizations and candidates cannot read or cause one
- [x] 1.2 Texts for the three statuses in `packages/contracts`. Verify: unit test that they hold no score and escape names

## 2. Sending

- [x] 2.1 Resend sender in the API and a stand-in in the test stack that passes emails to the local mailbox. Verify: the email arrives there with the right reply address
- [x] 2.2 Status change with email, and sending again. Verify: tests for refusal by the mail service, a double request and the hourly limit

## 3. Web

- [x] 3.1 Dialog with the text, and the state of the email. Verify: browser test of confirm, without email, closing, and send again
- [x] 3.2 Update README and CLAUDE.md, run all checks. Verify: all pass

## 4. All statuses and assigned interviews

- [x] 4.1 Email for every status and each change. Verify: API tests for both kinds of interviews
- [x] 4.2 Email with a link when an interview is approved, and sending it again. Verify: API and browser tests

## 5. Status on the dashboard

- [x] 5.1 The candidate sees the status as soon as it is set. Verify: API test, and browser test of all four statuses

## 6. Live

- [ ] 6.1 The owner creates the second Resend key, then deploy. Verify: a shortlisting email reaches a real mailbox
