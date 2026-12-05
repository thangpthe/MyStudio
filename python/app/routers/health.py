"""Health and service diagnostics endpoints."""

from fastapi import APIRouter

from app.config import SAMPLE_RATE
from app.schemas import HealthResponse
from app.services.tts import get_loaded_pipeline_count

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Return service health and pipeline cache metrics."""
    return HealthResponse(
        status="ok",
        cached_pipelines=get_loaded_pipeline_count(),
        sample_rate=SAMPLE_RATE,
    )
