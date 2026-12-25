"""How prompts name the job of an interview."""

from __future__ import annotations

from ..shared_models import JobSpec


def role_text(job: JobSpec) -> str:
    """The title, level and company. An interview about the CV has no job."""
    if not job.title:
        return "no job; this interview is about the skills in the resume"
    return f"{job.title} ({job.seniority}) at {job.company_name}"
