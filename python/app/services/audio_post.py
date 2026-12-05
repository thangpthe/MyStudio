"""Post-processing for synthesized audio (output noise filtering)."""

from typing import Any

import librosa
import numpy as np

DENOISER_RATE = 44100
CHUNK_SECONDS = 20.0   # denoiser handles a single chunk of <= ~30 s
CONTEXT_SECONDS = 0.5  # extra audio on each side so chunk edges are not artifacts
SEARCH_SECONDS = 2.0   # window around a chunk boundary to look for a quiet spot


def get_engine_denoiser(engine: Any) -> Any | None:
    """Return the engine's ONNX denoiser (v3turbo / v3nano), or None.

    Both wrappers keep the real engine at ``engine.engine``; v3nano loads its
    denoiser lazily through ``_get_denoiser()``.
    """
    inner = getattr(engine, "engine", engine)
    den = getattr(inner, "denoiser", None)
    if den is None and hasattr(inner, "_get_denoiser"):
        den = inner._get_denoiser()
    return den if den is not None and hasattr(den, "denoise") else None


def _quiet_cut(wav: np.ndarray, target: int, sr: int) -> int:
    """Pick the quietest 20 ms frame near ``target`` so chunks split between words."""
    half = int(SEARCH_SECONDS * sr)
    frame = max(int(0.02 * sr), 1)
    lo = max(target - half, 0)
    hi = min(target + half, len(wav) - frame)
    if hi <= lo:
        return target
    rms = librosa.feature.rms(
        y=wav[lo : hi + frame], frame_length=frame, hop_length=frame, center=False
    )[0]
    return lo + int(np.argmin(rms)) * frame


def _chunk_bounds(wav: np.ndarray, sr: int) -> list[tuple[int, int]]:
    size = int(CHUNK_SECONDS * sr)
    if len(wav) <= int(size * 1.5):
        return [(0, len(wav))]
    cuts = [0]
    pos = size
    while pos < len(wav) - size // 2:
        cuts.append(_quiet_cut(wav, pos, sr))
        pos = cuts[-1] + size
    cuts.append(len(wav))
    return list(zip(cuts[:-1], cuts[1:]))


def denoise_output(
    audio: np.ndarray,
    sample_rate: int,
    denoiser: Any,
    strength: float = 1.0,
) -> np.ndarray:
    """Denoise synthesized audio and blend with the original.

    ``strength`` 0.0 returns the input unchanged, 1.0 returns the fully denoised
    signal, values in between mix the two (wet/dry). Long audio is processed in
    chunks split at quiet points. The result keeps the input sample rate/length.
    """
    arr = np.asarray(audio, dtype=np.float32)
    if arr.ndim > 1:
        arr = arr.mean(axis=1)
    strength = float(np.clip(strength, 0.0, 1.0))
    if strength <= 0.0 or arr.size == 0:
        return arr

    orig = (
        librosa.resample(arr, orig_sr=sample_rate, target_sr=DENOISER_RATE)
        if sample_rate != DENOISER_RATE
        else arr
    )
    ctx = int(CONTEXT_SECONDS * DENOISER_RATE)
    clean = np.zeros_like(orig)
    for a, b in _chunk_bounds(orig, DENOISER_RATE):
        lo, hi = max(a - ctx, 0), min(b + ctx, len(orig))
        out = np.asarray(denoiser.denoise(orig[lo:hi], DENOISER_RATE), dtype=np.float32)
        out = out[: hi - lo]
        if out.size < hi - lo:
            out = np.pad(out, (0, hi - lo - out.size))
        clean[a:b] = out[a - lo : a - lo + (b - a)]

    mixed = strength * clean + (1.0 - strength) * orig
    peak = float(np.max(np.abs(mixed)))
    if peak > 1.0:  # blending can slightly exceed full scale; avoid clipping
        mixed = mixed / peak

    if sample_rate != DENOISER_RATE:
        mixed = librosa.resample(mixed, orig_sr=DENOISER_RATE, target_sr=sample_rate)
        # Resampling round trip can be off by a sample; keep the original length.
        if mixed.size < arr.size:
            mixed = np.pad(mixed, (0, arr.size - mixed.size))
        mixed = mixed[: arr.size]
    return mixed.astype(np.float32)