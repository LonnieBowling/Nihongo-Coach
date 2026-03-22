import asyncio
import io
import logging
import re

import numpy as np
import soundfile as sf
from kokoro import KPipeline

from adapters.tts.base import AbstractTTSAdapter

logger = logging.getLogger(__name__)

LANG_CODE_MAP = {
    "ja": "j",
    "en": "a",
}

DEFAULT_VOICES = {
    "ja": "jf_alpha",
    "en": "af_heart",
}

# Matches runs of Japanese characters (hiragana, katakana, kanji, JP punctuation,
# fullwidth forms) along with surrounding quotes that often wrap inline Japanese.
_JP_RUN = re.compile(
    r"['\u2018\u2019\u201C\u201D\"]?"
    r"[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF"
    r"\u3000-\u303F\uFF00-\uFFEF\u3005\u301C\u30FC\u3001\u3002\u300C\u300D〜～ー]+"
    r"['\u2018\u2019\u201C\u201D\"]?"
)

# Matches romaji parentheticals that immediately follow Japanese text.
# These are reading aids like (watashi no namae wa) and should be stripped
# from TTS input since the preceding Japanese characters are already spoken.
_ROMAJI_PAREN = re.compile(
    r"(?<=[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005\u301C\u30FC"
    r"'\u2018\u2019\u201C\u201D\"])"
    r"\s*\([a-zA-Z\u0100-\u017F\s\-',.!?~]+\)"
)


def strip_romaji_parentheticals(text: str) -> str:
    """Remove romaji reading aids in parentheses that follow Japanese text.

    Example: '私の名前は' (watashi no namae wa) → '私の名前は'
    """
    return _ROMAJI_PAREN.sub("", text)


def split_mixed_text(text: str) -> list[tuple[str, str]]:
    """Split text containing mixed Japanese/English into (segment, lang) pairs.

    Strips romaji parentheticals first so they don't get spoken by English TTS.
    """
    text = strip_romaji_parentheticals(text)

    segments: list[tuple[str, str]] = []
    last_end = 0

    for match in _JP_RUN.finditer(text):
        if match.start() > last_end:
            en_text = text[last_end : match.start()].strip()
            if en_text:
                segments.append((en_text, "en"))
        jp_text = match.group().strip("'\"\u2018\u2019\u201C\u201D")
        if jp_text:
            segments.append((jp_text, "ja"))
        last_end = match.end()

    if last_end < len(text):
        en_text = text[last_end:].strip()
        if en_text:
            segments.append((en_text, "en"))

    # If nothing was split, treat as English
    if not segments:
        segments.append((text, "en"))

    return segments


class KokoroAdapter(AbstractTTSAdapter):
    def __init__(self):
        logger.info("Loading Kokoro TTS pipelines...")
        self.pipelines = {}
        for lang, code in LANG_CODE_MAP.items():
            self.pipelines[lang] = KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M")
            logger.info(f"  Loaded pipeline: {lang} ({code})")
        logger.info("Kokoro TTS ready.")

    async def synthesize(
        self,
        text: str,
        language: str = "ja",
        voice_id: str | None = None,
        speed: float = 1.0,
    ) -> bytes:
        pipeline = self.pipelines.get(language)
        if not pipeline:
            raise ValueError(f"Unsupported language: {language}")

        voice = voice_id or DEFAULT_VOICES.get(language, "af_heart")

        # Run synthesis in a thread to avoid blocking the event loop
        audio_bytes = await asyncio.to_thread(
            self._synthesize_sync, pipeline, text, voice, speed
        )
        return audio_bytes

    async def synthesize_mixed(
        self,
        text: str,
        speed: float = 1.0,
    ) -> bytes:
        """Synthesize mixed Japanese/English text by splitting into segments."""
        segments = split_mixed_text(text)

        # If all segments are one language, use the simple path
        if len(segments) == 1:
            lang = segments[0][1]
            return await self.synthesize(text=segments[0][0], language=lang, speed=speed)

        audio_bytes = await asyncio.to_thread(
            self._synthesize_mixed_sync, segments, speed
        )
        return audio_bytes

    def _synthesize_sync(
        self, pipeline: KPipeline, text: str, voice: str, speed: float
    ) -> bytes:
        audio_segments = []
        for _gs, _ps, audio in pipeline(text, voice=voice, speed=speed):
            audio_segments.append(audio)

        if not audio_segments:
            raise RuntimeError("Kokoro produced no audio output")

        full_audio = np.concatenate(audio_segments)
        buf = io.BytesIO()
        sf.write(buf, full_audio, 24000, format="WAV")
        return buf.getvalue()

    def _synthesize_mixed_sync(
        self, segments: list[tuple[str, str]], speed: float
    ) -> bytes:
        all_audio: list[np.ndarray] = []

        for text, lang in segments:
            pipeline = self.pipelines[lang]
            voice = DEFAULT_VOICES[lang]
            for _gs, _ps, audio in pipeline(text, voice=voice, speed=speed):
                all_audio.append(audio)

        if not all_audio:
            raise RuntimeError("Kokoro produced no audio output")

        full_audio = np.concatenate(all_audio)
        buf = io.BytesIO()
        sf.write(buf, full_audio, 24000, format="WAV")
        return buf.getvalue()

    def supported_languages(self) -> list[str]:
        return list(self.pipelines.keys())
