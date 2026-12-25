# Tasks

## 1. Database and texts

- [ ] 1.1 Table `status_emails` with rights and functions. Verify: tests that other organizations and candidates cannot read or cause one
- [ ] 1.2 Texts for the three statuses in `packages/contracts`. Verify: unit test that they hold no score and escape names

## 2. Sending

- [ ] 2.1 Resend sender in the API and a stand-in in the test stack that passes emails to the local mailbox. Verify: the email arrives there with the right reply address
- [ ] 2.2 Status change with email, and sending again. Verify: tests for refusal by the mail service, a double request and the hourly limit

## 3. Web

- [ ] 3.1 Dialog with the text, and the state of the email. Verify: browser test of confirm, without email, closing, and send again
- [ ] 3.2 Update README and CLAUDE.md, run all checks. Verify: all pass

## 4. Live

- [ ] 4.1 The owner creates the second Resend key, then deploy. Verify: a shortlisting email reaches a real mailbox
