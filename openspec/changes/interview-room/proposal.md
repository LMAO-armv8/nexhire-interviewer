# Proposal

## Why

In the first real interview the candidate saw only a small picture of themselves, could not read the questions, was asked the first question without any introduction, and the interviewer left before the end. The candidate then saw an error.

## What Changes

- The call gets a page of its own, like a video meeting: the interviewer on one side, the candidate on the other.
- The interviewer's words appear in large letters below, and the last ones stay while the candidate answers. The candidate's own words appear below them.
- The interviewer introduces itself, asks the candidate for a short introduction, and only then asks the first question. The introduction is not scored.
- The candidate can ask back: repeat a part, say it in simpler words, time to think, how the interview works. The interviewer never helps with an answer.
- The interviewer waits when the language model or the voice is busy, instead of leaving at once. If it still leaves, the page calls another one by itself.
- The interviewer always says the same goodbye. The page then says that the interview is over, saves, and thanks the candidate.

Out of scope: a picture or a face for the interviewer, a mute button, chat messages, and a check of how well the real model keeps the new rules.

## Capabilities

### New Capabilities

- `interview-room`: what the candidate sees and hears from the start of the call to its end.

### Modified Capabilities

None in `openspec/specs`, which is still empty.

## Impact

- `apps/web`: new page `/candidate/interviews/:id/call`. `apps/web/src/lib/call` reads the captions that LiveKit already sends.
- `engine`: `live/leveled_interviewer.py`, `live/state.py` and `worker.py`. No change of the database or the API.
- The engine's interviewer has to be deployed together with the web app.
