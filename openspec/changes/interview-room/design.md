# Design

## Context

What the logs of the real interview on 2026-12-25 show: one call was started and never repeated. After 3.5 minutes and 7 of 10 answers the interviewer left as after a fault, just when it should ask question 8. The candidate finished 80 seconds later. The interviewer's own log was gone, so the exact error is not known.

The most likely cause: Groq allows our account 8,000 tokens a minute for the live model. That was measured, and so were 100 requests a day for the live model and 100 for the voice. The interviewer asked the model ahead at every pause of the candidate, and gave up after one repeat 0.1 seconds later.

## Decisions

**1. A page of its own for the call.** The page of the interview keeps consent, payment and thanks, and links to it. The call page uses the same preparation step, so opening it directly is safe.

**2. Captions come from LiveKit's text streams.** The interviewer already sends them in time with its voice. Nothing new is stored, and the candidate's permission in the call stays the same: microphone only.

**3. The introduction is an agent of its own.** It can only go on to the questions or end the call. Turns before the first question carry no question id, so they can never count as an answer. The greeting is a fixed text: everyone hears the same, and it needs no request to the model.

**4. Asking back is a rule in the prompt, not a tool.** The question is already there, so one request is enough. The rules list what may be answered and forbid every kind of help.
Not chosen: a second model that checks each reply. It doubles the requests.

**5. The program says goodbye, not the model.** After the last answer a fixed text is spoken in full and the call ends. Before, the model could forget to end it.

**6. Fewer and more patient requests.** The model is asked only when the candidate has finished. A refused request is repeated for about 20 seconds. The reply can come a little later than before.

**7. The page calls another interviewer by itself,** at most 3 times in a row. After that the button "Connect again" is shown, as before.

**8. An answer ends after 3 seconds of silence, or 8 when the sentence sounds unfinished.** With 1.5 and 5 seconds, real interviews of 2026-12-27 lost second halves of answers: they counted for the next question. The model that hears unfinished sentences does not know Telugu, so then only the 3 seconds count. Every reply comes 1.5 seconds later. Because some pauses are longer, whoever goes on before the next question was asked in full gets the open question back.

## Risks / Trade-offs

- [100 requests a day are enough for about 3 interviews] -> The owner has to move the Groq account to the paid plan before real candidates. It has no fixed cost.
- [The small live model may still help too much, or take a question for an answer] -> Try it in one real interview and listen to the recording.
- [Captions show what speech recognition heard, with mistakes] -> The candidate's words are smaller than the question.
