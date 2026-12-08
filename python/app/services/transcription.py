
from __future__ import annotations

import logging
import os
import threading
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

SUPPORTED_MODELS = {
    "tiny",
    "base",
    "small",
    "medium",
    "large-v3",
    "large-v3-turbo",
}

_MODEL_INSTANCE = None
_MODEL_CONFIG: tuple[str, str, str, str] | None = None

_MODEL_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Lock()


def _local_model_path(model_size: str) -> Path | None:
    """Find a locally cached CTranslate2 model without contacting Hugging Face."""
    configured_root = os.environ.get("WHISPER_MODEL_DIR")
    roots = []

    if configured_root:
        configured_path = Path(configured_root).expanduser()
        roots.extend((configured_path, configured_path / f"faster-whisper-{model_size}"))

    repository_root = Path(__file__).resolve().parents[3]
    roots.append(repository_root / "models" / f"faster-whisper-{model_size}")

    cache_roots = []
    if os.environ.get("HUGGINGFACE_HUB_CACHE"):
        cache_roots.append(Path(os.environ["HUGGINGFACE_HUB_CACHE"]))
    if os.environ.get("HF_HOME"):
        cache_roots.append(Path(os.environ["HF_HOME"]) / "hub")
    cache_roots.append(Path.home() / ".cache" / "huggingface" / "hub")

    cache_model_dir = (
        f"models--Systran--faster-whisper-{model_size}"
    )
    for cache_root in cache_roots:
        snapshot_root = cache_root / cache_model_dir / "snapshots"
        if snapshot_root.is_dir():
            roots.extend(sorted(snapshot_root.iterdir(), reverse=True))

    for candidate in roots:
        if (candidate / "config.json").is_file() and (
            (candidate / "model.bin").is_file()
            or (candidate / "model.bin" ).is_symlink()
        ):
            return candidate

    return None


def _resolve_model(model_size: str) -> tuple[str, Path]:
    """Resolve a requested model to a local model directory."""
    local_path = _local_model_path(model_size)
    if local_path:
        return model_size, local_path

    # The MVP requests ``tiny`` by default, but this installation has only
    # downloaded the small model. Use it locally rather than attempting an
    # outbound model download.
    if model_size == "tiny":
        fallback_path = _local_model_path("small")
        if fallback_path:
            logger.warning(
                "Local Whisper model tiny is unavailable; using local small model."
            )
            return "small", fallback_path

    raise ValueError(
        f"Whisper model '{model_size}' is not available locally. "
        "Set WHISPER_MODEL_DIR to a downloaded faster-whisper model directory."
    )


def _resolve_device(device: str) -> str:
    """Resolve automatic device selection."""
    if device not in {"auto", "cpu", "cuda"}:
        raise ValueError("device phải là auto, cpu hoặc cuda.")

    if device == "cpu":
        return "cpu"

    try:
        import ctranslate2

        cuda_count = ctranslate2.get_cuda_device_count()
    except Exception as exc:
        logger.warning("Không kiểm tra được CUDA: %s", exc)
        cuda_count = 0

    if device == "cuda":
        if cuda_count < 1:
            raise ValueError(
                "Không phát hiện CUDA device. "
                "Hãy kiểm tra driver NVIDIA và CTranslate2."
            )
        return "cuda"

    return "cuda" if cuda_count > 0 else "cpu"


def _resolve_compute_type(device: str, compute_type: str) -> str:
    """Resolve automatic compute type and validate explicit choices."""
    allowed = {
        "auto",
        "int8",
        "int8_float16",
        "float16",
        "float32",
    }

    if compute_type not in allowed:
        raise ValueError(
            f"compute_type không hợp lệ: {compute_type}"
        )

    if compute_type == "auto":
        return "float16" if device == "cuda" else "int8"

    if device == "cpu" and compute_type in {
        "float16",
        "int8_float16",
    }:
        raise ValueError(
            f"compute_type={compute_type} không phù hợp với CPU."
        )

    return compute_type


def _get_model(
    model_size: str,
    device: str,
    compute_type: str,
):
    """Load and cache one Whisper model instance."""
    global _MODEL_INSTANCE, _MODEL_CONFIG

    if model_size not in SUPPORTED_MODELS:
        raise ValueError(
            f"Model không được hỗ trợ: {model_size}"
        )

    resolved_model_size, model_path = _resolve_model(model_size)
    config = (resolved_model_size, str(model_path), device, compute_type)

    with _MODEL_LOCK:
        if (
            _MODEL_INSTANCE is not None
            and _MODEL_CONFIG == config
        ):
            return _MODEL_INSTANCE, resolved_model_size

        from faster_whisper import WhisperModel

        logger.info(
            "Loading faster-whisper model=%s device=%s compute_type=%s",
            resolved_model_size,
            device,
            compute_type,
        )

        model = WhisperModel(
            str(model_path),
            device=device,
            compute_type=compute_type,
        )

        _MODEL_INSTANCE = model
        _MODEL_CONFIG = config

        logger.info("Whisper model loaded successfully.")

        return _MODEL_INSTANCE, resolved_model_size


def transcribe_audio(
    audio_path: str | Path,
    model_size: str = "small",
    language: str | None = "auto",
    device: str = "auto",
    compute_type: str = "auto",
    word_timestamps: bool = True,
    vad_filter: bool = True,
) -> dict[str, Any]:
    """
    Transcribe an audio file using faster-whisper.

    Returns language information, duration, and transcript segments.
    """
    audio_path = Path(audio_path)

    if not audio_path.exists():
        raise ValueError("Không tìm thấy file âm thanh.")

    if audio_path.stat().st_size == 0:
        raise ValueError("File âm thanh rỗng.")

    if model_size not in SUPPORTED_MODELS:
        raise ValueError(
            f"Model không được hỗ trợ: {model_size}"
        )

    if language in {"", "auto", None}:
        language = None

    if language is not None:
        language = language.strip().lower()

    resolved_device = _resolve_device(device)
    resolved_compute_type = _resolve_compute_type(
        resolved_device,
        compute_type,
    )

    model, resolved_model_size = _get_model(
        model_size,
        resolved_device,
        resolved_compute_type,
    )

    logger.info(
        "Starting transcription: file=%s model=%s language=%s",
        audio_path.name,
        model_size,
        language or "auto",
    )

    with _INFERENCE_LOCK:
        segments_generator, info = model.transcribe(
            str(audio_path),
            task="transcribe",
            language=language,
            beam_size=5,
            word_timestamps=word_timestamps,
            vad_filter=vad_filter,
            condition_on_previous_text=True,
            vad_parameters={
                "min_silence_duration_ms": 500,
            },
        )

        segments = list(segments_generator)

    result_segments = []

    for segment in segments:
        words = []

        if word_timestamps and segment.words:
            for word in segment.words:
                words.append(
                    {
                        "start": word.start,
                        "end": word.end,
                        "word": word.word,
                        "probability": word.probability,
                    }
                )

        result_segments.append(
            {
                "id": segment.id,
                "start": segment.start,
                "end": segment.end,
                "text": segment.text.strip(),
                "words": words,
            }
        )

    result = {
        "language": info.language,
        "language_probability": info.language_probability,
        "duration": info.duration,
        "model": resolved_model_size,
        "device": resolved_device,
        "compute_type": resolved_compute_type,
        "segments": result_segments,
    }

    logger.info(
        "Transcription completed: %d segments, duration=%.2fs",
        len(result_segments),
        info.duration,
    )

    return result
