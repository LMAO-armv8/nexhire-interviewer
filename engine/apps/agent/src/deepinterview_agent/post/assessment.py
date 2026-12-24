"""The comparable result of a leveled interview: points, score and level reached."""

from __future__ import annotations

from typing import TYPE_CHECKING

from ..shared_models import LEVELS, Assessment, QuestionResult

if TYPE_CHECKING:
    from ..shared_models import CompetencyScore, InterviewContext

_FULL_SCORE = 5.0
# Lowest answer score that counts as having reached a level ("solid").
_REACHED_SCORE = 3.0


def build_assessment(ctx: InterviewContext, scores: dict[str, CompetencyScore]) -> Assessment:
    """Turn scores by question id into the assessment.

    The maximum is the best path from basic: 1, 2, 3, then 4 for each later question.
    It depends only on the number of questions, so it is equal for everyone.
    """
    planned = ctx.plan.questions
    results = []
    for question in planned[: ctx.cursor + 1]:
        scored = scores.get(question.id)
        score = scored.score if scored else 0.0
        results.append(
            QuestionResult(
                question_id=question.id,
                skill=question.target_competency,
                level=LEVELS[question.difficulty - 1],
                answered=scored is not None,
                score=score,
                points=round(score / _FULL_SCORE * question.difficulty, 2),
                evidence=scored.evidence if scored else "No answer was given.",
            )
        )
    points = round(sum(r.points for r in results), 2)
    max_points = sum(min(n, len(LEVELS)) for n in range(1, len(planned) + 1))
    reached = [LEVELS.index(r.level) for r in results if r.score >= _REACHED_SCORE]
    return Assessment(
        score=round(points / max_points * 100, 1),
        points=points,
        max_points=max_points,
        level_reached=LEVELS[max(reached)] if reached else None,
        finished=ctx.cursor >= len(planned),
        questions=results,
    )
