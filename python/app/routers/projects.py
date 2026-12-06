"""Project Manager REST API endpoints."""

from fastapi import APIRouter, HTTPException

from app.schemas_project import (
    ProjectCreateRequest,
    ProjectModel,
    ProjectSummaryModel,
    ProjectUpdateRequest,
    ReorderScenesRequest,
    SceneCreateRequest,
)
from app.services import projects as project_service

router = APIRouter(prefix="/projects", tags=["Projects"])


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
