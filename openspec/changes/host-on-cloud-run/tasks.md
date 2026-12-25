# Tasks

## 1. Access and accounts

- [x] 1.1 The owner gives the login access to the Google Cloud project and links billing. Verify: `gcloud projects describe` and the billing check both succeed
- [ ] 1.2 The owner creates a Supabase project in Mumbai and connects a mail sender. Verify: a registration email reaches an address outside the Supabase team
- [x] 1.3 Apply the migrations and create the two database logins. Verify: both logins connect through the session pooler with a checked certificate, and the engine's login cannot read `public`

## 2. Images

- [x] 2.1 Images for the web app and the API, without development packages and not as root. Verify: both start locally, and a search of files, settings and history finds no key
- [x] 2.2 Move the engine's Dockerfile to `engine/`, for the engine's API and the interviewer. Verify: both images build, start, and the engine's tests pass
- [x] 2.3 Make the number of database connections of the API a setting. Verify: unit test for the setting, and the integration tests pass

## 3. Google Cloud

- [ ] 3.1 Service accounts, secrets, image store and a budget email. Verify: each account can read its own secrets and is refused the others
- [ ] 3.2 Create the bucket with the rules in README. Verify: an altered link, a link older than 5 minutes and a resume over 5 MB are refused, and all three deletion rules are active
- [x] 3.3 Settings and first deployment of the engine. Verify: every address that returns data refuses requests without the secret

## 4. Interviewer on LiveKit Cloud

- [ ] 4.1 Deploy the interviewer to ap-south with its secrets. Verify: LiveKit lists it as running, and it stops when idle
- [ ] 4.2 Measure one call: time until the interviewer speaks after a pause, and memory. Verify: below 60 seconds and no restart. If not, stop and ask the owner

## 5. Web app and API

- [ ] 5.1 Settings and first deployment of the service with both containers. Verify: the address loads, and login, application and approval work
- [x] 5.2 Check the count per visitor address. Verify: invented X-Forwarded-For values do not avoid the limit
- [ ] 5.3 `tools/deploy` with deploying, checking and going back. Verify: a version that stops while starting gets no visitors, and going back works
- [ ] 5.4 Describe setup, deploying, going back and cost in README, and update CLAUDE.md. Verify: the commands in README are the ones that were run

- [ ] 5.5 Own address through Cloudflare. Verify: login, email links and an upload work on it, and invented visitor addresses do not avoid the limit on either address

## 6. Whole system

- [ ] 6.1 One interview by hand on the hosted system. Verify: recording plays, score reaches the ranking, withdrawal deletes everything
- [ ] 6.2 Leave it alone for an hour. Verify: no container of ours is running
- [ ] 6.3 Read the usage of 6.1 from Google Cloud and LiveKit. Verify: the cost table in design.md has measured figures
- [ ] 6.4 Run typecheck, lint, unit, engine, integration, browser tests and `npm run spec`. Verify: all pass
