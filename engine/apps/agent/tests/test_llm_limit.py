"""The provider's limit per minute, with the real SDK against a server that refuses requests."""

from __future__ import annotations

import asyncio
import json

import pytest

pytest.importorskip("aiohttp")
openai = pytest.importorskip("openai")

from aiohttp import web

from deepinterview_agent.core.adapters.llm import OllamaLLM
from deepinterview_agent.prep.leveled import _SkillQuestions
from deepinterview_agent.shared_models import LanguageMode

REPLY = LanguageMode(primary="en", mixed=True).model_dump()


def _ask(refusals: int, headers: dict[str, str], limit_wait: float = 90.0) -> tuple[int, object]:
    """Ask a server that refuses the first requests. Returns the number of requests and the result.

    The SDK's first request can take 10 seconds and more on Windows, so the limits are generous.
    """
    requests = 0

    async def chat(_req: web.Request) -> web.Response:
        nonlocal requests
        requests += 1
        if requests <= refusals:
            return web.json_response({"error": {"message": "Rate limit reached"}}, status=429, headers=headers)
        message = {"role": "assistant", "content": json.dumps(REPLY)}
        return web.json_response({"id": "1", "object": "chat.completion", "created": 1, "model": "m",
            "choices": [{"index": 0, "finish_reason": "stop", "message": message}]})

    async def run() -> object:
        app = web.Application()
        app.router.add_post("/v1/chat/completions", chat)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]  # type: ignore[union-attr]
        llm = OllamaLLM("k", "m", 90.0, base_url=f"http://127.0.0.1:{port}/v1", limit_wait_sec=limit_wait)
        try:
            return await llm.complete_json(system="s", user="u", schema=LanguageMode)
        except openai.RateLimitError as exc:
            return exc
        finally:
            await runner.cleanup()

    result = asyncio.run(run())
    return requests, result


def test_waits_for_the_limit_longer_than_the_sdk_does() -> None:
    requests, result = _ask(5, {"retry-after": "0.1"})
    assert result == LanguageMode(primary="en", mixed=True)
    assert requests == 6


@pytest.mark.parametrize("headers", [{"retry-after": "3600"}, {}])
def test_gives_up_when_the_limit_is_far_away_or_unknown(headers: dict[str, str]) -> None:
    requests, result = _ask(100, headers)
    assert isinstance(result, openai.RateLimitError)
    assert requests == 3  # The SDK's own tries. Asking again for better JSON would not help.


def test_gives_up_after_the_time_allowed() -> None:
    _, result = _ask(100, {"retry-after": "0.1"}, limit_wait=1.0)
    assert isinstance(result, openai.RateLimitError)


def test_questions_are_accepted_without_the_object_around_them() -> None:
    version = {"text": {"en": "Why?"}, "rubric": [{"criterion": "c", "weight": 1.0, "description": "d"}]}
    question = dict.fromkeys(("basic", "intermediate", "advanced", "expert"), version)
    assert _SkillQuestions.model_validate([question]) == _SkillQuestions(questions=[question])
