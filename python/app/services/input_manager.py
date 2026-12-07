
"""Input Manager: convert TXT/DOCX uploads into TXT and JSON outputs."""

import json
import threading
import uuid
import zipfile
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree

from app.config import PROJECTS_DIR
from app.schemas_production import SourceDocumentModel
from app.services import projects as project_service


ALLOWED_EXTENSIONS = {".txt", ".docx"}
MAX_FILE_SIZE = 20 * 1024 * 1024
MAX_EXTRACTED_TEXT = 1_500_000
MAX_DOCX_UNCOMPRESSED_SIZE = 100 * 1024 * 1024

_SOURCE_LOCK = threading.Lock()

WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_project(project_id: str) -> None:
    if (
        not project_id
        or not project_id.replace("-", "").replace("_", "").isalnum()
    ):
        raise ValueError("Invalid project ID.")

    if project_service.get_project(project_id) is None:
        raise ValueError(f"Project '{project_id}' not found.")


def _sources_dir(project_id: str) -> Path:
    _validate_project(project_id)

    directory = PROJECTS_DIR / project_id / "sources"
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _safe_filename(filename: str) -> str:
    if not filename or not filename.strip():
        raise ValueError("Filename is required.")

    filename = filename.replace("\\", "/").split("/")[-1].strip()

    if filename in {"", ".", ".."}:
        raise ValueError("Invalid filename.")

    if any(ord(char) < 32 for char in filename):
        raise ValueError("Filename contains invalid characters.")

    return filename


def _extract_txt(content: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-16", "utf-8"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue

    raise ValueError(
        "Cannot read TXT file. Please save it using UTF-8 encoding."
    )


def _extract_docx(content: bytes) -> str:
    """Extract paragraph text from DOCX without external dependencies."""
    try:
        with zipfile.ZipFile(BytesIO(content)) as archive:
            entries = archive.infolist()

            total_size = sum(entry.file_size for entry in entries)
            if total_size > MAX_DOCX_UNCOMPRESSED_SIZE:
                raise ValueError("DOCX document is too large to extract.")

            document_path = "word/document.xml"

            if document_path not in archive.namelist():
                raise ValueError("Invalid DOCX document.")

            xml_content = archive.read(document_path)

    except zipfile.BadZipFile as exc:
        raise ValueError("The uploaded DOCX file is invalid.") from exc

    try:
        root = ElementTree.fromstring(xml_content)
    except ElementTree.ParseError as exc:
        raise ValueError("Cannot parse DOCX document content.") from exc

    paragraphs = []

    for paragraph in root.iter(f"{WORD_NS}p"):
        parts = [
            node.text or ""
            for node in paragraph.iter(f"{WORD_NS}t")
        ]

        text = "".join(parts).strip()

        if text:
            paragraphs.append(text)

    return "\n".join(paragraphs)


def extract_document_text(filename: str, content: bytes) -> str:
    """Extract text from an uploaded TXT or DOCX file."""
    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError(
            "Unsupported file format. Only TXT and DOCX are accepted."
        )

    if not content:
        raise ValueError("The uploaded file is empty.")

    if len(content) > MAX_FILE_SIZE:
        raise ValueError("File size exceeds the 20 MB limit.")

    if extension == ".txt":
        extracted_text = _extract_txt(content)
    else:
        extracted_text = _extract_docx(content)

    extracted_text = extracted_text.strip()

    if not extracted_text:
        raise ValueError("No readable text was found in the document.")

    return extracted_text[:MAX_EXTRACTED_TEXT]


def _document_dir(project_id: str, document_id: str) -> Path:
    """Build a safe directory path for one document."""
    if not document_id.startswith("source_"):
        raise ValueError("Invalid document ID.")

    if not document_id.replace("_", "").isalnum():
        raise ValueError("Invalid document ID.")

    return _sources_dir(project_id) / document_id


def _read_document_metadata(document_dir: Path) -> dict | None:
    json_path = document_dir / "document.json"

    if not json_path.exists():
        return None

    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        raise ValueError("Cannot read document metadata.") from exc

    if not isinstance(data, dict):
        raise ValueError("Invalid document metadata.")

    return data


def upload_source_document(
    project_id: str,
    filename: str,
    content: bytes,
) -> SourceDocumentModel:
    """Convert an uploaded document into document.txt and document.json."""
    safe_name = _safe_filename(filename)
    extension = Path(safe_name).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError(
            "Unsupported file format. Only TXT and DOCX are accepted."
        )

    # Extract first. The original file is never stored.
    extracted_text = extract_document_text(safe_name, content)

    with _SOURCE_LOCK:
        sources_dir = _sources_dir(project_id)

        document_id = f"source_{uuid.uuid4().hex[:12]}"
        document_dir = sources_dir / document_id
        document_dir.mkdir(parents=True, exist_ok=False)

        text_path = document_dir / "document.txt"
        json_path = document_dir / "document.json"

        document = SourceDocumentModel(
            id=document_id,
            filename=safe_name,
            fileType=extension.lstrip("."),
            extractedText=extracted_text,
            uploadedAt=_now_iso(),
        )

        metadata = {
            "id": document.id,
            "originalFilename": document.filename,
            "fileType": document.fileType,
            "textFile": "document.txt",
            "uploadedAt": document.uploadedAt,
        }

        try:
            text_path.write_text(extracted_text, encoding="utf-8")
            json_path.write_text(
                json.dumps(metadata, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:
            import shutil
            shutil.rmtree(document_dir, ignore_errors=True)
            raise

        return document


def list_source_documents(
    project_id: str,
) -> list[SourceDocumentModel]:
    """List documents by reading their JSON metadata files."""
    with _SOURCE_LOCK:
        sources_dir = _sources_dir(project_id)
        if not sources_dir.exists():
            return []

        documents = []

        for document_dir in sources_dir.iterdir():
            if not document_dir.is_dir():
                continue

            metadata = _read_document_metadata(document_dir)
            if metadata is None:
                continue

            text_path = document_dir / metadata.get(
                "textFile", "document.txt"
            )

            extracted_text = (
                text_path.read_text(encoding="utf-8")
                if text_path.exists()
                else ""
            )

            documents.append(
                SourceDocumentModel(
                    id=metadata["id"],
                    filename=metadata["originalFilename"],
                    fileType=metadata["fileType"],
                    extractedText=extracted_text,
                    uploadedAt=metadata["uploadedAt"],
                )
            )

        documents.sort(key=lambda item: item.uploadedAt, reverse=True)
        return documents


def get_source_document(
    project_id: str,
    document_id: str,
) -> SourceDocumentModel | None:
    """Get one document and its extracted text."""
    with _SOURCE_LOCK:
        document_dir = _document_dir(project_id, document_id)
        metadata = _read_document_metadata(document_dir)

        if metadata is None:
            return None

        text_path = document_dir / metadata.get(
            "textFile", "document.txt"
        )

        extracted_text = (
            text_path.read_text(encoding="utf-8")
            if text_path.exists()
            else ""
        )

        return SourceDocumentModel(
            id=metadata["id"],
            filename=metadata["originalFilename"],
            fileType=metadata["fileType"],
            extractedText=extracted_text,
            uploadedAt=metadata["uploadedAt"],
        )


def delete_source_document(
    project_id: str,
    document_id: str,
) -> bool:
    """Delete both generated files for one source document."""
    import shutil

    with _SOURCE_LOCK:
        document_dir = _document_dir(project_id, document_id)

        if not document_dir.exists():
            return False

        shutil.rmtree(document_dir)
        return True
