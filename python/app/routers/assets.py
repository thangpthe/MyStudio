"""Unified Asset Manager REST endpoints."""

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.services import assets as asset_service

router = APIRouter(prefix="/assets", tags=["Assets"])


class AssetUpdateRequest(BaseModel):
    name: str | None = None
    tags: list[str] | None = None
    description: str | None = None


@router.get("")
def list_all_assets(
    q: Annotated[str | None, Query()] = None,
    file_type: Annotated[str | None, Query()] = None,
    project_id: Annotated[str | None, Query()] = None,
) -> dict[str, list[dict]]:
    """List assets with optional filters and missing-file status."""
    return {"items": asset_service.list_assets(q, file_type, project_id)}


@router.post("/upload")
async def upload_asset(
    file: Annotated[UploadFile, File(...)],
    tags: Annotated[str, Form()] = "",
    description: Annotated[str, Form()] = "",
    project_id: Annotated[str | None, Form()] = None,
) -> dict:
    """Import an image, SVG, audio, or video asset."""
    if file.size is not None and file.size > asset_service.MAX_ASSET_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Asset files must be 500 MiB or smaller.")
    raw = await file.read(asset_service.MAX_ASSET_UPLOAD_BYTES + 1)
    if len(raw) > asset_service.MAX_ASSET_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Asset files must be 500 MiB or smaller.")
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded asset is empty.")
    tag_list = [t.strip() for t in tags.split(",") if t.strip()]
    return asset_service.save_uploaded_asset(
        raw_bytes=raw,
        filename=file.filename or "asset.bin",
        tags=tag_list,
        description=description,
        project_id=project_id,
    )


@router.get("/files/{stored_name}")
def serve_asset_file(stored_name: str) -> FileResponse:
    """Serve an uploaded asset file."""
    path = asset_service.get_asset_file_path(stored_name)
    if path is None:
        raise HTTPException(status_code=404, detail="Asset file not found.")
    return FileResponse(path=path)


@router.patch("/{asset_id}")
def update_one_asset(asset_id: str, payload: AssetUpdateRequest) -> dict:
    """Rename or update tags/description of an asset."""
    updated = asset_service.update_asset(
        asset_id, name=payload.name, tags=payload.tags, description=payload.description
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return updated


@router.post("/{asset_id}/duplicate")
def duplicate_one_asset(asset_id: str) -> dict:
    """Duplicate an existing asset."""
    copied = asset_service.duplicate_asset(asset_id)
    if copied is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return copied


@router.delete("/{asset_id}")
def delete_one_asset(asset_id: str) -> dict[str, str]:
    """Delete an asset."""
    target = next(
        (item for item in asset_service.list_assets() if item.get("id") == asset_id),
        None,
    )
    if target is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    if asset_service.is_asset_referenced(asset_id, str(target.get("storedName", ""))):
        raise HTTPException(
            status_code=409,
            detail="Asset is still referenced by a project and cannot be deleted.",
        )
    if not asset_service.delete_asset(asset_id):
        raise HTTPException(status_code=404, detail="Asset not found.")
    return {"status": "deleted", "id": asset_id}
