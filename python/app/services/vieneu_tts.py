"""Service layer for VieNeu-TTS (Vietnamese TTS & instant voice cloning)."""

import io
import json
import threading
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

from app.config import OUTPUT_DIR

_VIENEU_LOCK = threading.Lock()
_VIENEU_CACHE: dict[str, Any] = {}
_CUSTOM_VOICES_FILE = OUTPUT_DIR / "cloned_voices.json"


def get_vieneu_loaded_count() -> int:
    """Return number of cached VieNeu-TTS instances."""
    return len(_VIENEU_CACHE)


def get_vieneu_engine(mode: str = "v3turbo") -> Any:
    """Return a cached Vieneu instance for the requested mode."""
    with _VIENEU_LOCK:
        if mode not in _VIENEU_CACHE:
            from vieneu import Vieneu

            _VIENEU_CACHE[mode] = Vieneu(mode=mode)
        return _VIENEU_CACHE[mode]


def _read_custom_voices() -> list[dict[str, str]]:
    if not _CUSTOM_VOICES_FILE.exists():
        return []
    try:
        data = json.loads(_CUSTOM_VOICES_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _record_custom_voice(name: str) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    voices = _read_custom_voices()
    if not any(v.get("id") == name for v in voices):
        voices.append(
            {
                "id": name,
                "label": f"{name} (Cloned)",
                "lang": "vi",
                "gender": "Custom",
            }
        )
        _CUSTOM_VOICES_FILE.write_text(json.dumps(voices, indent=2), encoding="utf-8")


def list_vietnamese_voices() -> list[dict[str, str]]:
    """Return Vietnamese voices (cached presets if loaded + default + custom cloned)."""
    voices: list[dict[str, str]] = []
    seen: set[str] = set()

    if "v3turbo" in _VIENEU_CACHE:
        engine = _VIENEU_CACHE["v3turbo"]
        for label, voice_id in engine.list_preset_voices():
            if voice_id not in seen:
                seen.add(voice_id)
                voices.append(
                    {
                        "id": voice_id,
                        "label": label,
                        "lang": "vi",
                        "gender": "Preset",
                    }
                )
    else:
        voices.append(
            {
                "id": "default",
                "label": "VieNeu Default (Vietnamese)",
                "lang": "vi",
                "gender": "Preset",
            }
        )
        seen.add("default")

    for custom in _read_custom_voices():
        cid = custom.get("id", "")
        if cid and cid not in seen:
            seen.add(cid)
            voices.append(custom)

    return voices


def _encode_wav(audio: np.ndarray, sample_rate: int) -> tuple[bytes, float]:
    arr = np.asarray(audio, dtype=np.float32)
    duration_seconds = round(float(len(arr)) / float(sample_rate), 2)
    buffer = io.BytesIO()
    sf.write(buffer, arr, sample_rate, format="WAV")
    return buffer.getvalue(), duration_seconds


def synthesize_vietnamese_wav_bytes(
    text: str,
    voice: str | None = None,
    mode: str = "v3turbo",
) -> tuple[bytes, float]:
    """Synthesize Vietnamese speech using VieNeu-TTS and return (wav_bytes, duration)."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    engine = get_vieneu_engine(mode=mode)
    selected_voice = None if not voice or voice == "default" else voice
    audio = engine.infer(text=cleaned, voice=selected_voice)
    return _encode_wav(audio, engine.sample_rate)


def clone_voice_wav_bytes(
    text: str,
    ref_audio_path: str | Path,
    denoise: bool = True,
    save_voice_name: str | None = None,
    mode: str = "v3turbo",
) -> tuple[bytes, float, str | None]:
    """Clone a voice from a reference audio file and synthesize speech."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    engine = get_vieneu_engine(mode=mode)
    enrolled_name: str | None = None

    if save_voice_name and save_voice_name.strip():
        enrolled_name = engine.add_voice(
            save_voice_name.strip(),
            str(ref_audio_path),
            denoise=denoise,
            save=True,
        )
        _record_custom_voice(enrolled_name)
        audio = engine.infer(text=cleaned, voice=enrolled_name)
    else:
        audio = engine.infer(
            text=cleaned,
            ref_audio=str(ref_audio_path),
            denoise=denoise,
        )

    wav_bytes, duration_seconds = _encode_wav(audio, engine.sample_rate)
    return wav_bytes, duration_seconds, enrolled_name
