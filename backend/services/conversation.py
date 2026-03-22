import asyncio
import json
import logging
import os
import uuid

from httpx import HTTPStatusError
from pydantic import ValidationError

from adapters.llm.base import AbstractLLMAdapter
from adapters.tts.base import AbstractTTSAdapter
from config import settings
from models.schemas import CoachResponse, Session
from prompts.scenarios import SCENARIOS
from prompts.system_prompt import build_system_prompt

logger = logging.getLogger(__name__)


async def retry_llm_call(
    adapter: AbstractLLMAdapter,
    messages: list[dict],
    max_retries: int = 3,
) -> str:
    for attempt in range(max_retries):
        try:
            return await adapter.complete(messages)
        except HTTPStatusError as e:
            if e.response.status_code == 429 and attempt < max_retries - 1:
                await asyncio.sleep(2**attempt)
                continue
            if e.response.status_code >= 500 and attempt < max_retries - 1:
                await asyncio.sleep(2)
                continue
            raise


async def safe_synthesize(
    tts: AbstractTTSAdapter,
    text: str,
    language: str = "ja",
    speed: float = 1.0,
) -> bytes | None:
    try:
        return await tts.synthesize(text=text, language=language, speed=speed)
    except Exception as e:
        logger.warning(f"TTS failed for text '{text[:50]}...': {e}")
        return None


async def safe_synthesize_mixed(
    tts: AbstractTTSAdapter,
    text: str,
    speed: float = 1.0,
) -> bytes | None:
    """Synthesize mixed Japanese/English text (e.g. coaching notes)."""
    try:
        return await tts.synthesize_mixed(text=text, speed=speed)
    except Exception as e:
        logger.warning(f"Mixed TTS failed for text '{text[:50]}...': {e}")
        return None


def parse_response(raw: str) -> CoachResponse:
    try:
        data = json.loads(raw)
        return CoachResponse.model_validate(data)
    except (json.JSONDecodeError, ValidationError) as e:
        logger.warning(f"Failed to parse LLM response: {e}")
        return CoachResponse(
            japanese_text="すみません、もう一度お願いします。",
            romaji="Sumimasen, mou ichido onegai shimasu.",
            english_translation="Sorry, could you say that again?",
            coaching_note="(The tutor had a brief hiccup. Please try again!)",
        )


def save_audio(audio_bytes: bytes) -> str:
    os.makedirs(settings.audio_dir, exist_ok=True)
    filename = f"{uuid.uuid4()}.wav"
    filepath = os.path.join(settings.audio_dir, filename)
    with open(filepath, "wb") as f:
        f.write(audio_bytes)
    return filename


def build_messages(session: Session, user_message: str) -> list[dict]:
    scenario = SCENARIOS.get(session.scenario, {})
    system_prompt = build_system_prompt(
        level=session.language_level,
        scenario_description=scenario.get("description", session.scenario),
    )

    messages: list[dict] = [{"role": "system", "content": system_prompt}]

    # Add conversation history (up to max_history_turns)
    for turn in session.turns[-settings.max_history_turns :]:
        messages.append({"role": "user", "content": turn.user_message})
        assistant_content = json.dumps(
            {
                "japanese_text": turn.japanese_text,
                "romaji": turn.romaji,
                "english_translation": turn.english_translation,
                "coaching_note": turn.coaching_note,
                "feedback_type": turn.feedback_type,
                "user_translation": turn.user_translation,
            },
            ensure_ascii=False,
        )
        messages.append({"role": "assistant", "content": assistant_content})

    messages.append({"role": "user", "content": user_message})
    return messages


class ConversationService:
    def __init__(self, llm: AbstractLLMAdapter, tts: AbstractTTSAdapter):
        self.llm = llm
        self.tts = tts

    async def process_turn(
        self,
        session: Session,
        user_message: str,
    ) -> tuple[CoachResponse, str | None, str | None]:
        messages = build_messages(session, user_message)
        raw_response = await retry_llm_call(self.llm, messages)
        parsed = parse_response(raw_response)

        # Generate Japanese dialogue audio
        ja_audio_bytes = await safe_synthesize(
            self.tts,
            text=parsed.japanese_text,
            language="ja",
            speed=session.playback_speed,
        )
        audio_filename = save_audio(ja_audio_bytes) if ja_audio_bytes else None

        # Generate coaching audio with mixed-language support (skip for "correct" feedback)
        coaching_audio_filename = None
        if parsed.coaching_note and parsed.feedback_type != "correct":
            coaching_audio_bytes = await safe_synthesize_mixed(
                self.tts,
                text=parsed.coaching_note,
                speed=1.0,
            )
            coaching_audio_filename = save_audio(coaching_audio_bytes) if coaching_audio_bytes else None

        return parsed, audio_filename, coaching_audio_filename
