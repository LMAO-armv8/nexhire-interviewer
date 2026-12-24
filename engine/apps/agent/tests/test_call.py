"""The real worker in real calls on a real LiveKit server.

Only the language model, speech to text and voice are stand-ins (``services.py``).
Needs ``LIVEKIT_URL``, ``LIVEKIT_API_KEY`` and ``LIVEKIT_API_SECRET``; the integration
tests of apps/api set them.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import socket
import subprocess
import sys
import time
import wave
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import psutil
import pytest

if not os.environ.get("LIVEKIT_URL"):
    pytest.skip("no LiveKit server", allow_module_level=True)

from livekit import api, rtc

HERE = Path(__file__).parent
AGENT = f"test-{uuid4()}"
RATE = 16_000
FRAME = RATE // 50
CLOSED = (rtc.DisconnectReason.ROOM_DELETED, rtc.DisconnectReason.ROOM_CLOSED)


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


async def until(check, label: str, seconds: float = 45):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        with contextlib.suppress(httpx.TransportError):
            if found := await check():
                return found
        await asyncio.sleep(0.2)
    raise AssertionError(f"{label}: not within {seconds} seconds")


class Engine:
    """The engine's API and worker, and the stand-ins, as programs of their own."""

    def __init__(self) -> None:
        self.services = f"http://127.0.0.1:{_free_port()}"
        port = _free_port()
        self.api = f"http://127.0.0.1:{port}"
        local = f"{self.services}/v1"
        self.env = {
            **os.environ,
            "INTERNAL_API_SECRET": "test", "AGENT_API_URL": self.api,
            "AGENT_API_PORT": str(port), "LIVEKIT_AGENT_NAME": AGENT,
            "LLM_PROVIDER": "ollama", "OLLAMA_BASE_URL": local, "STT_PROVIDER": "whisper",
            "WHISPER_BASE_URL": local, "TTS_PROVIDER": "kokoro", "KOKORO_BASE_URL": local,
            "TRANSCRIPT_FLUSH_INTERVAL_SEC": "1", "TRACE_ENABLED": "0", "PYTHONUTF8": "1",
        }
        self.log = open(os.environ.get("ENGINE_TEST_LOG", os.devnull), "w")  # noqa: SIM115
        self.programs = [
            self._run(str(HERE / "services.py"), self.services.rsplit(":", 1)[1]),
            self._run("-m", "deepinterview_agent.app"),
        ]
        self.start_worker()

    def _run(self, *args: str) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, *args], env=self.env, stdout=self.log, stderr=self.log)

    def start_worker(self) -> None:
        self.worker = self._run("-m", "deepinterview_agent.worker", "dev", "--no-reload")
        self.worker_info = psutil.Process(self.worker.pid)

    def stop_worker(self) -> None:
        """Stop it at once, with the processes of its calls. Nothing can be saved."""
        family = [self.worker_info, *self.worker_info.children(recursive=True)]
        for process in family:
            with contextlib.suppress(psutil.NoSuchProcess):
                process.kill()
        self.worker.wait()

    def close(self) -> None:
        self.stop_worker()
        for program in self.programs:
            program.kill()
            program.wait()

    def broken(self, value: bool) -> None:
        httpx.post(f"{self.services}/control", json={"broken": value}).raise_for_status()

    async def request(self, method: str, path: str, body: dict | None = None) -> httpx.Response:
        async with httpx.AsyncClient(base_url=self.api, headers={"X-Internal-Secret": "test"}, timeout=30) as client:
            return await client.request(method, path, json=body)

    async def session(self, session_id: str) -> dict:
        return (await self.request("GET", f"/api/session/{session_id}")).json()

    async def prepare(self) -> str:
        async def ready() -> bool:
            async with httpx.AsyncClient() as client:
                await client.get(self.services)
            return (await self.request("GET", "/health")).is_success

        await until(ready, "engine")
        reply = (await self.request("POST", "/api/prep", {
            "session_id": str(uuid4()), "candidate_name": "Asha Rao", "job_title": "Backend engineer",
            "cv_url": "Backend engineer with six years of Python and SQL.", "jd_text": "Build our services.",
            "company": "Acme", "language_mode": {"primary": "en", "mixed": True},
            "skills": ["SQL", "Python"], "questions_per_skill": 2,
        })).json()
        assert reply.get("status") == "ready", reply
        return reply["session_id"]


@pytest.fixture(scope="module")
def engine():
    running = Engine()
    yield running
    running.close()


class Candidate:
    """A candidate with a headset: always sends sound, and speaks on request."""

    def __init__(self, session_id: str, wait: int) -> None:
        self.session_id, self.wait, self.name = session_id, wait, f"interview-{session_id}"
        self.closed: int | None = None

    async def join(self) -> Candidate:
        """Join, and start again like the page does if no interviewer comes."""
        for _ in range(4):
            await self._connect()
            with contextlib.suppress(AssertionError):
                await until(self.with_interviewer, "interviewer joins", 15)
                return self
            await self.close_room()
            await self.leave()
        raise AssertionError("no interviewer")

    async def with_interviewer(self) -> bool:
        return bool(self.room.remote_participants)

    async def close_room(self) -> None:
        """Our API does this when the candidate finishes or an interviewer is missing."""
        async with api.LiveKitAPI() as livekit:
            await livekit.room.delete_room(api.DeleteRoomRequest(room=self.name))

    async def _connect(self) -> None:
        token = (
            api.AccessToken()
            .with_identity("candidate")
            .with_ttl(timedelta(minutes=1))
            .with_grants(api.VideoGrants(room_join=True, room=self.name, can_publish_sources=["microphone"]))
            .with_room_config(api.RoomConfiguration(
                departure_timeout=self.wait,
                agents=[api.RoomAgentDispatch(agent_name=AGENT, metadata=json.dumps({"session_id": self.session_id}))],
            ))
        )
        self.room, self.closed, self.heard, self.state = rtc.Room(), None, 0, None
        self.room.on("disconnected", lambda reason: setattr(self, "closed", reason))
        self.spoke = asyncio.Queue()
        self.room.on("participant_attributes_changed", self._interviewer_changed)
        self.room.on("track_subscribed", lambda track, *_: asyncio.ensure_future(self._listen(track)))
        await self.room.connect(os.environ["LIVEKIT_URL"], token.to_jwt())
        self.source = rtc.AudioSource(RATE, 1)
        self.speech = b""
        track = rtc.LocalAudioTrack.create_audio_track("microphone", self.source)
        await self.room.local_participant.publish_track(
            track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
        )
        self.sending = asyncio.ensure_future(self._send())

    async def leave(self) -> None:
        self.sending.cancel()
        await self.room.disconnect()

    async def _send(self) -> None:
        while True:
            piece, self.speech = self.speech[: FRAME * 2], self.speech[FRAME * 2 :]
            await self.source.capture_frame(rtc.AudioFrame(piece.ljust(FRAME * 2, b"\0"), RATE, 1, FRAME))

    async def _listen(self, track: rtc.Track) -> None:
        async for event in rtc.AudioStream(track):
            self.heard += max(event.frame.data) > 2000

    def _interviewer_changed(self, changed: dict, who: rtc.Participant) -> None:
        state = changed.get("lk.agent.state")
        if self.state == "speaking" and state == "listening":
            self.spoke.put_nowait(True)
        self.state = state or self.state

    async def asked(self) -> None:
        """Wait until the interviewer has spoken and now listens."""
        await asyncio.wait_for(self.spoke.get(), 45)
        assert self.heard

    async def answer(self) -> None:
        """Answer the question, and wait for the next one."""
        self.speak()
        await self.asked()

    def speak(self) -> None:
        with wave.open(str(HERE / "speech.wav")) as sound:
            self.speech = sound.readframes(sound.getnframes())

    async def ended(self) -> int:
        async def closed() -> bool:
            return self.closed is not None

        await until(closed, "call ends")
        return self.closed


async def status(engine: Engine, session_id: str, wanted: str) -> dict:
    async def reached():
        view = await engine.session(session_id)
        return view if view["status"] == wanted else None

    return await until(reached, f"status {wanted}")


async def saved(engine: Engine, session_id: str, answers: int) -> dict:
    async def reached():
        view = await engine.session(session_id)
        return view if len(view["context"]["answers"]) == answers else None

    return await until(reached, f"{answers} answers")


async def whole_interview(engine: Engine) -> None:
    session_id = await engine.prepare()
    candidate = await Candidate(session_id, wait=20).join()
    await candidate.asked()
    for _ in range(3):
        await candidate.answer()
    candidate.speak()
    assert await candidate.ended() in CLOSED
    view = await status(engine, session_id, "complete")
    result = view["scorecard"]["assessment"]
    assert (result["finished"], len(result["questions"])) == (True, 4)
    assert [t["role"] for t in view["transcript"]][:2] == ["assistant", "user"]


async def return_in_time(engine: Engine) -> None:
    session_id = await engine.prepare()
    candidate = await Candidate(session_id, wait=20).join()
    await candidate.asked()
    await candidate.answer()
    await candidate.answer()
    before = await saved(engine, session_id, 2)
    await candidate.leave()
    await asyncio.sleep(3)
    await candidate.join()
    await candidate.asked()
    await candidate.answer()
    candidate.speak()
    assert await candidate.ended() in CLOSED
    view = await status(engine, session_id, "complete")
    assert view["context"]["answers"][:2] == before["context"]["answers"]
    assert [a["question_id"] for a in view["context"]["answers"]] == ["q1", "q2", "q3", "q4"]
    assert any("Welcome back" in t["text"] and "SQL question 2" in t["text"] for t in view["transcript"])


async def no_return(engine: Engine) -> None:
    session_id = await engine.prepare()
    candidate = await Candidate(session_id, wait=4).join()
    await candidate.asked()
    await candidate.answer()
    await saved(engine, session_id, 1)
    await candidate.leave()
    view = await status(engine, session_id, "complete")
    result = view["scorecard"]["assessment"]
    assert (result["finished"], [q["answered"] for q in result["questions"]]) == (False, [True, False])


async def no_answer_yet(engine: Engine) -> None:
    session_id = await engine.prepare()
    candidate = await Candidate(session_id, wait=4).join()
    await candidate.asked()
    await candidate.leave()
    assert (await status(engine, session_id, "no_answers"))["scorecard"] is None
    await candidate.join()
    await candidate.asked()
    await candidate.answer()
    assert (await saved(engine, session_id, 1))["status"] == "ready"
    await candidate.leave()


@pytest.mark.parametrize("call", [whole_interview, return_in_time, no_return, no_answer_yet])
def test_call(engine: Engine, call) -> None:
    asyncio.run(call(engine))


async def _continue_with_a_new_interviewer(engine: Engine, candidate: Candidate) -> None:
    """The candidate is still in the call, but the interviewer is gone."""
    async def gone() -> bool:
        return not await candidate.with_interviewer()

    await until(gone, "interviewer leaves")
    assert candidate.closed is None
    view = await engine.session(candidate.session_id)
    assert (view["status"], len(view["context"]["answers"]), view["scorecard"]) == ("ready", 1, None)
    before = view["transcript"]
    await candidate.close_room()
    await candidate.leave()
    await candidate.join()
    await candidate.asked()
    await candidate.close_room()
    view = await status(engine, candidate.session_id, "complete")
    assert view["transcript"][: len(before)] == before, "what was said before is kept"
    assert any("Welcome back" in t["text"] and "Python question 1" in t["text"] for t in view["transcript"])


@pytest.mark.parametrize("fault", ["model fails", "worker stops"])
def test_a_fault_leaves_the_room_open_for_a_new_interviewer(engine: Engine, fault: str) -> None:
    async def run() -> None:
        session_id = await engine.prepare()
        candidate = await Candidate(session_id, wait=20).join()
        await candidate.asked()
        await candidate.answer()
        await saved(engine, session_id, 1)
        if fault == "worker stops":
            engine.stop_worker()
            engine.start_worker()
        else:
            async def gone() -> bool:
                return not await candidate.with_interviewer()

            engine.broken(True)
            candidate.speak()
            await until(gone, "interviewer leaves")
            engine.broken(False)
        await _continue_with_a_new_interviewer(engine, candidate)

    asyncio.run(run())
