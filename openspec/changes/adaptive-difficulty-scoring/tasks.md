# Tasks

## 1. Data model

- [ ] 1.1 Add `Level`, `QuestionLevel`, `QuestionResult` and `Assessment`, and the new optional fields on `PrepRequest`, `PlannedQuestion`, `AnswerRecord` and `ScoreCard`, in `packages/shared` and `shared_models.py`; regenerate the JSON schemas; verify that `test_parity.py` and the shared package tests pass
- [ ] 1.2 Verify with a test that a context and scorecard stored before this change still load

## 2. Planning

- [ ] 2.1 Refuse unusable skill lists in `POST /api/prep`; verify with tests for each 422 case and that no session is created
- [ ] 2.2 Plan four levels per question with one call per skill; verify with tests that two different resumes give the same skills, order and count
- [ ] 2.3 Use generic questions when a skill fails; verify with a test that count and levels are complete and a warning is stored

## 3. Live call

- [ ] 3.1 Add the level rules in `live/leveling.py`; verify with tests for up, stay, down, both limits and a missing judgment
- [ ] 3.2 Add `LeveledInterviewer` and choose it in the worker when the plan has levels; verify with tests that one tool call stores the spoken answer and returns the next question, that silence is confirmed first, and that no skip or round tool exists
- [ ] 3.3 Write the interviewer instructions on meaning, mixed language, requests for a rating and not revealing levels; verify with a test on the instruction text

## 4. Scoring

- [ ] 4.1 Build the assessment from per-question scores; verify with tests for the examples in the spec (18 of 18, 1 of 18, level reached, unfinished, no answer)
- [ ] 4.2 Mark the session as an error if any answered question fails; verify with a test that nothing is stored and a second request succeeds
- [ ] 4.3 Verify with a test that a prep request without skills gives no levels and no assessment

## 5. Final checks

- [ ] 5.1 Run a full offline interview through the API: prep with skills, live result, score, read the assessment
- [ ] 5.2 Update the status and build order in `CLAUDE.md`, then pass `npm run test:engine`, `npm run typecheck`, `npm run lint`, `npm run test:unit` and `npm run spec`
