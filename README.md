# MyStudio

MyStudio is a local, single-user video editing workspace for creating medical motion-graphics lessons. It provides project and asset management, scene and audio timeline editing, a Remotion preview, source-document briefs, and MP4 export.

## Requirements

- Windows PowerShell
- Node.js 18 or newer
- Python 3.11 or newer
- FFmpeg with `ffprobe` available for media inspection
- Remotion dependencies installed from `remotion/package.json`
- A Python virtual environment at `.venv`

## Install

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r python\requirements.txt
npm --prefix frontend install
npm --prefix remotion install
```

## Run locally

Start the backend from the repository root:

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir python --host 127.0.0.1 --port 8000
```

Start the frontend in another terminal:

```powershell
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173`. The backend API documentation is available at `http://127.0.0.1:8000/docs`.

The frontend Vite proxy sends `/api` requests to the local backend. Optional integrations such as ComfyUI use `COMFYUI_URL` and default to `http://127.0.0.1:8188`.

## Using the editor

1. Create or open a project from Projects.
2. Open the Scene Editor to add, reorder, and edit scenes.
3. Upload images and assign them to individual scenes.
4. Add audio from the library or upload audio, then adjust volume, timing, trimming, and source offsets on the timeline.
5. Save the project and use the Remotion preview to review the sequence.
6. Choose **Export MP4 (Queue)** and download the completed output from the render queue.

TXT and DOCX source documents can be uploaded from the Unified Project Brief panel. The extracted text is used when generating a project brief.

## Storage

Runtime data is kept under `python/outputs/`:

- `projects/` — project JSON, project source documents, and the project index
- `assets/` — uploaded image, audio, video, SVG, and font assets plus the asset index
- `videos/` — rendered MP4 files and video history
- `images/` and `history.json` — generated images and TTS/audio history

The application is intended for localhost use. Uploaded paths are validated by the backend, source documents are limited to TXT/DOCX, and project-referenced assets cannot be deleted until the project is removed or updated.

## Verification commands

```powershell
npm --prefix frontend test
npm --prefix frontend run build
.venv\Scripts\python.exe -m compileall -q python\app python\tests
.venv\Scripts\python.exe -m unittest discover -s python\tests -p "test_*.py"
```

## Known limitations

- This is a local single-user application; authentication and multi-user project ownership are intentionally not implemented.
- The browser workflow and render pipeline depend on the local backend, Node/Remotion installation, and available media tools.
- The current automated backend suite uses `unittest`; pytest is not required by the repository configuration.
