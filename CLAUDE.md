# AI interview platform

Self-hosted hiring product. A candidate uploads a resume, an AI interviewer asks questions by
voice based on the resume and the answers, and recruiters see scores, a ranking and recordings.
Most candidates speak imperfect English with some Telugu.

## Folders

- `platform/` - our app: NestJS API, Next.js web, Supabase migrations. Login, roles,
  organizations and provisioning are done. Read `platform/README.md` first.
- `deepinterview/` - interview engine, Apache 2.0, copied from github.com/ngoanpv/DeepInterview at
  commit bd6d136 with our changes already applied. Keep its LICENSE and NOTICE.

## Status

Done in `platform/`, tested against a real local Supabase Auth and PostgreSQL:
34 unit, 64 database and API, 7 browser tests. Not yet run on a hosted Supabase project.

Done in `deepinterview/` (242 agent tests pass, no real Groq or Soniox account used yet):
- Groq voice (Orpheus) in `apps/agent/src/deepinterview_agent/groq_tts.py`. Groq rejects more than
  200 characters per request, so long text is split.
- Soniox speech to text with language hints. `livekit-plugins-soniox` and `-groq` are held below
  1.7: newer versions pull in LiveKit upgrades that broke an existing test.
- With `language_mode.mixed = true` the interviewer uses simple English and accepts Telugu words.
  Scoring judges meaning, never grammar or accent.

## Decisions

| Topic | Choice |
|---|---|
| LLM | Groq: `openai/gpt-oss-120b` for planning and scoring, `openai/gpt-oss-20b` live |
| Speech to text | Soniox, hints `en,te` |
| Interviewer voice | Groq Orpheus, English only |
| Live call and agent | LiveKit Cloud, free plan first |
| Web and APIs | Google Cloud Run, asia-south1, must scale to zero |
| Database and login | Supabase |
| Recordings | Candidate's browser records, uploads to Google Cloud Storage |

Cost target: about $20 a month or less up to roughly 100 ten-minute interviews, near zero when
idle. Avoid anything with a fixed monthly cost. Settings: `deepinterview/groq.env.example`.
`LOCAL_API_KEY` is shared by the LLM and by the Whisper option; the Groq voice uses `GROQ_API_KEY`.

## Build next, in this order

1. **Difficulty levels and scoring** (`deepinterview/apps/agent`). Today questions follow a fixed
   order and `evaluate_difficulty` in `live/state.py` only gives advice from word counts, which is
   unfair to these candidates. Wanted: four levels (beginner, moderate, good, advanced), start at
   beginner, judge each answer by meaning, strong goes up one level, average stays, weak goes down
   one. Harder questions earn more points. Everyone for a job gets the same skills and the same
   number of questions. The judgment must not add a noticeable pause to the call.
2. **Recording.** Ask for consent first. Upload in parts while recording, so a closed tab loses
   little. Private storage, short-lived links, and an agreed deletion period.
   The candidate camera is off today (`video={false}` in `apps/web/components/interview/live-room.tsx`).
3. **Jobs, applications and ranking** (`platform/`). Rank within one job by weighted score, show the
   level reached and the reasons. Mark unfinished interviews instead of ranking them low.
   Recruiters may only see candidates who applied to their organization: add RLS and tests.
   The ranking orders human review. It must never reject anyone automatically.
4. **Connect the two.** `platform/` calls DeepInterview server to server with
   `INTERNAL_API_SECRET`, checks that the candidate is assigned, and issues the LiveKit token.
   DeepInterview has its own Supabase tables (`profiles`, `sessions`): decide how they fit before
   sharing one database.
5. **Cloud Run.** `POST /api/prep` works after it has replied (FastAPI BackgroundTasks), which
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

    cd platform && npm install && npm run test:unit
    npm run test:integration                 # Linux or WSL, needs PostgreSQL 15+
    npm run build && npm run test:e2e        # needs Chrome

    cd deepinterview/apps/agent
    uv sync --extra livekit --extra gemini --extra openai --extra supabase --extra tavily
    uv run pytest -q
