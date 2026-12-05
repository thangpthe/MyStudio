"""Voice cloning endpoints powered by VieNeu-TTS."""

import shutil
import tempfile
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.config import MAX_TEXT_LENGTH
from app.services.history import save_audio_record
from app.services.vieneu_tts import clone_voice_wav_bytes, list_vietnamese_voices

router = APIRouter(prefix="/clone", tags=["Voice Clone"])


@router.get("/voices")
def list_clone_voices() -> dict[str, list[dict[str, str]]]:
    """Return preset and custom-enrolled Vietnamese voices."""
    return {"voices": list_vietnamese_voices()}


@router.post("")
async def clone_voice(
    text: Annotated[str, Form(..., min_length=1, max_length=MAX_TEXT_LENGTH)],
    reference_audio: Annotated[UploadFile, File(...)],
    denoise: Annotated[bool, Form()] = True,
    use_ref_codes: Annotated[bool, Form()] = True,
    temperature: Annotated[float, Form(ge=0.1, le=1.2)] = 0.5,
    top_p: Annotated[float, Form(ge=0.1, le=1.0)] = 0.9,
    save_voice_name: Annotated[str | None, Form()] = None,
    save_to_history: Annotated[bool, Form()] = True,
    title: Annotated[str | None, Form()] = None,
    mode: Annotated[str, Form()] = "v3turbo",
) -> Response:
    """Clone a voice from an uploaded reference audio clip and synthesize speech."""
    suffix = Path(reference_audio.filename or "reference.wav").suffix or ".wav"
    temp_path: Path | None = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            shutil.copyfileobj(reference_audio.file, tmp)
            temp_path = Path(tmp.name)

        wav_bytes, duration_seconds, enrolled_name = await run_in_threadpool(
            clone_voice_wav_bytes,
            text=text,
            ref_audio_path=temp_path,
            denoise=denoise,
            use_ref_codes=use_ref_codes,
            temperature=temperature,
            top_p=top_p,
            save_voice_name=save_voice_name,
            mode=mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Voice cloning failed: {exc}") from exc
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)

    headers = {
        "Content-Disposition": 'inline; filename="cloned.wav"',
        "X-Audio-Duration": str(duration_seconds),
    }
    if enrolled_name:
        headers["X-Cloned-Voice"] = enrolled_name

    if save_to_history:
        record = await run_in_threadpool(
            save_audio_record,
            wav_bytes=wav_bytes,
            text=text,
            lang_code="vi",
            voice=enrolled_name or "cloned_voice",
            speed=1.0,
            duration_seconds=duration_seconds,
            title=title or (f"Clone: {enrolled_name}" if enrolled_name else None),
        )
        headers["X-Audio-Id"] = record.id

    return Response(content=wav_bytes, media_type="audio/wav", headers=headers)
