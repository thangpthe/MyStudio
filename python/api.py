"""Compatibility entrypoint re-exporting the modular FastAPI app."""

from app.main import app

__all__ = ["app"]
