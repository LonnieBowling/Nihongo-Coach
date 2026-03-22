import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from adapters.llm.base import AbstractLLMAdapter
from adapters.llm.groq_adapter import GroqAdapter
from adapters.tts.base import AbstractTTSAdapter
from adapters.tts.kokoro_adapter import KokoroAdapter
from config import settings
from routers import chat, sessions, tts
from services.conversation import ConversationService

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def get_llm_adapter() -> AbstractLLMAdapter:
    if settings.llm_provider == "groq":
        return GroqAdapter(api_key=settings.groq_api_key, model=settings.groq_model)
    raise ValueError(f"Unknown LLM provider: {settings.llm_provider}")


def get_tts_adapter() -> AbstractTTSAdapter:
    if settings.tts_provider == "kokoro":
        return KokoroAdapter()
    raise ValueError(f"Unknown TTS provider: {settings.tts_provider}")


app = FastAPI(title="Nihongo Coach", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router)
app.include_router(sessions.router)
app.include_router(tts.router)

# Serve cached audio files
os.makedirs(settings.audio_dir, exist_ok=True)
app.mount("/api/audio", StaticFiles(directory=settings.audio_dir), name="audio")


@app.on_event("startup")
async def startup():
    llm = get_llm_adapter()
    tts_adapter = get_tts_adapter()

    app.state.tts_adapter = tts_adapter
    app.state.conversation_service = ConversationService(llm=llm, tts=tts_adapter)

    logger.info(f"LLM: {settings.llm_provider} ({settings.groq_model})")
    logger.info(f"TTS: {settings.tts_provider} (local Kokoro)")


@app.get("/api/health")
async def health():
    return {"status": "ok"}
