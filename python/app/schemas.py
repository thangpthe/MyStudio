"""Pydantic request and response schemas."""

from pydantic import BaseModel, Field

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
