"""Stands in for the three outside services: language model, speech to text and voice.

Run it as ``python tests/services.py PORT``. It speaks the OpenAI shape, so the engine
reaches it through its settings for local providers, and the answers are always the
same. ``POST /control`` with ``{"broken": true}`` makes the language model fail, and with
``{"limited": 5}`` it refuses the next 5 requests like a limit per minute.
"""

from __future__ import annotations

import json
import math
import re
import struct
import sys

from aiohttp import web

from deepinterview_agent import shared_models
from deepinterview_agent.core.adapters.mock import build_mock
from deepinterview_agent.post.report import _ReportNarrative
from deepinterview_agent.post.verifier import _Verdict

TONE_HZ = 440
_RATE = 24_000
_state = {"broken": False, "limited": 0, "heard": 0}


def _structured(system: str, user: str) -> dict:
    """A valid reply for the JSON schema at the end of the prompt."""
    schema, _ = json.JSONDecoder().raw_decode(system.split("no commentary):\n", 1)[1])
    title = schema["title"]
    if title == "_SkillQuestions":
        skill = re.search(r"SKILL: (.+)", user)[1]

        def version(number: int, level: str) -> dict:
            rubric = [{"criterion": skill, "weight": 1.0, "description": "Explains it."}]
            return {"text": {"en": f"{skill} question {number}, {level}?"}, "rubric": rubric}

        levels = ("basic", "intermediate", "advanced", "expert")
        return {"questions": [{lv: version(n, lv) for lv in levels} for n in range(1, 13)]}
    if title == "CandidateProfile":
        # The resumes of the tests name their skills like this: "Skills: SQL, Python".
        listed = re.search(r"Skills: ([^\n]+)", user)
        skills = [s.strip() for s in listed[1].split(",")] if listed else []
        return {**build_mock(shared_models.CandidateProfile).model_dump(), "skills": skills}
    if title == "_PickedSkills":
        return {"skills": re.findall(r"^- (.+)$", user.split("\n\nRESUME:")[0], re.MULTILINE)}
    if title == "CompetencyScore":
        return {"competency": "x", "score": 4.0, "evidence": "Explains it.", "level": "strong"}
    if title == "_Verdict":
        return {"justified": True, "adjusted_score": 4.0, "reason": "Fits."}
    own = {"_ReportNarrative": _ReportNarrative, "_Verdict": _Verdict}
    return build_mock(own.get(title) or getattr(shared_models, title)).model_dump()


def _spoken(messages: list[dict], tools: set[str]) -> tuple[str, str | None, dict]:
    """The interviewer's next words, and the tool that it calls."""
    last = messages[-1]
    text = last.get("content") or ""
    if isinstance(text, list):
        text = " ".join(part.get("text", "") for part in text)
    if last["role"] == "tool":
        question = re.search(r"Next question: (.+)", text)
        return (f"Thank you. {question[1]}" if question else "Take your time."), None, {}
    if last["role"] == "user" and "Do not call any tools yet" not in text:
        if "start_questions" in tools:
            return "", "start_questions", {}
        return "", "submit_answer", {"judgment": "strong"}
    question = re.search(r"stop: (.+?)\. Do not call", text, re.DOTALL)
    greeting = "Welcome back." if "is back" in text else "Nice to meet you."
    return f"{greeting} {question[1] if question else ''}", None, {}


async def chat(req: web.Request) -> web.StreamResponse:
    if _state["broken"]:
        raise web.HTTPServiceUnavailable()
    if _state["limited"]:
        _state["limited"] -= 1
        raise web.HTTPTooManyRequests()
    body = await req.json()
    base = {"id": "1", "created": 1, "model": body["model"]}
    if not body.get("stream"):
        prompts = [m["content"] for m in body["messages"]]
        structured = "response_format" in body
        content = json.dumps(_structured(*prompts)) if structured else "A good answer."
        message = {"role": "assistant", "content": content}
        return web.json_response(
            {**base, "object": "chat.completion", "choices": [{"index": 0, "finish_reason": "stop", "message": message}]}
        )
    text, tool, arguments = _spoken(body["messages"], {t["function"]["name"] for t in body.get("tools", [])})
    delta: dict = {"role": "assistant", "content": text}
    if tool:
        function = {"name": tool, "arguments": json.dumps(arguments)}
        delta["tool_calls"] = [{"index": 0, "id": f"call_{len(body['messages'])}", "type": "function", "function": function}]
    res = web.StreamResponse(headers={"content-type": "text/event-stream"})
    await res.prepare(req)
    for choice in (
        {"index": 0, "delta": delta, "finish_reason": None},
        {"index": 0, "delta": {}, "finish_reason": "tool_calls" if tool else "stop"},
    ):
        await res.write(f"data: {json.dumps({**base, 'object': 'chat.completion.chunk', 'choices': [choice]})}\n\n".encode())
    await res.write(b"data: [DONE]\n\n")
    return res


async def transcribe(req: web.Request) -> web.Response:
    await req.post()
    _state["heard"] += 1
    return web.json_response({"text": f"Answer {_state['heard']}. First I look at the query plan."})


async def speech(req: web.Request) -> web.Response:
    await req.json()
    tone = (int(9000 * math.sin(2 * math.pi * TONE_HZ * i / _RATE)) for i in range(_RATE))
    return web.Response(body=b"".join(struct.pack("<h", v) for v in tone), content_type="audio/pcm")


async def control(req: web.Request) -> web.Response:
    _state.update(await req.json())
    return web.json_response(_state)


def main() -> None:
    app = web.Application(client_max_size=20_000_000)
    app.router.add_post("/v1/chat/completions", chat)
    app.router.add_post("/v1/audio/transcriptions", transcribe)
    app.router.add_post("/v1/audio/speech", speech)
    app.router.add_post("/control", control)
    web.run_app(app, host="127.0.0.1", port=int(sys.argv[1]), print=None)


if __name__ == "__main__":
    main()
