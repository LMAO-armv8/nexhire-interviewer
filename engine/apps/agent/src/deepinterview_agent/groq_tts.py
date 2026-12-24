"""Groq text-to-speech (Orpheus) for the live voice loop.

Groq rejects requests longer than 200 characters, and one interview question can
easily exceed that. The tokenizer here cuts long sentences at natural pauses, so
every request stays under the limit and nothing is dropped.
"""

from __future__ import annotations

from collections import deque

from livekit.agents import tokenize
from livekit.agents import tts as agents_tts
from livekit.plugins import groq

MAX_CHARS = 200


def split_text(text: str, limit: int = MAX_CHARS) -> list[str]:
    """Split ``text`` into parts of at most ``limit`` characters, preferring pauses.

    Joining the parts gives back the original text, so live captions keep their spacing.
    """
    parts: list[str] = []
    while len(text) > limit:
        # The first half is skipped so that a part is never just a word or two.
        cut = max(text.rfind(mark, limit // 2, limit) for mark in (". ", "? ", "! ", "; ", ", ", ": "))
        if cut >= 0:
            cut += 2
        else:
            cut = text.rfind(" ", 0, limit) + 1 or limit
        parts.append(text[:cut])
        text = text[cut:]
    if text:
        parts.append(text)
    return parts


class _LimitedStream(tokenize.SentenceStream):
    def __init__(self, inner: tokenize.SentenceStream) -> None:
        super().__init__()
        self._inner = inner
        self._ready: deque[tokenize.TokenData] = deque()

    def push_text(self, text: str) -> None:
        self._inner.push_text(text)

    def flush(self) -> None:
        self._inner.flush()

    def end_input(self) -> None:
        self._inner.end_input()

    async def aclose(self) -> None:
        await self._inner.aclose()

    @property
    def closed(self) -> bool:
        return self._inner.closed

    async def __anext__(self) -> tokenize.TokenData:
        while not self._ready:
            data = await self._inner.__anext__()
            self._ready.extend(
                tokenize.TokenData(segment_id=data.segment_id, token=part)
                for part in split_text(data.token)
            )
        return self._ready.popleft()


class LimitedSentenceTokenizer(tokenize.SentenceTokenizer):
    def __init__(self) -> None:
        self._inner = tokenize.blingfire.SentenceTokenizer(retain_format=True)

    def tokenize(self, text: str, *, language: str | None = None) -> list[str]:
        sentences = self._inner.tokenize(text, language=language)
        return [part for sentence in sentences for part in split_text(sentence)]

    def stream(self, *, language: str | None = None) -> tokenize.SentenceStream:
        return _LimitedStream(self._inner.stream(language=language))


def build_groq_tts(*, api_key: str, model: str, voice: str) -> agents_tts.TTS:
    return agents_tts.StreamAdapter(
        tts=groq.TTS(api_key=api_key, model=model, voice=voice),
        sentence_tokenizer=LimitedSentenceTokenizer(),
    )
