"""FastAPI application entrypoint."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS
from app.routers import (
    assets,
    clone,
    comfyui,
    health,
    history,
    planner,
    production_planner,
    projects,
    qc,
    storyboard,
    transcription,
    tts,
    video,
    workflow,
)


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    application = FastAPI(
        title="Kokoro & VieNeu TTS Studio API",
        version="2.1.0",
        description="Modular FastAPI backend for Kokoro TTS, Vietnamese VieNeu-TTS, Voice Cloning, and ComfyUI Image Generation.",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Audio-Duration", "X-Audio-Id", "X-Cloned-Voice"],
    )

    application.include_router(health.router)
    application.include_router(tts.router)
    application.include_router(clone.router)
    application.include_router(history.router)
    application.include_router(transcription.router)
    application.include_router(comfyui.router)
    application.include_router(video.router)
    application.include_router(projects.router)
    application.include_router(planner.router)
    application.include_router(assets.router)
    application.include_router(workflow.router)
    application.include_router(production_planner.router)
    application.include_router(storyboard.router)
    application.include_router(qc.router)
    return application


app = create_app()
