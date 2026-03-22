# Nihongo Coach — MVP Design Guide

## Overview

A browser-based Japanese conversation practice app. The user has simple conversations in Japanese with an AI coach that speaks both English (for coaching/corrections) and Japanese (for dialogue). The goal is pronunciation-focused conversational practice.

**Stack:** Next.js frontend, Python (FastAPI) backend, Groq for AI, Kokoro for TTS, Web Speech API for STT, Google Translate API as fallback.

---

## Architecture Principles

### Separation of Concerns

Every external dependency (TTS, STT, LLM, translation) is accessed through an **adapter interface**. This allows swapping providers without touching business logic.

```
┌─────────────────────────────────────┐
│         Next.js Frontend            │
│  (Chat UI, Audio Playback, Mic)     │
└──────────────┬──────────────────────┘
               │ REST API (JSON)
               ▼
┌─────────────────────────────────────┐
│         FastAPI Backend             │
│                                     │
│  ┌───────────┐  ┌────────────────┐  │
│  │ Converse  │  │  Session Mgr   │  │
│  │ Service   │  │                │  │
│  └─────┬─────┘  └────────────────┘  │
│        │                            │
│  ┌─────┴──────────────────────┐     │
│  │      Adapter Layer         │     │
│  │                            │     │
│  │  ┌─────┐ ┌─────┐ ┌──────┐ │     │
│  │  │ LLM │ │ TTS │ │Trans │ │     │
│  │  └──┬──┘ └──┬──┘ └──┬───┘ │     │
│  └─────┼───────┼───────┼─────┘     │
└────────┼───────┼───────┼────────────┘
         ▼       ▼       ▼
       Groq   Kokoro  Google
       API    TTS     Translate
```

### Adapter Interfaces

Each adapter implements a simple Python abstract base class. To swap a provider, create a new adapter class and update the config.

```
adapters/
  llm/
    base.py          # AbstractLLMAdapter
    groq_adapter.py
  tts/
    base.py          # AbstractTTSAdapter
    kokoro_adapter.py
  translation/
    base.py          # AbstractTranslationAdapter
    google_adapter.py
```

---

## Backend (Python / FastAPI)

### Project Structure

```
backend/
├── main.py                    # FastAPI app, CORS, startup
├── config.py                  # Env vars, adapter selection
├── routers/
│   ├── chat.py                # POST /api/chat
│   ├── tts.py                 # POST /api/tts
│   └── sessions.py            # Session CRUD
├── services/
│   ├── conversation.py        # Orchestrates LLM + TTS for a turn
│   └── session.py             # Manages conversation history
├── adapters/
│   ├── llm/
│   │   ├── base.py            # Abstract: complete(messages) -> str
│   │   └── groq_adapter.py    # Groq implementation
│   ├── tts/
│   │   ├── base.py            # Abstract: synthesize(text, lang) -> bytes
│   │   └── kokoro_adapter.py  # Kokoro implementation
│   └── translation/
│       ├── base.py            # Abstract: translate(text, src, tgt) -> str
│       └── google_adapter.py  # Google Translate implementation
├── models/
│   └── schemas.py             # Pydantic models for API
└── prompts/
    └── system_prompt.py       # System prompt for the coach LLM
```

### API Endpoints

#### `POST /api/chat`

Main conversation endpoint. Accepts user message, returns coach response with audio.

**Request:**
```json
{
  "session_id": "uuid",
  "user_message": "一人です",
  "user_language_level": "beginner"
}
```

**Response:**
```json
{
  "session_id": "uuid",
  "response": {
    "japanese_text": "かしこまりました。お席にご案内します。",
    "romaji": "Kashikomarimashita. Oseki ni go-annai shimasu.",
    "english_translation": "Understood. Let me show you to your seat.",
    "coaching_note": "Nice job! 一人です (hitori desu) is the natural way to say 'just one person.'",
    "audio_url": "/api/audio/abc123.wav",
    "coaching_audio_url": "/api/audio/def456.wav"
  },
  "turn_number": 3
}
```

#### `POST /api/tts`

Standalone TTS endpoint for replaying or previewing audio.

**Request:**
```json
{
  "text": "こんにちは",
  "language": "ja",
  "speed": 0.8
}
```

**Response:** Audio file (WAV or MP3)

#### `POST /api/sessions`

Create a new conversation session with a selected scenario.

**Request:**
```json
{
  "scenario": "restaurant",
  "language_level": "beginner"
}
```

**Response:**
```json
{
  "session_id": "uuid",
  "scenario": "restaurant",
  "opening_message": { ... }
}
```

#### `GET /api/sessions/{session_id}`

Retrieve conversation history for a session.

#### `GET /api/scenarios`

List available conversation scenarios.

**Response:**
```json
{
  "scenarios": [
    {
      "id": "restaurant",
      "name": "Restaurant",
      "description": "Ordering food at a Japanese restaurant."
    },
    {
      "id": "directions",
      "name": "Directions",
      "description": "Asking for and giving directions."
    }
  ]
}
```

### Adapter Base Classes

#### LLM Adapter

```python
from abc import ABC, abstractmethod
from typing import List, Dict

class AbstractLLMAdapter(ABC):
    @abstractmethod
    async def complete(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 1024
    ) -> str:
        """Send messages to LLM, return raw response text."""
        pass
```

#### TTS Adapter

```python
from abc import ABC, abstractmethod

class AbstractTTSAdapter(ABC):
    @abstractmethod
    async def synthesize(
        self,
        text: str,
        language: str = "ja",
        voice_id: str | None = None,
        speed: float = 1.0
    ) -> bytes:
        """Convert text to audio bytes (WAV format)."""
        pass

    @abstractmethod
    def supported_languages(self) -> list[str]:
        pass
```

#### Translation Adapter

The translation adapter is **not used in the main conversation flow** — the LLM handles translations inline via its JSON response. This adapter exists as a fallback for cases where the LLM omits or mangles a translation, and for any future standalone translation features (e.g., a vocabulary lookup tool).

```python
from abc import ABC, abstractmethod

class AbstractTranslationAdapter(ABC):
    @abstractmethod
    async def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str
    ) -> str:
        pass
```

### Conversation Service (Core Logic)

This is where a chat turn is orchestrated. It:

1. Takes the user message and session history
2. Sends to the LLM with the system prompt
3. Parses the structured response (Japanese dialogue + coaching)
4. Sends the Japanese text to TTS
5. Stores the audio file and returns everything

```python
class ConversationService:
    def __init__(self, llm: AbstractLLMAdapter, tts: AbstractTTSAdapter):
        self.llm = llm
        self.tts = tts

    async def process_turn(self, session: Session, user_message: str) -> TurnResponse:
        messages = self._build_messages(session, user_message)
        raw_response = await retry_llm_call(self.llm, messages)
        parsed = self._parse_response(raw_response)

        # Generate audio for the Japanese dialogue
        audio_bytes = await safe_synthesize(
            self.tts,
            text=parsed.japanese_text,
            speed=session.playback_speed
        )
        audio_path = self._save_audio(audio_bytes) if audio_bytes else None

        # Generate coaching audio with mixed-language support
        # (coaching notes contain English with inline Japanese)
        coaching_audio_path = None
        if parsed.coaching_note:
            coaching_bytes = await safe_synthesize_mixed(
                self.tts, text=parsed.coaching_note
            )
            coaching_audio_path = self._save_audio(coaching_bytes) if coaching_bytes else None

        session.add_turn(user_message, parsed)
        return TurnResponse(parsed=parsed, audio_url=audio_path, coaching_audio_url=coaching_audio_path)
```

### System Prompt Design

The system prompt instructs the LLM to always respond in a structured JSON format. This is critical for reliably separating Japanese dialogue from English coaching.

```
You are a patient Japanese language tutor having a conversation with a
{level} student. You play the role of a character in the scenario:
"{scenario_description}".

RULES:
- Conduct the conversation dialogue in Japanese
- Provide coaching and corrections in English
- Match vocabulary and grammar to the student's level: {level}
- If the student makes a mistake, gently correct it in the coaching note
  BEFORE continuing the conversation
- Keep dialogue responses short (1-2 sentences for beginners)
- Always include romaji for all Japanese text
- If the student writes in English, respond in English to help them
  form the Japanese, then continue the scenario
- In coaching notes, always quote Japanese using Japanese characters
  (kana/kanji) followed by romaji in parentheses.
  Example: '私の名前は' (watashi no namae wa).
  Never use romaji alone without the Japanese characters.

ALWAYS respond in this exact JSON format:
{
  "japanese_text": "<your dialogue line in Japanese>",
  "romaji": "<romaji reading>",
  "english_translation": "<English translation of your dialogue>",
  "coaching_note": "<optional English coaching, correction, or encouragement. null if no correction needed>"
}
```

### Configuration

```python
# config.py
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    # Adapter selection — change these to swap providers
    llm_provider: str = "groq"          # "groq" | "openai" | "anthropic"
    tts_provider: str = "kokoro"        # "kokoro" | "elevenlabs" | "google"
    translation_provider: str = "google" # "google" | "deepl"

    # Provider credentials
    groq_api_key: str
    groq_model: str = "meta-llama/llama-4-scout-17b-16e-instruct"
    google_translate_api_key: str = ""

    # App settings
    audio_dir: str = "./audio_cache"
    audio_cache_max_age_hours: int = 24  # Auto-cleanup cached audio older than this
    max_history_turns: int = 20
    default_language_level: str = "beginner"
```

### Adapter Factory

```python
# Instantiate the correct adapter based on config
def get_llm_adapter(settings: Settings) -> AbstractLLMAdapter:
    if settings.llm_provider == "groq":
        return GroqAdapter(api_key=settings.groq_api_key, model=settings.groq_model)
    raise ValueError(f"Unknown LLM provider: {settings.llm_provider}")

def get_tts_adapter(settings: Settings) -> AbstractTTSAdapter:
    if settings.tts_provider == "kokoro":
        return KokoroAdapter(api_url=settings.kokoro_api_url)
    raise ValueError(f"Unknown TTS provider: {settings.tts_provider}")
```

---

## Frontend (Next.js)

### Project Structure

```
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx              # Main chat page
│   │   └── globals.css
│   ├── components/
│   │   ├── ChatWindow.tsx        # Scrollable message list
│   │   ├── MessageBubble.tsx     # Single message (Japanese or coaching)
│   │   ├── InputBar.tsx          # Text input + mic button + send
│   │   ├── ScenarioSelector.tsx  # Scenario picker (start screen)
│   │   ├── AudioButton.tsx       # Play/replay audio for a message
│   │   └── SettingsPanel.tsx     # Speed, level selector
│   ├── hooks/
│   │   ├── useChat.ts            # Chat state management
│   │   ├── useSpeechRecognition.ts  # Web Speech API wrapper
│   │   └── useAudio.ts           # Audio playback manager
│   ├── lib/
│   │   └── api.ts                # API client (fetch wrapper)
│   └── types/
│       └── index.ts              # TypeScript types matching backend schemas
```

### UI Layout (Single Page)

```
┌──────────────────────────────────────┐
│  Nihongo Coach    [Settings] [New]   │  <- Header
├──────────────────────────────────────┤
│                                      │
│  🤖 Japanese bubble (with 🔊 btn)   │  <- Bot Japanese dialogue
│     romaji (smaller, gray)           │
│     English translation (italic)     │
│                                      │
│  💬 Coaching note (different style)  │  <- English coaching (if any)
│                                      │
│  🧑 User message bubble             │  <- User's input
│                                      │
│  🤖 Japanese bubble (with 🔊 btn)   │
│     romaji                           │
│     English translation              │
│                                      │
│          ... scrollable ...          │
│                                      │
├──────────────────────────────────────┤
│  [🎤]  Type in Japanese...   [Send]  │  <- Input bar
├──────────────────────────────────────┤
│  Speed: [0.8x] Level: [Beginner ▼]  │  <- Controls
└──────────────────────────────────────┘
```

### Message Bubble Types

Two distinct visual styles so the user always knows what's dialogue vs coaching:

1. **Japanese Dialogue Bubble** (from bot)
   - Main text: Japanese in larger font
   - Romaji below in smaller gray text
   - English translation in italic below romaji
   - 🔊 button to play/replay audio
   - Background: light blue or similar

2. **Coaching Bubble** (from bot)
   - English text explaining corrections or encouragement
   - Background: light yellow or warm tone
   - No audio button (coaching is text-only in MVP)

3. **User Bubble**
   - User's Japanese (or English) input
   - Background: white or light gray
   - Right-aligned

### Speech-to-Text (STT)

For MVP, use the browser's built-in **Web Speech API** (`webkitSpeechRecognition`). This keeps things simple and requires zero backend work.

```typescript
// hooks/useSpeechRecognition.ts
// Wraps Web Speech API
// - Set language to "ja-JP" for Japanese recognition
// - Returns transcript text
// - Exposes: start(), stop(), isListening, transcript
// - Falls back to text input if browser doesn't support it
```

**Why Web Speech API for MVP:**
- Zero cost, no API key needed
- Works in Chrome and Edge (sufficient for testing)
- Japanese recognition is decent for simple phrases
- Can be swapped later for Whisper API or Google Cloud STT

### Audio Playback

```typescript
// hooks/useAudio.ts
// Manages audio playback for message bubbles
// - play(audioUrl): fetch and play audio from backend
// - stop(): stop current playback
// - isPlaying: boolean state
// - Auto-plays new bot messages (configurable)
```

### API Client

```typescript
// lib/api.ts
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function sendMessage(sessionId: string, message: string, level: string) {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      user_message: message,
      user_language_level: level,
    }),
  });
  return res.json();
}

export async function createSession(scenario: string, level: string) { ... }
export async function getScenarios() { ... }
```

---

## Conversation Scenarios (MVP Set)

Keep it practical. These five scenarios cover the most common real-world interactions:

| Scenario | Description | Key Vocabulary |
|----------|-------------|---------------|
| `restaurant` | Ordering food at a restaurant | 注文, ください, おすすめ |
| `directions` | Asking for and giving directions | 駅, 右, 左, まっすぐ |
| `shopping` | Buying items at a store | いくら, これ, ください |
| `hotel` | Checking in/out of a hotel | 予約, チェックイン, 部屋 |
| `greeting` | Meeting someone, self-introduction | はじめまして, 名前, お仕事 |

Each scenario is defined as a simple data structure:

```python
# scenarios.py
SCENARIOS = {
    "restaurant": {
        "name": "Restaurant",
        "description": "You are a waiter at a Japanese restaurant.",
        "opening_line_ja": "いらっしゃいませ！何名様ですか？",
        "opening_line_en": "Welcome! How many in your party?",
        "opening_romaji": "Irasshaimase! Nan-mei-sama desu ka?",
        "suggested_vocab": ["注文 (chuumon) - order", "お水 (omizu) - water", ...],
        "difficulty_notes": {
            "beginner": "Use simple polite form (ます/です). 1-2 sentence exchanges.",
            "intermediate": "Introduce casual alternatives. Longer exchanges."
        }
    },
    ...
}
```

---

## Data Models

### Session (in-memory for MVP)

```python
from datetime import datetime, timezone
from pydantic import BaseModel, Field
from typing import Optional
import uuid

class Turn(BaseModel):
    turn_number: int
    user_message: str
    japanese_text: str
    romaji: str
    english_translation: str
    coaching_note: Optional[str]
    audio_filename: Optional[str]

class Session(BaseModel):
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    scenario: str
    language_level: str = "beginner"
    turns: list[Turn] = []
    playback_speed: float = 1.0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
```

For MVP, sessions are stored **in-memory** (a simple dict). No database needed yet.

```python
# services/session.py
sessions: dict[str, Session] = {}
```

---

## Kokoro TTS Integration

Kokoro runs locally as a Python library (no Docker). It uses the `kokoro` pip package with `misaki[ja]` for Japanese and `misaki[en]` for English phonemization. Requires Python 3.12 (not 3.13+) and `espeak-ng` installed via Homebrew.

### Installation

```bash
brew install espeak-ng
pip install "kokoro>=0.9.4" soundfile "misaki[ja]" "misaki[en]"
python -m unidic download  # Japanese tokenizer dictionary
```

On Mac M4, set `PYTORCH_ENABLE_MPS_FALLBACK=1` for GPU acceleration.

### Kokoro Adapter

The adapter loads Kokoro pipelines at startup (one per language) and generates audio in-process. No HTTP calls needed.

```python
import io
import soundfile as sf
from kokoro import KPipeline

class KokoroAdapter(AbstractTTSAdapter):
    def __init__(self):
        self.pipelines = {
            "ja": KPipeline(lang_code="j", repo_id="hexgrad/Kokoro-82M"),
            "en": KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M"),
        }
        self.voices = {
            "ja": "jf_alpha",
            "en": "af_heart",
        }

    async def synthesize(
        self, text: str, language: str = "ja",
        voice_id: str | None = None, speed: float = 1.0
    ) -> bytes:
        pipeline = self.pipelines[language]
        voice = voice_id or self.voices[language]
        audio_segments = []
        for gs, ps, audio in pipeline(text, voice=voice, speed=speed):
            audio_segments.append(audio)
        import numpy as np
        full_audio = np.concatenate(audio_segments)
        buf = io.BytesIO()
        sf.write(buf, full_audio, 24000, format="WAV")
        return buf.getvalue()
```

### Audio for Both Japanese and English

The conversation service generates **two audio files per turn**:
1. Japanese dialogue audio (`jf_alpha` voice)
2. Coaching note audio (mixed-language) — only when a coaching note exists

Both audio URLs are returned in the API response so the frontend can play them independently.

### Mixed-Language TTS for Coaching Notes

Coaching notes contain English explanations with inline Japanese and romaji reading aids (e.g., "Instead of 'お名前はボールがあり' (onamae wa booru ga ari), we can say '私の名前は〜です' (watashi no namae wa ~ desu)"). Sending this to a single TTS pipeline would mangle whichever language the pipeline doesn't support.

The `KokoroAdapter.synthesize_mixed()` method handles this by:
1. **Stripping romaji parentheticals** — reading aids like `(watashi no namae wa)` that follow Japanese text are removed from the TTS input. They're visual aids in the chat bubble; the Japanese characters are already spoken by the Japanese voice.
2. **Splitting** the cleaned text into segments by detecting Japanese character runs (hiragana, katakana, kanji)
3. **Synthesizing** each segment with the correct pipeline and voice (`af_heart` for English, `jf_alpha` for Japanese)
4. **Concatenating** all audio segments into a single WAV file

```python
# Example: coaching note → TTS processing
"Great try! Instead of 'お名前は' (onamae wa) we say '私の名前は〜です' (watashi no namae wa ~ desu)"
# 1. Strip romaji: "Great try! Instead of 'お名前は' we say '私の名前は〜です'"
# 2. Split: [("Great try! Instead of", "en"), ("お名前は", "ja"), ("we say", "en"), ("私の名前は〜です", "ja")]
# 3. Synthesize each with correct voice, concatenate
```

The system prompt instructs the LLM to always write Japanese in coaching notes using Japanese characters (kana/kanji) with romaji in parentheses — never romaji alone. This ensures the splitter can always detect and route Japanese to the correct TTS pipeline.

The base `AbstractTTSAdapter` provides a default `synthesize_mixed()` that falls back to English-only synthesis, so other adapters work without changes.

### Available Voices

**Japanese:**
- `jf_alpha` — Japanese female (default)
- `jf_gongitsune` — Japanese female (storytelling style)
- `jm_kumo` — Japanese male

**English:**
- `af_heart` — American English female (default)
- `af_bella` — American English female
- `am_adam` — American English male

---

## Groq LLM Integration

### Structured JSON Output (Important)

Groq offers three levels of JSON output enforcement. Which one to use depends on the model:

| Mode | How it works | Model support |
|------|-------------|---------------|
| **Strict Mode** (`json_schema` + `strict: true`) | Constrained decoding at the token level. Output is *guaranteed* to match your schema exactly. Never produces invalid JSON. | `openai/gpt-oss-20b`, `openai/gpt-oss-120b` only |
| **Best-effort Mode** (`json_schema` + `strict: false`) | Attempts schema compliance but may occasionally produce valid JSON that doesn't match the schema, or return 400 errors. | Llama 4 Scout, Llama 4 Maverick, Kimi K2, GPT-OSS models |
| **JSON Object Mode** (`json_object`) | Guarantees valid JSON syntax but does **not** enforce any schema. Output structure depends entirely on the system prompt. | All models including `llama-3.3-70b-versatile` |

**Recommendation for this project:** Use a model that supports at least best-effort `json_schema` mode (e.g., `meta-llama/llama-4-scout-17b-16e-instruct`) so the response schema is enforced by Groq rather than relying purely on prompt instructions. If you stick with `llama-3.3-70b-versatile`, use `json_object` mode with a well-structured system prompt and add validation/retry logic on the backend.

### Response Schema (Pydantic)

Define the expected LLM response as a Pydantic model. This serves double duty: it validates responses on the backend AND can generate the JSON Schema to send to Groq via `.model_json_schema()`.

```python
from pydantic import BaseModel
from typing import Optional

class CoachResponse(BaseModel):
    japanese_text: str
    romaji: str
    english_translation: str
    coaching_note: Optional[str] = None
```

### Groq Adapter — with Structured Outputs

```python
class GroqAdapter(AbstractLLMAdapter):
    def __init__(self, api_key: str, model: str = "meta-llama/llama-4-scout-17b-16e-instruct"):
        self.api_key = api_key
        self.model = model

    async def complete(
        self, messages: list[dict], temperature: float = 0.7,
        max_tokens: int = 1024
    ) -> str:
        # Build response_format based on model capabilities
        response_format = self._build_response_format()

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "response_format": response_format
                }
            )
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]

    def _build_response_format(self) -> dict:
        """
        Use json_schema mode for models that support it,
        fall back to json_object mode for others.
        """
        STRUCTURED_OUTPUT_MODELS = [
            "meta-llama/llama-4-scout-17b-16e-instruct",
            "meta-llama/llama-4-maverick-17b-128e-instruct",
            "moonshotai/kimi-k2-instruct-0905",
            "openai/gpt-oss-20b",
            "openai/gpt-oss-120b",
        ]
        STRICT_MODELS = [
            "openai/gpt-oss-20b",
            "openai/gpt-oss-120b",
        ]

        if self.model in STRUCTURED_OUTPUT_MODELS:
            return {
                "type": "json_schema",
                "json_schema": {
                    "name": "coach_response",
                    "strict": self.model in STRICT_MODELS,
                    "schema": {
                        "type": "object",
                        "properties": {
                            "japanese_text": {"type": "string"},
                            "romaji": {"type": "string"},
                            "english_translation": {"type": "string"},
                            "coaching_note": {"type": ["string", "null"]}
                        },
                        "required": ["japanese_text", "romaji", "english_translation", "coaching_note"],
                        "additionalProperties": False
                    }
                }
            }
        else:
            # Fallback: json_object mode (all models, no schema enforcement)
            return {"type": "json_object"}
```

**Why this matters:** With `json_object` mode alone, the LLM might return `{"text": "..."}` instead of `{"japanese_text": "..."}` — valid JSON but wrong field names, which breaks the frontend. With `json_schema` mode, Groq constrains the model at the token level to only produce output matching your exact field names and types. This eliminates an entire class of parsing bugs.

### Pydantic Validation on Response

Regardless of which Groq mode is used, always validate the response with Pydantic in the conversation service:

```python
import json
from pydantic import ValidationError

class ConversationService:
    ...
    def _parse_response(self, raw: str) -> CoachResponse:
        try:
            data = json.loads(raw)
            return CoachResponse.model_validate(data)
        except (json.JSONDecodeError, ValidationError) as e:
            # Return a safe fallback — see Error Handling section
            return CoachResponse(
                japanese_text="すみません、もう一度お願いします。",
                romaji="Sumimasen, mou ichido onegai shimasu.",
                english_translation="Sorry, could you say that again?",
                coaching_note="(The tutor had a brief hiccup. Please try again!)"
            )
```

---

## MVP Feature Scope

### In Scope (V1)

- [ ] Scenario selection screen (5 scenarios)
- [ ] Chat interface with Japanese dialogue + English coaching bubbles
- [ ] Romaji and English translation displayed with each Japanese message
- [ ] Audio playback of all Japanese dialogue (Kokoro TTS)
- [ ] Text input for user messages (typing Japanese)
- [ ] Speech-to-text via Web Speech API (mic button)
- [ ] Adjustable playback speed (0.5x, 0.8x, 1.0x, 1.2x)
- [ ] Beginner language level only
- [ ] In-memory session storage
- [ ] Audio 🔊 replay button on each Japanese message
- [ ] Auto-play audio on new bot messages (toggle)

### Out of Scope (Future)

- Pitch accent visualization and notation
- Multiple difficulty levels (N5 through N3)
- Spaced repetition for weak vocabulary
- Pronunciation scoring / comparison
- User accounts and persistent history (database)
- ~~English TTS for coaching notes~~ (done — mixed-language TTS)
- Conversation branching / multiple paths
- Mobile app (Android/iOS)
- Offline mode
- Custom scenario builder
- Progress tracking and streaks
- Grammar drill mode
- Kanji reading practice mode

---

## Error Handling

The app has three external failure points: Groq (LLM), Kokoro (TTS), and the Web Speech API (STT). Each needs a specific recovery strategy so the conversation doesn't crash.

### General Principle

Show a brief, non-technical toast or inline message to the user. Never crash the session. Log the full error on the backend for debugging.

### LLM Errors (Groq)

| Error | Cause | Recovery |
|-------|-------|----------|
| HTTP 429 | Rate limited | Retry after backoff (1s, 2s, 4s). Show "Thinking..." to user during retry. Max 3 retries. |
| HTTP 400 | Schema validation failed (best-effort mode) | Retry once. If still fails, fall back to `json_object` mode for this request. |
| HTTP 500 / timeout | Groq service issue | Retry once after 2s. If still fails, show "The tutor is taking a break. Please try again in a moment." |
| Malformed JSON | Model returned invalid JSON despite `json_object` mode | Use the Pydantic fallback response (see `_parse_response` above). Log the raw response for debugging. |
| Missing fields | Valid JSON but wrong structure | Pydantic validation catches this. Use fallback response. |

**Backend retry wrapper:**

```python
import asyncio
from httpx import HTTPStatusError

async def retry_llm_call(adapter, messages, max_retries=3):
    for attempt in range(max_retries):
        try:
            return await adapter.complete(messages)
        except HTTPStatusError as e:
            if e.response.status_code == 429 and attempt < max_retries - 1:
                await asyncio.sleep(2 ** attempt)  # exponential backoff
                continue
            if e.response.status_code >= 500 and attempt < max_retries - 1:
                await asyncio.sleep(2)
                continue
            raise
```

### TTS Errors (Kokoro)

| Error | Cause | Recovery |
|-------|-------|----------|
| Connection refused | Kokoro Docker container not running | Return the chat response without audio. Show a small "🔇 Audio unavailable" badge on the message bubble instead of the 🔊 button. |
| HTTP 500 | Kokoro processing error on specific text | Return chat response without audio. Log the text that caused the failure. |
| Timeout (>10s) | Long text or slow processing | Set a 10s timeout on the TTS call. Return response without audio on timeout. |

**Key rule:** TTS failure should NEVER block the conversation. The Japanese text, romaji, and translation are always shown even if audio generation fails.

```python
async def safe_synthesize(tts: AbstractTTSAdapter, text: str, speed: float) -> bytes | None:
    """Attempt TTS synthesis, return None on any failure."""
    try:
        return await tts.synthesize(text=text, language="ja", speed=speed)
    except Exception as e:
        logger.warning(f"TTS failed for text '{text[:50]}...': {e}")
        return None
```

### STT Errors (Web Speech API)

| Error | Cause | Recovery |
|-------|-------|----------|
| `not-allowed` | User denied microphone permission | Show message: "Microphone access needed for speech input. You can also type in Japanese." Disable mic button, keep text input active. |
| `no-speech` | User pressed mic but didn't speak | Show brief "No speech detected. Try again or type your response." |
| `network` | Browser can't reach speech service | Silently fall back to text-only input. Show small "Mic unavailable" indicator. |
| Browser unsupported | Firefox/Safari (no Web Speech API) | Hide mic button entirely. Text input only. Show one-time note: "Speech input works best in Chrome." |

**Frontend handling:**

```typescript
// hooks/useSpeechRecognition.ts
const useSpeechRecognition = () => {
  const [error, setError] = useState<string | null>(null);
  const isSupported = typeof window !== 'undefined' && 'webkitSpeechRecognition' in window;

  const start = () => {
    if (!isSupported) {
      setError('Speech recognition not supported in this browser.');
      return;
    }
    const recognition = new webkitSpeechRecognition();
    recognition.lang = 'ja-JP';
    recognition.onerror = (event) => {
      switch (event.error) {
        case 'not-allowed':
          setError('Microphone access denied. Please type your response.');
          break;
        case 'no-speech':
          setError('No speech detected. Try again.');
          break;
        default:
          setError('Speech recognition unavailable. Please type your response.');
      }
    };
    recognition.start();
  };

  return { start, stop, isSupported, error, ... };
};
```

### API Error Response Format

All backend errors return a consistent JSON shape so the frontend can display them uniformly:

```json
{
  "error": {
    "code": "tts_unavailable",
    "message": "Audio generation is temporarily unavailable.",
    "recoverable": true
  }
}
```

Error codes used:

| Code | Meaning |
|------|---------|
| `llm_error` | Groq API failed after retries |
| `llm_parse_error` | LLM returned unparseable response (fallback used) |
| `tts_unavailable` | Kokoro TTS not reachable or failed |
| `session_not_found` | Invalid or expired session ID |
| `rate_limited` | Too many requests (if implementing client rate limiting) |

The `recoverable` flag tells the frontend whether to prompt the user to retry (`true`) or show a persistent error (`false`).

### Frontend Toast/Banner Behavior

- **Recoverable errors**: Show a dismissible toast for 5 seconds (e.g., "Audio unavailable for this message")
- **Non-recoverable errors**: Show a persistent banner at the top of the chat with a retry button (e.g., "Can't reach the tutor. [Retry]")
- **Degraded mode**: If TTS is down, the conversation continues normally with text-only responses — no interruption to the flow

---

## Running the Project

### Prerequisites

- Python 3.12 (Kokoro requires <3.13)
- Node.js 18+
- Homebrew (`espeak-ng`)
- Groq API key

### Environment Variables

```env
# backend/.env
GROQ_API_KEY=gsk_...
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
GOOGLE_TRANSLATE_API_KEY=       # optional for MVP
LLM_PROVIDER=groq
TTS_PROVIDER=kokoro
TRANSLATION_PROVIDER=google
```

### Startup

```bash
# Terminal 1: Backend (Kokoro TTS loads in-process)
cd backend
source venv/bin/activate
PYTORCH_ENABLE_MPS_FALLBACK=1 uvicorn main:app --reload --port 8000

# Terminal 2: Frontend
cd frontend
npm run dev
# Opens at http://localhost:3000
```

---

## Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| STT approach | Web Speech API (browser) | Zero cost, no backend needed, good enough for MVP |
| Session storage | In-memory dict | Simplest possible; upgrade to SQLite or Redis later |
| Audio format | WAV | No transcoding needed; Kokoro outputs WAV natively |
| LLM response format | Groq Structured Outputs (`json_schema`) | Schema enforced at token level; eliminates parsing bugs vs prompt-only JSON |
| LLM model | Llama 4 Scout (via Groq) | Supports `json_schema` response format; fast inference on Groq |
| Frontend framework | Next.js | Lonnie's preference; good DX for a single-page app |
| TTS engine | Kokoro local (pip, no Docker) | Runs in-process on Mac M4; no network dependency; Japanese + English voices |
| Coaching audio | Mixed-language TTS via Kokoro | Coaching notes split into Japanese/English segments, each synthesized with the correct voice (`af_heart`/`jf_alpha`) and concatenated |
| Error philosophy | Never crash the session | TTS/STT failures degrade gracefully; LLM failures retry then use fallback |

---

## Swapping Providers

The adapter pattern makes this straightforward:

**To swap TTS to ElevenLabs:**
1. Create `adapters/tts/elevenlabs_adapter.py` implementing `AbstractTTSAdapter`
2. Add `"elevenlabs"` case to `get_tts_adapter()` factory
3. Set `TTS_PROVIDER=elevenlabs` in `.env`
4. Add `ELEVENLABS_API_KEY` to config

**To swap LLM to Claude:**
1. Create `adapters/llm/claude_adapter.py` implementing `AbstractLLMAdapter`
2. Add `"anthropic"` case to `get_llm_adapter()` factory
3. Set `LLM_PROVIDER=anthropic` in `.env`

**To swap STT to Whisper:**
1. Add a `POST /api/stt` endpoint on the backend
2. Create `adapters/stt/whisper_adapter.py`
3. Update the frontend `useSpeechRecognition` hook to POST audio to backend instead of using Web Speech API

No other code needs to change.