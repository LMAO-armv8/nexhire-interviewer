# Proposal

## Why

Every candidate gets a fixed list of questions built from their own resume, so two people who apply for one job cannot be compared. The only difficulty signal counts words, which is unfair to candidates who speak short, simple English. Ranking (a later change) needs a score that is fair and comparable.

## What Changes

- A prep request can name the skills to test for the job and how many questions to ask per skill. Everyone sent the same list gets the same skills, in the same order, with the same number of questions.
- Each question is prepared at four levels before the call: foundation, intermediate, advanced, expert. Wording may use the resume; skill and level may not.
- The interview starts at foundation. Each answer is judged strong, average or weak by its meaning. Strong goes up one level, average stays, weak goes down one.
- Points depend on the level: foundation 1, intermediate 2, advanced 3, expert 4.
- The scorecard gains an assessment: a score from 0 to 100, the level reached, whether the interview was finished, and the points and reason for each question.
- The interviewer cannot skip a question or change to another round in this mode.
- A prep request without skills behaves exactly as it does today.

Out of scope:

- Jobs, applications, ranking and recruiter screens. They will send the skill list and read the assessment.
- Different weights per skill.
- Closing the unauthenticated session read, which is part of connecting the two apps.
- Consent, recording and Cloud Run changes.

## Capabilities

### New Capabilities

- `adaptive-interview`: how questions are planned for a job, and how the level moves during the call.
- `interview-scoring`: how answers become points, a comparable score and a level reached.

### Modified Capabilities

None.

## Impact

- Engine only: `engine/packages/shared` (data model) and `engine/apps/agent` (planning, live call, scoring).
- `POST /api/prep` accepts two new optional fields. The plan and the scorecard gain optional fields, so stored sessions still load.
- Planning makes one model call per skill instead of one in total, so it uses more Groq tokens per interview. The live call uses no extra model call.
- No new dependency and no fixed cost.
