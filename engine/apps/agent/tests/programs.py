"""The engine's API and worker, and the stand-ins for outside services, as real programs.

``python -m tests.programs API_PORT SERVICES_PORT`` runs them for the tests of our own
app. It prints READY and stops when its input closes. Settings come from the environment.
"""

from __future__ import annotations

import contextlib
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import psutil

AGENT = Path(__file__).parents[1]


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Engine:
    def __init__(self, port: int = 0, services_port: int = 0, **settings: str) -> None:
        port, services_port = port or _free_port(), services_port or _free_port()
        self.api, self.services = f"http://127.0.0.1:{port}", f"http://127.0.0.1:{services_port}"
        local = f"{self.services}/v1"
        self.env = {
            **os.environ, "AGENT_API_URL": self.api, "AGENT_API_PORT": str(port),
            "LLM_PROVIDER": "ollama", "OLLAMA_BASE_URL": local, "STT_PROVIDER": "whisper",
            "WHISPER_BASE_URL": local, "TTS_PROVIDER": "kokoro", "KOKORO_BASE_URL": local,
            "TRANSCRIPT_FLUSH_INTERVAL_SEC": "1", "TRACE_ENABLED": "0", "PYTHONUTF8": "1",
            **settings,
        }
        self.log = open(os.environ.get("ENGINE_TEST_LOG", os.devnull), "w")  # noqa: SIM115
        self.programs = [
            self._run("tests/services.py", str(services_port)),
            self._run("-m", "deepinterview_agent.app"),
        ]
        self.start_worker()

    def _run(self, *args: str) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, *args], cwd=AGENT, env=self.env, stdin=subprocess.DEVNULL, stdout=self.log, stderr=self.log)

    def wait(self) -> None:
        for _ in range(200):
            with contextlib.suppress(httpx.TransportError):
                httpx.get(self.services)
                httpx.get(f"{self.api}/health").raise_for_status()
                return
            time.sleep(0.3)
        raise RuntimeError("the engine did not start")

    def start_worker(self) -> None:
        self.worker = self._run("-m", "deepinterview_agent.worker", "dev", "--no-reload")
        self.worker_info = psutil.Process(self.worker.pid)

    def stop_worker(self) -> None:
        """Stop it at once, with the processes of its calls. Nothing can be saved."""
        family = [self.worker_info]
        with contextlib.suppress(psutil.NoSuchProcess):
            family += self.worker_info.children(recursive=True)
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


if __name__ == "__main__":
    running = Engine(*map(int, sys.argv[1:]))
    try:
        running.wait()
        print("READY", flush=True)
        sys.stdin.read()
    finally:
        running.close()
