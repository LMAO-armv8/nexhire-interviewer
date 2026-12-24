"""``POST /api/prep`` — kick off the prep pipeline for a CV + JD + company.

Answers when the pipeline has finished, with the ``session_id`` and its status.
Work after the answer would stop on a host that sleeps between requests.

A caller may choose the ``session_id``. Then the request is safe to repeat: a
prepared session is returned as it is, and ``prep`` means that another request is
still working on it.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..core.deps import build_deps
from ..core.persistence.repository import SessionRefusedError
from ..core.validation import skill_list_problem
from ..prep import run_prep_for_session
from ..shared_models import PrepRequest, PrepResponse

router = APIRouter()

# Route-level size ceilings (Starlette imposes NO default body limit). Enforced
# here rather than as max_length on the shared contract models so the generated
# JSON Schemas stay in TS<->Pydantic parity. cv_url is generous because the
# offline path sends the whole CV as pasted text / a data: URL in this field.
_MAX_CV_URL_LEN = 2_000_000  # ~1.5MB data-URL CV
_MAX_JD_LEN = 200_000
_MAX_COMPANY_LEN = 500


@router.post("/api/prep", response_model=PrepResponse)
async def prep(req: PrepRequest) -> PrepResponse:
    if (
        len(req.cv_url) > _MAX_CV_URL_LEN
        or len(req.jd_text) > _MAX_JD_LEN
        or len(req.company) > _MAX_COMPANY_LEN
    ):
        raise HTTPException(status_code=413, detail="CV/JD/company input too large")
    if problem := skill_list_problem(req):
        raise HTTPException(status_code=422, detail=problem)
    deps = build_deps()
    if req.session_id:
        session_id = req.session_id
        try:
            claimed = await deps.repo.claim_session(session_id)
        except SessionRefusedError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    else:
        session_id = await deps.repo.create_session(req)
        claimed = True
    if claimed:
        await run_prep_for_session(session_id, req, deps)
    view = await deps.repo.get_session_view(session_id)
    # A session with questions is prepared, whatever happened to it later.
    status = "ready" if view and view.context else view.status if view else "error"
    return PrepResponse(session_id=session_id, status=status)
