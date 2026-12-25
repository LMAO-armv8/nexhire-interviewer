# Tasks

## 1. Database

- [x] 1.1 Tables for open interviews, payments, events and statuses, with one owner for each interview. Verify: existing database tests pass unchanged, and a job interview without application is still refused
- [x] 1.2 Access rules for candidates and recruiters. Verify: tests with two organizations, a disabled recruiter, unpaid, unfinished and withdrawn entries

## 2. Engine

- [x] 2.1 `PrepRequest` can ask for skills from the resume, in both contract files. Verify: engine tests for many, few and no skills, and job interviews unchanged

## 3. Payment

- [ ] 3.1 The owner opens a Razorpay account in test mode. Try the checkout, list its domains and the names of the refund events. Verify: design.md has the confirmed facts
- [x] 3.2 Order, signature check, webhook and question to Razorpay. Verify: tests for forged, repeated, late, wrong amount and refund, with signatures made by the rule from Razorpay's page
- [x] 3.3 Webhook address without login and origin check, with its own limits. Verify: every other write still needs our origin

## 4. Candidate pages

- [x] 4.1 Start, resume, consent text for open interviews, and payment. Verify: browser test of the whole path with a stand-in for Razorpay
- [x] 4.2 Preparation, call, scoring and withdrawal for open interviews. Verify: one browser test with the real worker

## 5. Recruiter pages

- [x] 5.1 List "Talent" with search by skill, and the detail page with contact, resume, recording and score. Verify: browser test with two organizations
- [x] 5.2 Status for each organization with emails. Verify: test that the other organization sees nothing and Rejected sends nothing

## 6. Going live

- [ ] 6.1 Pages for price, refunds, terms and contact as Razorpay demands, reviewed by a lawyer. Verify: Razorpay activates the account
- [ ] 6.2 Deploy with test keys, switched on (the owner's choice on 2026-12-26). Verify: one test payment, webhook and interview on the live site
- [x] 6.3 Update README, CLAUDE.md with the new access rule, and run all checks. Verify: all pass
- [ ] 6.4 Live keys after the owner's yes. Verify: one real payment and its refund
