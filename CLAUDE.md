# AI interview platform

Self-hosted hiring product. A candidate uploads a resume, an AI interviewer asks questions by
voice based on the resume and the answers, and recruiters see scores, a ranking and recordings.
Most candidates speak imperfect English with some Telugu.

## Folders

- `apps/`, `packages/`, `supabase/` - our app: NestJS API, Next.js web, shared packages, migrations.
  Login, roles, organizations and provisioning are done. Read `README.md` first.
- `engine/` - interview engine, Apache 2.0, copied from github.com/ngoanpv/DeepInterview at
  commit bd6d136 with our changes already applied. Keep its LICENSE and NOTICE. Its web app, CLI,
  LightRAG service and ee package are left out. It has its own tooling; our lint does not cover it.
- `openspec/` - write and validate a change here before building a feature.

## Status

Done in our app, tested against a real local Supabase Auth and PostgreSQL:
45 unit, 102 database and API, 15 browser tests. Not yet run on a hosted Supabase project.

Consent and recording are done in our app (`apps/api/src/interviews`, `apps/web/src/lib/recording`),
tested in real Chrome against a local storage server. Rules and reasons:
`openspec/changes/interview-recording`. Not yet done: a run on a real Google Cloud bucket, a check by
hand in Safari, and a lawyer's review of the consent text. The interviewer's voice is recorded once
the live call is connected.

Done in `engine/` (288 agent tests pass, no real Groq or Soniox account used yet):
- Groq voice (Orpheus) in `apps/agent/src/deepinterview_agent/groq_tts.py`. Groq rejects more than
  200 characters per request, so long text is split.
- Soniox speech to text with language hints. `livekit-plugins-soniox` and `-groq` are held below
  1.7: newer versions pull in LiveKit upgrades that broke an existing test.
- With `language_mode.mixed = true` the interviewer uses simple English and accepts Telugu words.
  Scoring judges meaning, never grammar or accent.
- Leveled interviews, used when `POST /api/prep` gets `skills` (the job must supply them) and
  `questions_per_skill`. Levels: basic, intermediate, advanced, expert (1 to 4 points). The live
  model's judgment only picks the next level; points come from scoring after the call. The result
  is `scorecard.assessment`. Rules and reasons: `openspec/changes/adaptive-difficulty-scoring`.
  Without `skills` the original practice interview runs. Judgment quality is not yet tested with a
  real model: compare sample Telugu-English answers with human ratings before real candidates.

## Decisions

| Topic | Choice |
|---|---|
| LLM | Groq: `openai/gpt-oss-120b` for planning and scoring, `openai/gpt-oss-20b` live |
| Speech to text | Soniox, hints `en,te` |
| Interviewer voice | Groq Orpheus, English only |
| Live call and agent | LiveKit Cloud, free plan first |
| Web and APIs | Google Cloud Run, asia-south1, must scale to zero |
| Database and login | Supabase |
| Recordings | Voice and camera, required, deleted after 90 days. Candidate's browser records, uploads to Google Cloud Storage |

Cost target: about $20 a month or less up to roughly 100 ten-minute interviews, near zero when
idle. Avoid anything with a fixed monthly cost. Settings: `engine/groq.env.example`.
`LOCAL_API_KEY` is shared by the LLM and by the Whisper option; the Groq voice uses `GROQ_API_KEY`.

## Build next, in this order

1. **Jobs, applications and ranking** (`apps/`). It creates the `interviews` rows and links candidates
   and recruiters to the interview pages. Rank within one job by weighted score, show the
   level reached and the reasons. Mark unfinished interviews instead of ranking them low.
   Recruiters may only see candidates who applied to their organization: add RLS and tests.
   The ranking orders human review. It must never reject anyone automatically.
2. **Connect the two.** `apps/api` calls DeepInterview server to server with
   `INTERNAL_API_SECRET`, checks that the candidate is assigned, and issues the LiveKit token.
   DeepInterview has its own Supabase tables (`profiles`, `sessions`): decide how they fit before
   sharing one database. Pass the interviewer's voice to every new `Recorder` (`addVoice`), show the score
   above `RecordingPlayer`, and decide whether a withdrawal also deletes the transcript and scores.
3. **Cloud Run.** `POST /api/prep` works after it has replied (FastAPI BackgroundTasks), which
   breaks when Cloud Run scales to zero. Move that work to a request that stays open, for example
   through Cloud Tasks, and check scoring for the same problem. Without Supabase, DeepInterview
   keeps sessions in memory and loses them.

## Rules

- Minimal, targeted changes. One clean solution instead of stacked patches.
- Plain ASCII in prose and code comments.
- Real tests, no mock authentication. Do not say something works until it has been run.
- Never commit keys. Supabase, Groq, Soniox and LiveKit secrets stay on the server.
- Roles and status come from the database on every request, never from the browser.
- Candidate consent must name LiveKit, Groq and Soniox, because interview data goes to them.

## Tests

See "Checks" in `README.md`.
