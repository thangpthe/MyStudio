"""Phase 2: Input Manager, AI Analysis, Free-Style Production Planner & Approval Manager."""

import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.adapters.llm_adapter import call_llm_json
from app.config import PROJECTS_DIR
from app.schemas_production import (
    ApprovalActionRequest,
    ApprovalRecordModel,
    BriefSubmitRequest,
    GroundedClaimModel,
    ProductionPlanModel,
    ProjectBriefModel,
    SceneOutlineItem,
    SourceDocumentModel,
)
from app.services import projects as project_service
from app.services import workflow as workflow_service


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _project_artifact_dir(project_id: str) -> Path:
    if not project_id.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Invalid project ID.")
    folder = PROJECTS_DIR / project_id
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _read_json(path: Path) -> dict[str, Any] | list[Any] | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def _write_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def save_brief_and_analyze(
    project_id: str,
    payload: BriefSubmitRequest,
    source_docs: list[SourceDocumentModel] | None = None,
) -> ProjectBriefModel:
    """Save Project Brief, extract grounded claims, and advance workflow 'input' & 'analysis'."""
    project = project_service.get_project(project_id)
    if project is None:
        raise ValueError("Project not found.")

    folder = _project_artifact_dir(project_id)
    brief_path = folder / "project_brief.json"
    existing = _read_json(brief_path)
    next_version = (int(existing.get("version", 0)) + 1) if isinstance(existing, dict) else 1
    existing_docs = (
        [SourceDocumentModel(**d) for d in existing.get("sourceDocuments", [])]
        if isinstance(existing, dict)
        else []
    )
    all_docs = source_docs if source_docs is not None else existing_docs

    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", payload.ideaText.strip())
        if s.strip()
    ]
    topic = sentences[0][:100] if sentences else project.name

    claims: list[GroundedClaimModel] = []
    for idx, sent in enumerate(sentences[:10]):
        claims.append(
            GroundedClaimModel(
                id=f"claim_{idx + 1}",
                text=sent,
                classification="source_fact" if all_docs else "ai_suggestion",
                sourceRef=all_docs[0].filename if all_docs else "user_idea",
            )
        )

    fallback_analysis = {
        "topic": topic,
        "goal": f"Truyền tải rõ ràng và trực quan nội dung về: {topic}",
        "targetAudience": payload.targetAudience or "Người học và khán giả đại chúng",
        "keyMessages": sentences[:4] or [topic],
        "complexity": "advanced" if len(sentences) > 6 else "intermediate",
        "accuracyRequirement": "strict_factual" if all_docs else "high",
        "missingOrConflictingInfo": (
            []
            if len(sentences) >= 2
            else ["Ý tưởng còn ngắn; AI sẽ đề xuất thêm cấu trúc kể chuyện để bạn duyệt."]
        ),
    }

    analyzed = call_llm_json(
        system_prompt=(
            "You are a Video Production Analyst. Return JSON with keys: "
            "topic, goal, targetAudience, keyMessages (list), complexity, "
            "accuracyRequirement, missingOrConflictingInfo (list)."
        ),
        user_prompt=payload.ideaText,
        fallback_data=fallback_analysis,
    )

    brief = ProjectBriefModel(
        projectId=project_id,
        version=next_version,
        ideaText=payload.ideaText.strip(),
        topic=str(analyzed.get("topic") or topic),
        goal=str(analyzed.get("goal") or fallback_analysis["goal"]),
        targetAudience=str(
            analyzed.get("targetAudience") or fallback_analysis["targetAudience"]
        ),
        keyMessages=list(analyzed.get("keyMessages") or fallback_analysis["keyMessages"]),
        complexity=analyzed.get("complexity", "intermediate"),
        accuracyRequirement=analyzed.get("accuracyRequirement", "high"),
        durationConstraintSeconds=payload.durationConstraintSeconds,
        missingOrConflictingInfo=list(
            analyzed.get("missingOrConflictingInfo")
            or fallback_analysis["missingOrConflictingInfo"]
        ),
        claims=claims,
        sourceDocuments=all_docs,
        updatedAt=_now_iso(),
    )
    _write_json(brief_path, brief.model_dump())

    workflow_service.advance_stage(project_id, "input", "completed", "Brief saved")
    workflow_service.advance_stage(project_id, "analysis", "completed", "Analysis completed")
    return brief


def get_brief(project_id: str) -> ProjectBriefModel | None:
    folder = _project_artifact_dir(project_id)
    data = _read_json(folder / "project_brief.json")
    return ProjectBriefModel(**data) if isinstance(data, dict) else None


def _select_free_style(topic: str, idea: str) -> tuple[list[str], str, str]:
    """Select varied presentation styles dynamically (never locked to one template)."""
    text = f"{topic} {idea}".lower()
    if any(k in text for k in ("tài liệu", "lịch sử", "phóng sự", "documentary", "thực tế")):
        return (
            ["documentary", "typography", "infographic"],
            "Phim tài liệu kết hợp footage thực tế, trích dẫn chữ động và đồ họa số liệu.",
            "Tông màu điện ảnh tự nhiên, xen kẽ ảnh/footage thực tế và bảng số liệu tối giản.",
        )
    if any(k in text for k in ("3d", "giải phẫu", "cơ chế", "khoa học", "mô phỏng", "y khoa")):
        return (
            ["3d_simulation", "motion_graphics", "infographic"],
            "Giải thích trực quan cơ chế bằng mô phỏng 3D/minh họa y khoa kết hợp motion graphics.",
            "Sạch sẽ, độ tương phản cao, kết hợp hình minh họa chi tiết và sơ đồ từng bước.",
        )
    if any(k in text for k in ("marketing", "sản phẩm", "giới thiệu", "startup", "quảng cáo")):
        return (
            ["typography_animation", "motion_graphics", "2d_animation"],
            "Nhịp độ nhanh, mở đầu hook mạnh bằng typography animation và chuyển cảnh mượt.",
            "Hiện đại, năng động, kết hợp kinetic typography và minh họa 2D.",
        )
    return (
        ["motion_graphics", "infographic", "slide_presentation"],
        "Trình bày mạch lạc từ vấn đề đến giải pháp, kết hợp trực quan hóa dữ liệu.",
        "Đa phong cách linh hoạt (motion graphics + infographic + visual cards).",
    )


def generate_production_plan(project_id: str) -> ProductionPlanModel:
    """Generate a Free-Style Production Plan from the Project Brief."""
    brief = get_brief(project_id)
    if brief is None:
        raise ValueError("Chưa có Project Brief. Vui lòng nhập ý tưởng và phân tích trước.")

    folder = _project_artifact_dir(project_id)
    plan_path = folder / "production_plan.json"
    existing = _read_json(plan_path)
    next_version = (int(existing.get("version", 0)) + 1) if isinstance(existing, dict) else 1

    styles, storytelling, visual_dir = _select_free_style(brief.topic, brief.ideaText)
    key_msgs = brief.keyMessages or [brief.topic]
    per_scene_sec = max(5, brief.durationConstraintSeconds // max(2, len(key_msgs) + 2))

    scene_plan: list[SceneOutlineItem] = [
        SceneOutlineItem(
            order=1,
            title=brief.topic,
            visualStyle=styles[0],
            visualType="text_animation" if "typography" in styles[0] else "generated_image",
            purpose="Mở đầu, thu hút sự chú ý và giới thiệu chủ đề",
            estimatedSeconds=per_scene_sec,
        )
    ]
    for idx, msg in enumerate(key_msgs):
        style = styles[(idx + 1) % len(styles)]
        v_type = (
            "chart"
            if "infographic" in style
            else "presentation"
            if "slide" in style
            else "generated_image"
        )
        scene_plan.append(
            SceneOutlineItem(
                order=idx + 2,
                title=msg[:72],
                visualStyle=style,
                visualType=v_type,
                purpose="Triển khai luận điểm chính",
                estimatedSeconds=per_scene_sec,
            )
        )
    scene_plan.append(
        SceneOutlineItem(
            order=len(scene_plan) + 1,
            title="Tổng kết & Hành động",
            visualStyle=styles[-1],
            visualType="text_animation",
            purpose="Chốt thông điệp chính cho người xem",
            estimatedSeconds=per_scene_sec,
        )
    )

    plan = ProductionPlanModel(
        projectId=project_id,
        version=next_version,
        creativeDirection=f"Phong cách tự do ({', '.join(styles)}) phù hợp mục tiêu: {brief.goal}",
        storytellingApproach=storytelling,
        visualDirection=visual_dir,
        recommendedStyles=styles,
        scenePlan=scene_plan,
        animationPlan="Chuyển động mượt theo frame (fade/slide/zoom/kinetic text) khớp nhịp lời đọc.",
        audioPlan="Giọng đọc tiếng Việt tự nhiên (VieNeu-TTS / Kokoro) kèm phụ đề đồng bộ.",
        assetPlan="Kết hợp ảnh AI ComfyUI, đồ họa SVG/Chart và footage tải lên.",
        technicalPlan="1280×720 hoặc 1920×1080 @ 30 FPS, MP4 H.264 qua Flexible Remotion.",
        productionEstimate=f"{len(scene_plan)} cảnh • ~{sum(s.estimatedSeconds for s in scene_plan)} giây",
        risksAndConstraints=brief.missingOrConflictingInfo
        or ["Cần người dùng duyệt tài nguyên hình ảnh trước khi render final."],
        updatedAt=_now_iso(),
    )
    _write_json(plan_path, plan.model_dump())

    workflow_service.advance_stage(
        project_id, "planning", "completed", f"Generated plan v{next_version}"
    )
    return plan


def get_production_plan(project_id: str) -> ProductionPlanModel | None:
    folder = _project_artifact_dir(project_id)
    data = _read_json(folder / "production_plan.json")
    return ProductionPlanModel(**data) if isinstance(data, dict) else None


def save_production_plan(
    project_id: str, plan: ProductionPlanModel
) -> ProductionPlanModel:
    """Save user edits to Production Plan and require re-approval if previously approved."""
    folder = _project_artifact_dir(project_id)
    plan_path = folder / "production_plan.json"
    existing = get_production_plan(project_id)
    next_version = (existing.version + 1) if existing else plan.version
    updated = plan.model_copy(
        update={"projectId": project_id, "version": next_version, "updatedAt": _now_iso()}
    )
    _write_json(plan_path, updated.model_dump())

    wf = workflow_service.get_or_init_workflow(project_id)
    if wf and wf.planApproved:
        workflow_service.invalidate_from_stage(
            project_id, "planning", f"Plan edited to v{next_version}"
        )
    workflow_service.advance_stage(
        project_id, "planning", "completed", f"Updated plan v{next_version}"
    )
    return updated


def handle_approval(
    project_id: str, payload: ApprovalActionRequest
) -> dict[str, Any]:
    """Process approve / reject / request_changes / approve_revision and record audit log."""
    plan = get_production_plan(project_id)
    if plan is None:
        raise ValueError("Chưa có Production Plan để phê duyệt.")

    folder = _project_artifact_dir(project_id)
    approvals_path = folder / "approvals.json"
    raw_logs = _read_json(approvals_path)
    logs: list[dict[str, Any]] = raw_logs if isinstance(raw_logs, list) else []

    record = ApprovalRecordModel(
        id=f"apr_{uuid.uuid4().hex[:8]}",
        projectId=project_id,
        planVersion=plan.version,
        action=payload.action,
        actor=payload.actor,
        note=payload.note,
        changesRequested=payload.changesRequested,
        timestamp=_now_iso(),
    )
    logs.insert(0, record.model_dump())
    _write_json(approvals_path, logs)

    if payload.action in ("approve", "approve_revision"):
        wf = workflow_service.approve_plan(
            project_id, plan_version=plan.version, note=payload.note or payload.action
        )
    else:
        wf = workflow_service.invalidate_from_stage(
            project_id,
            "planning",
            payload.changesRequested or payload.note or payload.action,
        )

    return {"approval": record.model_dump(), "workflow": wf.model_dump() if wf else None}


def list_approvals(project_id: str) -> list[ApprovalRecordModel]:
    folder = _project_artifact_dir(project_id)
    raw = _read_json(folder / "approvals.json")
    if not isinstance(raw, list):
        return []
    return [ApprovalRecordModel(**item) for item in raw]
