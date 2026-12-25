# Proposal

## Why

The product runs only on a developer's computer. Candidates and recruiters need an address on the internet, and it must cost close to nothing while nobody uses it.

## What Changes

- The web app and our API run on Google Cloud Run in Mumbai (asia-south1), under one HTTPS address. They stop when nobody uses them.
- The part of the engine that prepares questions and scores answers runs as a second Cloud Run service, which also stops when idle.
- The interviewer, the program that joins calls, runs on LiveKit Cloud in Mumbai (ap-south), not on Cloud Run. Its free plan starts it for a call and stops it afterwards.
- Supabase holds logins and data. Recordings and resumes go to a private Google Cloud Storage bucket.
- Keys are kept in Google Secret Manager and in LiveKit's secrets. No key is in an image, in git or in a log.
- One command builds and deploys a version. One command goes back to the version before.
- The README describes the first setup, deploying, going back, and what it costs.

Out of scope:

- An own domain name. The address is the one that Cloud Run gives.
- Automatic deployment from GitHub. The repository has no remote yet.
- A second environment for testing.
- The Groq limit per minute, and reconnecting within a minute after an interviewer failed. Both are bugs found in the first real call. They are separate changes and must be done before real candidates.
- Approval emails, a virus scan and the legal review, as before.

## Capabilities

### New Capabilities

- `hosting`: what is reachable from the internet, where secrets are, what runs while idle, and how a version is deployed or taken back.

### Modified Capabilities

None. The rules of the interview, recording and ranking stay the same.

## Impact

- New: images for the web app and the API, `infra/cloud-run` with the settings of both services, `tools/deploy`.
- `engine`: the Dockerfile moves to the folder that LiveKit builds from. No change to its code is planned.
- `apps/api`: the number of database connections becomes a setting, because the free Supabase connection pool is small.
- `apps/web`: a smaller build output for the image.
- Accounts: a Google Cloud project with billing, a Supabase project, LiveKit, Groq, Soniox and a mail sender.
- Cost: no fixed monthly cost on the free plans. See design.md for figures and limits.
