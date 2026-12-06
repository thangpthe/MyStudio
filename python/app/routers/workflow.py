"""Workflow Foundation REST API endpoints."""

from fastapi import APIRouter, HTTPException

from app.schemas_workflow import (
    WorkflowAdvanceRequest,
    WorkflowApproveRequest,
    WorkflowInvalidateRequest,
    WorkflowState,
)
from app.services import workflow as workflow_service

router = APIRouter(prefix="/workflow", tags=["Workflow"])


@router.get("/stages")
def list_workflow_stages() -> dict[str, list[dict[str, str]]]:
    """Return ordered MyStudio workflow stage definitions."""
    return {"stages": workflow_service.STAGE_METADATA}


@router.get("/{project_id}", response_model=WorkflowState)
def get_project_workflow(project_id: str) -> WorkflowState:
    """Get (or auto-initialize) the workflow state for a project."""
    try:
        wf = workflow_service.get_or_init_workflow(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if wf is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return wf


@router.post("/{project_id}/advance", response_model=WorkflowState)
def advance_project_stage(
    project_id: str, payload: WorkflowAdvanceRequest
) -> WorkflowState:
    """Transition a stage status, enforcing Approval Gate and dependencies."""
    try:
        wf = workflow_service.advance_stage(
            project_id=project_id,
            stage=payload.stage,
            status=payload.status,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if wf is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return wf


@router.post("/{project_id}/approve-plan", response_model=WorkflowState)
def approve_project_plan(
    project_id: str, payload: WorkflowApproveRequest
) -> WorkflowState:
    """Approve the Production Plan and unblock downstream production stages."""
    try:
        wf = workflow_service.approve_plan(
            project_id=project_id,
            plan_version=payload.planVersion,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if wf is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return wf


@router.post("/{project_id}/invalidate", response_model=WorkflowState)
def invalidate_project_workflow(
    project_id: str, payload: WorkflowInvalidateRequest
) -> WorkflowState:
    """Invalidate downstream stages when an upstream artifact is modified."""
    try:
        wf = workflow_service.invalidate_from_stage(
            project_id=project_id,
            from_stage=payload.fromStage,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if wf is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return wf
