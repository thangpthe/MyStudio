# Kokoro TTS Studio (Python + FastAPI)

Modular FastAPI backend and CLI for local text-to-speech synthesis using [Kokoro](https://pypi.org/project/kokoro/).

## Project Structure

```text
python/
├── api.py                  # Compatibility entrypoint (re-exports app.main:app)
├── text_to_audio.py        # Standalone CLI script for batch/local WAV generation
├── requirements.txt        # Python dependencies
├── outputs/                # Generated WAV clips & history.json (created at runtime)
└── app/
    ├── main.py             # FastAPI app factory & CORS middleware
    ├── config.py           # Paths, sample rate, limits, CORS origins
    ├── schemas.py          # Pydantic request/response models
    ├── routers/
    │   ├── health.py       # GET /health
    │   ├── tts.py          # GET /voices, POST /tts
    │   └── history.py      # GET /history, GET /history/{id}/audio, DELETE /history/{id}
    └── services/
        ├── tts.py          # Cached KPipeline synthesis & WAV encoding
        └── history.py      # Thread-safe WAV & metadata persistence
```

## Setup

1. Activate your virtual environment and install dependencies:

   ```powershell
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   pip install -r python\requirements.txt
   ```

2. **(Windows) Install `espeak-ng`** if prompted for phonemization fallback:
   Download the `.msi` installer from the [espeak-ng releases](https://github.com/espeak-ng/espeak-ng/releases).

## Running the FastAPI Server

From `d:\VideoCreator\python`:

```powershell
..\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

(`uvicorn api:app --reload` is also supported.)

Interactive API docs are available at `http://127.0.0.1:8000/docs`.

### API Endpoints

- `GET /health` — Service health, cached pipeline count, and sample rate (`24000`).
- `GET /voices?lang=a` — Supported languages and preset voices (optional `lang` filter).
- `POST /tts` — Synthesize speech from `{ text, lang_code, voice, speed, save_to_history, title }`. Returns `audio/wav` with `X-Audio-Duration` and `X-Audio-Id` headers.
- `GET /history` — List saved audio clips ordered newest first.
- `GET /history/{id}/audio` — Stream or download a saved `.wav` clip.
- `DELETE /history/{id}` — Delete a saved clip and its metadata.

## CLI Usage

```powershell
python python\text_to_audio.py "Hello from Kokoro!" -o python\output.wav -v af_heart -l a -s 1.0
```
