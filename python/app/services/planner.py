"""Content Importer (.txt, .md, .json, .docx) and Medical Script & Scene Planner."""

import io
import json
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

from app.schemas_project import (
    ColumnBlockModel,
    ProcessStepModel,
    SceneDataModel,
    SceneModel,
)


def parse_imported_content(filename: str, raw_bytes: bytes) -> str:
    """Extract UTF-8 text from .txt, .md, .json, .docx, or .pptx without altering terms."""
    lower = filename.lower()
    if lower.endswith(".docx"):
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)
        paragraphs: list[str] = []
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        for p in root.iter(f"{ns}p"):
            texts = [t.text for t in p.iter(f"{ns}t") if t.text]
            if texts:
                paragraphs.append("".join(texts))
        return "\n".join(paragraphs)

    if lower.endswith(".pptx"):
        slides_text: list[str] = []
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            slide_names = sorted(
                n for n in zf.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")
            )
            for name in slide_names:
                root = ET.fromstring(zf.read(name))
                parts = [el.text for el in root.iter() if el.tag.endswith("}t") and el.text]
                if parts:
                    slides_text.append(" ".join(parts))
        return "\n\n".join(slides_text)

    text = raw_bytes.decode("utf-8", errors="replace")
    if lower.endswith(".json"):
        try:
            data = json.loads(text)
            if isinstance(data, dict) and "narration" in data:
                return str(data["narration"])
            return json.dumps(data, ensure_ascii=False, indent=2)
        except json.JSONDecodeError:
            return text
    return text


def _build_medical_prompt(title: str, narration: str) -> tuple[str, str]:
    """Generate a Vietnamese description and an English ComfyUI-ready prompt."""
    vi_prompt = f"Minh họa y khoa phẳng, sạch sẽ về: {title}"
    en_prompt = (
        f"clean flat vector medical illustration of {title}, "
        "educational infographic style, soft mint and sky blue palette, "
        "minimalist, high clarity, no text, no watermark"
    )
    if narration:
        vi_prompt = f"{vi_prompt} ({narration[:80]})"
    return vi_prompt, en_prompt


def _detect_scene_template(heading: str, lines: list[str]) -> tuple[str, str, str]:
    """Infer (scene_type, templateId, background) from section heading and lines."""
    joined = f"{heading} {' '.join(lines)}".lower()
    if any(k in joined for k in ("cảnh báo", "chống chỉ định", "nguy hiểm", "lưu ý", "thận trọng")):
        return "warning", "Warning", "alert"
    if any(k in joined for k in ("quy trình", "các bước", "bước 1", "thực hiện")):
        return "process", "Process", "white"
    if any(k in joined for k in ("so sánh", "khác nhau", "đối chiếu", "vs")):
        return "comparison", "Comparison", "sky"
    if any(k in joined for k in ("tỷ lệ", "thống kê", "%", "chỉ số", "số liệu")):
        return "infographic", "Infographic", "sky"
    if any(k in joined for k in ("tổng kết", "kết luận", "ghi nhớ", "tóm tắt")):
        return "summary", "Summary", "mint"
    if len(lines) == 0:
        return "section", "Section", "sky"
    return "text_image", "TextImage", "white"


def plan_scenes_from_script(
    script_text: str,
    lesson_title: str = "Bài giảng y khoa",
    fps: int = 30,
) -> list[dict[str, Any]]:
    """Analyze lecture text into structured scenes with illustration prompt suggestions."""
    cleaned = script_text.strip()
    if not cleaned:
        raise ValueError("Nội dung bài giảng không được để trống.")

    blocks = [b.strip() for b in re.split(r"\n\s*\n", cleaned) if b.strip()]
    planned: list[dict[str, Any]] = []

    # Starter Title Scene
    title_scene = SceneModel(
        id=f"scene_{uuid.uuid4().hex[:8]}",
        type="title",
        title=lesson_title.strip() or "Bài giảng y khoa",
        narration="",
        startFrame=0,
        durationInFrames=4 * fps,
        templateId="Title",
        background="sky",
        data=SceneDataModel(
            badge="BÀI GIẢNG Y KHOA",
            subtitle="Medical Educational Motion Graphics",
        ),
    )
    planned.append(
        {
            "scene": title_scene.model_dump(),
            "illustrationPromptVi": f"Ảnh bìa y khoa cho bài: {lesson_title}",
            "illustrationPromptEn": "minimalist medical education cover illustration, clean flat vector, soft blue background, no text",
        }
    )

    cursor = title_scene.durationInFrames
    for idx, block in enumerate(blocks):
        raw_lines = [line.strip() for line in block.splitlines() if line.strip()]
        if not raw_lines:
            continue

        heading = re.sub(r"^#+\s*", "", raw_lines[0])
        body_lines = [re.sub(r"^[-*•\d.)]+\s*", "", l) for l in raw_lines[1:]]
        narration = " ".join(raw_lines)

        scene_type, template_id, background = _detect_scene_template(heading, body_lines)
        word_count = len(narration.split())
        duration_sec = max(4, min(18, round(word_count / 2.2) + 2))
        duration_frames = duration_sec * fps

        data_kwargs: dict[str, Any] = {}
        if template_id == "Process":
            steps = [
                ProcessStepModel(label=line[:60], description=line if len(line) > 60 else None)
                for line in (body_lines[:4] or [heading])
            ]
            data_kwargs["steps"] = steps
        elif template_id == "Comparison":
            mid = max(1, len(body_lines) // 2)
            data_kwargs["leftColumn"] = ColumnBlockModel(
                heading="Nhóm 1 / Nên làm", points=body_lines[:mid] or [heading]
            )
            data_kwargs["rightColumn"] = ColumnBlockModel(
                heading="Nhóm 2 / Cần tránh", points=body_lines[mid:] or ["Lưu ý đối chiếu"]
            )
        elif template_id == "Infographic":
            stats = []
            for line in body_lines[:3]:
                num_match = re.search(r"(\d+(?:[.,]\d+)?%?)", line)
                val = num_match.group(1) if num_match else f"#{len(stats)+1}"
                stats.append({"value": val, "label": line[:60], "accent": "blue"})
            if not stats:
                stats.append({"value": "100%", "label": heading[:60], "accent": "green"})
            data_kwargs["stats"] = stats
        else:
            data_kwargs["bullets"] = body_lines[:5]
            if not body_lines:
                data_kwargs["subtitle"] = f"Phần {idx + 1}"

        scene = SceneModel(
            id=f"scene_{uuid.uuid4().hex[:8]}",
            type=scene_type,  # type: ignore[arg-type]
            title=heading[:90],
            narration=narration,
            startFrame=cursor,
            durationInFrames=duration_frames,
            templateId=template_id,  # type: ignore[arg-type]
            background=background,  # type: ignore[arg-type]
            data=SceneDataModel(**data_kwargs),
        )
        cursor += duration_frames
        vi_p, en_p = _build_medical_prompt(heading, narration)
        planned.append(
            {
                "scene": scene.model_dump(),
                "illustrationPromptVi": vi_p,
                "illustrationPromptEn": en_p,
            }
        )

    return planned
