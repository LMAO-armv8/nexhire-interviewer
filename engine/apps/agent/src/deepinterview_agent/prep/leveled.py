"""Question plan with fixed skills, every question ready at four levels.

The model writes only the wording and the rubrics. Order, count, ids and levels are
set here. The skills come from the request. Only an interview without a job takes
them from the CV, see ``with_skills_from_cv``.
"""

from __future__ import annotations

import asyncio
import math
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel, ConfigDict, model_validator

from ..core.logging import get_logger
from ..core.validation import MAX_SKILL_LEN, MIN_QUESTIONS
from ..shared_models import (
    LEVELS,
    LocalizedText,
    PlannedQuestion,
    QuestionLevel,
    QuestionPlan,
    RubricItem,
)
from .prompts import leveled_questions_prompts, pick_skills_prompts

if TYPE_CHECKING:
    from ..core.deps import Deps
    from ..shared_models import CandidateProfile, JobSpec, PrepRequest

log = get_logger(__name__)

_MAX_CONCURRENT_SKILLS = 4


class _Version(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: LocalizedText
    rubric: list[RubricItem]


class _Question(BaseModel):
    model_config = ConfigDict(extra="forbid")
    basic: _Version
    intermediate: _Version
    advanced: _Version
    expert: _Version


class _SkillQuestions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[_Question]

    @model_validator(mode="before")
    @classmethod
    def _accept_the_list_alone(cls, value: Any) -> Any:
        """Some replies leave out the object around the list."""
        return {"questions": value} if isinstance(value, list) else value


# One part of a skill per question, so generic questions never repeat. There is
# one for each question that a request may ask for on a single skill.
_GENERIC_TOPICS = (
    "everyday use",
    "common mistakes",
    "finding and fixing problems",
    "checking that the work is correct",
    "choosing the right tools",
    "working with other people",
    "handling a change in requirements",
    "saving time",
    "reducing risk",
    "planning the work",
    "explaining it to others",
    "learning something new",
)
_GENERIC_TEXT = {
    "basic": "Let us talk about {skill} and {topic}. What are the main things to know?",
    "intermediate": (
        "Let us talk about {skill} and {topic}. Tell me about a real task. What did you do?"
    ),
    "advanced": (
        "Let us talk about {skill} and {topic}. Tell me about a hard problem. "
        "What options did you compare, and why did you choose one?"
    ),
    "expert": (
        "Let us talk about {skill} and {topic}. If you set the rules for a whole team, "
        "what would you decide, and what could go wrong?"
    ),
}
_GENERIC_RUBRIC = {
    "basic": "Names correct main ideas and gives a simple example.",
    "intermediate": "Describes a real task, the steps taken and the result.",
    "advanced": "Explains a hard problem, compares options and justifies the choice.",
    "expert": "Makes clear decisions for a team, with trade-offs and failure cases.",
}


def _generic_versions(skill: str, index: int) -> list[QuestionLevel]:
    topic = _GENERIC_TOPICS[index % len(_GENERIC_TOPICS)]
    return [
        QuestionLevel(
            level=level,
            text={"en": _GENERIC_TEXT[level].format(skill=skill, topic=topic)},
            rubric=[
                RubricItem(
                    criterion=f"Knowledge of {skill}",
                    weight=1.0,
                    description=_GENERIC_RUBRIC[level],
                )
            ],
        )
        for level in LEVELS
    ]


async def _skill_versions(
    skill: str,
    count: int,
    req: PrepRequest,
    candidate: CandidateProfile,
    job: JobSpec,
    deps: Deps,
) -> list[list[QuestionLevel]]:
    """Write ``count`` questions for one skill, or raise if the reply is unusable."""
    system, user = leveled_questions_prompts(
        skill=skill,
        count=count,
        candidate=candidate,
        job=job,
        jd_text=req.jd_text,
        language_mode=req.language_mode,
    )
    reply = await deps.llm.complete_json(system=system, user=user, schema=_SkillQuestions)
    if len(reply.questions) < count:
        raise ValueError(f"expected {count} questions, got {len(reply.questions)}")
    result = []
    for question in reply.questions[:count]:
        versions = [(level, getattr(question, level)) for level in LEVELS]
        if not all(v.rubric and v.text["en"].strip() for _, v in versions):
            raise ValueError("a question has no text or no rubric")
        result.append(
            [QuestionLevel(level=level, text=v.text, rubric=v.rubric) for level, v in versions]
        )
    return result


class NoSkillsError(Exception):
    """The CV has no skill that an interview could test."""


class _PickedSkills(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skills: list[str]


async def with_skills_from_cv(
    req: PrepRequest, candidate: CandidateProfile, cv_text: str, deps: Deps
) -> PrepRequest:
    """The same request with skills from the CV. Fewer skills get more questions each."""
    known = {}
    for skill in candidate.skills:
        name = " ".join(skill.split())
        if 0 < len(name) <= MAX_SKILL_LEN:
            known.setdefault(name.casefold(), name)
    if not known:
        raise NoSkillsError
    system, user = pick_skills_prompts(req.skills_from_cv, list(known.values()), cv_text)
    reply = await deps.llm.complete_json(system=system, user=user, schema=_PickedSkills)
    # Only names from the list, so the model cannot bring in a skill of its own.
    picked = dict.fromkeys(" ".join(skill.split()).casefold() for skill in reply.skills)
    skills = [known[name] for name in picked if name in known][: req.skills_from_cv]
    if not skills:
        raise NoSkillsError
    total = req.skills_from_cv * req.questions_per_skill
    count = max(total // len(skills), math.ceil(MIN_QUESTIONS / len(skills)))
    return req.model_copy(update={"skills": skills, "questions_per_skill": count})


async def plan_leveled(
    req: PrepRequest,
    candidate: CandidateProfile,
    job: JobSpec,
    deps: Deps,
) -> tuple[QuestionPlan, list[str]]:
    """Return the plan and any warnings. Never fails because of the model."""
    skills = [" ".join(skill.split()) for skill in req.skills]
    count = req.questions_per_skill
    limit = asyncio.Semaphore(_MAX_CONCURRENT_SKILLS)
    warnings: list[str] = []

    async def for_skill(skill: str) -> list[list[QuestionLevel]]:
        async with limit:
            try:
                return await _skill_versions(skill, count, req, candidate, job, deps)
            except Exception as exc:  # noqa: BLE001 - one skill must not stop the plan
                log.warning("leveled plan: generic questions for %r (%s)", skill, exc)
                warnings.append(f"Could not write questions for {skill}; used generic ones.")
                return [_generic_versions(skill, i) for i in range(count)]

    by_skill = await asyncio.gather(*(for_skill(skill) for skill in skills))
    slots = [
        (skill, versions[turn])
        for turn in range(count)
        for skill, versions in zip(skills, by_skill, strict=True)
    ]
    questions = [
        PlannedQuestion(
            id=f"q{position}",
            section="technical",
            text=versions[0].text,
            difficulty=1,
            rubric=versions[0].rubric,
            followups=[],
            target_competency=skill,
            levels=versions,
        )
        for position, (skill, versions) in enumerate(slots, start=1)
    ]
    plan = QuestionPlan(
        sections_order=["technical"],
        questions=questions,
        time_budget_min=15,
        language_mode=req.language_mode,
    )
    return plan, warnings
