"""Remotion MP4 rendering service and video history persistence."""

import json
import math
import shutil
import subprocess
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import REMOTION_DIR, VIDEO_HISTORY_FILE, VIDEO_OUTPUT_DIR
from app.schemas import (
    MedicalLectureRenderRequest,
    RenderJobRecord,
    VideoRecord,
    VideoRenderRequest,
)

_VIDEO_LOCK = threading.Lock()
_JOBS_LOCK = threading.Lock()
_JOBS: dict[str, RenderJobRecord] = {}
_JOB_PROCS: dict[str, subprocess.Popen[str]] = {}
_CANCELLED_JOBS: set[str] = set()
_MAX_RETAINED_JOBS = 100


def _cleanup_output(path: Path) -> None:
    """Remove a partial render without masking the original failure."""
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass


def _prune_jobs_unlocked() -> None:
    if len(_JOBS) <= _MAX_RETAINED_JOBS:
        return
    finished = sorted(
        (
            job
            for job in _JOBS.values()
            if job.status in {"completed", "failed", "cancelled"}
        ),
        key=lambda job: job.created_at,
    )
    for job in finished[: max(0, len(_JOBS) - _MAX_RETAINED_JOBS)]:
        _JOBS.pop(job.job_id, None)


def _ensure_video_storage() -> None:
    VIDEO_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if not VIDEO_HISTORY_FILE.exists():
        VIDEO_HISTORY_FILE.write_text("[]", encoding="utf-8")


def _read_video_index() -> list[dict[str, Any]]:
    _ensure_video_storage()
    try:
        data = json.loads(VIDEO_HISTORY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _write_video_index(records: list[dict[str, Any]]) -> None:
    _ensure_video_storage()
    VIDEO_HISTORY_FILE.write_text(json.dumps(records, indent=2), encoding="utf-8")


def list_video_records() -> list[VideoRecord]:
    """Return all rendered MP4 videos, newest first."""
    with _VIDEO_LOCK:
        return [VideoRecord(**item) for item in _read_video_index()]


def get_video_file_path(video_id: str) -> Path | None:
    """Return the MP4 path for a valid video_id, or None if missing."""
    if not video_id.isalnum():
        return None
    video_path = VIDEO_OUTPUT_DIR / f"{video_id}.mp4"
    return video_path if video_path.exists() else None


def delete_video_record(video_id: str) -> bool:
    """Delete a rendered video record and its MP4 file."""
    if not video_id.isalnum():
        return False
    with _VIDEO_LOCK:
        records = _read_video_index()
        remaining = [item for item in records if item.get("id") != video_id]
        if len(remaining) == len(records):
            return False
        _write_video_index(remaining)
        video_path = VIDEO_OUTPUT_DIR / f"{video_id}.mp4"
        if video_path.exists():
            video_path.unlink()
        return True


def _resolve_asset_url(url: str, api_base_url: str) -> str:
    if url.startswith(("http://", "https://", "data:")):
        return url
    base = api_base_url.rstrip("/")
    path = url if url.startswith("/") else f"/{url}"
    return f"{base}{path}"


def render_remotion_video(payload: VideoRenderRequest) -> VideoRecord:
    """Invoke Remotion CLI to render an MP4 video and save it to python/outputs/videos/."""
    _ensure_video_storage()
    video_id = uuid.uuid4().hex[:12]
    out_mp4 = VIDEO_OUTPUT_DIR / f"{video_id}.mp4"

    props = {
        "title": payload.title.strip(),
        "scenes": [
            {
                "imageUrl": _resolve_asset_url(s.image_url, payload.api_base_url),
                "durationSeconds": s.duration_seconds,
            }
            for s in payload.scenes
        ],
        "audioUrl": (
            _resolve_asset_url(payload.audio_url, payload.api_base_url)
            if payload.audio_url
            else None
        ),
        "subtitles": [cue.model_dump() for cue in payload.subtitles],
        "fps": payload.fps,
    }

    cli_entry = REMOTION_DIR / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    node_bin = shutil.which("node")
    npx_bin = shutil.which("npx.cmd") or shutil.which("npx")
    if not (node_bin and cli_entry.exists()) and not npx_bin:
        raise RuntimeError("Node.js / Remotion CLI is not installed or not on PATH.")

    props_path: Path | None = None
    succeeded = False
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False, encoding="utf-8"
        ) as tmp:
            json.dump(props, tmp, ensure_ascii=False)
            props_path = Path(tmp.name)

        if node_bin and cli_entry.exists():
            cmd = [node_bin, str(cli_entry), "render"]
        else:
            cmd = [str(npx_bin), "remotion", "render"]

        cmd.extend(
            [
                "src/index.ts",
                "VideoCreatorComposition",
                str(out_mp4),
                f"--props={props_path}",
                f"--width={payload.width}",
                f"--height={payload.height}",
                "--codec=h264",
                "--overwrite",
            ]
        )
        result = subprocess.run(
            cmd,
            cwd=str(REMOTION_DIR),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=600,
        )
        if result.returncode != 0 or not out_mp4.exists():
            err_msg = (result.stderr or "").strip() or (result.stdout or "").strip()
            raise RuntimeError(f"Remotion render failed: {err_msg[-1000:]}")
        succeeded = True
    finally:
        if not succeeded:
            _cleanup_output(out_mp4)
        if props_path and props_path.exists():
            props_path.unlink(missing_ok=True)

    total_duration = round(
        sum(max(0.5, s.duration_seconds) for s in payload.scenes), 2
    )
    size_bytes = out_mp4.stat().st_size if out_mp4.exists() else 0

    record = VideoRecord(
        id=video_id,
        title=payload.title.strip() or f"Video {video_id[:6]}",
        duration_seconds=total_duration,
        scene_count=len(payload.scenes),
        width=payload.width,
        height=payload.height,
        fps=payload.fps,
        size_bytes=size_bytes,
        created_at=datetime.now(timezone.utc).isoformat(),
        video_url=f"/video/files/{video_id}",
    )

    with _VIDEO_LOCK:
        records = _read_video_index()
        records.insert(0, record.model_dump())
        _write_index = _write_video_index
        _write_index(records)

    return record


def _resolve_lesson_urls(lesson: dict[str, Any], api_base_url: str) -> dict[str, Any]:
    resolved = json.loads(json.dumps(lesson))
    for scene in resolved.get("scenes", []):
        data = scene.get("data", {})
        if data.get("imageUrl"):
            data["imageUrl"] = _resolve_asset_url(data["imageUrl"], api_base_url)
    for track in resolved.get("audioTracks", []):
        if track.get("url"):
            track["url"] = _resolve_asset_url(track["url"], api_base_url)
    timeline = resolved.get("timeline")
    if isinstance(timeline, dict):
        for clip in timeline.get("clips", []):
            if clip.get("sourceUrl"):
                clip["sourceUrl"] = _resolve_asset_url(clip["sourceUrl"], api_base_url)
    return resolved


def _lesson_to_timeline(lesson: dict[str, Any]) -> dict[str, Any]:
    """Adapt legacy lesson fields to neutral clips without changing the project."""
    explicit = lesson.get("timeline")
    if isinstance(explicit, dict) and isinstance(explicit.get("clips"), list):
        return {"clips": explicit["clips"]}

    clips: list[dict[str, Any]] = []
    for scene in lesson.get("scenes", []):
        start = max(0, int(scene.get("startFrame", 0)))
        duration = max(1, int(scene.get("durationInFrames", 150)))
        data = scene.get("data") or {}
        image_url = data.get("imageUrl")
        if image_url:
            clips.append({
                "id": f"{scene.get('id', 'scene')}:image",
                "type": "image",
                "startFrame": start,
                "durationInFrames": duration,
                "layer": 0,
                "sourceUrl": image_url,
            })
        title = str(scene.get("title") or "")
        if title and not image_url:
            clips.append({
                "id": f"{scene.get('id', 'scene')}:text",
                "type": "text",
                "startFrame": start,
                "durationInFrames": duration,
                "layer": 0,
                "text": title,
                "style": {"color": "#ffffff", "fontSize": 42, "display": "flex", "alignItems": "center", "justifyContent": "center"},
            })

    for track in lesson.get("audioTracks", []):
        duration = _audio_clip_duration(track, int(lesson.get("fps", 30)))
        if duration > 0 and track.get("url"):
            clips.append({
                "id": track.get("id", f"audio:{len(clips)}"),
                "type": "audio",
                "startFrame": max(0, int(track.get("startFrame", 0))),
                "durationInFrames": duration,
                "layer": 1000,
                "sourceUrl": track["url"],
                "sourceOffsetInFrames": max(0, int(track.get("trimStartFrame") or 0)),
                "volume": float(track.get("volume", 1.0)),
            })

    fps = max(1, int(lesson.get("fps", 30)))
    for index, cue in enumerate(lesson.get("subtitles", [])):
        start = max(0, math.floor(float(cue.get("start", 0)) * fps))
        end = max(start + 1, math.ceil(float(cue.get("end", 0)) * fps))
        clips.append({
            "id": f"subtitle:{index}",
            "type": "text",
            "startFrame": start,
            "durationInFrames": end - start,
            "layer": 2000,
            "text": str(cue.get("text", "")),
            "style": {"color": "#ffffff", "fontSize": 28, "display": "flex", "alignItems": "flex-end", "justifyContent": "center", "paddingBottom": 32},
        })
    return {"clips": clips}


def _audio_clip_duration(track: dict[str, Any], fps: int) -> int:
    source_frames = max(0, math.floor(max(0.0, float(track.get("durationSeconds", 0))) * max(1, fps) + 0.5))
    trim_start = max(0, int(track.get("trimStartFrame") or 0))
    available = max(0, source_frames - trim_start)
    requested = track.get("clipDurationInFrames")
    return available if requested is None else min(available, max(0, int(requested)))


def _lesson_duration_in_frames(lesson: dict[str, Any], fps: int) -> int:
    """Match the Remotion composition duration across visual, audio, and subtitle content."""
    safe_fps = max(1, int(fps))
    scenes = lesson.get("scenes", [])
    audio_tracks = lesson.get("audioTracks", [])
    subtitles = lesson.get("subtitles", [])

    scene_end = max(
        (
            max(0, int(scene.get("startFrame", 0)))
            + max(1, int(scene.get("durationInFrames", 150)))
            for scene in scenes
        ),
        default=0,
    )
    audio_end = 0
    for track in audio_tracks:
        source_frames = max(
            0,
            math.floor(max(0.0, float(track.get("durationSeconds", 0))) * safe_fps + 0.5),
        )
        trim_start = max(0, int(track.get("trimStartFrame") or 0))
        available_frames = max(0, source_frames - trim_start)
        clip_duration = track.get("clipDurationInFrames")
        clip_frames = (
            available_frames
            if clip_duration is None
            else min(available_frames, max(0, int(clip_duration)))
        )
        audio_end = max(
            audio_end,
            max(0, int(track.get("startFrame", 0))) + clip_frames,
        )

    subtitle_end = max(
        (
            math.ceil(max(0.0, float(subtitle.get("end", 0))) * safe_fps)
            for subtitle in subtitles
        ),
        default=0,
    )
    minimum_duration = 150 if not scenes else 30
    return max(minimum_duration, scene_end, audio_end, subtitle_end)


def render_medical_lecture(
    payload: MedicalLectureRenderRequest,
    job_id: str | None = None,
) -> VideoRecord:
    """Render MedicalLectureComposition to MP4 H.264."""
    _ensure_video_storage()
    video_id = uuid.uuid4().hex[:12]
    out_mp4 = VIDEO_OUTPUT_DIR / f"{video_id}.mp4"
    lesson = _resolve_lesson_urls(payload.lesson, payload.api_base_url)
    width = int(lesson.get("width", 1280))
    height = int(lesson.get("height", 720))
    fps = int(lesson.get("fps", 30))

    timeline = _lesson_to_timeline(lesson)
    props = {"width": width, "height": height, "fps": fps, "timeline": timeline}
    cli_entry = REMOTION_DIR / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    node_bin = shutil.which("node")
    if not (node_bin and cli_entry.exists()):
        raise RuntimeError("Node.js / Remotion CLI not found in remotion/ directory.")

    props_path: Path | None = None
    succeeded = False
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False, encoding="utf-8"
        ) as tmp:
            json.dump(props, tmp, ensure_ascii=False)
            props_path = Path(tmp.name)

        cmd = [
            node_bin,
            str(cli_entry),
            "render",
            "src/index.ts",
            "TimelineComposition",
            str(out_mp4),
            f"--props={props_path}",
            f"--width={width}",
            f"--height={height}",
            "--codec=h264",
            "--overwrite",
        ]
        proc = subprocess.Popen(
            cmd,
            cwd=str(REMOTION_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if job_id:
            _JOB_PROCS[job_id] = proc
        try:
            stdout, stderr = proc.communicate(timeout=900)
        except subprocess.TimeoutExpired as exc:
            proc.kill()
            proc.communicate()
            raise RuntimeError("Remotion render timed out.") from exc
        if job_id and job_id in _CANCELLED_JOBS:
            raise RuntimeError("Render cancelled by user.")
        if proc.returncode != 0 or not out_mp4.exists():
            err_msg = (stderr or "").strip() or (stdout or "").strip()
            raise RuntimeError(f"Remotion render failed: {err_msg[-1000:]}")
        succeeded = True
    finally:
        if not succeeded:
            _cleanup_output(out_mp4)
        if job_id:
            _JOB_PROCS.pop(job_id, None)
        if props_path and props_path.exists():
            props_path.unlink(missing_ok=True)

    scenes = lesson.get("scenes", [])
    timeline = _lesson_to_timeline(lesson)
    total_frames = max(
        150 if not timeline.get("clips") else 30,
        max(
            (max(0, int(clip.get("startFrame", 0))) + max(1, int(clip.get("durationInFrames", 1)))
             for clip in timeline.get("clips", [])),
            default=0,
        ),
    )
    duration_seconds = round(total_frames / max(1, fps), 2)
    size_bytes = out_mp4.stat().st_size if out_mp4.exists() else 0

    record = VideoRecord(
        id=video_id,
        title=str(lesson.get("title") or payload.projectName),
        duration_seconds=duration_seconds,
        scene_count=len(scenes),
        width=width,
        height=height,
        fps=fps,
        size_bytes=size_bytes,
        created_at=datetime.now(timezone.utc).isoformat(),
        video_url=f"/video/files/{video_id}",
    )
    with _VIDEO_LOCK:
        records = _read_video_index()
        records.insert(0, record.model_dump())
        _write_video_index(records)
    return record


def create_render_job(payload: MedicalLectureRenderRequest) -> RenderJobRecord:
    """Enqueue a background Remotion render job."""
    job_id = f"job_{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc).isoformat()
    lesson = payload.lesson
    job = RenderJobRecord(
        job_id=job_id,
        title=str(lesson.get("title") or payload.projectName),
        status="queued",
        composition_id="TimelineComposition",
        width=int(lesson.get("width", 1280)),
        height=int(lesson.get("height", 720)),
        fps=int(lesson.get("fps", 30)),
        created_at=now,
        updated_at=now,
    )
    with _JOBS_LOCK:
        _JOBS[job_id] = job
        _prune_jobs_unlocked()

    def _worker() -> None:
        with _JOBS_LOCK:
            if job_id in _CANCELLED_JOBS:
                _JOBS[job_id] = _JOBS[job_id].model_copy(
                    update={"status": "cancelled", "updated_at": datetime.now(timezone.utc).isoformat()}
                )
                _CANCELLED_JOBS.discard(job_id)
                return
            _JOBS[job_id] = _JOBS[job_id].model_copy(
                update={"status": "rendering", "updated_at": datetime.now(timezone.utc).isoformat()}
            )
        try:
            out = render_medical_lecture(payload, job_id=job_id)
            with _JOBS_LOCK:
                _JOBS[job_id] = _JOBS[job_id].model_copy(
                    update={
                        "status": "completed",
                        "output": out,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    }
                )
                _prune_jobs_unlocked()
                _CANCELLED_JOBS.discard(job_id)
        except Exception as exc:
            status = "cancelled" if job_id in _CANCELLED_JOBS else "failed"
            with _JOBS_LOCK:
                _JOBS[job_id] = _JOBS[job_id].model_copy(
                    update={
                        "status": status,
                        "error": str(exc),
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    }
                )
                _prune_jobs_unlocked()
                _CANCELLED_JOBS.discard(job_id)

    threading.Thread(target=_worker, daemon=True).start()
    return job


def list_render_jobs() -> list[RenderJobRecord]:
    """List all render queue jobs, newest first."""
    with _JOBS_LOCK:
        return sorted(_JOBS.values(), key=lambda j: j.created_at, reverse=True)


def cancel_render_job(job_id: str) -> RenderJobRecord | None:
    """Cancel a queued or running render job."""
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job is None:
            return None
        _CANCELLED_JOBS.add(job_id)
        proc = _JOB_PROCS.get(job_id)
        if proc and proc.poll() is None:
            proc.terminate()
        updated = job.model_copy(
            update={"status": "cancelled", "updated_at": datetime.now(timezone.utc).isoformat()}
        )
        _JOBS[job_id] = updated
        return updated


def render_flexible_storyboard(payload: dict[str, Any]) -> VideoRecord:
    """Render FlexibleStudioComposition MP4 from storyboard scenes."""
    _ensure_video_storage()
    video_id = uuid.uuid4().hex[:12]
    out_mp4 = VIDEO_OUTPUT_DIR / f"{video_id}.mp4"
    api_base_url = str(payload.get("api_base_url") or "http://127.0.0.1:8000")
    fps = int(payload.get("fps") or 30)
    width = int(payload.get("width") or 1280)
    height = int(payload.get("height") or 720)
    scenes = json.loads(json.dumps(payload.get("scenes") or []))

    for sc in scenes:
        vis = sc.get("visual", {})
        if vis.get("imageUrl"):
            vis["imageUrl"] = _resolve_asset_url(vis["imageUrl"], api_base_url)
        nar = sc.get("narration", {})
        if nar.get("audioUrl"):
            nar["audioUrl"] = _resolve_asset_url(nar["audioUrl"], api_base_url)

    props = {
        "projectName": str(payload.get("projectName") or "MyStudio"),
        "fps": fps,
        "scenes": scenes,
    }

    cli_entry = REMOTION_DIR / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    node_bin = shutil.which("node")
    if not (node_bin and cli_entry.exists()):
        raise RuntimeError("Node.js / Remotion CLI not found in remotion/ directory.")

    props_path: Path | None = None
    succeeded = False
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False, encoding="utf-8"
        ) as tmp:
            json.dump(props, tmp, ensure_ascii=False)
            props_path = Path(tmp.name)

        cmd = [
            node_bin,
            str(cli_entry),
            "render",
            "src/index.ts",
            "FlexibleStudioComposition",
            str(out_mp4),
            f"--props={props_path}",
            f"--width={width}",
            f"--height={height}",
            "--codec=h264",
            "--overwrite",
        ]
        result = subprocess.run(
            cmd,
            cwd=str(REMOTION_DIR),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=900,
        )
        if result.returncode != 0 or not out_mp4.exists():
            err_msg = (result.stderr or "").strip() or (result.stdout or "").strip()
            raise RuntimeError(f"Remotion render failed: {err_msg[-1000:]}")
        succeeded = True
    finally:
        if not succeeded:
            _cleanup_output(out_mp4)
        if props_path and props_path.exists():
            props_path.unlink(missing_ok=True)

    total_sec = round(
        sum(float(s.get("timing", {}).get("durationSeconds", 5)) for s in scenes), 2
    )
    record = VideoRecord(
        id=video_id,
        title=str(payload.get("projectName") or f"Flexible {video_id[:6]}"),
        duration_seconds=total_sec,
        scene_count=len(scenes),
        width=width,
        height=height,
        fps=fps,
        size_bytes=out_mp4.stat().st_size if out_mp4.exists() else 0,
        created_at=datetime.now(timezone.utc).isoformat(),
        video_url=f"/video/files/{video_id}",
    )
    with _VIDEO_LOCK:
        records = _read_video_index()
        records.insert(0, record.model_dump())
        _write_video_index(records)
    return record
