# Proposal

## Why

The recruiter describes the job, but the questions do not show it. The description is sent to the engine, where only the job title reaches the step that writes the questions. A candidate for payment reports and one for a web shop get the same questions about SQL. The owner asked on 2026-12-27 that questions fit the description.

## What Changes

- The step that writes the questions for a skill gets the description as the recruiter wrote it, and builds each question on a task or tool from it.
- The form for a job says that the description is used for the questions.

Unchanged, so that candidates stay comparable:

- The recruiter's list of skills decides what is tested, how many questions there are and in which order. The description never adds a skill.
- Levels, points, scoring and the ranking.
- Interviews without a job. They have no description and follow the resume.

## Impact

- `engine/apps/agent/src/deepinterview_agent/prep`, one hint in `apps/web`. No migration.
- Up to about 1,000 more tokens for each skill, once for each interview, before the call. A description longer than 4,000 characters is cut there, because Groq limits the tokens a minute.
- Interviews whose questions are already prepared keep them.
