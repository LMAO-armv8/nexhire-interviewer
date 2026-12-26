"""Groq as the only model vendor: LLM, Whisper and Orpheus against a stand-in server.

The server enforces Groq's documented speech rules: known model, WAV only, a valid
key, and at most 200 characters per request.
"""

from __future__ import annotations

import asyncio
import io
import json
import wave

import pytest

pytest.importorskip("livekit.plugins.groq")

from aiohttp import ClientSession, web
from livekit import rtc
from livekit.agents import APIConnectOptions, llm
from livekit.plugins import groq

from deepinterview_agent import worker
from deepinterview_agent.core.adapters.llm import get_llm
from deepinterview_agent.core.config import Settings
from deepinterview_agent.groq_tts import (
    MAX_CHARS,
    LimitedSentenceTokenizer,
    split_text,
)

LONG = (
    "I can see on your resume that you rebuilt the payments service at your last company, "
    "moved it from a single server to a queue based design, and cut the failure rate, "
    "so could you walk me through how you decided on that design, what you measured first, "
    "and what you would change if you had to build it again today? Take your time."
)


def _settings(base: str, **kw) -> Settings:
    return Settings(
        _env_file=None, llm_provider="ollama", ollama_base_url=base, ollama_model="openai/gpt-oss-120b",
        ollama_model_live="openai/gpt-oss-20b", local_api_key="gsk_test", stt_provider="whisper",
        whisper_base_url=base, whisper_model="whisper-large-v3-turbo", tts_provider="groq",
        groq_api_key="gsk_test", **kw,
    )


def test_split_text_keeps_every_character_and_the_limit() -> None:
    for text in (LONG, "word " * 200, "x" * 950, "Short.", ""):
        parts = split_text(text)
        assert "".join(parts) == text
        assert all(len(p) <= MAX_CHARS for p in parts)
    assert all(len(p) <= MAX_CHARS for p in LimitedSentenceTokenizer().tokenize(LONG * 3))


def test_groq_voice_is_english_only_and_needs_a_key() -> None:
    s = _settings("http://x/v1", elevenlabs_api_key="e")
    assert isinstance(worker.build_tts(s, "en")._wrapped_tts, groq.TTS)
    assert not hasattr(worker.build_tts(s, "vi"), "_wrapped_tts")
    with pytest.raises(RuntimeError, match="GROQ_API_KEY"):
        worker._require_live_providers(Settings(_env_file=None, tts_provider="groq", groq_api_key=None))


def test_mixed_english_and_telugu() -> None:
    from types import SimpleNamespace

    from livekit.plugins import soniox

    from deepinterview_agent.live import interviewer
    from deepinterview_agent.post import prompts

    s = Settings(_env_file=None, stt_provider="soniox", soniox_api_key="k", stt_language_hints="en, te")
    stt = worker.build_stt(s, "en", mixed=True)
    assert isinstance(stt, soniox.STT)
    assert stt._params.language_hints == ["en", "te"]
    assert stt._params.context is None
    assert worker.build_stt(s, "en", terms=["Python", "SQL"])._params.context.terms == ["Python", "SQL"]
    # Pauses for thought do not end an answer.
    assert worker.build_turn_handling("en", leveled=True)["endpointing"] == {"min_delay": 1.5, "max_delay": 5.0}

    def ud(mixed: bool):
        return SimpleNamespace(ctx=SimpleNamespace(plan=SimpleNamespace(language_mode=SimpleNamespace(primary="en", mixed=mixed))))

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(interviewer.state, "compact_summary", lambda _: "")
        mp.setattr(interviewer.state, "current_question", lambda _: None)
        assert "simple English" in interviewer.build_instructions(ud(True))
        assert "simple English" not in interviewer.build_instructions(ud(False))
    assert "Never lower a score for grammar" in prompts.verify_score_prompts("x", "y", 2.0)[0]


def test_all_three_stages_speak_to_groq() -> None:
    asyncio.run(_talk_to_groq())


async def _talk_to_groq() -> None:
    spoken: list[str] = []
    seen: dict[str, dict] = {}

    def check(req: web.Request) -> None:
        if req.headers.get("Authorization") != "Bearer gsk_test":
            raise web.HTTPUnauthorized()

    async def speech(req: web.Request) -> web.Response:
        check(req)
        b = await req.json()
        if b["model"] != "canopylabs/orpheus-v1-english" or b["response_format"] != "wav" or len(b["input"]) > 200:
            raise web.HTTPBadRequest()
        spoken.append(b["input"])
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(48000)
            w.writeframes(b"\x01\x00" * 24000)
        return web.Response(body=buf.getvalue(), content_type="audio/wav")

    async def transcribe(req: web.Request) -> web.Response:
        check(req)
        form = await req.post()
        seen["stt"] = {k: v for k, v in form.items() if isinstance(v, str)}
        return web.json_response({"text": "I led the migration."})

    async def chat(req: web.Request) -> web.StreamResponse:
        check(req)
        b = await req.json()
        if not b.get("stream"):
            seen["prep"] = b
            return web.json_response({"id": "1", "object": "chat.completion", "created": 1, "model": b["model"],
                "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": '{"session_id": "s1", "status": "ready"}'}}]})
        seen["live"] = b
        res = web.StreamResponse(headers={"content-type": "text/event-stream"})
        await res.prepare(req)
        chunk = {"id": "1", "object": "chat.completion.chunk", "created": 1, "model": b["model"], "choices": [{"index": 0, "delta": {"role": "assistant", "content": "Tell me more."}, "finish_reason": "stop"}]}
        await res.write(f"data: {json.dumps(chunk)}\n\ndata: [DONE]\n\n".encode())
        return res

    app = web.Application()
    app.router.add_post("/v1/audio/speech", speech)
    app.router.add_post("/v1/audio/transcriptions", transcribe)
    app.router.add_post("/v1/chat/completions", chat)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    base = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}/v1"
    s = _settings(base)
    once = APIConnectOptions(max_retry=0, timeout=5)
    try:
        # Resume planning and scoring.
        from deepinterview_agent.shared_models import PrepResponse

        assert (await get_llm(s).complete_json(system="x", user="y", schema=PrepResponse)).session_id == "s1"
        assert seen["prep"]["model"] == "openai/gpt-oss-120b"
        assert seen["prep"]["response_format"] == {"type": "json_object"}

        # Live replies.
        ctx = llm.ChatContext.empty()
        ctx.add_message(role="user", content="hi")
        text = ""
        async with worker.build_llm(s).chat(chat_ctx=ctx, conn_options=once) as stream:
            async for c in stream:
                text += (c.delta.content or "") if c.delta else ""
        assert text == "Tell me more."
        assert seen["live"]["model"] == "openai/gpt-oss-20b"

        # Candidate speech to text.
        frame = rtc.AudioFrame(b"\x00\x00" * 16000, 16000, 1, 16000)
        event = await worker.build_stt(s, "en", vad=object())._stt.recognize(frame, conn_options=once)
        assert event.alternatives[0].text == "I led the migration."
        assert seen["stt"]["model"] == "whisper-large-v3-turbo"

        # A question longer than Groq accepts in one request.
        async with ClientSession() as http:
            voice = worker.build_tts(s, "en")
            voice._wrapped_tts._opts.base_url = base
            voice._wrapped_tts._session = http
            seconds = 0.0
            async with voice.stream(conn_options=once) as stream:
                for i in range(0, len(LONG), 7):
                    stream.push_text(LONG[i : i + 7])
                stream.end_input()
                async for audio in stream:
                    seconds += audio.frame.duration
        assert len(spoken) >= 2
        assert " ".join(spoken) == LONG
        assert seconds == pytest.approx(0.5 * len(spoken), abs=0.05)
    finally:
        await runner.cleanup()
