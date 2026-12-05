"""Persistent audio history storage in python/outputs/."""

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.config import HISTORY_INDEX_FILE, OUTPUT_DIR
from app.schemas import AudioRecord

_LOCK = threading.Lock()


def _ensure_storage() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if not HISTORY_INDEX_FILE.exists():
        HISTORY_INDEX_FILE.write_text("[]", encoding="utf-8")


def _read_index() -> list[dict]:
    _ensure_storage()
    try:
        data = json.loads(HISTORY_INDEX_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _write_index(records: list[dict]) -> None:
    _ensure_storage()
    HISTORY_INDEX_FILE.write_text(json.dumps(records, indent=2), encoding="utf-8")


def _build_title(text: str, custom_title: str | None) -> str:
    if custom_title and custom_title.strip():
        return custom_title.strip()
    snippet = " ".join(text.strip().split())
    return snippet[:48] + ("..." if len(snippet) > 48 else "")


def save_audio_record(
    wav_bytes: bytes,
    text: str,
    lang_code: str,
    voice: str,
    speed: float,
    duration_seconds: float,
    title: str | None = None,
) -> AudioRecord:
    """Save WAV file to disk and prepend its metadata record to history.json."""
    item_id = uuid.uuid4().hex[:12]
    filename = f"{item_id}.wav"

    with _LOCK:
        _ensure_storage()
        wav_path = OUTPUT_DIR / filename
        wav_path.write_bytes(wav_bytes)

        record = AudioRecord(
            id=item_id,
            title=_build_title(text, title),
            text=text.strip(),
            lang_code=lang_code,
            voice=voice,
            speed=speed,
            duration_seconds=duration_seconds,
            size_bytes=len(wav_bytes),
            created_at=datetime.now(timezone.utc).isoformat(),
            audio_url=f"/history/{item_id}/audio",
        )
        records = _read_index()
        records.insert(0, record.model_dump())
        _write_index(records)
        return record


def list_audio_records() -> list[AudioRecord]:
    """Return all saved audio records, newest first."""
    with _LOCK:
        records = _read_index()
        return [AudioRecord(**item) for item in records]


def get_audio_file_path(item_id: str) -> Path | None:
    """Return the WAV file path for a valid item_id, or None if missing."""
    if not item_id.isalnum():
        return None
    wav_path = OUTPUT_DIR / f"{item_id}.wav"
    return wav_path if wav_path.exists() else None


def delete_audio_record(item_id: str) -> bool:
    """Delete an audio record and its WAV file. Returns True if found."""
    if not item_id.isalnum():
        return False

    with _LOCK:
        records = _read_index()
        remaining = [item for item in records if item.get("id") != item_id]
        if len(remaining) == len(records):
            return False
        _write_index(remaining)
        wav_path = OUTPUT_DIR / f"{item_id}.wav"
        if wav_path.exists():
            wav_path.unlink()
        return True
