"""Phase 2 API endpoints: Brief, AI Analysis, Free-Style Production Plan & Approval."""

from fastapi import APIRouter, HTTPException

from app.schemas_production import (
    ApprovalActionRequest,
    ApprovalRecordModel,
    BriefSubmitRequest,
    ProductionPlanModel,
    ProjectBriefModel,
)
from app.services import input_manager
from app.services import production_planner as service

router = APIRouter(prefix="/production", tags=["Production Planner"])


@router.get("/{project_id}/brief", response_model=ProjectBriefModel | None)
def get_project_brief(project_id: str) -> ProjectBriefModel | None:
    try:
        return service.get_brief(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{project_id}/brief", response_model=ProjectBriefModel)
def submit_and_analyze_brief(
    project_id: str, payload: BriefSubmitRequest
) -> ProjectBriefModel:
    try:
        source_documents = input_manager.list_source_documents(project_id)
        return service.save_brief_and_analyze(
            project_id,
            payload,
            source_docs=source_documents,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{project_id}/plan", response_model=ProductionPlanModel | None)
def get_plan(project_id: str) -> ProductionPlanModel | None:
    try:
        return service.get_production_plan(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{project_id}/plan", response_model=ProductionPlanModel)
def generate_plan(project_id: str) -> ProductionPlanModel:
    try:
        return service.generate_production_plan(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/{project_id}/plan", response_model=ProductionPlanModel)
def update_plan(
    project_id: str, payload: ProductionPlanModel
) -> ProductionPlanModel:
    try:
        return service.save_production_plan(project_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{project_id}/approve")
def approve_or_reject_plan(
    project_id: str, payload: ApprovalActionRequest
) -> dict:
    try:
        return service.handle_approval(project_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{project_id}/approvals", response_model=list[ApprovalRecordModel])
def get_approval_history(project_id: str) -> list[ApprovalRecordModel]:
    try:
        return service.list_approvals(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
