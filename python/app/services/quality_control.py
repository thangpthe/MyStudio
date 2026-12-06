"""Phase 7: Automated Quality Control (QC) service for MyStudio projects."""

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from app.services import production_planner as planner_service
from app.services import storyboard as sb_service
from app.services import workflow as workflow_service


class QCCheckItem(BaseModel):
    code: str
    severity: str  # info | warning | error
    message: str
    sceneId: str | None = None


class QCReportModel(BaseModel):
    projectId: str
    passed: bool
    errorCount: int
    warningCount: int
    checks: list[QCCheckItem] = Field(default_factory=list)
    checkedAt: str


def run_quality_control(project_id: str) -> QCReportModel:
    """Run automated QC checks across workflow approval, brief claims, script, audio, and visuals."""
    checks: list[QCCheckItem] = []

    wf = workflow_service.get_or_init_workflow(project_id)
    if wf is None:
        raise ValueError("Project not found.")

    if not wf.planApproved:
        checks.append(
            QCCheckItem(
                code="PLAN_NOT_APPROVED",
                severity="error",
                message="Production Plan chưa được người dùng phê duyệt.",
            )
        )

    brief = planner_service.get_brief(project_id)
    if brief:
        unverified = [c for c in brief.claims if c.classification == "unverified"]
        if unverified:
            checks.append(
                QCCheckItem(
                    code="UNVERIFIED_CLAIMS",
                    severity="warning",
                    message=f"Có {len(unverified)} thông tin chưa xác minh cần người dùng kiểm tra.",
                )
            )

    sb = sb_service.get_storyboard(project_id)
    if sb is None or not sb.scenes:
        checks.append(
            QCCheckItem(
                code="NO_STORYBOARD",
                severity="error",
                message="Chưa có Storyboard hoặc danh sách cảnh trống.",
            )
        )
    else:
        for sc in sb.scenes:
            if not sc.narration.text.strip():
                checks.append(
                    QCCheckItem(
                        code="MISSING_NARRATION",
                        severity="warning",
                        message=f"Cảnh '{sc.title}' chưa có lời thuyết minh.",
                        sceneId=sc.id,
                    )
                )
            if sc.visual.type == "generated_image" and not sc.visual.imageUrl:
                checks.append(
                    QCCheckItem(
                        code="MISSING_VISUAL",
                        severity="warning",
                        message=f"Cảnh '{sc.title}' dùng generated_image nhưng chưa có ảnh.",
                        sceneId=sc.id,
                    )
                )
            if not sc.narration.audioUrl:
                checks.append(
                    QCCheckItem(
                        code="MISSING_AUDIO",
                        severity="warning",
                        message=f"Cảnh '{sc.title}' chưa tạo audio thuyết minh.",
                        sceneId=sc.id,
                    )
                )
            if sc.invalidated:
                checks.append(
                    QCCheckItem(
                        code="SCENE_INVALIDATED",
                        severity="warning",
                        message=f"Cảnh '{sc.title}' có thay đổi chưa đồng bộ lại audio/render.",
                        sceneId=sc.id,
                    )
                )

    errors = sum(1 for c in checks if c.severity == "error")
    warnings = sum(1 for c in checks if c.severity == "warning")
    report = QCReportModel(
        projectId=project_id,
        passed=(errors == 0),
        errorCount=errors,
        warningCount=warnings,
        checks=checks,
        checkedAt=datetime.now(timezone.utc).isoformat(),
    )

    folder = planner_service._project_artifact_dir(project_id)
    planner_service._write_json(folder / "qc_report.json", report.model_dump())

    if wf.planApproved and wf.stages["video"].status == "completed" and errors == 0:
        workflow_service.advance_stage(project_id, "qc", "completed", "QC passed")

    return report
