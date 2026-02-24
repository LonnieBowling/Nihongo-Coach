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
    "audio_url": "/api/audio/abc123.wav"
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
        raw_response = await self.llm.complete(messages)
        parsed = self._parse_response(raw_response)

        # Generate audio for the Japanese portion only
        audio_bytes = await self.tts.synthesize(
            text=parsed.japanese_text,
            language="ja",
            speed=session.playback_speed
        )
        audio_path = self._save_audio(audio_bytes)

        session.add_turn(user_message, parsed)
        return TurnResponse(parsed=parsed, audio_url=audio_path)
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
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # Adapter selection — change these to swap providers
    llm_provider: str = "groq"          # "groq" | "openai" | "anthropic"
    tts_provider: str = "kokoro"        # "kokoro" | "elevenlabs" | "google"
    translation_provider: str = "google" # "google" | "deepl"

    # Provider credentials
    groq_api_key: str
    groq_model: str = "llama-3.3-70b-versatile"
    kokoro_api_url: str = "http://localhost:8880"
    google_translate_api_key: str = ""

    # App settings
    audio_dir: str = "./audio_cache"
    max_history_turns: int = 20
    default_language_level: str = "beginner"

    class Config:
        env_file = ".env"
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
from pydantic import BaseModel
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
    created_at: datetime
```

For MVP, sessions are stored **in-memory** (a simple dict). No database needed yet.

```python
# services/session.py
sessions: dict[str, Session] = {}
```

---

## Kokoro TTS Integration

Kokoro can run locally as an API server. The adapter calls it over HTTP.

### Running Kokoro Locally

```bash
# Install and run Kokoro TTS server (Docker recommended)
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest
# Or GPU version:
docker run --gpus all -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

### Kokoro Adapter

```python
class KokoroAdapter(AbstractTTSAdapter):
    def __init__(self, api_url: str = "http://localhost:8880"):
        self.api_url = api_url

    async def synthesize(
        self, text: str, language: str = "ja",
        voice_id: str | None = None, speed: float = 1.0
    ) -> bytes:
        # Kokoro uses OpenAI-compatible API
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{self.api_url}/v1/audio/speech",
                json={
                    "model": "kokoro",
                    "input": text,
                    "voice": voice_id or "jf_alpha",  # Japanese female voice
                    "response_format": "wav",
                    "speed": speed
                }
            )
            return response.content
```

Available Japanese voices in Kokoro:
- `jf_alpha` — Japanese female
- `jf_gongitsune` — Japanese female (storytelling style)
- `jm_kumo` — Japanese male

---

## Groq LLM Integration

```python
class GroqAdapter(AbstractLLMAdapter):
    def __init__(self, api_key: str, model: str = "llama-3.3-70b-versatile"):
        self.api_key = api_key
        self.model = model

    async def complete(
        self, messages: list[dict], temperature: float = 0.7,
        max_tokens: int = 1024
    ) -> str:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "response_format": {"type": "json_object"}
                }
            )
            data = response.json()
            return data["choices"][0]["message"]["content"]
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
- English TTS for coaching notes
- Conversation branching / multiple paths
- Mobile app (Android/iOS)
- Offline mode
- Custom scenario builder
- Progress tracking and streaks
- Grammar drill mode
- Kanji reading practice mode

---

## Running the Project

### Prerequisites

- Python 3.11+
- Node.js 18+
- Docker (for Kokoro TTS)
- Groq API key

### Environment Variables

```env
# backend/.env
GROQ_API_KEY=gsk_...
GROQ_MODEL=llama-3.3-70b-versatile
KOKORO_API_URL=http://localhost:8880
GOOGLE_TRANSLATE_API_KEY=       # optional for MVP
LLM_PROVIDER=groq
TTS_PROVIDER=kokoro
TRANSLATION_PROVIDER=google
```

### Startup

```bash
# Terminal 1: Kokoro TTS
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest

# Terminal 2: Backend
cd backend
pip install fastapi uvicorn httpx pydantic pydantic-settings
uvicorn main:app --reload --port 8000

# Terminal 3: Frontend
cd frontend
npm install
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
| LLM response format | JSON | Reliably separates Japanese/English/romaji/coaching |
| Frontend framework | Next.js | Lonnie's preference; good DX for a single-page app |
| TTS server | Kokoro via Docker | Self-hosted, free, good Japanese voices |
| Coaching language | English only | User's native language for explanations |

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
