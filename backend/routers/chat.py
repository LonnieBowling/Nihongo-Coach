import logging

from fastapi import APIRouter, HTTPException, Request

from models.schemas import ChatRequest, ChatResponse, ChatResponsePayload
from services.session import get_session, add_turn

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, request: Request):
    session = get_session(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    conversation_service = request.app.state.conversation_service

    try:
        parsed, audio_filename, coaching_audio_filename = (
            await conversation_service.process_turn(session, req.user_message)
        )
    except Exception as e:
        logger.error(f"Chat processing failed: {e}")
        raise HTTPException(status_code=502, detail="LLM service unavailable")

    turn = add_turn(
        session, req.user_message, parsed, audio_filename, coaching_audio_filename
    )

    audio_url = f"/api/audio/{audio_filename}" if audio_filename else None
    coaching_audio_url = (
        f"/api/audio/{coaching_audio_filename}" if coaching_audio_filename else None
    )

    return ChatResponse(
        session_id=session.session_id,
        response=ChatResponsePayload(
            japanese_text=parsed.japanese_text,
            romaji=parsed.romaji,
            english_translation=parsed.english_translation,
            coaching_note=parsed.coaching_note,
            feedback_type=parsed.feedback_type,
            user_translation=parsed.user_translation,
            audio_url=audio_url,
            coaching_audio_url=coaching_audio_url,
        ),
        turn_number=turn.turn_number,
    )
