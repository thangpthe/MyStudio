"""Remotion video rendering and gallery endpoints."""

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from app.schemas import (
    MedicalLectureRenderRequest,
    RenderJobRecord,
    VideoHistoryResponse,
    VideoRecord,
    VideoRenderRequest,
)
from app.services.video import (
    cancel_render_job,
    create_render_job,
    delete_video_record,
    get_video_file_path,
    list_render_jobs,
    list_video_records,
    render_flexible_storyboard,
    render_medical_lecture,
    render_remotion_video,
)

router = APIRouter(prefix="/video", tags=["Video"])


@router.post("/render", response_model=VideoRecord)
async def render_video(payload: VideoRenderRequest) -> VideoRecord:
    """Render an MP4 video using Remotion from selected images, audio, and subtitles."""
    try:
        return await run_in_threadpool(render_remotion_video, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Video rendering failed: {exc}"
        ) from exc


@router.post("/render-lecture", response_model=VideoRecord)
async def render_lecture_video(payload: MedicalLectureRenderRequest) -> VideoRecord:
    """Render a MedicalLectureComposition MP4 synchronously."""
    try:
        return await run_in_threadpool(render_medical_lecture, payload)
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Lecture render failed: {exc}"
        ) from exc


@router.post("/render-flexible", response_model=VideoRecord)
async def render_flexible_video(payload: dict) -> VideoRecord:
    """Render FlexibleStudioComposition MP4 from a Storyboard."""
    try:
        return await run_in_threadpool(render_flexible_storyboard, payload)
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Flexible render failed: {exc}"
        ) from exc


@router.post("/jobs", response_model=RenderJobRecord)
def enqueue_render_job(payload: MedicalLectureRenderRequest) -> RenderJobRecord:
    """Enqueue a background MP4 render job."""
    return create_render_job(payload)


@router.get("/jobs", response_model=list[RenderJobRecord])
def get_render_jobs() -> list[RenderJobRecord]:
    """List render queue jobs."""
    return list_render_jobs()


@router.post("/jobs/{job_id}/cancel", response_model=RenderJobRecord)
def cancel_job(job_id: str) -> RenderJobRecord:
    """Cancel a queued or running render job."""
    job = cancel_render_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Render job not found.")
    return job


@router.get("/history", response_model=VideoHistoryResponse)
def video_history() -> VideoHistoryResponse:
    """List all rendered MP4 videos."""
    return VideoHistoryResponse(items=list_video_records())


@router.get("/files/{video_id}")
def get_video_file(video_id: str) -> FileResponse:
    """Stream or download a rendered MP4 video by ID."""
    video_path = get_video_file_path(video_id)
    if video_path is None:
        raise HTTPException(status_code=404, detail="Video not found.")
    return FileResponse(
        path=video_path, media_type="video/mp4", filename=f"{video_id}.mp4"
    )


@router.delete("/history/{video_id}")
def delete_video(video_id: str) -> dict[str, str]:
    """Delete a rendered video and its metadata."""
    if not delete_video_record(video_id):
        raise HTTPException(status_code=404, detail="Video not found.")
    return {"status": "deleted", "id": video_id}
