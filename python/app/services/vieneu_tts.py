"""Service layer for VieNeu-TTS (Vietnamese TTS & instant voice cloning)."""

import io
import json
import tempfile
import threading
from pathlib import Path
from typing import Any
import vieneu
import logging
logger = logging.getLogger(__name__)
import librosa
import numpy as np
import soundfile as sf

from app.config import OUTPUT_DIR
from app.services.audio_post import denoise_output, get_engine_denoiser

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


def list_vietnamese_voices(load_presets: bool = False) -> list[dict[str, str]]:
    """Return Vietnamese voices (preset voices if loaded/requested + custom cloned)."""
    voices: list[dict[str, str]] = []
    seen: set[str] = set()

    if load_presets and "v3turbo" not in _VIENEU_CACHE:
        get_vieneu_engine("v3turbo")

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


REF_MAX_SECONDS = 8.0  # the engine only uses the first 8 s of a reference clip
REF_MIN_SECONDS = 3.0
REF_TRIM_DB = 30  # same silence threshold the engine applies itself


def prepare_reference_wav(
    ref_audio_path: str | Path,
    engine: Any,
    denoise_strength: float = 0.0,
    start_seconds: float = 0.0,
) -> Path:
    """Decode a reference clip into the exact WAV that is fed to the engine.

    Steps: decode to mono at the original sample rate (no resampling), take up to
    8 s starting at ``start_seconds``, trim edge silence, then optionally filter
    noise (``denoise_strength`` 0.0-1.0, blended with the original). The level is
    left untouched and the file is written as float32 so nothing is requantized.
    """
    wav, sr = librosa.load(str(ref_audio_path), sr=None, mono=True)
    if wav.size == 0:
        raise ValueError("Reference audio file is empty.")

    start = int(max(start_seconds, 0.0) * sr)
    if start >= wav.size:
        raise ValueError("Reference start offset is beyond the end of the audio.")
    wav = wav[start : start + int(REF_MAX_SECONDS * sr)]

    trimmed, _ = librosa.effects.trim(wav, top_db=REF_TRIM_DB)
    if trimmed.size > 0:
        wav = trimmed
    if wav.size == 0:
        raise ValueError("Reference audio contains no usable speech.")

    if denoise_strength > 0:
        denoiser = get_engine_denoiser(engine)
        if denoiser is None:
            raise ValueError("Reference noise filter is not available for this engine mode.")
        wav = denoise_output(wav, int(sr), denoiser, denoise_strength)

    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
        out_path = Path(tmp.name)
    sf.write(str(out_path), wav.astype(np.float32), int(sr), subtype="FLOAT")
    return out_path


def preview_reference_wav_bytes(
    ref_audio_path: str | Path,
    mode: str = "v3turbo",
    denoise_strength: float = 0.0,
    start_seconds: float = 0.0,
) -> tuple[bytes, float]:
    """Return the processed reference clip so the user can listen before cloning."""
    engine = get_vieneu_engine(mode=mode)
    prepared = prepare_reference_wav(ref_audio_path, engine, denoise_strength, start_seconds)
    try:
        data, sr = sf.read(str(prepared), dtype="float32")
    finally:
        prepared.unlink(missing_ok=True)
    return _encode_wav(data, int(sr))


def _encode_wav(
    audio: np.ndarray,
    sample_rate: int,
    speed: float = 1.0,
) -> tuple[bytes, float]:
    arr = np.asarray(audio, dtype=np.float32)
    if arr.ndim > 1:
        arr = arr.mean(axis=1)
    if speed != 1.0 and arr.size > 0:
        arr = librosa.effects.time_stretch(arr, rate=float(speed))

    duration_seconds = round(float(len(arr)) / float(sample_rate), 2)
    buffer = io.BytesIO()
    sf.write(buffer, arr, sample_rate, format="WAV")
    return buffer.getvalue(), duration_seconds


def synthesize_vietnamese_wav_bytes(
    text: str,
    voice: str | None = None,
    speed: float = 1.0,
    temperature: float = 0.55,
    top_p: float = 0.9,
    mode: str = "v3turbo",
) -> tuple[bytes, float]:
    """Synthesize Vietnamese speech using VieNeu-TTS and return (wav_bytes, duration)."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    engine = get_vieneu_engine(mode=mode)
    selected_voice = None if not voice or voice == "default" else voice
    audio = engine.infer(
        text=cleaned,
        voice=selected_voice,
        temperature=temperature,
        top_p=top_p,
    )
    return _encode_wav(audio, engine.sample_rate, speed=speed)


def clone_voice_wav_bytes(
    text: str,
    ref_audio_path: str | Path,
    ref_denoise: float = 0.0,
    use_ref_codes: bool = True,
    temperature: float = 0.5,
    top_p: float = 0.9,
    save_voice_name: str | None = None,
    mode: str = "v3turbo",
    speed: float = 1.0,
    output_denoise: float = 0.0,
    ref_start: float = 0.0,
) -> tuple[bytes, float, str | None]:
    """Clone a voice from a reference audio file and synthesize speech.

    ``ref_denoise`` (0.0-1.0) filters noise from the reference clip before the
    voice is extracted; ``ref_start`` picks where the 8 s window begins.
    ``output_denoise`` (0.0-1.0) filters noise from the generated audio itself
    (0 = off). ``speed`` is applied last, after noise filtering.
    """
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    engine = get_vieneu_engine(mode=mode)

    print(
    "[CLONE-DIAG]",
    "VieNeu version:", getattr(vieneu, "__version__", "unknown"),
    "| Backend:", getattr(engine, "backend", "unknown"),
    "| Engine:", type(engine.engine).__name__,
    "| Sample rate:", engine.sample_rate,
)

    denoiser = None
    if output_denoise > 0:
        denoiser = get_engine_denoiser(engine)
        if denoiser is None:
            raise ValueError(
                "Output noise filter is not available for this engine mode."
            )
    prepared_wav = prepare_reference_wav(
        ref_audio_path, engine, ref_denoise, ref_start
    )
    enrolled_name: str | None = None

    try:
        if save_voice_name and save_voice_name.strip():
            enrolled_name = engine.add_voice(
                save_voice_name.strip(),
                str(prepared_wav),
                denoise=False,  # already applied in prepare_reference_wav
                use_ref_codes=use_ref_codes,
                save=True,
            )
            _record_custom_voice(enrolled_name)
            audio = engine.infer(
                text=cleaned,
                voice=enrolled_name,
                use_ref_codes=use_ref_codes,
                temperature=temperature,
                top_p=top_p,
            )
        else:
            audio = engine.infer(
                text=cleaned,
                ref_audio=str(prepared_wav),
                denoise=False,  # already applied in prepare_reference_wav
                use_ref_codes=use_ref_codes,
                temperature=temperature,
                top_p=top_p,
            )
    finally:
        prepared_wav.unlink(missing_ok=True)

    if denoiser is not None:
        audio = denoise_output(audio, engine.sample_rate, denoiser, output_denoise)

    wav_bytes, duration_seconds = _encode_wav(audio, engine.sample_rate, speed=speed)
    return wav_bytes, duration_seconds, enrolled_name