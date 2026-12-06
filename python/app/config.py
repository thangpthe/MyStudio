"""Application configuration and constants."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = BASE_DIR / "outputs"
HISTORY_INDEX_FILE = OUTPUT_DIR / "history.json"
IMAGE_OUTPUT_DIR = OUTPUT_DIR / "images"
IMAGE_HISTORY_FILE = IMAGE_OUTPUT_DIR / "images.json"
VIDEO_OUTPUT_DIR = OUTPUT_DIR / "videos"
VIDEO_HISTORY_FILE = VIDEO_OUTPUT_DIR / "videos.json"
PROJECTS_DIR = OUTPUT_DIR / "projects"
PROJECTS_INDEX_FILE = PROJECTS_DIR / "projects_index.json"
ASSETS_DIR = OUTPUT_DIR / "assets"
ASSETS_INDEX_FILE = ASSETS_DIR / "assets.json"
REMOTION_DIR = BASE_DIR.parent / "remotion"
COMFYUI_WORKFLOW_FILE = BASE_DIR / "sdxlturbo_example.json"

COMFYUI_URL = os.getenv("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")
COMFYUI_TIMEOUT_SECONDS = int(os.getenv("COMFYUI_TIMEOUT_SECONDS", "900"))

SAMPLE_RATE = 24000
MAX_TEXT_LENGTH = 5000

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
