"""Phase 7: Quality Control REST endpoint."""

from fastapi import APIRouter, HTTPException

from app.services import quality_control as qc_service

router = APIRouter(prefix="/qc", tags=["Quality Control"])


@router.post("/{project_id}", response_model=qc_service.QCReportModel)
def run_project_qc(project_id: str) -> qc_service.QCReportModel:
    try:
        return qc_service.run_quality_control(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
