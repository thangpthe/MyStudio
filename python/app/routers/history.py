"""Audio library / history endpoints."""

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.schemas import HistoryResponse
from app.services.history import (
    delete_audio_record,
    get_audio_file_path,
    list_audio_records,
)

router = APIRouter(prefix="/history", tags=["History"])


@router.get("", response_model=HistoryResponse)
def get_history() -> HistoryResponse:
    """List all saved generated audio clips."""
    return HistoryResponse(items=list_audio_records())


@router.get("/{item_id}/audio")
def get_history_audio(item_id: str) -> FileResponse:
    """Stream or download a saved WAV file by ID."""
    wav_path = get_audio_file_path(item_id)
    if wav_path is None:
        raise HTTPException(status_code=404, detail="Audio clip not found.")
    return FileResponse(
        path=wav_path,
        media_type="audio/wav",
        filename=f"{item_id}.wav",
    )


@router.delete("/{item_id}")
def remove_history_item(item_id: str) -> dict[str, str]:
    """Delete a saved audio clip and its metadata."""
    if not delete_audio_record(item_id):
        raise HTTPException(status_code=404, detail="Audio clip not found.")
    return {"status": "deleted", "id": item_id}
