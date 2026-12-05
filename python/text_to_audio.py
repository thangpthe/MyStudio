"""Convert text to speech audio (.wav) using Kokoro TTS."""

import argparse
import io
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

SAMPLE_RATE = 24000
_PIPELINE_CACHE: dict[tuple[str, str | None], KPipeline] = {}


def get_pipeline(lang_code: str = "a", device: str | None = None) -> KPipeline:
    """Return a cached KPipeline for the given language and device."""
    key = (lang_code, device)
    if key not in _PIPELINE_CACHE:
        pipeline_kwargs: dict[str, object] = {"lang_code": lang_code}
        if device:
            pipeline_kwargs["device"] = device
        _PIPELINE_CACHE[key] = KPipeline(**pipeline_kwargs)
    return _PIPELINE_CACHE[key]


def synthesize_audio(
    text: str,
    lang_code: str = "a",
    voice: str = "af_heart",
    speed: float = 1.0,
    device: str | None = None,
) -> tuple[np.ndarray, int]:
    """Synthesize speech samples from text and return (audio_array, sample_rate)."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text must not be empty.")

    pipeline = get_pipeline(lang_code=lang_code, device=device)
    generator = pipeline(cleaned, voice=voice, speed=speed)

    audio_chunks = [np.asarray(audio) for _, _, audio in generator if audio is not None]
    if not audio_chunks:
        raise RuntimeError("Kokoro did not produce any audio chunks.")

    return np.concatenate(audio_chunks), SAMPLE_RATE


def synthesize_wav_bytes(
    text: str,
    lang_code: str = "a",
    voice: str = "af_heart",
    speed: float = 1.0,
    device: str | None = None,
) -> bytes:
    """Synthesize speech from text and return WAV-encoded bytes."""
    full_audio, sample_rate = synthesize_audio(
        text=text,
        lang_code=lang_code,
        voice=voice,
        speed=speed,
        device=device,
    )
    buffer = io.BytesIO()
    sf.write(buffer, full_audio, sample_rate, format="WAV")
    return buffer.getvalue()


def text_to_audio(
    text: str,
    output_path: str | Path = "output.wav",
    lang_code: str = "a",
    voice: str = "af_heart",
    speed: float = 1.0,
    device: str | None = None,
) -> Path:
    """Synthesize speech from text using Kokoro and save as a 24 kHz WAV file."""
    full_audio, sample_rate = synthesize_audio(
        text=text,
        lang_code=lang_code,
        voice=voice,
        speed=speed,
        device=device,
    )
    out_file = Path(output_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_file), full_audio, sample_rate)
    return out_file


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert text to a WAV audio file using Kokoro TTS."
    )
    parser.add_argument(
        "text",
        nargs="?",
        help="Text to synthesize. If omitted, use --file or a default sample.",
    )
    parser.add_argument(
        "-f",
        "--file",
        type=Path,
        help="Path to a UTF-8 text file to synthesize.",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=Path(__file__).parent / "output.wav",
        help="Output WAV file path (default: python/output.wav).",
    )
    parser.add_argument(
        "-l",
        "--lang",
        default="a",
        help="Language code: a=US English, b=UK English, e=Spanish, f=French, etc. (default: a).",
    )
    parser.add_argument(
        "-v",
        "--voice",
        default="af_heart",
        help="Kokoro voice name (default: af_heart).",
    )
    parser.add_argument(
        "-s",
        "--speed",
        type=float,
        default=1.0,
        help="Speech speed multiplier (default: 1.0).",
    )
    parser.add_argument(
        "-d",
        "--device",
        default=None,
        help="Optional compute device (e.g., cpu or cuda).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    if args.file is not None:
        text = args.file.read_text(encoding="utf-8")
    elif args.text is not None:
        text = args.text
    else:
        text = "Hello! This audio was generated locally using Kokoro text to speech."

    saved_path = text_to_audio(
        text=text,
        output_path=args.output,
        lang_code=args.lang,
        voice=args.voice,
        speed=args.speed,
        device=args.device,
    )
    print(f"Saved audio to: {saved_path.resolve()}")


if __name__ == "__main__":
    main()
