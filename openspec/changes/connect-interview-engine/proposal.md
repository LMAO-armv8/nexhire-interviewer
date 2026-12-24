# Proposal

## Why

Everything around the interview is built, but the interview itself does not run: the engine is not connected, so no question is asked and no score is stored.

## What Changes

- After consent, the app prepares questions from the resume and the job. The candidate waits on a short "getting ready" page.
- The candidate talks with the AI interviewer on the interview page. Only the microphone goes into the call. The camera stays in the browser recording, as today.
- The interviewer's voice is added to the recording.
- After a reload or a lost connection the same interview goes on. After 5 minutes away it ends, and the answers given so far are scored.
- The score reaches the ranking by itself. If scoring failed, the recruiter gets a "Score now" button.
- Withdrawing consent also ends a running call and deletes the answers, the prepared questions and the score, not only the recording.
- A new version of the consent text says this, and says that LiveKit also runs the interviewer.
- A small typed client, `packages/engine-client`, is the only code of ours that calls the engine.
- In the engine: its session and trace pages need the internal secret, sessions are kept in our database, and preparing answers when it is done instead of working on after the reply.

Out of scope:

- Deploying to Cloud Run and LiveKit Cloud. That is the next change.
- Captions, a text chat, and showing the full transcript to recruiters.
- Taking an interview a second time after it was scored.
- Changes to levels, points or the ranking.

## Capabilities

### New Capabilities

- `live-interview`: preparing, joining, continuing and ending the call, from the candidate's side.
- `interview-processing`: who may reach the engine and its data, how a score is stored or retried, and what is deleted.

### Modified Capabilities

None in `openspec/specs`, which is still empty. Two sentences of the unarchived recording and consent specs change; task 1.4 edits them there.

## Impact

- `supabase`: one migration with a separate `engine` schema, one table and a login that can reach nothing else.
- `packages/engine-client`: new. `packages/contracts`: call types and the new consent version.
- `apps/api`: the `interviews` feature gets preparing, joining and scoring. New dependency: `livekit-server-sdk`.
- `apps/web`: the interview page. New dependency: `livekit-client`.
- `engine`: storage in PostgreSQL (new dependency `asyncpg`), access checks, and how a call ends. Its wire contract gets new optional fields in Zod and Python together.
- `tools/test-stack`: a real LiveKit server for tests.
- Cost: no new fixed cost. LiveKit's free plan includes 1,000 agent minutes a month, about 100 ten-minute interviews. Beyond that, new calls fail instead of costing money.
