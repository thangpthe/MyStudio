"""Text-to-speech synthesis and voice catalog endpoints."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.schemas import TTSRequest, VoicesResponse
from app.services.history import save_audio_record
from app.services.tts import LANGUAGES, get_all_voices, synthesize_wav_bytes

router = APIRouter(tags=["TTS"])


@router.get("/voices", response_model=VoicesResponse)
def list_voices(
    lang: Annotated[str | None, Query(description="Optional language code filter.")] = None,
    load_vi_presets: Annotated[
        bool, Query(description="Load full VieNeu Vietnamese preset voices.")
    ] = False,
) -> VoicesResponse:
    """Return supported languages and preset/cloned voices."""
    all_voices = get_all_voices(load_vi_presets=load_vi_presets)
    filtered_voices = (
        [voice for voice in all_voices if voice["lang"] == lang] if lang else all_voices
    )
    return VoicesResponse(languages=LANGUAGES, voices=filtered_voices)


@router.post("/tts")
async def generate_tts(payload: TTSRequest) -> Response:
    """Synthesize speech from text and return a WAV audio response."""
    try:
        wav_bytes, duration_seconds = await run_in_threadpool(
            synthesize_wav_bytes,
            text=payload.text,
            lang_code=payload.lang_code,
            voice=payload.voice,
            speed=payload.speed,
            temperature=payload.temperature,
            top_p=payload.top_p,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS synthesis failed: {exc}") from exc

    headers = {
        "Content-Disposition": 'inline; filename="speech.wav"',
        "X-Audio-Duration": str(duration_seconds),
    }

    if payload.save_to_history:
        record = await run_in_threadpool(
            save_audio_record,
            wav_bytes=wav_bytes,
            text=payload.text,
            lang_code=payload.lang_code,
            voice=payload.voice,
            speed=payload.speed,
            duration_seconds=duration_seconds,
            title=payload.title,
        )
        headers["X-Audio-Id"] = record.id

    return Response(content=wav_bytes, media_type="audio/wav", headers=headers)
