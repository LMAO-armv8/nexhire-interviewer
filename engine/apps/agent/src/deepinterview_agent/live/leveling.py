"""Level rules for a leveled interview. Pure: no LiveKit, network, model or clock.

The live model judges each answer. This module only stores the answer, moves the
level and picks the prepared version of the next question.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Literal, get_args

from ..shared_models import LEVELS, AnswerRecord, Judgment
from . import state

if TYPE_CHECKING:
    from ..shared_models import QuestionPlan
    from .state import InterviewUserdata

Outcome = Literal["next", "no_speech", "complete"]

_STEP = {"strong": 1, "average": 0, "weak": -1}


def is_leveled(plan: QuestionPlan) -> bool:
    return bool(plan.questions) and all(q.levels for q in plan.questions)


def skills(plan: QuestionPlan) -> list[str]:
    """What the plan tests, in order."""
    return list(dict.fromkeys(q.target_competency for q in plan.questions))


def next_difficulty(current: int, judgment: str | None) -> int:
    """Move at most one level. An unknown judgment keeps the level."""
    return max(1, min(len(LEVELS), current + _STEP.get(judgment or "", 0)))


def _spoken_answer(ud: InterviewUserdata, question_id: str) -> str:
    return " ".join(
        text
        for turn in ud.transcript
        if turn.get("role") == "user"
        and turn.get("question_id") == question_id
        and (text := (turn.get("text") or "").strip())
    )


def _ask(ud: InterviewUserdata, difficulty: int) -> None:
    """Make the current question the version at ``difficulty``."""
    question = state.current_question(ud)
    if question is None:
        return
    version = question.levels[difficulty - 1]
    question.text = version.text
    question.rubric = version.rubric
    question.difficulty = difficulty


def submit_answer(ud: InterviewUserdata, judgment: str, *, no_answer: bool = False) -> Outcome:
    """Store the spoken answer to the current question and move to the next one.

    With no speech since the question was asked, the first call changes nothing.
    A later call moves on only if ``no_answer`` confirms the silence.
    """
    question = state.current_question(ud)
    if question is None:
        return "complete"
    spoken = _spoken_answer(ud, question.id)
    if not spoken and not (no_answer and ud.silent_question_id == question.id):
        ud.silent_question_id = question.id
        return "no_speech"
    value = judgment.strip().lower()
    if spoken:
        ud.ctx.answers.append(
            AnswerRecord(
                question_id=question.id,
                transcript=spoken,
                started_at="",
                ended_at="",
                judgment=value if value in get_args(Judgment) else None,
            )
        )
    state.advance(ud)
    _ask(ud, next_difficulty(question.difficulty, value))
    return "complete" if state.is_complete(ud) else "next"


def reopen_question(ud: InterviewUserdata) -> None:
    """Go back to the question before: the candidate was not finished with it.

    What they said stays in the transcript, so the next submit stores both parts.
    """
    ud.ctx.cursor -= 1
    question = state.current_question(ud)
    ud.ctx.answers[:] = [a for a in ud.ctx.answers if question is None or a.question_id != question.id]


def recover_answers(ud: InterviewUserdata) -> int:
    """Keep an answer that was cut off by the end of the call, however short.

    Before the first answer is submitted, short speech is only a greeting, so the
    usual word limit still applies there.
    """
    if ud.ctx.cursor == 0:
        return state.reconstruct_answers(ud)
    return state.reconstruct_answers(ud, min_words=1)
