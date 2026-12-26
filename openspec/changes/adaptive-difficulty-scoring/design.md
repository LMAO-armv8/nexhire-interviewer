# Design

## Context

See proposal.md for the motivation. What shapes the approach today:

- `question_planner` makes one model call for the whole plan. On failure it uses a generic mock plan.
- The live model calls `save_answer` with its own copy of the answer, then `get_next_question`: two tool calls, each with a model round trip.
- The worker already stores the real speech-to-text turns, tagged with the current question id.
- `evaluate` drops a question whose scoring failed and averages the rest. For ranking, that would silently change a result.
- `packages/shared` (Zod) and `shared_models.py` must match; `test_parity.py` checks it.

## Goals / Non-Goals

**Goals:** comparable results within a job, no added pause, few edits to code copied from upstream.

**Non-Goals:** removing the existing practice mode, or calibrating questions across jobs.

## Decisions

**1. Skills in the request turn the mode on.** `PrepRequest` gains `skills` (default empty) and `questions_per_skill` (default 2). The caller owns the skill list, because extracting it from the job text with a model could differ between candidates. Alternative: a separate endpoint. Rejected, since it would copy the resume and job steps.

**2. Four prepared versions per position.** `PlannedQuestion` gains `levels`, a list of `{level, text, rubric}`. When a position is asked, the chosen version is copied into the question's `text`, `rubric` and `difficulty` (1 to 4). Scoring and reports then work on what was really asked. Alternative: generate the next question live. Rejected: it adds a pause and unchecked questions.

**3. One planning call per skill, run in parallel.** Smaller output is more reliable than one very large JSON reply, and one failure affects one skill. Code sets ids, order, section and skill names; the model writes only text and rubrics. The prompt states what each level means, so the levels are similar for all candidates.

**4. The live model judges inside the call it already makes.** A single tool, `submit_answer(judgment, no_answer)`, replaces `save_answer` plus `get_next_question`. The answer text comes from the stored speech-to-text turns, so the model does not repeat it. This removes one round trip. Alternative: a separate judge model. Rejected: it adds a wait, or a judgment that arrives too late for the next question.

**5. A separate live agent class.** `LeveledInterviewer` has only `submit_answer`, `request_clarification` and `end_interview`. LiveKit collects tools per class, so leaving out the skip and round tools is a guarantee, not a prompt request. Level rules are pure functions in a new `live/leveling.py`, without LiveKit imports.

**6. Points use the score made after the call.** The live judgment only chooses the next level. The larger model scores each answer later against the rubric of the level asked. A candidate who talks the live model into "strong" gets harder questions, not points. The language report, the summary and the model answers of practice mode are left out, because nobody reads them and they more than doubled the number of requests.

**7. Score formula.** For `n` questions the maximum is the sum of `min(i, 4)` for `i` from 1 to `n`, for example 18 for 6 questions. It is the same for everyone with the same list. Dividing by the levels actually asked was rejected, because staying at basic could then score 100.

**8. Stricter failure rule in this mode.** One failed question makes the session an error that can be scored again. Practice mode keeps dropping the question.

**9. Assessment on the scorecard.** `ScoreCard.assessment` is null in practice mode. It holds `score`, `points`, `max_points`, `level_reached`, `finished` and `questions`. Finished means that the cursor passed the last position.

**10. End of the call.** An answer that was not submitted is recovered from the speech turns, however short. Before the first submitted answer the existing 12 word limit stays, so a greeting is not scored: a call that ends there is marked `no_answers`.

## Risks / Trade-offs

- [The live judge is a small model and can be wrong] -> One wrong judgment moves one level, and the final score does not use it.
- [Early mistakes lower the possible total, since harder questions come later] -> Accepted: this follows from starting everyone at basic. The level reached and the reasons are shown beside the score.
- [Questions differ in wording between candidates] -> Same skill and level definitions for all. Fixed questions per job can come with the jobs module.
- [More planning tokens] -> Six questions over three skills need three calls. Check real use once a Groq key is set.
- [Mock tests cannot prove judgment quality] -> Before real candidates, run sample Telugu-English answers against Groq and compare them with human ratings.

## Migration Plan

All new fields have defaults, so stored sessions load. To roll back, stop sending `skills`.
