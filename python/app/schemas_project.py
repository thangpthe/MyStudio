"""Pydantic schemas for Medical Motion Graphics Projects, Lessons, and Scenes."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas_workflow import WorkflowState

SceneType = Literal[
    "title",
    "section",
    "text_image",
    "process",
    "step_by_step",
    "comparison",
    "infographic",
    "timeline",
    "warning",
    "medical_illustration",
    "diagram",
    "summary",
]

TemplateId = Literal[
    "Title",
    "Section",
    "TextImage",
    "Process",
    "Comparison",
    "Infographic",
    "Warning",
    "Summary",
]


class AnimationConfigModel(BaseModel):
    enter: Literal["fadeIn", "slideIn", "scaleIn", "popIn", "wipe", "none"] = "fadeIn"
    exit: Literal["fadeOut", "slideOut", "scaleOut", "none"] = "fadeOut"
    durationFrames: int = Field(15, ge=1, le=180)
    delayFrames: int = Field(0, ge=0, le=300)
    easing: Literal["smooth", "spring", "linear"] = "smooth"


class PositionModel(BaseModel):
    x: float = 0
    y: float = 0


class SizeModel(BaseModel):
    width: float = Field(200, gt=0)
    height: float = Field(100, gt=0)


class SceneElementModel(BaseModel):
    id: str = Field(..., min_length=1)
    type: Literal["text", "image", "icon", "badge", "stat", "step", "shape"]
    content: str = ""
    assetId: str | None = None
    position: PositionModel = Field(default_factory=PositionModel)
    size: SizeModel = Field(default_factory=SizeModel)
    style: dict[str, str | float | int] = Field(default_factory=dict)
    animation: AnimationConfigModel = Field(default_factory=AnimationConfigModel)
    zIndex: int = 1


class ProcessStepModel(BaseModel):
    label: str
    description: str | None = None


class ColumnBlockModel(BaseModel):
    heading: str
    points: list[str] = Field(default_factory=list)


class StatBlockModel(BaseModel):
    value: str
    label: str
    accent: Literal["blue", "green", "orange", "red"] | None = None


class SceneDataModel(BaseModel):
    subtitle: str | None = None
    badge: str | None = None
    body: str | None = None
    bullets: list[str] = Field(default_factory=list)
    imageUrl: str | None = None
    steps: list[ProcessStepModel] = Field(default_factory=list)
    leftColumn: ColumnBlockModel | None = None
    rightColumn: ColumnBlockModel | None = None
    stats: list[StatBlockModel] = Field(default_factory=list)


class SceneModel(BaseModel):
    id: str = Field(..., min_length=1)
    type: SceneType = "text_image"
    title: str = Field(..., min_length=1)
    narration: str = ""
    startFrame: int = Field(0, ge=0)
    durationInFrames: int = Field(150, ge=15)
    templateId: TemplateId = "TextImage"
    background: Literal["white", "mint", "sky", "warm", "alert"] = "white"
    elements: list[SceneElementModel] = Field(default_factory=list)
    animation: AnimationConfigModel = Field(default_factory=AnimationConfigModel)
    assets: list[str] = Field(default_factory=list)
    notes: str = ""
    data: SceneDataModel = Field(default_factory=SceneDataModel)


class AudioTrackModel(BaseModel):
    id: str = Field(..., min_length=1)
    assetId: str | None = None
    url: str = Field(..., min_length=1)
    title: str = "Narration"
    durationSeconds: float = Field(0.0, ge=0.0)
    startFrame: int = Field(0, ge=0)
    volume: float = Field(1.0, ge=0.0, le=2.0)
    trimStartFrame: int | None = Field(None, ge=0)
    clipDurationInFrames: int | None = Field(None, ge=1)


class SubtitleCueModel(BaseModel):
    start: float = Field(..., ge=0.0)
    end: float = Field(..., ge=0.0)
    text: str = Field(..., min_length=1)


class TimelineClipModel(BaseModel):
    """Neutral, time-positioned media clip used by the generic renderer."""

    id: str = Field(..., min_length=1)
    type: Literal["image", "video", "audio", "text"]
    startFrame: int = Field(0, ge=0)
    durationInFrames: int = Field(1, ge=1)
    layer: int = 0
    sourceUrl: str | None = None
    sourceOffsetInFrames: int = Field(0, ge=0)
    volume: float = Field(1.0, ge=0.0, le=2.0)
    text: str | None = None
    style: dict[str, str | float | int] = Field(default_factory=dict)


class TimelineModel(BaseModel):
    clips: list[TimelineClipModel] = Field(default_factory=list)


class AssetModel(BaseModel):
    id: str = Field(..., min_length=1)
    filePath: str = Field(..., min_length=1)
    fileType: Literal["image", "svg", "audio", "video", "font"]
    dimensions: dict[str, int] | None = None
    durationSeconds: float | None = None
    tags: list[str] = Field(default_factory=list)
    description: str = ""
    projectId: str | None = None


class LessonModel(BaseModel):
    id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    fps: int = Field(30, ge=24, le=60)
    width: int = Field(1280, ge=640, le=3840)
    height: int = Field(720, ge=360, le=2160)
    scenes: list[SceneModel] = Field(default_factory=list)
    audioTracks: list[AudioTrackModel] = Field(default_factory=list)
    subtitles: list[SubtitleCueModel] = Field(default_factory=list)
    timeline: TimelineModel | None = None


class ProjectVersionModel(BaseModel):
    version: int = Field(..., ge=1)
    savedAt: str
    note: str = ""


class ProjectModel(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    description: str = ""
    themeId: str = "medical-clean"
    currentVersion: int = Field(1, ge=1)
    versions: list[ProjectVersionModel] = Field(default_factory=list)
    lessons: list[LessonModel] = Field(..., min_length=1)
    assets: list[AssetModel] = Field(default_factory=list)
    workflow: WorkflowState | None = None
    createdAt: str
    updatedAt: str


class ProjectSummaryModel(BaseModel):
    id: str
    name: str
    description: str
    currentVersion: int
    lessonCount: int
    updatedAt: str


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str = ""
    lessonTitle: str = Field("Bài 1", min_length=1, max_length=160)


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=160)
    description: str | None = None
    lessons: list[LessonModel] | None = None
    assets: list[AssetModel] | None = None
    versionNote: str = "Autosave"


class SceneCreateRequest(BaseModel):
    type: SceneType = "text_image"
    title: str = Field(..., min_length=1)
    narration: str = ""
    durationInFrames: int = Field(150, ge=15)
    templateId: TemplateId = "TextImage"
    background: Literal["white", "mint", "sky", "warm", "alert"] = "white"
    data: SceneDataModel = Field(default_factory=SceneDataModel)


class ReorderScenesRequest(BaseModel):
    sceneIds: list[str] = Field(..., min_length=1)
