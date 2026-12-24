# Tasks

## 1. Database and shared types

- [x] 1.1 Add the migration with `engine.sessions`, the `app_engine` login and the check that the interview is open with consent; verify with tests that this login reads no other table and that no signed-in user reads this one
- [x] 1.2 Add the trigger that stores the score and completes the interview, and accept recording parts for 5 minutes afterwards; verify with tests for a score before the last part, a second score, a failed scoring and a score after withdrawal
- [x] 1.3 Delete the session and the result on withdrawal of consent or application; verify with tests, including deletion of a job
- [x] 1.4 Add the call types and the new consent version to `packages/contracts`, and correct the two changed sentences in the specs of `interview-recording`; verify that older consents still show their version

## 2. Engine: access, storage and preparing

- [x] 2.1 Require the secret for sessions and traces, send it from the worker, and refuse to start with a database but no secret; verify with engine tests for each address
- [x] 2.2 Add PostgreSQL storage; verify by running the existing storage tests against memory and against the real database
- [x] 2.3 Add `session_id` and `candidate_name` to the prepare request in Zod and Python, and answer when preparing is done; verify with the contract comparison test and tests for a repeated, a parallel, a failed and an outdated attempt
- [x] 2.4 Limit resume links to the configured addresses and stop using a link as text; verify with tests for a missing file, an unreadable file and a foreign address

## 3. Engine: the call

- [x] 3.1 Add the real LiveKit server to the test stack, with a fixed version and checksum; verify that a browser and the worker can join a room
- [x] 3.2 Add the local server with fixed answers for the three outside services; verify that the unchanged worker holds a short interview against it
- [x] 3.3 Keep the interviewer when the candidate leaves, delete the room after a normal end, leave without scoring after a fault, and turn off LiveKit's own recording; verify with engine tests
- [x] 3.4 Verify against the real LiveKit server, with a short waiting time: return within the time, no return, no answer yet, and a stopped worker that is replaced and goes on at the open question

## 4. Client and API

- [x] 4.1 Add `packages/engine-client` with strict lint; verify it against the engine's generated schemas and the running engine, including a wrong secret, a timeout and an unexpected answer
- [x] 4.2 Add `prepare` and `call` to the `interviews` feature; verify with integration tests for every scenario in the live interview spec that the API decides, and check the token's limits against the real LiveKit server
- [x] 4.3 End the call on finish and withdrawal, and add "Score now" for recruiters; verify with integration tests, including LiveKit and the engine being down
- [x] 4.4 Add the new settings to `.env.example` and `README.md`; verify that the API starts without them and names what is missing when they are needed

## 5. Web

- [ ] 5.1 Add the getting-ready page with waiting, failure and retry; verify in a browser test
- [ ] 5.2 Add the call to the interview page, with the interviewer's voice in every recording segment; verify in a browser test that a segment has both voices, before and after a reload
- [ ] 5.3 Show lost connection, missing interviewer and the automatic end; verify in a browser test, plus an accessibility check
- [ ] 5.4 Show recruiters "Score now", "No answers" and the note about an unreadable resume; verify in a browser test

## 6. Final checks

- [ ] 6.1 Verify in one browser test the whole path with the real worker: apply, approve, consent, talk, reload once, finish, and see the score in the ranking
- [ ] 6.2 Update `CLAUDE.md`, `README.md` and the engine's `NOTICE`, then pass all checks listed in `README.md`

## Workflow follow-up

- With real Groq, Soniox and LiveKit accounts: take one interview by hand, listen to the recording and compare the scores with a person's judgment.
- Ask the lawyer to review the new consent version.
