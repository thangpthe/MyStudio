"""Project Manager REST API endpoints."""

from typing import Annotated

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas_project import (
    ProjectCreateRequest,
    ProjectModel,
    ProjectSummaryModel,
    ProjectUpdateRequest,
    ReorderScenesRequest,
    SceneCreateRequest,
)
from app.schemas_production import SourceDocumentModel
from app.services import input_manager
from app.services import projects as project_service

router = APIRouter(prefix="/projects", tags=["Projects"])


def _require_project(project_id: str) -> None:
    """Validate that source-document operations target an existing project."""
    try:
        project = project_service.get_project(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")


@router.post(
    "/{project_id}/sources",
    response_model=SourceDocumentModel,
    status_code=201,
)
async def upload_project_source(
    project_id: str,
    file: Annotated[UploadFile, File(...)],
) -> SourceDocumentModel:
    """Upload and extract a TXT or DOCX source document for a project."""
    _require_project(project_id)

    try:
        content = await file.read()
        return input_manager.upload_source_document(
            project_id,
            file.filename or "",
            content,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get(
    "/{project_id}/sources",
    response_model=list[SourceDocumentModel],
)
def list_project_sources(project_id: str) -> list[SourceDocumentModel]:
    """List uploaded source documents and their extracted text."""
    _require_project(project_id)
    try:
        return input_manager.list_source_documents(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get(
    "/{project_id}/sources/{document_id}",
    response_model=SourceDocumentModel,
)
def get_project_source(
    project_id: str,
    document_id: str,
) -> SourceDocumentModel:
    """Get source-document metadata and extracted text."""
    _require_project(project_id)
    try:
        document = input_manager.get_source_document(project_id, document_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if document is None:
        raise HTTPException(status_code=404, detail="Source document not found.")
    return document


@router.delete("/{project_id}/sources/{document_id}")
def delete_project_source(project_id: str, document_id: str) -> dict[str, str]:
    """Delete a source document and its generated files."""
    _require_project(project_id)
    try:
        deleted = input_manager.delete_source_document(project_id, document_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="Source document not found.")
    return {"status": "deleted", "id": document_id}


@router.get("", response_model=list[ProjectSummaryModel])
def list_all_projects() -> list[ProjectSummaryModel]:
    """List all Medical Motion Graphics projects."""
    return project_service.list_projects()


@router.post("", response_model=ProjectModel)
def create_new_project(payload: ProjectCreateRequest) -> ProjectModel:
    """Create a new project with a starter lesson and title scene."""
    return project_service.create_project(payload)


@router.get("/{project_id}", response_model=ProjectModel)
def get_one_project(project_id: str) -> ProjectModel:
    """Fetch full project details by ID."""
    try:
        project = project_service.get_project(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@router.put("/{project_id}", response_model=ProjectModel)
def update_one_project(project_id: str, payload: ProjectUpdateRequest) -> ProjectModel:
    """Save project updates and increment version."""
    try:
        project = project_service.update_project(project_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@router.post("/{project_id}/duplicate", response_model=ProjectModel)
def duplicate_one_project(
    project_id: str, name: str | None = None
) -> ProjectModel:
    """Duplicate an existing project."""
    try:
        copied = project_service.duplicate_project(project_id, name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if copied is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return copied


@router.delete("/{project_id}")
def delete_one_project(project_id: str) -> dict[str, str]:
    """Delete a project."""
    try:
        deleted = project_service.delete_project(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="Project not found.")
    return {"status": "deleted", "id": project_id}


@router.post("/{project_id}/lessons/{lesson_id}/scenes", response_model=ProjectModel)
def add_lesson_scene(
    project_id: str, lesson_id: str, payload: SceneCreateRequest
) -> ProjectModel:
    """Add a scene to a lesson."""
    try:
        updated = project_service.add_scene(project_id, lesson_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return updated


@router.put(
    "/{project_id}/lessons/{lesson_id}/scenes/reorder", response_model=ProjectModel
)
def reorder_lesson_scenes(
    project_id: str, lesson_id: str, payload: ReorderScenesRequest
) -> ProjectModel:
    """Reorder scenes in a lesson."""
    try:
        updated = project_service.reorder_scenes(project_id, lesson_id, payload.sceneIds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return updated


@router.delete(
    "/{project_id}/lessons/{lesson_id}/scenes/{scene_id}", response_model=ProjectModel
)
def delete_lesson_scene(
    project_id: str, lesson_id: str, scene_id: str
) -> ProjectModel:
    """Remove a scene from a lesson."""
    try:
        updated = project_service.delete_scene(project_id, lesson_id, scene_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return updated
