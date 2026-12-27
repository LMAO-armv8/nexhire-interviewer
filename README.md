# AI interview platform

One repository for the hiring app and the interview engine. Login, roles, jobs,
applications, ranking, consent, recording, the live interview and its scores are built, and paying for
interviews with and without a job, which is switched off until `OPEN_INTERVIEWS=on`.

    apps/api            NestJS API. The only part that holds Supabase keys.
    apps/web            Next.js, Tailwind and shadcn-style components.
    apps/landing        The public website. Stands alone; its README is the brief for whoever builds it.
    packages/contracts  Types shared by the API and the web app.
    packages/engine-client  Calls the engine from the API.
    packages/config     Shared TypeScript and lint rules.
    engine              DeepInterview (Apache 2.0): planning, live voice, scoring. Own tooling.
    supabase            Migrations, RLS policies, email templates, local config.
    tools/test-stack    Real Supabase Auth, PostgreSQL, LiveKit and a local storage server without Docker, and stand-ins for Resend and Razorpay.
    infra/storage       Settings for the Google Cloud bucket that holds recordings and resumes.
    openspec            Specs and planned changes.

## Run locally

Needs Node 22.20 or later, uv, and on Windows WSL. No Supabase project, Docker or API key is
needed. On Windows the first start of the stack installs Node and PostgreSQL inside WSL, in
`~/.cache/ai-interview`. Windows may ask whether `livekit-server.exe` may use the network: calls on
your own computer also work if you refuse.

    npm install
    npm run build
    npm run stack      # terminal 1: login server, database, mail inbox, storage, calls
    npm run dev:api    # terminal 2, after the stack says READY: http://localhost:4000
    npm run dev:web    # terminal 3: http://localhost:3000

Emails are not sent. Read them at `http://127.0.0.1:54324/api/v1/messages`. The database is empty
on every start. To create the first administrator:

    npm run bootstrap:local -w @app/api -- --email you@example.com --name "Your Name"

The engine:

    cd engine/apps/agent
    uv sync --frozen --extra livekit --extra gemini --extra openai --extra supabase --extra postgres --extra tavily
    uv run python -m deepinterview_agent.worker download-files    # once: the model that hears when an answer ends

On Windows, clone into a short path such as `C:\code\ai-interview`. Installing the engine fails when
file paths pass 260 characters. If you cannot move the folder, set `UV_PROJECT_ENVIRONMENT` to a
short path before `uv sync` and the tests.

The engine has two programs, both needed for an interview, and both with the settings of
`engine/groq.env.example`:

    uv run python -m deepinterview_agent.app             # prepares questions and scores answers
    uv run python -m deepinterview_agent.worker dev --no-reload    # joins the calls

The local stack writes its LiveKit settings to `.stack/env`. Its engine login is
`TEST_ENGINE_DATABASE_URL` there, for `ENGINE_DATABASE_URL`, and `CV_ORIGINS` is
`http://127.0.0.1:54326`. Start the API with `ENGINE_URL=http://127.0.0.1:8000` and the same
`INTERNAL_API_SECRET`. Without them the API runs, and the interview page says that it is not ready.

## Set up with a Supabase project

Needs Node 22 or later. Use a development project first.

1. Install packages: `npm install`
2. Apply the migrations: `npx supabase link --project-ref YOUR-REF`, then `npx supabase db push --remote`.
3. In the Supabase SQL editor, give the API its own database login with a long random password:

       alter role app_api login password 'LONG-RANDOM-PASSWORD';

4. In the Supabase dashboard, under Authentication:
   - Email provider: "Confirm email" ON, minimum password length 10. The API refuses
     registrations while confirmation is off.
   - URL configuration: site URL `http://localhost:3000`, and these redirect URLs:
     `/candidate/verify-email`, `/candidate/reset-password`, `/admin/reset-password`,
     `/admin/setup-password` (each with the site URL in front).
   - Email templates: paste the three files from `supabase/templates` into Confirm signup,
     Invite user and Reset password. The default templates do not work with this app.
   - SMTP: connect a mail provider. The built-in sender is limited to a few emails per hour.
5. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to
   `apps/web/.env.local`, and fill them in. If your network has no IPv6, use the session pooler
   connection string with the user `app_api.YOUR-REF`.
6. Start both: `npm run dev -w @app/api` and `npm run dev -w @app/web`
7. Create the first administrator (works once), then open the emailed link:

       npm run bootstrap:admin -w @app/api -- --email you@company.com --name "Your Name"

Candidates start at `/candidate/register`. Staff start at `/admin/login`.

## Set up storage for recordings and resumes

Recordings and resumes go from the candidate's browser straight to a private Google Cloud Storage bucket.
Without a bucket the API runs, but applying and recording fail with
"File storage is not set up on this server".
Replace the names in capitals, and put your web address into `infra/storage/cors.json` first.

1. Create the bucket. It is private, and deleted files are gone at once:

       gcloud storage buckets create gs://BUCKET --project=PROJECT --location=asia-south1 --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0 --lifecycle-file=infra/storage/lifecycle.json

2. Let browsers upload and play from your web address:

       gcloud storage buckets update gs://BUCKET --cors-file=infra/storage/cors.json

3. Give the API's service account access to this bucket, and let it sign links as itself. No key
   file is needed on Google Cloud:

       gcloud services enable iamcredentials.googleapis.com --project=PROJECT
       gcloud storage buckets add-iam-policy-binding gs://BUCKET --member=serviceAccount:API-ACCOUNT --role=roles/storage.objectUser
       gcloud iam service-accounts add-iam-policy-binding API-ACCOUNT --project=PROJECT --member=serviceAccount:API-ACCOUNT --role=roles/iam.serviceAccountTokenCreator

4. Set `STORAGE_BUCKET=BUCKET` for the API, and `STORAGE_ORIGIN=https://storage.googleapis.com` when
   you build the web app.

The bucket deletes `recordings/` after 90 days. Joined videos count from the time of the recording, not
from the time they were joined, which is why `lifecycle.json` has two rules for them. A third rule
deletes `resume-uploads/`, files that were never submitted, after a day. Submitted files in `resumes/`
stay until the job is deleted or the candidate withdraws. Never add a rule without a folder: it would
delete them.

Before launch, check on the real bucket that an altered link and a link older than 5 minutes are
refused, that a file over 5 MB is refused as a resume, and that all three rules are active. The local storage server does not check links.

## Set up the interview engine

1. Give the engine its own database login. It can reach its own table and nothing else:

       alter role app_engine login password 'ANOTHER-LONG-RANDOM-PASSWORD';

2. Create accounts at Groq, Soniox and LiveKit Cloud (project in Mumbai), and fill in
   `engine/groq.env.example` for both programs of the engine. Use the login above in
   `ENGINE_DATABASE_URL` and one long random `INTERNAL_API_SECRET`.
3. For the API, set `ENGINE_URL`, the same `INTERNAL_API_SECRET`, `LIVEKIT_URL`, `LIVEKIT_API_KEY` and
   `LIVEKIT_API_SECRET`. If you change `LIVEKIT_AGENT_NAME`, it must be the same on both sides.
4. For the web app, set `LIVEKIT_ORIGINS=wss://*.livekit.cloud https://*.livekit.cloud` when you build it.

What happens: the page has the questions prepared after consent. The call is on a page of its own,
`/candidate/interviews/:id/call`, which records, joins the call and shows the spoken words as text. Both sides
introduce themselves before the first question, and that part is not scored. A
candidate who leaves can come back within 5 minutes. When an interviewer leaves because of a fault, the page calls
another one by itself, up to 3 times in a row. When the call ends, the engine scores the answers
and stores them in `engine.sessions`. The database trigger `sessions_result` copies the score to the
ranking and completes the interview. If scoring fails, recruiters see "Score now".

The recording does not hold up the score. The browser sends parts of 5 seconds and keeps a copy of them until the
server has compared every part in storage, joined them and checked the file. If the page is closed before that, the
rest is sent when the candidate opens the dashboard in the same browser within 2 days. Recruiters see whether a
recording is available, still being sent, incomplete or failed. The API logs "is damaged or too short" when all
parts arrived but the file is not as long as the recording.

To try the real accounts on your own computer, without hosting anything, run `npm run interview:real`.
The first time it creates `.env.interview`, which git ignores, for your keys. It checks each account
with a small request, starts the local stack, the engine, the API and the web app, and writes their logs
to `.stack/logs`. If you moved the engine's packages, add `UV_PROJECT_ENVIRONMENT` to that file.

**Groq's free plan is not enough for real candidates.** On 2026-12-26 it allowed our account 100 requests a day for
the live model, 100 for the voice, and 8,000 tokens a minute. That is about 3 interviews a day, and a limit reached
in a call makes the candidate wait or stops the interviewer. The paid plan has no fixed cost.

Before the first real candidate, take one interview by hand with the real accounts, listen to the
recording and compare the scores with your own judgment. The tests replace Groq and Soniox.

## Set up paid interviews

For interviews without a job, and for applicants who want the AI interview at once instead of waiting for
a manual one. Rules and reasons: `openspec/changes/paid-open-interviews` and
`openspec/changes/paid-job-interviews`. Without these settings everything else runs, and applicants
can only wait.

1. Open a Razorpay account. Start in test mode, where no real money moves.
2. For the API, set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. In Razorpay's dashboard add a webhook with the address `https://YOUR-WEB-ADDRESS/api/v1/payments/webhook` and the
   events `order.paid` and `refund.processed`. Set its secret as `RAZORPAY_WEBHOOK_SECRET`.
4. Set `OPEN_INTERVIEWS=on` to let candidates start and pay. With `off`, interviews that are already paid still work.

Refunds are made by hand in Razorpay's dashboard. A full refund closes an interview that has not started. When a
payment does not fit its order, or its interview was closed meanwhile, the API logs "Check payment ... by hand".

## Checks

    npm run typecheck
    npm run lint                # our code only, not the engine
    npm run test:unit
    npm run test:engine
    npm run test:integration    # database policies, the running API and engine, real calls on LiveKit
    npm run test:e2e            # real browser and real calls, about 14 minutes, uses installed Chrome; run `npm run build` first
    npm run spec                # validates openspec/

The integration and browser tests start their own stack on the same ports, so stop `npm run stack`
first and do not run the two together. They never touch your Supabase project.

To find out why a test with a call failed, set `ENGINE_TEST_LOG` to an existing folder. It then keeps
the engine's log of every run.

## Layers in the API

New features go in `apps/api/src/<feature>/` with four folders. Lint enforces the first two rules.

- `domain`: business rules. No framework, no vendor SDK, no other layer.
- `application`: use cases and the ports they need. Imports only `domain`.
- `infrastructure`: implements the ports with PostgreSQL, the engine or a vendor.
- `http`: controllers and request schemas.

## How access is enforced

- **Every API route is closed by default.** A route needs `@Public()` or `@Roles(...)`; without either it denies everyone.
- **Role and status come from the database on every request**, not from the token. Disabling an
  account or signing out therefore takes effect on the next request.
- **The API cannot read tables directly.** It logs in as `app_api`, which can only switch to the
  signed-in user (RLS applies) or call the functions in the `app_private` schema.
- **Roles cannot be changed by users.** Column grants block it even if a policy is wrong.
- **Session tokens are httpOnly cookies.** The browser never receives a Supabase key.
- **CSRF:** state-changing requests must carry the `WEB_ORIGIN` origin.
- **Existing emails are not revealed** by registration, login or password reset.
- **Recordings:** recruiters of the interview's organization can open them. Platform admins can too, but only if the candidate
  agreed to a consent text that names them (version 2026-12-30 or later). The database checks the stored version.
  Links work for 5 minutes, and every opening is in the audit log.
- **Consent** is stored once per interview and cannot be changed. Without it nothing is recorded.
- **Applicants:** recruiters see a candidate's profile and resume only while that candidate has an
  application to their organization. Withdrawing ends it at once. Every opened resume is in the audit log.
- **Interviews without a job** are the exception: recruiters of all organizations see them once they are completed and
  scored, because the candidate agreed to a consent text that says so. Each organization sees only its own status.
- **Platform admins** see a read-only list of all interviews with name, email, status and score, but no phone, resume,
  answers or reasons. It comes from database functions that check the role again. The table rules give them nothing.
  Every look at the list and every opened result is in the audit log.
- **A payment counts** only after a check of Razorpay's signature or a question to Razorpay. The webhook is the only
  address that accepts writes without our origin. No card, bank or UPI details are stored or logged.
- **The engine** has its own database login, which reaches prepared questions, transcripts and
  scorecards only. Its addresses need the internal secret, and the browser never learns them.
- **Joining a call** needs a permission from the API: one interview, 10 minutes, microphone only.
- **Withdrawing** ends the call and deletes recording, transcript, questions and score.
- **Results** are written once, by the server only. Candidates never receive a score or rank.
- **Only a recruiter changes the status** of an applicant. No score or rank does.
- **The candidate sees the status of an application at once** on the dashboard, but never a score or rank. An email about it
  goes out only after a recruiter has read and confirmed it, once for each change. For an interview without a job there is only the email.
  The status is kept when Resend refuses the email. Settings: `RESEND_API_KEY` and `MAIL_FROM`.

## API

All paths start with `/api/v1`.

| Method and path | Who |
|---|---|
| POST /auth/candidate/register, verify-email, resend-verification, login, logout, forgot-password, reset-password | Public |
| POST /auth/admin/login, logout, forgot-password, reset-password, setup-password | Public (no registration) |
| POST /auth/refresh | Refresh cookie |
| GET, PATCH /candidate/profile | Candidate |
| GET /admin/profile | Recruiter, platform admin |
| POST /platform/admins, /platform/recruiters | Platform admin |
| GET /platform/users, PATCH /platform/users/:id/status | Platform admin |
| GET, POST /platform/organizations | Platform admin |
| GET /platform/interviews?view=&organizationId=&type=&status=&job=&from=&to=&search=&page=, POST /platform/interviews/:id/result/open, /platform/interviews/:id/recording/open | Platform admin |
| GET /platform/overview, /platform/analytics?organizationId=, /platform/people?role=&status=&organizationId=&search=&page=, /platform/jobs?status=&organizationId=&search=&page=, /platform/audit?group=&search=&page= | Platform admin |
| GET /recruiter/overview, /recruiter/candidates?search=&jobId=&stage=&interview=&scored=&sort=&page= | Recruiters, about their organizations |
| GET /organizations/:organizationId, /organizations/:organizationId/members | Members, platform admin |
| GET /public/jobs/:id | Public, open jobs only |
| GET, POST /jobs, GET, PATCH /jobs/:id, PATCH /jobs/:id/status, POST /jobs/:id/deletion | Recruiters of its organization |
| GET /jobs/:id/applicants?page= | Recruiters of its organization |
| GET /applications/:id, PATCH /applications/:id/status, POST /applications/:id/resume/open, .../score, .../status-email | Recruiters of its organization |
| POST /candidate/resume-uploads, /jobs/:id/applications, GET /candidate/applications | Candidate |
| POST /applications/:id/withdrawal | Its candidate |
| GET, POST /candidate/open-interviews | Candidate |
| POST /open-interviews/:id/resume, .../checkout, .../payment, .../score | Its candidate |
| POST /payments/webhook | Razorpay, by signature |
| GET /talent?skill=&page=, GET /talent/:id, PATCH /talent/:id/status, POST /talent/:id/status-email, .../resume/open | Recruiters of any active organization |
| GET /interviews/:id | Its candidate, recruiters of its organization |
| POST /interviews/:id/consent, .../withdrawal, .../prepare, .../call | Its candidate |
| POST /interviews/:id/recording/segments, .../segments/:segment/parts/:part, .../segments/:segment/end, .../finish | Its candidate |
| GET /interviews/:id/recording (its status) | Recruiters of its organization, or all recruiters without a job |
| POST /interviews/:id/recording/open | Recruiters of its organization, or all recruiters without a job |

Pages: `/jobs/:id` is the link that recruiters send to candidates. Staff start at `/admin/dashboard`; the sidebar
of each role is in `apps/web/src/components/workspace/navigation.ts`. Details of a job, an application and a talent are at
`/admin/jobs/:id`, `/admin/applications/:id` and `/admin/talent/:id`. Candidates use `/candidate/dashboard` and
`/candidate/interviews/:id` with the call at `/candidate/interviews/:id/call`. Interviews without a job add
`/candidate/interviews/:id/payment`. An interview with a job is created together with the application. Results are
stored by the database trigger `sessions_result`.

## Deploy

GitHub runs the checks for each push and pull request (`.github/workflows`). After a push to `main` that passes, it
deploys: the landing page when only `apps/landing` changed, otherwise the database, the engine, the interviewer, the API
and the web app, as far as they changed. **So a push to `main` reaches real users.** Texts and `openspec/` alone deploy nothing.

GitHub stores no key. Google gives it a login for an hour, only for this repository and `main`, and the deploy reads the
keys from Google Secret Manager. To set this up once, or after a key changed:

1. In Cloudflare, create an API token from the template "Edit Cloudflare Workers", only for the account and the zone of
   the website. Put it into `.env.hosting` as `CLOUDFLARE_API_TOKEN`.
2. `npm run deploy -- github` lets the repository deploy. Only needed once.
3. `npm run deploy -- keys` stores the keys of `.env.hosting` and `.env.interview`.

By hand: `npm run deploy -- all` does the same as GitHub, `npm run deploy -- landing` publishes the landing page, and
`npm run deploy -- back` goes back to the version before. `tools/deploy/index.mjs` lists all commands. Login rules and
email texts of Supabase are only set by hand: `npx supabase config push --remote`.

## Going live

- Serve the web app over HTTPS and set `WEB_ORIGIN` to that address. Cookies become `Secure`.
- **Put a host or proxy in front of Next.js that sets `X-Forwarded-For`** (Vercel, Cloudflare,
  nginx with `$proxy_add_x_forwarded_for`). Next.js passes on whatever address the visitor claims,
  so on a bare server the per-address limits can be avoided. Per-account limits still hold.
- Keep the API private so that only the web server can reach it.
- Preparing and scoring can keep a request open for 4 minutes. Do not set a shorter limit in front of the
  web app, the API or the engine.
- `API_INTERNAL_URL`, `STORAGE_ORIGIN` and `LIVEKIT_ORIGINS` are read when the web app is built.
- In Supabase, turn on IP address forwarding for Auth, so its own limits count visitors and not
  your API server. This needs a new-style secret key (`sb_secret_...`).
- Set `DATABASE_CA_CERT` so the API verifies the database certificate.
- Have a lawyer review the consent text in `packages/contracts/src/consent.ts` and the resume notice in
  `apps/web/src/components/candidate/job-page.tsx`. To change the consent text, add a new version; never
  edit a published one.
- Add multi-factor sign-in for platform admins. It is not part of this module.
