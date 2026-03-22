import logging

from fastapi import APIRouter, HTTPException, Request

from models.schemas import (
    CreateSessionRequest,
    CreateSessionResponse,
    ChatResponsePayload,
    ScenarioInfo,
    ScenariosResponse,
    Session,
)
from prompts.scenarios import SCENARIOS
from services.conversation import safe_synthesize, save_audio
from services.session import create_session, get_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


@router.post("/sessions", response_model=CreateSessionResponse)
async def create_new_session(req: CreateSessionRequest, request: Request):
    scenario = SCENARIOS.get(req.scenario)
    if not scenario:
        raise HTTPException(status_code=400, detail=f"Unknown scenario: {req.scenario}")

    session = create_session(req.scenario, req.language_level)

    # Generate TTS audio for the opening Japanese line
    tts_adapter = request.app.state.tts_adapter
    audio_url = None
    ja_audio_bytes = await safe_synthesize(
        tts_adapter,
        text=scenario["opening_line_ja"],
        language="ja",
        speed=1.0,
    )
    if ja_audio_bytes:
        filename = save_audio(ja_audio_bytes)
        audio_url = f"/api/audio/{filename}"

    opening = ChatResponsePayload(
        japanese_text=scenario["opening_line_ja"],
        romaji=scenario["opening_romaji"],
        english_translation=scenario["opening_line_en"],
        coaching_note=None,
        audio_url=audio_url,
    )

    return CreateSessionResponse(
        session_id=session.session_id,
        scenario=req.scenario,
        opening_message=opening,
    )


@router.get("/sessions/{session_id}")
async def get_session_history(session_id: str):
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.get("/scenarios", response_model=ScenariosResponse)
async def list_scenarios():
    scenarios = [
        ScenarioInfo(
            id=key,
            name=data["name"],
            description=data["description"],
        )
        for key, data in SCENARIOS.items()
    ]
    return ScenariosResponse(scenarios=scenarios)
