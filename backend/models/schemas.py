from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, Field
import uuid


# --- LLM Response Schema ---

class CoachResponse(BaseModel):
    japanese_text: str
    romaji: str
    english_translation: str
    coaching_note: Optional[str] = None
    feedback_type: str = "correct"  # "correct" | "correction" | "tip"
    user_translation: Optional[str] = None  # English translation of what the user said


# --- Session Models ---

class Turn(BaseModel):
    turn_number: int
    user_message: str
    japanese_text: str
    romaji: str
    english_translation: str
    coaching_note: Optional[str] = None
    feedback_type: str = "correct"
    user_translation: Optional[str] = None
    audio_filename: Optional[str] = None
    coaching_audio_filename: Optional[str] = None


class Session(BaseModel):
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    scenario: str
    language_level: str = "beginner"
    turns: list[Turn] = []
    playback_speed: float = 1.0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# --- API Request/Response Schemas ---

class ChatRequest(BaseModel):
    session_id: str
    user_message: str
    user_language_level: str = "beginner"


class ChatResponsePayload(BaseModel):
    japanese_text: str
    romaji: str
    english_translation: str
    coaching_note: Optional[str] = None
    feedback_type: str = "correct"
    user_translation: Optional[str] = None
    audio_url: Optional[str] = None
    coaching_audio_url: Optional[str] = None


class ChatResponse(BaseModel):
    session_id: str
    response: ChatResponsePayload
    turn_number: int


class TTSRequest(BaseModel):
    text: str
    language: str = "ja"
    speed: float = 1.0


class CreateSessionRequest(BaseModel):
    scenario: str
    language_level: str = "beginner"


class CreateSessionResponse(BaseModel):
    session_id: str
    scenario: str
    opening_message: ChatResponsePayload


class ScenarioInfo(BaseModel):
    id: str
    name: str
    description: str


class ScenariosResponse(BaseModel):
    scenarios: list[ScenarioInfo]


class ErrorDetail(BaseModel):
    code: str
    message: str
    recoverable: bool = True


class ErrorResponse(BaseModel):
    error: ErrorDetail
