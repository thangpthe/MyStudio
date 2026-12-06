"""Pydantic request and response schemas."""

from pydantic import BaseModel, Field
from typing import Optional
from app.config import MAX_TEXT_LENGTH


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    lang_code: str = Field("a", min_length=1, max_length=4)
    voice: str = Field("af_heart", min_length=1)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    temperature: float = Field(0.55, ge=0.1, le=1.2)
    top_p: float = Field(0.9, ge=0.1, le=1.0)
    save_to_history: bool = Field(True, description="Save generated audio to library.")
    title: str | None = Field(None, max_length=120, description="Optional clip title.")


class LanguageOption(BaseModel):
    code: str
    label: str


class VoiceOption(BaseModel):
    id: str
    label: str
    lang: str
    gender: str


class VoicesResponse(BaseModel):
    languages: list[LanguageOption]
    voices: list[VoiceOption]


class AudioRecord(BaseModel):
    id: str
    title: str
    text: str
    lang_code: str
    voice: str
    speed: float
    duration_seconds: float
    size_bytes: int
    created_at: str
    audio_url: str


class HistoryResponse(BaseModel):
    items: list[AudioRecord]


class HealthResponse(BaseModel):
    status: str
    cached_pipelines: int
    sample_rate: int


class ComfyUIStatusResponse(BaseModel):
    online: bool
    comfyui_url: str
    checkpoints: list[str]
    samplers: list[str]
    schedulers: list[str]
    error: str | None = None


class ImageGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)
    negative_prompt: str = Field(
        "text, watermark, blurry, low quality", max_length=2000
    )
    checkpoint: str | None = Field(
        None, description="Checkpoint filename in ComfyUI; uses workflow default if omitted."
    )
    width: int = Field(1280, ge=256, le=2048)
    height: int = Field(720, ge=256, le=2048)
    steps: int = Field(4, ge=1, le=100)
    cfg: float = Field(1.0, ge=0.5, le=30.0)
    sampler_name: str = Field("euler_ancestral", min_length=1)
    scheduler: str = Field("normal", min_length=1)
    seed: int = Field(-1, description="-1 for random seed")
    comfyui_url: str | None = Field(None, description="Optional override for ComfyUI base URL.")
    workflow_json: dict | None = Field(
        None, description="Optional custom ComfyUI API-format workflow JSON."
    )


class ImageRecord(BaseModel):
    id: str
    prompt: str
    negative_prompt: str
    checkpoint: str
    width: int
    height: int
    steps: int
    cfg: float
    seed: int
    created_at: str
    image_url: str


class ImageHistoryResponse(BaseModel):
    items: list[ImageRecord]


class BatchImageGenerateRequest(BaseModel):
    prompts: list[str] = Field(..., min_length=1, max_length=50)
    variations_per_prompt: int = Field(1, ge=1, le=5)
    negative_prompt: str = Field(
        "text, watermark, blurry, low quality", max_length=2000
    )
    checkpoint: str | None = None
    width: int = Field(1280, ge=256, le=2048)
    height: int = Field(720, ge=256, le=2048)
    steps: int = Field(1, ge=1, le=100)
    cfg: float = Field(1.0, ge=0.5, le=30.0)
    sampler_name: str = Field("euler_ancestral", min_length=1)
    scheduler: str = Field("normal", min_length=1)
    comfyui_url: str | None = None


class VideoSceneInput(BaseModel):
    image_url: str = Field(..., min_length=1)
    duration_seconds: float = Field(4.0, ge=0.5, le=60.0)


class SubtitleCueInput(BaseModel):
    start: float = Field(..., ge=0.0)
    end: float = Field(..., ge=0.0)
    text: str = Field(..., min_length=1)


class VideoRenderRequest(BaseModel):
    title: str = Field("", max_length=120)
    scenes: list[VideoSceneInput] = Field(..., min_length=1)
    audio_url: str | None = None
    subtitles: list[SubtitleCueInput] = Field(default_factory=list)
    fps: int = Field(30, ge=24, le=60)
    width: int = Field(1280, ge=256, le=1920)
    height: int = Field(720, ge=256, le=1080)
    api_base_url: str = Field("http://127.0.0.1:8000")


class VideoRecord(BaseModel):
    id: str
    title: str
    duration_seconds: float
    scene_count: int
    width: int
    height: int
    fps: int
    size_bytes: int
    created_at: str
    video_url: str


class VideoHistoryResponse(BaseModel):
    items: list[VideoRecord]


class MedicalLectureRenderRequest(BaseModel):
    projectName: str = Field("Medical Motion Graphics", max_length=160)
    lesson: dict
    api_base_url: str = Field("http://127.0.0.1:8000")


class RenderJobRecord(BaseModel):
    job_id: str
    title: str
    status: str  # queued | rendering | completed | failed | cancelled
    composition_id: str
    width: int
    height: int
    fps: int
    created_at: str
    updated_at: str
    output: VideoRecord | None = None
    error: str | None = None

class TranscriptionWord(BaseModel):
    start: Optional[float] = None
    end: Optional[float] = None
    word: str
    probability: Optional[float] = None


class TranscriptionSegment(BaseModel):
    id: int
    start: float
    end: float
    text: str
    words: list[TranscriptionWord] = []


class TranscriptionResponse(BaseModel):
    language: str
    language_probability: float
    duration: float
    model: str
    device: str
    compute_type: str
    segments: list[TranscriptionSegment] = []
