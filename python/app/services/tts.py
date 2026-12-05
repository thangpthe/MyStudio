"""Service layer for Kokoro & VieNeu TTS synthesis and voice catalog."""

import io
from typing import Any

import numpy as np
import soundfile as sf
from kokoro import KPipeline

from app.config import SAMPLE_RATE
from app.services.vieneu_tts import (
    get_vieneu_loaded_count,
    list_vietnamese_voices,
    synthesize_vietnamese_wav_bytes,
)

_PIPELINE_CACHE: dict[tuple[str, str | None], KPipeline] = {}

LANGUAGES: list[dict[str, str]] = [
    {"code": "a", "label": "American English"},
    {"code": "b", "label": "British English"},
    {"code": "vi", "label": "Vietnamese (VieNeu-TTS)"},
    {"code": "e", "label": "Spanish"},
    {"code": "f", "label": "French"},
    {"code": "h", "label": "Hindi"},
    {"code": "i", "label": "Italian"},
    {"code": "p", "label": "Brazilian Portuguese"},
    {"code": "j", "label": "Japanese"},
    {"code": "z", "label": "Mandarin Chinese"},
]

KOKORO_VOICES: list[dict[str, str]] = [
    {"id": "af_heart", "label": "Heart", "lang": "a", "gender": "Female"},
    {"id": "af_bella", "label": "Bella", "lang": "a", "gender": "Female"},
    {"id": "af_nicole", "label": "Nicole", "lang": "a", "gender": "Female"},
    {"id": "af_sarah", "label": "Sarah", "lang": "a", "gender": "Female"},
    {"id": "af_sky", "label": "Sky", "lang": "a", "gender": "Female"},
    {"id": "am_adam", "label": "Adam", "lang": "a", "gender": "Male"},
    {"id": "am_michael", "label": "Michael", "lang": "a", "gender": "Male"},
    {"id": "bf_emma", "label": "Emma", "lang": "b", "gender": "Female"},
    {"id": "bf_isabella", "label": "Isabella", "lang": "b", "gender": "Female"},
    {"id": "bm_george", "label": "George", "lang": "b", "gender": "Male"},
    {"id": "bm_lewis", "label": "Lewis", "lang": "b", "gender": "Male"},
]


def get_all_voices(load_vi_presets: bool = False) -> list[dict[str, str]]:
    """Return combined Kokoro and VieNeu-TTS voice catalog."""
    return [*KOKORO_VOICES, *list_vietnamese_voices(load_presets=load_vi_presets)]


def get_loaded_pipeline_count() -> int:
    """Return number of cached TTS engines/pipelines in memory."""
    return len(_PIPELINE_CACHE) + get_vieneu_loaded_count()


def get_pipeline(lang_code: str = "a", device: str | None = None) -> KPipeline:
    """Return a cached KPipeline for the given language and device."""
    key = (lang_code, device)
    if key not in _PIPELINE_CACHE:
        kwargs: dict[str, Any] = {"lang_code": lang_code}
        if device:
            kwargs["device"] = device
        _PIPELINE_CACHE[key] = KPipeline(**kwargs)
    return _PIPELINE_CACHE[key]


def synthesize_audio(
    text: str,
    lang_code: str = "a",
    voice: str = "af_heart",
    speed: float = 1.0,
    device: str | None = None,
) -> tuple[np.ndarray, int]:
    """Synthesize speech samples using Kokoro and return (audio_array, sample_rate)."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    pipeline = get_pipeline(lang_code=lang_code, device=device)
    generator = pipeline(cleaned, voice=voice, speed=speed)

    chunks = [np.asarray(audio) for _, _, audio in generator if audio is not None]
    if not chunks:
        raise RuntimeError("Kokoro did not produce any audio chunks.")

    return np.concatenate(chunks), SAMPLE_RATE


def synthesize_wav_bytes(
    text: str,
    lang_code: str = "a",
    voice: str = "af_heart",
    speed: float = 1.0,
    temperature: float = 0.55,
    top_p: float = 0.9,
    device: str | None = None,
) -> tuple[bytes, float]:
    """Synthesize speech and return (wav_bytes, duration_seconds)."""
    if lang_code == "vi":
        return synthesize_vietnamese_wav_bytes(
            text=text,
            voice=voice,
            speed=speed,
            temperature=temperature,
            top_p=top_p,
        )

    full_audio, sample_rate = synthesize_audio(
        text=text,
        lang_code=lang_code,
        voice=voice,
        speed=speed,
        device=device,
    )
    duration_seconds = round(float(len(full_audio)) / float(sample_rate), 2)
    buffer = io.BytesIO()
    sf.write(buffer, full_audio, sample_rate, format="WAV")
    return buffer.getvalue(), duration_seconds
