"""The engine behind another server: access, the caller's session ids, CV links, storage.

The storage tests run against memory, and against PostgreSQL when
``ENGINE_TEST_DATABASE_URL`` and ``ENGINE_TEST_SESSION_IDS`` (one unused id per
test) are set. The integration tests of apps/api set them.
"""

from __future__ import annotations

import asyncio
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from deepinterview_agent.app import create_app
from deepinterview_agent.core.adapters.mock import build_mock
from deepinterview_agent.core.config import get_settings
from deepinterview_agent.core.deps import build_deps
from deepinterview_agent.core.logging import get_logger
from deepinterview_agent.core.persistence import repository
from deepinterview_agent.core.persistence.repository import MemoryRepository, PostgresRepository
from deepinterview_agent.prep.cv_extract import UNREADABLE_WARNING
from deepinterview_agent.shared_models import AnswerRecord, InterviewContext, ScoreCard

RESUME = "Asha Rao, backend engineer with six years of Python and SQL at two payment companies."


def body(**changes) -> dict:
    return {
        "cv_url": RESUME,
        "jd_text": "Build and run our services.",
        "company": "Acme",
        "language_mode": {"primary": "en", "mixed": True},
        "skills": ["SQL", "Python"],
        "questions_per_skill": 2,
        "session_id": str(uuid4()),
        "candidate_name": "Asha Rao",
        "job_title": "Backend engineer",
        **changes,
    }


def prep(**changes) -> tuple[dict, repository._SessionRow | None]:
    answer = TestClient(create_app()).post("/api/prep", json=body(**changes)).json()
    return answer, build_deps().repo._rows.get(answer.get("session_id"))


@pytest.fixture
def files(monkeypatch):
    """A file server on this computer that the engine may read from."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            found = {"/resume": RESUME.encode(), "/scan": b"%PDF-1.4 no text"}.get(self.path)
            self.send_response(200 if found else 404)
            self.send_header("content-type", "application/pdf" if self.path == "/scan" else "text/plain")
            self.end_headers()
            self.wfile.write(found or b"")

        def log_message(self, *args) -> None: ...

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    monkeypatch.setattr(get_settings(), "cv_origins", f"https://files.example, {origin}/")
    yield origin
    server.shutdown()


# --- access --------------------------------------------------------------------


def test_every_route_with_data_needs_the_secret(monkeypatch) -> None:
    answer, _ = prep()
    monkeypatch.setattr(get_settings(), "internal_api_secret", "test-secret")
    app = create_app()
    client = TestClient(app)
    for path in (f"/api/session/{answer['session_id']}", "/api/traces", "/api/traces/tr_1"):
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers={"X-Internal-Secret": "wrong"}).status_code == 401, path
    allowed = client.get(
        f"/api/session/{answer['session_id']}", headers={"X-Internal-Secret": "test-secret"}
    )
    assert allowed.json()["status"] == "ready"
    # Nothing added later may be left open.
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            status = client.request(method, path.replace("{", "").replace("}", ""), json={}).status_code
            assert status == (200 if path == "/health" else 401), path


def test_a_database_without_a_secret_does_not_start(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "engine_database_url", "postgres://localhost/x")
    monkeypatch.setattr(get_settings(), "internal_api_secret", None)
    with pytest.raises(RuntimeError, match="INTERNAL_API_SECRET"):
        create_app()


# --- preparing with the caller's id ----------------------------------------------


def test_prep_answers_when_the_questions_are_ready() -> None:
    answer, row = prep()
    assert answer["status"] == "ready"
    assert len(row.context["plan"]["questions"]) == 4
    assert row.context["candidate"]["name"] == "Asha Rao"
    assert (row.context["job"]["title"], row.context["job"]["company_name"]) == ("Backend engineer", "Acme")


def test_a_repeated_request_keeps_the_questions() -> None:
    first, row = prep()
    again, same = prep(session_id=first["session_id"], skills=["Java"], questions_per_skill=4)
    assert again == first
    assert same is row
    assert row.context["plan"]["questions"][0]["target_competency"] == "SQL"


def test_a_parallel_request_waits_and_an_old_one_is_replaced(monkeypatch) -> None:
    repo = build_deps().repo
    session_id = str(uuid4())
    assert asyncio.run(repo.claim_session(session_id))
    assert prep(session_id=session_id)[0]["status"] == "prep"
    monkeypatch.setattr(repository, "_PREP_LIMIT_SEC", 0)
    assert prep(session_id=session_id)[0]["status"] == "ready"


# --- CV links ------------------------------------------------------------------


def test_a_link_to_an_allowed_place_is_read(files) -> None:
    answer, row = prep(cv_url=f"{files}/resume")
    assert answer["status"] == "ready"
    assert UNREADABLE_WARNING not in row.warnings


@pytest.mark.parametrize("url", ["{files}/missing", "https://example.com/cv", "http://127.0.0.1:1/cv"])
def test_a_file_that_cannot_be_fetched_is_an_error_to_retry(files, url: str) -> None:
    answer, row = prep(cv_url=url.format(files=files))
    assert (answer["status"], row.context) == ("error", None)
    retried, _ = prep(session_id=answer["session_id"], cv_url=f"{files}/resume")
    assert retried["status"] == "ready"


def test_an_unreadable_resume_leaves_an_interview_about_the_job(files) -> None:
    answer, row = prep(cv_url=f"{files}/scan", jd_text="Job.")
    assert answer["status"] == "ready"
    assert UNREADABLE_WARNING in row.warnings
    assert (row.context["candidate"]["name"], row.context["candidate"]["skills"]) == ("Asha Rao", [])


# --- an interview that starts again ------------------------------------------------


def test_a_call_without_answers_can_be_repeated_but_a_scored_one_cannot() -> None:
    answer, row = prep()
    client = TestClient(create_app())
    path = f"/api/session/{answer['session_id']}/live-result"
    result = {"context": row.context, "transcript": []}
    assert client.post(path, json={**result, "status": "no_answers"}).status_code == 200
    assert row.status == "no_answers"
    assert client.post(path, json=result).status_code == 200
    assert row.status == "ready"
    row.status = "complete"
    assert client.post(path, json=result).status_code == 409


# --- storage -------------------------------------------------------------------

_DATABASE = os.environ.get("ENGINE_TEST_DATABASE_URL")
_IDS = [i for i in os.environ.get("ENGINE_TEST_SESSION_IDS", "").split(",") if i]


@pytest.fixture(params=["memory", "postgres"])
def store(request):
    if request.param == "memory":
        return MemoryRepository(), str(uuid4())
    if not _DATABASE:
        pytest.skip("no database")
    return PostgresRepository(_DATABASE), _IDS.pop()


def test_storage_keeps_a_session(store) -> None:
    repo, session_id = store
    context, card = build_mock(InterviewContext), build_mock(ScoreCard)
    answer = AnswerRecord(question_id="q1", transcript="An answer.", started_at="", ended_at="")

    async def run() -> None:
        assert await repo.get_session_view(session_id) is None
        assert await repo.claim_session(session_id)
        assert not await repo.claim_session(session_id)
        assert (await repo.get_session_view(session_id)).status == "prep"
        assert await repo.load_context(session_id) is None
        for step in ("cv_analysis", "cv_analysis", "jd_analysis"):
            await repo.mark_progress(session_id, step)
        await repo.add_warnings(session_id, ["one", "two"])
        await repo.add_warnings(session_id, ["two", "three"])
        await repo.save_context(session_id, context)
        await repo.append_answer(session_id, answer)
        await repo.save_transcript(session_id, [{"role": "user", "text": "\u0c28\u0c2e\u0c38\u0c4d\u0c24\u0c47"}])
        await repo.save_scorecard(session_id, card)
        await repo.update_status(session_id, "ready")
        view = await repo.get_session_view(session_id)
        assert (view.session_id, view.status) == (session_id, "ready")
        assert (view.progress, view.prep_warnings) == (["cv_analysis", "jd_analysis"], ["one", "two", "three"])
        assert view.context.answers == [*context.answers, answer]
        assert view.scorecard == card
        assert await repo.load_context(session_id) == view.context
        assert not await repo.claim_session(session_id)

    asyncio.run(run())


def test_storage_lets_a_failed_or_dead_attempt_start_again(store, monkeypatch) -> None:
    repo, session_id = store

    async def run() -> None:
        assert await repo.claim_session(session_id)
        await repo.add_warnings(session_id, ["old"])
        await repo.update_status(session_id, "error")
        assert sorted(await asyncio.gather(*(repo.claim_session(session_id) for _ in range(5)))) == [False] * 4 + [True]
        assert (await repo.get_session_view(session_id)).prep_warnings == []
        monkeypatch.setattr(repository, "_PREP_LIMIT_SEC", 0)
        await asyncio.sleep(0.05)
        assert await repo.claim_session(session_id)

    asyncio.run(run())


@pytest.mark.skipif(not _DATABASE, reason="no database")
def test_postgres_refuses_an_unknown_interview() -> None:
    repo = PostgresRepository(_DATABASE)

    async def run() -> None:
        for session_id in (str(uuid4()), "nonsense"):
            assert await repo.get_session_view(session_id) is None
            with pytest.raises(repository.SessionRefusedError):
                await repo.claim_session(session_id)

    asyncio.run(run())


def test_the_link_to_a_resume_is_not_logged(caplog: pytest.LogCaptureFixture) -> None:
    get_logger("x")
    with caplog.at_level("INFO"), httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200))) as client:
        client.get("https://storage.example/cv?signature=1")
    assert "signature" not in caplog.text
