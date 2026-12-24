"""FastAPI application factory for the DeepInterview agent API.

Exposes a health check plus the prep and score routers. ``main()`` runs the app
under uvicorn on the configured port.
"""

from __future__ import annotations

from fastapi import Depends, FastAPI

from .api import coach as coach_api
from .api import kb as kb_api
from .api import prep as prep_api
from .api import score as score_api
from .api import session as session_api
from .api import traces as traces_api
from .api.auth import require_internal_secret
from .core.config import get_settings
from .core.observability import init_observability


def create_app() -> FastAPI:
    # Sync Settings (.env + env) into the tracer + Sentry/Langfuse once per
    # process. Idempotent; a no-op for hosted providers without keys, while
    # local JSONL tracing works out of the box (TRACE_ENABLED=0 disables).
    settings = get_settings()
    init_observability(settings)
    if settings.engine_database_url and not settings.internal_api_secret:
        raise RuntimeError("INTERNAL_API_SECRET is required when ENGINE_DATABASE_URL is set")

    app = FastAPI(title="DeepInterview Agent API")

    @app.get("/health")
    async def health() -> dict[str, bool]:
        return {"ok": True}

    # Every router with interview data is gated by the internal secret (a no-op
    # unless INTERNAL_API_SECRET is set).
    guarded = [Depends(require_internal_secret)]
    app.include_router(prep_api.router, dependencies=guarded)
    app.include_router(score_api.router, dependencies=guarded)
    app.include_router(coach_api.router, dependencies=guarded)
    app.include_router(kb_api.router, dependencies=guarded)
    app.include_router(session_api.router, dependencies=guarded)
    app.include_router(traces_api.router, dependencies=guarded)
    return app


app = create_app()


def main() -> None:
    import uvicorn

    settings = get_settings()
    uvicorn.run(app, host="0.0.0.0", port=settings.agent_api_port)


if __name__ == "__main__":
    main()
