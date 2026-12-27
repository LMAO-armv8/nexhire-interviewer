# AI interview platform

Self-hosted hiring product. A candidate uploads a resume, an AI interviewer asks questions by
voice based on the resume and the answers, and recruiters see scores, a ranking and recordings.
Most candidates speak imperfect English with some Telugu.

## Folders

- `apps/`, `packages/`, `supabase/` - our app: NestJS API, Next.js web, shared packages, migrations.
  Everything up to the live interview and its scores is done. Read `README.md` first.
- `apps/landing` - the public website, a static starter that someone else finishes. Its README is the brief. It is published at
  `nexhire.space` since 2026-12-26, as the owner asked. It hides the old WordPress website, which is still at its host.
- `engine/` - interview engine, Apache 2.0, copied from github.com/ngoanpv/DeepInterview at
  commit bd6d136 with our changes already applied. Keep its LICENSE and NOTICE. Its web app, CLI,
  LightRAG service and ee package are left out. It has its own tooling; our lint does not cover it.
- `openspec/` - write and validate a change here before building a feature.

## Status

Done in our app, tested against a real local Supabase Auth and PostgreSQL:
106 unit, 299 database, API and call, 45 browser tests. Not yet run on a hosted Supabase project.

Consent and recording are done in our app (`apps/api/src/interviews`, `apps/web/src/lib/recording`),
tested in real Chrome against a local storage server. Rules and reasons:
`openspec/changes/interview-recording`. Video was lost when the upload took longer than the interview; since 2026-12-27 the
browser keeps a copy until the server has checked the whole file (`openspec/changes/reliable-recordings`), not yet on the live site. Not yet done: a run on a real Google Cloud bucket, a check by
hand in Safari, and a lawyer's review of the consent text and of the copy on the candidate's computer (2 days at most).

Jobs, applications and ranking are done in our app (`apps/api/src/jobs`, `apps/api/src/applications`).
A recruiter creates a job and sends its link, the candidate applies with a resume and then chooses: pay 299 rupees and take the AI
interview at once, or wait for free until the hiring team interviews them (`openspec/changes/paid-job-interviews`, built 2026-12-27, not yet live).
Not paid means waiting; there is no stored choice. Earlier applicants stay free. Nobody approves an interview (`openspec/changes/interview-without-approval`). Rules and reasons: `openspec/changes/jobs-applications-ranking`. Not yet done:
a virus scan of resumes, a lawyer's review of the resume notice.

Both staff roles have a workspace with a sidebar (`apps/web/src/components/workspace`, `recruiter`, `platform`): recruiters get
overview, jobs, candidates, interviews, results, shortlisted and settings; platform admins get organizations, people, jobs, analytics, plans and
the audit log. Rules, and what is left out because there is no data for it: `openspec/changes/dashboard-workspaces`. Live since 2026-12-27.

Emails to candidates are done in our app (`apps/api/src/mail`): every status sends a fixed text after the recruiter
confirms it. Rules and reasons: `openspec/changes/status-emails`. Live since 2026-12-26
with a second Resend key; Resend accepted a rejection email on 2026-12-26, not yet confirmed in the mailbox.
The candidate's dashboard shows the status of an application as soon as it is set, also without an email.

Paid interviews without a job are built (`apps/api/src/open-interviews`) and on since 2026-12-26 on the live site with Razorpay's
test keys, so nobody pays real money (`OPEN_INTERVIEWS` in `infra/cloud-run/app.yaml`). A candidate
uploads a resume, agrees, pays 299 rupees through Razorpay, and is asked about 3 skills of the resume. Recruiters of all
organizations see the scored result in "Talent" and set their own status. Tested only with a stand-in for Razorpay in
`tools/test-stack`. Rules, reasons and open tasks: `openspec/changes/paid-open-interviews`. A test payment on the live site worked on 2026-12-26, but Razorpay's
messages were refused (401). The owner replaced the webhook secret and it is live since then; no message has arrived with it yet. Before selling: check that, live keys, and a lawyer's review of the texts, the refund rule and of charging candidates.
The payment page has to be loaded fully, never through `<Link>`, because only it may load Razorpay's script.

Platform admins see all interviews of all organizations, read-only, at `/admin/interviews` (`apps/api/src/platform/platform-interviews.*`), without
phone, resume, answers and the AI's reasons. They can play a recording only if the candidate agreed to a consent text from 2026-12-30 or later, which names them. Rules and reasons: `openspec/changes/platform-interview-overview`. Not yet done: a
lawyer's review of these texts, and of showing names and scores of candidates who agreed to an earlier one.

The live interview is connected (`apps/api/src/live`, `packages/engine-client`,
`apps/web/src/lib/call`). After consent the page has the questions prepared, then joins the LiveKit
call. The engine keeps its sessions in our database, in the schema `engine` with its own login, and a
trigger stores the score. A candidate can come back within 5 minutes. A withdrawal also deletes the
transcript and scores. Rules and reasons: `openspec/changes/connect-interview-engine`. Tested with a
real LiveKit server and the real worker; Groq and Soniox are replaced by stand-ins. Not yet done: one
interview by hand with real Groq, Soniox and LiveKit accounts. The interviewer used to
give up when loading took more than 10 seconds, which explains calls where nobody came; it now has 60.
The browser tests have fixed waiting times and fail on a slow computer, for example on battery. They also fail when
Windows goes to sleep in the middle, which it does on battery. A run
that stops early can leave Python programs that hold ports 4200 and 4201; the log is in `ENGINE_TEST_LOG`.

The call has a page of its own, `/candidate/interviews/:id/call` (`apps/web/src/components/interview/interview-room.tsx`):
interviewer and candidate side by side, the last words of the interviewer in large letters below. Before the start the candidate
has to pass a check of camera, microphone and sound (`device-check.tsx`). Chrome ends a microphone that sends no data after 15 seconds,
which happened with a Bluetooth device on 2026-12-26, so the check refuses it. Both introduce
themselves first, which is not scored. An answer ends after 3 seconds of silence, or 8 when the sentence sounds unfinished; who
goes on before the next question was asked in full gets the open question back (after half answers in real calls of 2026-12-27). The candidate can ask back, the interviewer never helps. The greeting and the goodbye
are fixed texts, not written by the model. Rules and reasons: `openspec/changes/interview-room`. Live since 2026-12-26, not yet tried
with the real Groq model. In the first full real interview on 2026-12-25 the interviewer left after 7 of 10 answers. The likely cause
is Groq's limit of 8,000 tokens a minute. The free plan also allows only 100 requests a day each for the live model and the voice,
about 3 interviews. The owner has to move Groq to the paid plan before real candidates.

Done in `engine/` (350 agent tests pass, no real Groq or Soniox account used yet):
- Groq voice (Orpheus) in `apps/agent/src/deepinterview_agent/groq_tts.py`. Groq rejects more than
  200 characters per request, so long text is split.
- Soniox speech to text with language hints. `livekit-plugins-soniox` and `-groq` are held below
  1.7: newer versions pull in LiveKit upgrades that broke an existing test.
- With `language_mode.mixed = true` the interviewer uses simple English and accepts Telugu words.
  Scoring judges meaning, never grammar or accent.
- Leveled interviews, used when `POST /api/prep` gets `skills` (the job must supply them) and
  `questions_per_skill` (4 to 12 questions in total). Levels: basic, intermediate, advanced, expert
  (1 to 4 points). The live model's judgment only picks the next level; points come from scoring
  after the call. The result is `scorecard.assessment`. Rules and reasons:
  `openspec/changes/adaptive-difficulty-scoring`. Without `skills` the original practice interview
  runs. Judgment quality is not yet tested with a real model: compare sample Telugu-English answers
  with human ratings before real candidates.

## Decisions

| Topic | Choice |
|---|---|
| LLM | Groq: `openai/gpt-oss-120b` for planning and scoring, `openai/gpt-oss-20b` live |
| Speech to text | Soniox, hints `en,te` |
| Interviewer voice | Groq Orpheus, English only |
| Live call and agent | LiveKit Cloud, free plan first |
| Web and APIs | Google Cloud Run, asia-south1, must scale to zero |
| Database and login | Supabase |
| Applications | Link per job, no public list. Applying is free. The AI interview costs 299 rupees and needs no approval, or the candidate waits for a manual one. A recruiter sets the status by hand (New, Shortlisted, Rejected, Hired) |
| Interviews without a job | 299 rupees, Razorpay, one payment is one interview, refunds by hand |
| Resumes | PDF or DOCX, 5 MB, kept until the job is deleted or the candidate withdraws |
| Recordings | Voice and camera, required, deleted after 90 days. Candidate's browser records, uploads to Google Cloud Storage |

Cost target: about $20 a month or less up to roughly 100 ten-minute interviews, near zero when
idle. Avoid anything with a fixed monthly cost. Settings: `engine/groq.env.example`.
`LOCAL_API_KEY` is shared by the LLM and by the Whisper option; the Groq voice uses `GROQ_API_KEY`.

## Build next

**Hosting**, planned in `openspec/changes/host-on-cloud-run`; its `tasks.md` shows what is done. The
interviewer runs on LiveKit Cloud, everything else of ours on Cloud Run. The images build and start
locally. Google Cloud project `nexhire-518803` has the service accounts `interview-app` and
`interview-engine`, the image store `interview` and the bucket `nexhire-518803-interviews`. The Supabase
project `nexhire` (`nyucrppuydwqprhphpox`, Mumbai) has the tables and both logins; its passwords are in
`.env.hosting`, which git ignores. The web app, API, engine and interviewer (`npm run deploy -- interviewer`) are deployed. `npm run deploy -- keys` stores the
keys, `npm run deploy` deploys. The own address `interview.nexhire.space` is a free Cloudflare Worker in
`infra/cloudflare` that passes requests on to Cloud Run (`npm run deploy -- address`), live since 2026-12-25. Sign-in works only there.
Invitation, registration, application with a resume and approval were tried there by hand. Emails go through
Resend, entered in the Supabase dashboard; `supabase config push --remote` sets login rules and email texts.
The invitation of the first administrator was accepted by Resend on 2026-12-25.

**Before real candidates**: Soniox needs credit, then hold one real interview. The first real call on
2026-12-25 heard no answer without it. Two problems from that call are fixed:
- The engine waits up to 100 seconds per request when Groq's limit of 8,000 tokens a minute is reached.
- A candidate who connects again after an interviewer left gets a new call at once. An interviewer counts as
  gone when it started more than 15 seconds ago and is not in the room. LiveKit Cloud reports the end of a
  job, the local LiveKit server never does, so the end is not used.

## Rules

- Minimal, targeted changes. One clean solution instead of stacked patches.
- Plain ASCII in prose and code comments.
- Real tests, no mock authentication. Do not say something works until it has been run.
- After the setup in "Deploy" of `README.md`, a push to `main` deploys to real users. Push only when the owner asks.
- Never commit keys. Supabase, Groq, Soniox and LiveKit secrets stay on the server.
- Roles and status come from the database on every request, never from the browser.
- The ranking orders human review. It must never reject anyone automatically.
- Recruiters may only see candidates who applied to their organization. The one exception, which the owner asked for: scored
  interviews without a job, whose candidate agreed that recruiters of all organizations see them.
- The consent text names no outside company. The owner decided this on 2026-12-25. Interview data still goes to
  LiveKit, Groq, Soniox, Google Cloud and Supabase, so a lawyer must review this before real candidates.

## Tests

See "Checks" in `README.md`.
