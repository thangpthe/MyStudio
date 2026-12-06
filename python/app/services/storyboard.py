"""Phase 3-5: Versioned Script, Flexible Storyboard, Per-Scene Audio & Visual generation."""

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from app.schemas import ImageGenerateRequest
from app.services import comfyui as comfyui_service
from app.services import history as history_service
from app.services import production_planner as planner_service
from app.services import tts as tts_service
from app.services import workflow as workflow_service


class NarrationBlock(BaseModel):
    text: str = ""
    audioAssetId: str | None = None
    audioUrl: str | None = None
    voice: str = "default"
    langCode: str = "vi"


class TimingBlock(BaseModel):
    durationSeconds: float = Field(6.0, ge=1.0, le=120.0)


class CreativeDirectionBlock(BaseModel):
    visualStyle: str = "motion_graphics"
    description: str = ""


class VisualBlock(BaseModel):
    type: str = "generated_image"  # generated_image | text_animation | chart | presentation | video_footage | svg_graphic
    assets: list[str] = Field(default_factory=list)
    prompt: str = ""
    imageUrl: str | None = None
    bullets: list[str] = Field(default_factory=list)


class MotionBlock(BaseModel):
    type: str = "camera_animation"
    instructions: str = "Smooth fade and subtle zoom"


class FlexibleSceneModel(BaseModel):
    id: str
    title: str
    narration: NarrationBlock = Field(default_factory=NarrationBlock)
    timing: TimingBlock = Field(default_factory=TimingBlock)
    creativeDirection: CreativeDirectionBlock = Field(default_factory=CreativeDirectionBlock)
    visual: VisualBlock = Field(default_factory=VisualBlock)
    motion: MotionBlock = Field(default_factory=MotionBlock)
    subtitles: list[dict[str, Any]] = Field(default_factory=list)
    status: str = "planned"
    version: int = 1
    invalidated: bool = False


class StoryboardModel(BaseModel):
    projectId: str
    version: int = 1
    planVersion: int = 1
    scenes: list[FlexibleSceneModel] = Field(default_factory=list)
    updatedAt: str


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _storyboard_path(project_id: str) -> Path:
    return planner_service._project_artifact_dir(project_id) / "storyboard.json"


def get_storyboard(project_id: str) -> StoryboardModel | None:
    path = _storyboard_path(project_id)
    if not path.exists():
        return None
    try:
        return StoryboardModel(**json.loads(path.read_text(encoding="utf-8")))
    except Exception:
        return None


def _save_storyboard(sb: StoryboardModel) -> StoryboardModel:
    _storyboard_path(sb.projectId).write_text(
        json.dumps(sb.model_dump(), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return sb


def generate_storyboard_from_plan(project_id: str) -> StoryboardModel:
    """Generate Script & Flexible Storyboard from an APPROVED Production Plan."""
    wf = workflow_service.get_or_init_workflow(project_id)
    if wf is None:
        raise ValueError("Project not found.")
    if not wf.planApproved:
        raise ValueError(
            "Production Plan chưa được duyệt. Hãy phê duyệt kế hoạch ở Approval Gate trước."
        )

    plan = planner_service.get_production_plan(project_id)
    brief = planner_service.get_brief(project_id)
    if plan is None or brief is None:
        raise ValueError("Thiếu Project Brief hoặc Production Plan.")

    existing = get_storyboard(project_id)
    next_version = (existing.version + 1) if existing else 1

    scenes: list[FlexibleSceneModel] = []
    for item in plan.scenePlan:
        prompt = (
            f"{item.visualStyle} illustration of {item.title}, "
            f"{plan.visualDirection}, high quality, clean composition, no text"
        )
        narration_text = (
            f"{item.title}. {item.purpose}."
            if item.order == 1
            else item.title
        )
        scenes.append(
            FlexibleSceneModel(
                id=f"scene_{item.order:03d}_{uuid.uuid4().hex[:4]}",
                title=item.title,
                narration=NarrationBlock(text=narration_text),
                timing=TimingBlock(durationSeconds=float(item.estimatedSeconds)),
                creativeDirection=CreativeDirectionBlock(
                    visualStyle=item.visualStyle,
                    description=item.purpose,
                ),
                visual=VisualBlock(
                    type=item.visualType,
                    prompt=prompt,
                    bullets=[item.purpose],
                ),
                motion=MotionBlock(
                    type="camera_animation",
                    instructions="Smooth entrance and subtle camera motion",
                ),
                status="planned",
                version=1,
                invalidated=False,
            )
        )

    sb = StoryboardModel(
        projectId=project_id,
        version=next_version,
        planVersion=plan.version,
        scenes=scenes,
        updatedAt=_now_iso(),
    )
    _save_storyboard(sb)

    workflow_service.advance_stage(project_id, "script", "completed", f"Script v{next_version}")
    workflow_service.advance_stage(
        project_id, "storyboard", "completed", f"Storyboard v{next_version}"
    )
    return sb


def update_scene(
    project_id: str, scene_id: str, updated_scene: FlexibleSceneModel
) -> StoryboardModel:
    """Update one scene independently; invalidate its audio if narration text changed."""
    sb = get_storyboard(project_id)
    if sb is None:
        raise ValueError("Storyboard not found.")

    new_scenes: list[FlexibleSceneModel] = []
    found = False
    for sc in sb.scenes:
        if sc.id == scene_id:
            found = True
            narration_changed = sc.narration.text != updated_scene.narration.text
            scene_copy = updated_scene.model_copy(
                update={
                    "version": sc.version + 1,
                    "invalidated": narration_changed or updated_scene.invalidated,
                }
            )
            new_scenes.append(scene_copy)
        else:
            new_scenes.append(sc)

    if not found:
        raise ValueError("Scene not found.")

    return _save_storyboard(
        sb.model_copy(update={"scenes": new_scenes, "updatedAt": _now_iso()})
    )


def generate_scene_audio(
    project_id: str,
    scene_id: str,
    lang_code: str = "vi",
    voice: str = "default",
    speed: float = 1.0,
) -> StoryboardModel:
    """Generate TTS audio for a single scene and bind it to the storyboard."""
    sb = get_storyboard(project_id)
    if sb is None:
        raise ValueError("Storyboard not found.")

    target = next((s for s in sb.scenes if s.id == scene_id), None)
    if target is None:
        raise ValueError("Scene not found.")
    if not target.narration.text.strip():
        raise ValueError("Lời thuyết minh của cảnh đang trống.")

    wav_bytes, duration_sec = tts_service.synthesize_wav_bytes(
        text=target.narration.text,
        lang_code=lang_code,
        voice=voice,
        speed=speed,
    )
    record = history_service.save_audio_record(
        wav_bytes=wav_bytes,
        text=target.narration.text,
        lang_code=lang_code,
        voice=voice,
        speed=speed,
        duration_seconds=duration_sec,
        title=f"{target.title[:40]}",
    )

    updated = target.model_copy(
        update={
            "narration": target.narration.model_copy(
                update={
                    "audioAssetId": record.id,
                    "audioUrl": record.audio_url,
                    "voice": voice,
                    "langCode": lang_code,
                }
            ),
            "timing": TimingBlock(durationSeconds=max(2.0, round(duration_sec + 0.5, 2))),
            "subtitles": [
                {"start": 0.0, "end": round(duration_sec, 2), "text": target.narration.text}
            ],
            "invalidated": False,
            "status": "audio_ready",
        }
    )
    return update_scene(project_id, scene_id, updated)


async def generate_scene_visual(
    project_id: str,
    scene_id: str,
    prompt_override: str | None = None,
) -> StoryboardModel:
    """Generate visual illustration for a single scene via ComfyUI."""
    sb = get_storyboard(project_id)
    if sb is None:
        raise ValueError("Storyboard not found.")

    target = next((s for s in sb.scenes if s.id == scene_id), None)
    if target is None:
        raise ValueError("Scene not found.")

    prompt = (prompt_override or target.visual.prompt or target.title).strip()
    img_record = await comfyui_service.generate_comfyui_image(
        ImageGenerateRequest(
            prompt=prompt,
            width=1280,
            height=720,
            steps=1,
            cfg=1.0,
            sampler_name="euler_ancestral",
            scheduler="normal",
            seed=-1,
        )
    )

    updated = target.model_copy(
        update={
            "visual": target.visual.model_copy(
                update={
                    "prompt": prompt,
                    "imageUrl": img_record.image_url,
                    "assets": [*target.visual.assets, img_record.id],
                }
            ),
            "status": "ready",
        }
    )
    return update_scene(project_id, scene_id, updated)
