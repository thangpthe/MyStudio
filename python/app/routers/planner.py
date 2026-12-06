"""Content Importer and Script & Scene Planner API endpoints."""

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.services.planner import parse_imported_content, plan_scenes_from_script

router = APIRouter(prefix="/planner", tags=["Planner"])


class ScriptPlanRequest(BaseModel):
    script: str = Field(..., min_length=1)
    lessonTitle: str = Field("Bài giảng y khoa", min_length=1)
    fps: int = Field(30, ge=24, le=60)


@router.post("/import")
async def import_content_file(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, str]:
    """Import TXT, MD, JSON, or DOCX lecture content and return clean UTF-8 text."""
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        text = parse_imported_content(file.filename or "script.txt", raw)
        return {"filename": file.filename or "script.txt", "text": text}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Import failed: {exc}") from exc


@router.post("/plan")
def generate_scene_plan(payload: ScriptPlanRequest) -> dict[str, list]:
    """Analyze lecture script and propose structured scenes + illustration prompts."""
    try:
        scenes = plan_scenes_from_script(
            script_text=payload.script,
            lesson_title=payload.lessonTitle,
            fps=payload.fps,
        )
        return {"items": scenes}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
