"""Phase 3-5 REST endpoints: Storyboard, Per-Scene Audio & Visual generation."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services import storyboard as sb_service

router = APIRouter(prefix="/storyboard", tags=["Storyboard"])


class SceneAudioRequest(BaseModel):
    lang_code: str = "vi"
    voice: str = "default"
    speed: float = 1.0


class SceneVisualRequest(BaseModel):
    prompt: str | None = None


@router.get("/{project_id}")
def get_project_storyboard(project_id: str):
    sb = sb_service.get_storyboard(project_id)
    if sb is None:
        return None
    return sb


@router.post("/{project_id}/generate")
def generate_project_storyboard(project_id: str):
    try:
        return sb_service.generate_storyboard_from_plan(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/{project_id}/scenes/{scene_id}")
def update_storyboard_scene(
    project_id: str, scene_id: str, payload: sb_service.FlexibleSceneModel
):
    try:
        return sb_service.update_scene(project_id, scene_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{project_id}/scenes/{scene_id}/audio")
def generate_one_scene_audio(
    project_id: str, scene_id: str, payload: SceneAudioRequest
):
    try:
        return sb_service.generate_scene_audio(
            project_id,
            scene_id,
            lang_code=payload.lang_code,
            voice=payload.voice,
            speed=payload.speed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Audio generation failed: {exc}") from exc


@router.post("/{project_id}/scenes/{scene_id}/visual")
async def generate_one_scene_visual(
    project_id: str, scene_id: str, payload: SceneVisualRequest
):
    try:
        return await sb_service.generate_scene_visual(
            project_id, scene_id, prompt_override=payload.prompt
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Visual generation failed: {exc}") from exc
