"""FastAPI application entrypoint."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS
from app.routers import clone, health, history, tts


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    application = FastAPI(
        title="Kokoro & VieNeu TTS Studio API",
        version="2.1.0",
        description="Modular FastAPI backend for Kokoro TTS, Vietnamese VieNeu-TTS, and Voice Cloning.",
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
    return application


app = create_app()
