"""Project Manager storage service (projects, lessons, versions, scenes)."""

import json
import shutil
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import PROJECTS_DIR, PROJECTS_INDEX_FILE
from app.schemas_project import (
    LessonModel,
    ProjectCreateRequest,
    ProjectModel,
    ProjectSummaryModel,
    ProjectUpdateRequest,
    ProjectVersionModel,
    SceneCreateRequest,
    SceneDataModel,
    SceneModel,
)

_PROJECT_LOCK = threading.Lock()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ensure_storage() -> None:
    PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
    if not PROJECTS_INDEX_FILE.exists():
        PROJECTS_INDEX_FILE.write_text("[]", encoding="utf-8")


def _project_file(project_id: str) -> Path:
    if not project_id.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Invalid project ID.")
    return PROJECTS_DIR / f"{project_id}.json"


def normalize_lesson_frames(lesson: LessonModel) -> LessonModel:
    """Apply the legacy sequential default to scenes missing timeline positions."""
    cursor = 0
    normalized_scenes: list[SceneModel] = []
    for scene in lesson.scenes:
        normalized_scenes.append(scene.model_copy(update={"startFrame": cursor}))
        cursor += max(1, scene.durationInFrames)
    return lesson.model_copy(update={"scenes": normalized_scenes})


def _parse_project_data(data: dict[str, Any]) -> ProjectModel:
    """Load a project while preserving explicit free-form scene positions.

    Very old project files omitted ``startFrame`` entirely. Only that legacy
    shape receives the historical sequential fallback; an explicit zero is a
    valid position and is never treated as missing.
    """
    project = ProjectModel(**data)
    raw_lessons = data.get("lessons", [])
    lessons: list[LessonModel] = []
    for index, lesson in enumerate(project.lessons):
        raw_lesson = raw_lessons[index] if index < len(raw_lessons) else {}
        raw_scenes = raw_lesson.get("scenes", []) if isinstance(raw_lesson, dict) else []
        if raw_scenes and all(
            isinstance(raw_scene, dict) and "startFrame" not in raw_scene
            for raw_scene in raw_scenes
        ):
            lesson = normalize_lesson_frames(lesson)
        lessons.append(lesson)
    return project.model_copy(update={"lessons": lessons})


def _read_index() -> list[dict[str, Any]]:
    _ensure_storage()
    try:
        data = json.loads(PROJECTS_INDEX_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _write_index(items: list[dict[str, Any]]) -> None:
    _ensure_storage()
    PROJECTS_INDEX_FILE.write_text(
        json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def _upsert_index(project: ProjectModel) -> None:
    summary = ProjectSummaryModel(
        id=project.id,
        name=project.name,
        description=project.description,
        currentVersion=project.currentVersion,
        lessonCount=len(project.lessons),
        updatedAt=project.updatedAt,
    ).model_dump()
    items = [item for item in _read_index() if item.get("id") != project.id]
    items.insert(0, summary)
    _write_index(items)


def _save_project_unlocked(project: ProjectModel) -> ProjectModel:
    _ensure_storage()
    updated = project
    _project_file(updated.id).write_text(
        json.dumps(updated.model_dump(), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    _upsert_index(updated)
    return updated


def list_projects() -> list[ProjectSummaryModel]:
    """List all saved projects ordered by last updated."""
    with _PROJECT_LOCK:
        return [ProjectSummaryModel(**item) for item in _read_index()]


def get_project(project_id: str) -> ProjectModel | None:
    """Load a full project by ID."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return _parse_project_data(data)


def create_project(payload: ProjectCreateRequest) -> ProjectModel:
    """Create a new project with an initial lesson and starter title scene."""
    now = _now_iso()
    project_id = f"proj_{uuid.uuid4().hex[:10]}"
    lesson_id = f"lesson_{uuid.uuid4().hex[:8]}"
    starter_scene = SceneModel(
        id=f"scene_{uuid.uuid4().hex[:8]}",
        type="title",
        title=payload.lessonTitle,
        narration="",
        startFrame=0,
        durationInFrames=120,
        templateId="Title",
        background="sky",
        data=SceneDataModel(badge="BÀI GIẢNG Y KHOA", subtitle=payload.name),
    )
    project = ProjectModel(
        id=project_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        currentVersion=1,
        versions=[ProjectVersionModel(version=1, savedAt=now, note="Khởi tạo dự án")],
        lessons=[LessonModel(id=lesson_id, title=payload.lessonTitle, scenes=[starter_scene])],
        createdAt=now,
        updatedAt=now,
    )
    with _PROJECT_LOCK:
        return _save_project_unlocked(project)


def update_project(project_id: str, payload: ProjectUpdateRequest) -> ProjectModel | None:
    """Update project metadata, lessons, or assets and record a new version."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        current = _parse_project_data(json.loads(path.read_text(encoding="utf-8")))
        now = _now_iso()
        next_version = current.currentVersion + 1
        versions = [
            *current.versions[-19:],
            ProjectVersionModel(version=next_version, savedAt=now, note=payload.versionNote),
        ]
        updated = current.model_copy(
            update={
                "name": payload.name.strip() if payload.name else current.name,
                "description": (
                    payload.description if payload.description is not None else current.description
                ),
                "lessons": payload.lessons if payload.lessons is not None else current.lessons,
                "assets": payload.assets if payload.assets is not None else current.assets,
                "currentVersion": next_version,
                "versions": versions,
                "updatedAt": now,
            }
        )
        return _save_project_unlocked(updated)


def duplicate_project(project_id: str, new_name: str | None = None) -> ProjectModel | None:
    """Duplicate an existing project with a fresh ID."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        source = _parse_project_data(json.loads(path.read_text(encoding="utf-8")))
        now = _now_iso()
        copy_id = f"proj_{uuid.uuid4().hex[:10]}"
        copied = source.model_copy(
            update={
                "id": copy_id,
                "name": (new_name or f"{source.name} (Copy)").strip(),
                "currentVersion": 1,
                "versions": [ProjectVersionModel(version=1, savedAt=now, note="Nhân bản dự án")],
                "createdAt": now,
                "updatedAt": now,
            }
        )
        return _save_project_unlocked(copied)


def delete_project(project_id: str) -> bool:
    """Delete a project and remove it from the index."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return False
        path.unlink()
        project_dir = PROJECTS_DIR / project_id
        if project_dir.exists():
            resolved_dir = project_dir.resolve()
            resolved_root = PROJECTS_DIR.resolve()
            if resolved_dir.parent != resolved_root:
                raise ValueError("Invalid project storage path.")
            shutil.rmtree(resolved_dir)
        items = [item for item in _read_index() if item.get("id") != project_id]
        _write_index(items)
        return True


def add_scene(
    project_id: str, lesson_id: str, payload: SceneCreateRequest
) -> ProjectModel | None:
    """Append a new scene to the target lesson."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        project = _parse_project_data(json.loads(path.read_text(encoding="utf-8")))
        new_scene = SceneModel(
            id=f"scene_{uuid.uuid4().hex[:8]}",
            type=payload.type,
            title=payload.title,
            narration=payload.narration,
            durationInFrames=payload.durationInFrames,
            templateId=payload.templateId,
            background=payload.background,
            data=payload.data,
        )
        found = False
        updated_lessons: list[LessonModel] = []
        for lesson in project.lessons:
            if lesson.id == lesson_id:
                found = True
                updated_lessons.append(
                    lesson.model_copy(update={"scenes": [*lesson.scenes, new_scene]})
                )
            else:
                updated_lessons.append(lesson)
        if not found:
            raise ValueError(f"Lesson '{lesson_id}' not found.")

        updated = project.model_copy(
            update={"lessons": updated_lessons, "updatedAt": _now_iso()}
        )
        return _save_project_unlocked(updated)


def reorder_scenes(
    project_id: str, lesson_id: str, scene_ids: list[str]
) -> ProjectModel | None:
    """Reorder scenes in a lesson according to scene_ids."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        project = _parse_project_data(json.loads(path.read_text(encoding="utf-8")))
        updated_lessons: list[LessonModel] = []
        found = False
        for lesson in project.lessons:
            if lesson.id == lesson_id:
                found = True
                scene_map = {s.id: s for s in lesson.scenes}
                ordered = [scene_map[sid] for sid in scene_ids if sid in scene_map]
                remaining = [s for s in lesson.scenes if s.id not in set(scene_ids)]
                updated_lessons.append(
                    lesson.model_copy(update={"scenes": [*ordered, *remaining]})
                )
            else:
                updated_lessons.append(lesson)
        if not found:
            raise ValueError(f"Lesson '{lesson_id}' not found.")

        updated = project.model_copy(
            update={"lessons": updated_lessons, "updatedAt": _now_iso()}
        )
        return _save_project_unlocked(updated)


def delete_scene(
    project_id: str, lesson_id: str, scene_id: str
) -> ProjectModel | None:
    """Delete a scene from a lesson."""
    with _PROJECT_LOCK:
        path = _project_file(project_id)
        if not path.exists():
            return None
        project = _parse_project_data(json.loads(path.read_text(encoding="utf-8")))
        updated_lessons: list[LessonModel] = []
        found = False
        for lesson in project.lessons:
            if lesson.id == lesson_id:
                found = True
                remaining = [s for s in lesson.scenes if s.id != scene_id]
                updated_lessons.append(lesson.model_copy(update={"scenes": remaining}))
            else:
                updated_lessons.append(lesson)
        if not found:
            raise ValueError(f"Lesson '{lesson_id}' not found.")

        updated = project.model_copy(
            update={"lessons": updated_lessons, "updatedAt": _now_iso()}
        )
        return _save_project_unlocked(updated)
