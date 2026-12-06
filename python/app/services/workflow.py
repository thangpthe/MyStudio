"""Workflow Orchestrator & State Machine service for MyStudio."""

from datetime import datetime, timezone

from app.schemas_project import ProjectModel
from app.schemas_workflow import (
    PRODUCTION_STAGES,
    WORKFLOW_STAGES,
    TaskStatus,
    WorkflowStage,
    WorkflowStageState,
    WorkflowState,
    WorkflowTransitionLog,
)
from app.services import projects as project_service

STAGE_METADATA: list[dict[str, str]] = [
    {"stage": "input", "label": "Input", "purpose": "Nhận ý tưởng / tài liệu", "output": "Project Brief"},
    {"stage": "analysis", "label": "Analysis", "purpose": "Phân tích yêu cầu", "output": "Analysis Result"},
    {"stage": "planning", "label": "Planning", "purpose": "Đề xuất phương án sản xuất", "output": "Production Plan"},
    {"stage": "approval", "label": "Approval Gate", "purpose": "Người dùng phê duyệt kế hoạch", "output": "Approved Plan"},
    {"stage": "script", "label": "Script", "purpose": "Biên soạn kịch bản", "output": "Script"},
    {"stage": "storyboard", "label": "Storyboard", "purpose": "Phân cảnh chi tiết", "output": "Scene Plan"},
    {"stage": "audio", "label": "Audio", "purpose": "Tạo giọng đọc TTS", "output": "Audio Assets"},
    {"stage": "transcript", "label": "Transcript", "purpose": "Nhận dạng & căn thời gian", "output": "Subtitles"},
    {"stage": "visual", "label": "Visual", "purpose": "Tạo / tập hợp tài nguyên", "output": "Visual Assets"},
    {"stage": "video", "label": "Video", "purpose": "Dựng video Remotion", "output": "Preview / Render"},
    {"stage": "qc", "label": "QC", "purpose": "Kiểm tra chất lượng", "output": "QC Report"},
    {"stage": "export", "label": "Export", "purpose": "Xuất sản phẩm cuối", "output": "MP4 + Package"},
]

STAGE_DEPENDENCIES: dict[WorkflowStage, tuple[WorkflowStage, ...]] = {
    "input": (),
    "analysis": ("input",),
    "planning": ("analysis",),
    "approval": ("planning",),
    "script": ("approval",),
    "storyboard": ("script",),
    "audio": ("script",),
    "transcript": ("audio",),
    "visual": ("storyboard",),
    "video": ("storyboard", "audio", "visual"),
    "qc": ("video",),
    "export": ("qc",),
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_default_workflow() -> WorkflowState:
    """Create initial workflow state with production stages blocked until approval."""
    now = _now_iso()
    stages: dict[WorkflowStage, WorkflowStageState] = {}
    for stage in WORKFLOW_STAGES:
        status: TaskStatus = "blocked" if stage in PRODUCTION_STAGES else "pending"
        stages[stage] = WorkflowStageState(
            stage=stage,
            status=status,
            version=1,
            invalidated=False,
            updatedAt=now,
        )
    return WorkflowState(
        currentStage="input",
        planApproved=False,
        approvedPlanVersion=None,
        stages=stages,
        history=[],
    )


def _save_workflow(project: ProjectModel, workflow: WorkflowState) -> WorkflowState:
    with project_service._PROJECT_LOCK:
        updated = project.model_copy(
            update={"workflow": workflow, "updatedAt": _now_iso()}
        )
        project_service._save_project_unlocked(updated)
    return workflow


def get_or_init_workflow(project_id: str) -> WorkflowState | None:
    """Return workflow for a project, auto-initializing if legacy project lacks one."""
    project = project_service.get_project(project_id)
    if project is None:
        return None
    if project.workflow is not None:
        return project.workflow
    wf = create_default_workflow()
    return _save_workflow(project, wf)


def advance_stage(
    project_id: str,
    stage: WorkflowStage,
    status: TaskStatus,
    note: str = "",
) -> WorkflowState | None:
    """Transition a workflow stage while enforcing Approval Gate and dependencies."""
    project = project_service.get_project(project_id)
    if project is None:
        return None

    wf = project.workflow or create_default_workflow()

    if stage in PRODUCTION_STAGES and status in ("queued", "running", "completed"):
        if not wf.planApproved:
            raise ValueError(
                "Chưa duyệt Production Plan. Phải phê duyệt ở bước Approval Gate trước khi chạy sản xuất."
            )
        for dep in STAGE_DEPENDENCIES.get(stage, ()):
            dep_state = wf.stages.get(dep)
            if dep_state is None or dep_state.status != "completed":
                raise ValueError(
                    f"Không thể chuyển '{stage}' sang '{status}' khi bước phụ thuộc '{dep}' chưa hoàn thành."
                )

    if stage in ("analysis", "planning", "approval") and status in ("queued", "running", "completed"):
        for dep in STAGE_DEPENDENCIES.get(stage, ()):
            dep_state = wf.stages.get(dep)
            if dep_state is None or dep_state.status != "completed":
                raise ValueError(
                    f"Không thể chuyển '{stage}' sang '{status}' khi bước '{dep}' chưa hoàn thành."
                )

    now = _now_iso()
    prev_state = wf.stages[stage]
    next_version = prev_state.version + (1 if status == "completed" and prev_state.status == "completed" else 0)
    updated_stage = prev_state.model_copy(
        update={
            "status": status,
            "version": next_version,
            "invalidated": False if status == "completed" else prev_state.invalidated,
            "updatedAt": now,
            "note": note,
        }
    )

    stages = dict(wf.stages)
    stages[stage] = updated_stage
    history = [
        *wf.history[-49:],
        WorkflowTransitionLog(
            timestamp=now,
            stage=stage,
            fromStatus=prev_state.status,
            toStatus=status,
            note=note,
        ),
    ]
    next_wf = wf.model_copy(
        update={
            "currentStage": stage,
            "stages": stages,
            "history": history,
        }
    )
    return _save_workflow(project, next_wf)


def approve_plan(
    project_id: str,
    plan_version: int = 1,
    note: str = "Approved by user",
) -> WorkflowState | None:
    """Approve the Production Plan and unblock downstream production stages."""
    project = project_service.get_project(project_id)
    if project is None:
        return None

    wf = project.workflow or create_default_workflow()
    planning_state = wf.stages.get("planning")
    if planning_state is None or planning_state.status != "completed":
        raise ValueError("Cần hoàn thành bước Planning trước khi phê duyệt.")

    now = _now_iso()
    stages = dict(wf.stages)
    prev_approval = stages["approval"]
    stages["approval"] = prev_approval.model_copy(
        update={
            "status": "completed",
            "version": plan_version,
            "invalidated": False,
            "updatedAt": now,
            "note": note,
        }
    )

    for prod_stage in PRODUCTION_STAGES:
        st = stages[prod_stage]
        if st.status == "blocked":
            stages[prod_stage] = st.model_copy(
                update={"status": "pending", "updatedAt": now}
            )

    history = [
        *wf.history[-49:],
        WorkflowTransitionLog(
            timestamp=now,
            stage="approval",
            fromStatus=prev_approval.status,
            toStatus="completed",
            note=f"Approved plan v{plan_version}: {note}",
        ),
    ]
    next_wf = wf.model_copy(
        update={
            "currentStage": "script",
            "planApproved": True,
            "approvedPlanVersion": plan_version,
            "stages": stages,
            "history": history,
        }
    )
    return _save_workflow(project, next_wf)


def invalidate_from_stage(
    project_id: str,
    from_stage: WorkflowStage,
    note: str = "Upstream input changed",
) -> WorkflowState | None:
    """Mark downstream stages as invalidated and revoke approval if upstream changed."""
    project = project_service.get_project(project_id)
    if project is None:
        return None

    wf = project.workflow or create_default_workflow()
    idx = WORKFLOW_STAGES.index(from_stage)
    now = _now_iso()
    stages = dict(wf.stages)
    plan_approved = wf.planApproved

    if idx <= WORKFLOW_STAGES.index("approval"):
        plan_approved = False

    for target in WORKFLOW_STAGES[idx + 1 :]:
        st = stages[target]
        new_status: TaskStatus = (
            "blocked" if (not plan_approved and target in PRODUCTION_STAGES) else "pending"
        )
        stages[target] = st.model_copy(
            update={
                "status": new_status,
                "invalidated": True,
                "updatedAt": now,
                "note": note,
            }
        )

    history = [
        *wf.history[-49:],
        WorkflowTransitionLog(
            timestamp=now,
            stage=from_stage,
            fromStatus=stages[from_stage].status,
            toStatus=stages[from_stage].status,
            note=f"Invalidated downstream: {note}",
        ),
    ]
    next_wf = wf.model_copy(
        update={
            "currentStage": from_stage,
            "planApproved": plan_approved,
            "stages": stages,
            "history": history,
        }
    )
    return _save_workflow(project, next_wf)
