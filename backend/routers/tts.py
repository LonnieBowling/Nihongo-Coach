import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response

from models.schemas import TTSRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


@router.post("/tts")
async def synthesize_speech(req: TTSRequest, request: Request):
    tts_adapter = request.app.state.tts_adapter

    try:
        audio_bytes = await tts_adapter.synthesize(
            text=req.text,
            language=req.language,
            speed=req.speed,
        )
    except Exception as e:
        logger.error(f"TTS synthesis failed: {e}")
        raise HTTPException(status_code=503, detail="TTS service unavailable")

    return Response(content=audio_bytes, media_type="audio/wav")
