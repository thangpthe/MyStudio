"""Unified Asset Manager service (images, SVGs, audio, video, tags, missing check)."""

import io
import json
import shutil
import threading
import uuid
from pathlib import Path
from typing import Any

from PIL import Image

from app.config import ASSETS_DIR, ASSETS_INDEX_FILE, PROJECTS_DIR

_ASSET_LOCK = threading.Lock()
MAX_ASSET_UPLOAD_BYTES = 500 * 1024 * 1024


def _ensure_storage() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    if not ASSETS_INDEX_FILE.exists():
        ASSETS_INDEX_FILE.write_text("[]", encoding="utf-8")


def _read_index() -> list[dict[str, Any]]:
    _ensure_storage()
    try:
        data = json.loads(ASSETS_INDEX_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _write_index(items: list[dict[str, Any]]) -> None:
    _ensure_storage()
    ASSETS_INDEX_FILE.write_text(
        json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def _detect_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".svg":
        return "svg"
    if ext in {".png", ".jpg", ".jpeg", ".webp"}:
        return "image"
    if ext in {".wav", ".mp3", ".ogg", ".m4a", ".flac"}:
        return "audio"
    if ext in {".mp4", ".webm", ".mov"}:
        return "video"
    return "image"


def save_uploaded_asset(
    raw_bytes: bytes,
    filename: str,
    tags: list[str] | None = None,
    description: str = "",
    project_id: str | None = None,
) -> dict[str, Any]:
    """Persist an uploaded asset to python/outputs/assets/ and record metadata."""
    asset_id = f"asset_{uuid.uuid4().hex[:10]}"
    ext = Path(filename).suffix.lower() or ".bin"
    stored_name = f"{asset_id}{ext}"
    file_type = _detect_type(filename)

    dimensions: dict[str, int] | None = None
    if file_type == "image":
        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                dimensions = {"width": img.width, "height": img.height}
        except Exception:
            dimensions = None

    with _ASSET_LOCK:
        _ensure_storage()
        (ASSETS_DIR / stored_name).write_bytes(raw_bytes)
        record = {
            "id": asset_id,
            "name": Path(filename).stem,
            "filePath": f"/assets/files/{stored_name}",
            "storedName": stored_name,
            "fileType": file_type,
            "dimensions": dimensions,
            "tags": tags or [],
            "description": description,
            "projectId": project_id,
            "missing": False,
        }
        items = _read_index()
        items.insert(0, record)
        _write_index(items)
        return record


def list_assets(
    query: str | None = None,
    file_type: str | None = None,
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    """List assets with optional search, type, and project filters + missing check."""
    with _ASSET_LOCK:
        items = _read_index()
        results: list[dict[str, Any]] = []
        q = (query or "").strip().lower()
        for item in items:
            stored = item.get("storedName", "")
            item["missing"] = not (ASSETS_DIR / stored).exists() if stored else False
            if file_type and item.get("fileType") != file_type:
                continue
            if project_id and item.get("projectId") != project_id:
                continue
            if q:
                haystack = (
                    f"{item.get('name', '')} {item.get('description', '')} "
                    f"{' '.join(item.get('tags', []))}"
                ).lower()
                if q not in haystack:
                    continue
            results.append(item)
        return results


def update_asset(
    asset_id: str,
    name: str | None = None,
    tags: list[str] | None = None,
    description: str | None = None,
) -> dict[str, Any] | None:
    """Rename or update tags/description for an asset."""
    with _ASSET_LOCK:
        items = _read_index()
        for item in items:
            if item.get("id") == asset_id:
                if name is not None and name.strip():
                    item["name"] = name.strip()
                if tags is not None:
                    item["tags"] = tags
                if description is not None:
                    item["description"] = description
                _write_index(items)
                return item
        return None


def duplicate_asset(asset_id: str) -> dict[str, Any] | None:
    """Duplicate an asset file and its metadata."""
    with _ASSET_LOCK:
        items = _read_index()
        for item in items:
            if item.get("id") == asset_id:
                src = ASSETS_DIR / item["storedName"]
                if not src.exists():
                    return None
                new_id = f"asset_{uuid.uuid4().hex[:10]}"
                new_stored = f"{new_id}{src.suffix}"
                shutil.copy2(src, ASSETS_DIR / new_stored)
                copied = {
                    **item,
                    "id": new_id,
                    "name": f"{item.get('name', 'Asset')} (Copy)",
                    "storedName": new_stored,
                    "filePath": f"/assets/files/{new_stored}",
                }
                items.insert(0, copied)
                _write_index(items)
                return copied
        return None


def delete_asset(asset_id: str) -> bool:
    """Delete an asset record and its file."""
    with _ASSET_LOCK:
        items = _read_index()
        target = next((i for i in items if i.get("id") == asset_id), None)
        if target is None:
            return False
        remaining = [i for i in items if i.get("id") != asset_id]
        _write_index(remaining)
        stored = target.get("storedName", "")
        if stored and (ASSETS_DIR / stored).exists():
            (ASSETS_DIR / stored).unlink()
        return True


def is_asset_referenced(asset_id: str, stored_name: str) -> bool:
    """Return whether a project JSON still references this asset."""
    if not asset_id or not stored_name:
        return False

    for project_file in PROJECTS_DIR.glob("*.json"):
        try:
            project = json.loads(project_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        def contains_reference(value: Any) -> bool:
            if isinstance(value, dict):
                return any(
                    contains_reference(key) or contains_reference(item)
                    for key, item in value.items()
                )
            if isinstance(value, list):
                return any(contains_reference(item) for item in value)
            return value in {asset_id, stored_name, f"/assets/files/{stored_name}"}

        if contains_reference(project):
            return True

    return False


def get_asset_file_path(stored_name: str) -> Path | None:
    """Resolve stored asset file safely."""
    if "/" in stored_name or "\\" in stored_name or ".." in stored_name:
        return None
    path = ASSETS_DIR / stored_name
    return path if path.exists() else None
