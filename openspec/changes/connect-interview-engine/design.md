# Design

## Context

See proposal.md for the motivation. Facts that shape the approach, read in the code and the official documentation:

- The engine has two processes: an API (prepare, score) and a worker that joins the call. The worker has no shared memory with the API, so it reads and saves through the API.
- Without a database the engine keeps sessions in memory. Its Supabase storage needs the service role key, which can read every table we have.
- `POST /api/prep` replies first and works afterwards. `POST /api/score` already works inside the request.
- `GET /api/session/{id}` and `/api/traces` have no access check.
- When the candidate leaves, the worker by default ends the interview at once and starts scoring. A reload would end the interview.
- If a resume link cannot be fetched, the engine uses the link itself as resume text.
- LiveKit starts an interviewer when a room is created, from the settings in the token of the first person who joins. For a room that exists, those settings are ignored.
- LiveKit's free plan: 1,000 agent minutes a month, 5 calls at once, one agent deployment, 10 to 20 seconds until a sleeping agent joins. Agents can run in Mumbai.
- Cloud Run ends a request after 5 minutes by default, 60 at most.

## Goals / Non-Goals

**Goals:** one owner for each piece of data, no timers or queues, few changes to the engine.

**Non-Goals:** using the engine's practice, coach and knowledge features, and more than one engine.

## Decisions

**1. One database, a separate schema and login.** The migration adds `engine.sessions` with the columns the engine already uses and a login, `app_engine`, that can reach only this table. The engine gets a third storage class for PostgreSQL next to memory and Supabase. Rejected: its Supabase class, because it needs the service role key; a second Supabase project, because deletion would then span two databases; our API as its storage, because every save would take two hops.

**2. The interview id is the session id.** `PrepRequest` gets an optional `session_id`. `engine.sessions.id` refers to `interviews` and is deleted with it. This removes a second identifier, makes repeated requests safe, and makes job deletion work without new code. A trigger refuses a new session unless the interview is open and has a consent, so a late request cannot store data after a withdrawal.

**3. Preparing answers when it is done.** `POST /api/prep` waits for the result and returns `ready`, `preparing` (another request is at work), or `error`. An attempt older than 3 minutes counts as failed and may start again. This also removes the background work that Cloud Run would stop, so the next step does not need Cloud Tasks for it. Our web page calls `POST /interviews/:id/prepare` and repeats it every 3 seconds while the answer is `preparing`.

**4. The resume travels as a link.** The API sends the existing 5-minute read link. Sending the file inside the request was rejected because the engine accepts about 1.5 MB and resumes may have 5 MB. A new engine setting lists the only addresses it may fetch from, which is stricter in production and allows the local storage server in tests. With a session from us, a failed fetch is an error to retry, and the link is never used as text.

**5. The engine greets by the account name and the job's title.** `PrepRequest` gets an optional `candidate_name` and `job_title`. Otherwise the model guesses both and may invent a name when the resume is unreadable.

**6. Our API gives out the call.** `POST /interviews/:id/call` checks owner, consent, recording and preparation, then returns the LiveKit address and a token: room `interview-<id>-<random>`, 10 minutes to join, microphone only, no data messages, at most one candidate, and the interviewer's start settings. A second tab replaces the first.

Every new call has a new room name. LiveKit Cloud often sends no interviewer into a room whose name belonged to a room closed seconds before, so after a fault nobody could come back. In a test on 2026-12-27 nobody came in 9 of 9 repeated calls; with new names one came in 9 of 9. The LiveKit server on our computers does not show this.

**7. Waiting is LiveKit's job.** The worker stops ending the interview when the candidate leaves. The room stays open for 5 minutes after the candidate has gone (`departure_timeout`), then closes, and closing starts saving and scoring. No code of ours counts time.

**8. The room tells the browser why the call ended.** After a normal end the worker deletes the room: the page then saves the recording and finishes. After a fault the worker leaves, saves, and does not score; the room stays, and the page offers to connect again. If a room has had no interviewer for longer than one needs to join (60 seconds by default), the API deletes it before giving a new token, so that a new interviewer starts and continues from the saved question. A session without answers may be started again; today the engine closes it for good.

**9. A trigger stores the score.** When a session becomes `complete`, a trigger in the same database calls the existing `save_interview_result` and completes the interview. A session that ends in `error` also completes a running interview, so that the recruiter can repeat the scoring. Rejected: a call back to our API, which can get lost, and asking the engine on every page view, which wakes it up. Because the score can arrive before the last upload, recording parts and the end message are accepted for 5 minutes after completion.

**10. "Score now" is the retry.** `POST /applications/:id/score` calls the engine and waits. Automatic retries would need a timer and could spend money unnoticed.

**11. The API ends calls.** Finishing and withdrawing delete the room. If LiveKit does not answer, the request still succeeds; the 5-minute wait and the 20-minute limit end the call.

**12. `packages/engine-client` stays small.** Two functions, `prepare` and `score`, with Zod checks of what we send and read, a time limit of 4 minutes (Cloud Run allows 5) and one error type. Tests compare it with the JSON schemas that the engine generates from its own models. The engine's `packages/shared` was not reused because it is built by another toolchain and carries the whole practice product.

**13. Separate code for call and recording in the web app.** A `useCall` hook owns the connection. It sends a copy of the microphone track, so a recording that stops early does not silence the candidate. It hands the interviewer's sound to `useRecording`, which adds it to every new `Recorder`.

**14. Tests use the real worker.** The test stack gets the real LiveKit server. One browser test runs Chrome with a spoken sound file against the real engine API and worker. Only the three outside services (language model, speech to text, voice) are replaced, by a local HTTP server with fixed answers behind settings the engine already has. This proves the connection, not the quality of Groq or Soniox.

## Risks / Trade-offs

- [Real Groq, Soniox and LiveKit Cloud may behave differently] -> One interview by hand with real keys is needed before any candidate. It is listed as follow-up because it needs the owner's accounts.
- [The free plan refuses calls beyond 1,000 minutes] -> The page asks the candidate to come back later. Waiting time after a lost connection also counts.
- [A candidate can use the 5 minutes to look something up] -> Accepted. The recording shows the gap.
- [Each new interviewer after a fault gets a new 20-minute limit] -> The existing limit of 5 recording segments also limits new calls.
- [The database trigger is easy to overlook] -> It has its own tests, and README.md names it.
- [We change engine files, which makes later updates from upstream harder] -> Changes are few, optional where possible, and listed in the engine's `NOTICE`.
- [That an interviewer alone does not keep a room open is read from LiveKit's code, not its documentation] -> Task 3.4 proves it against the real server before anything depends on it.
- [Tests run LiveKit in WSL, where sound over UDP may not reach Windows] -> It does not, over UDP or TCP. On Windows the stack runs LiveKit's Windows version.
- [Consent text needs legal review] -> The new version is a draft, like the first.

## Migration Plan

Apply the migration, set the password of `app_engine`, start the engine with its database and secret, then the API and the web app. Without engine or LiveKit settings the API still starts, and only preparing and joining fail, with a clear error. To roll back, deploy the earlier web app and API; the new schema can stay.
