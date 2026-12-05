"""Application configuration and constants."""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = BASE_DIR / "outputs"
HISTORY_INDEX_FILE = OUTPUT_DIR / "history.json"

SAMPLE_RATE = 24000
MAX_TEXT_LENGTH = 5000

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
