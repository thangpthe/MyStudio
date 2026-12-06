
from __future__ import annotations

import logging
import tempfile
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.transcription import transcribe_audio

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/transcribe",
    tags=["Transcription"],
)

MAX_UPLOAD_SIZE = 500 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".wav",
    ".mp3",
    ".m4a",
    ".mp4",
    ".aac",
    ".flac",
    ".ogg",
    ".opus",
    ".webm",
    ".wma",
    ".aiff",
    ".aif",
}


@router.post("")
async def create_transcription(
    audio: Annotated[UploadFile, File(...)],
    model_size: Annotated[str, Form()] = "small",
    language: Annotated[str, Form()] = "auto",
    device: Annotated[str, Form()] = "auto",
    compute_type: Annotated[str, Form()] = "auto",
    word_timestamps: Annotated[bool, Form()] = True,
    vad_filter: Annotated[bool, Form()] = True,
):
    """
    Upload an audio file and return its transcription.
    """
    filename = audio.filename or "audio"

    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                "Định dạng file không được hỗ trợ. "
                f"Các định dạng cho phép: "
                f"{', '.join(sorted(ALLOWED_EXTENSIONS))}"
            ),
        )

    if model_size not in {
        "tiny",
        "base",
        "small",
        "medium",
        "large-v3",
        "large-v3-turbo",
    }:
        raise HTTPException(
            status_code=400,
            detail="Model Whisper không hợp lệ.",
        )

    temp_path = None

    try:
        suffix = extension or ".wav"

        with tempfile.NamedTemporaryFile(
            suffix=suffix,
            delete=False,
        ) as temp_file:
            temp_path = Path(temp_file.name)

            total_size = 0

            while True:
                chunk = await audio.read(1024 * 1024)

                if not chunk:
                    break

                total_size += len(chunk)

                if total_size > MAX_UPLOAD_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="File vượt quá giới hạn 500 MB.",
                    )

                temp_file.write(chunk)

        if total_size == 0:
            raise HTTPException(
                status_code=400,
                detail="File âm thanh không có dữ liệu.",
            )

        result = await run_in_threadpool(
            transcribe_audio,
            temp_path,
            model_size,
            language,
            device,
            compute_type,
            word_timestamps,
            vad_filter,
        )

        return result

    except HTTPException:
        raise

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        logger.exception(
            "Transcription failed for file: %s",
            filename,
        )

        raise HTTPException(
            status_code=500,
            detail="Không thể xử lý file âm thanh. "
                   "Kiểm tra log backend để biết chi tiết.",
        ) from exc

    finally:
        if temp_path and temp_path.exists():
            try:
                temp_path.unlink()
            except OSError:
                logger.warning(
                    "Cannot remove temporary file: %s",
                    temp_path,
                )

        await audio.close()
