"""ComfyUI HTTP client, workflow builder, and generated image persistence."""

import asyncio
import io
import json
import random
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

from app.config import (
    COMFYUI_TIMEOUT_SECONDS,
    COMFYUI_URL,
    COMFYUI_WORKFLOW_FILE,
    IMAGE_HISTORY_FILE,
    IMAGE_OUTPUT_DIR,
)
from app.schemas import (
    BatchImageGenerateRequest,
    ComfyUIStatusResponse,
    ImageGenerateRequest,
    ImageRecord,
)

_IMAGE_LOCK = threading.Lock()


def _ensure_image_storage() -> None:
    IMAGE_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if not IMAGE_HISTORY_FILE.exists():
        IMAGE_HISTORY_FILE.write_text("[]", encoding="utf-8")


def _read_image_index() -> list[dict[str, Any]]:
    _ensure_image_storage()
    try:
        data = json.loads(IMAGE_HISTORY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _write_image_index(records: list[dict[str, Any]]) -> None:
    _ensure_image_storage()
    IMAGE_HISTORY_FILE.write_text(json.dumps(records, indent=2), encoding="utf-8")


def list_image_records() -> list[ImageRecord]:
    """Return all saved ComfyUI images, newest first."""
    with _IMAGE_LOCK:
        return [ImageRecord(**item) for item in _read_image_index()]


def get_image_file_path(image_id: str) -> Path | None:
    """Return the PNG path for a valid image_id, or None if missing."""
    if not image_id.isalnum():
        return None
    img_path = IMAGE_OUTPUT_DIR / f"{image_id}.png"
    return img_path if img_path.exists() else None


def delete_image_record(image_id: str) -> bool:
    """Delete a saved image record and its file."""
    if not image_id.isalnum():
        return False
    with _IMAGE_LOCK:
        records = _read_image_index()
        remaining = [item for item in records if item.get("id") != image_id]
        if len(remaining) == len(records):
            return False
        _write_image_index(remaining)
        img_path = IMAGE_OUTPUT_DIR / f"{image_id}.png"
        if img_path.exists():
            img_path.unlink()
        return True


def _save_image_record(
    image_bytes: bytes,
    prompt: str,
    negative_prompt: str,
    checkpoint: str,
    width: int,
    height: int,
    steps: int,
    cfg: float,
    seed: int,
) -> ImageRecord:
    image_id = uuid.uuid4().hex[:12]
    with _IMAGE_LOCK:
        _ensure_image_storage()
        (IMAGE_OUTPUT_DIR / f"{image_id}.png").write_bytes(image_bytes)
        record = ImageRecord(
            id=image_id,
            prompt=prompt,
            negative_prompt=negative_prompt,
            checkpoint=checkpoint,
            width=width,
            height=height,
            steps=steps,
            cfg=cfg,
            seed=seed,
            created_at=datetime.now(timezone.utc).isoformat(),
            image_url=f"/comfyui/images/{image_id}",
        )
        records = _read_image_index()
        records.insert(0, record.model_dump())
        _write_image_index(records)
        return record


def _build_default_txt2img_workflow(
    prompt: str,
    negative_prompt: str,
    checkpoint: str | None,
    width: int,
    height: int,
    steps: int,
    cfg: float,
    sampler_name: str,
    scheduler: str,
    seed: int,
) -> tuple[dict[str, Any], str]:
    """Load python/sdxlturbo_example.json and inject prompt, 1280x720 size, and sampler params."""
    if COMFYUI_WORKFLOW_FILE.exists():
        workflow: dict[str, Any] = json.loads(
            COMFYUI_WORKFLOW_FILE.read_text(encoding="utf-8")
        )
        if "5" in workflow and "inputs" in workflow["5"]:
            workflow["5"]["inputs"]["width"] = width
            workflow["5"]["inputs"]["height"] = height
        if "6" in workflow and "inputs" in workflow["6"]:
            workflow["6"]["inputs"]["text"] = prompt
        if "7" in workflow and "inputs" in workflow["7"]:
            workflow["7"]["inputs"]["text"] = negative_prompt
        if "13" in workflow and "inputs" in workflow["13"]:
            workflow["13"]["inputs"]["noise_seed"] = seed
            workflow["13"]["inputs"]["cfg"] = cfg
        if "14" in workflow and "inputs" in workflow["14"]:
            workflow["14"]["inputs"]["sampler_name"] = sampler_name
        if "22" in workflow and "inputs" in workflow["22"]:
            workflow["22"]["inputs"]["steps"] = steps
        if "20" in workflow and "inputs" in workflow["20"]:
            if checkpoint:
                workflow["20"]["inputs"]["ckpt_name"] = checkpoint
            resolved_ckpt = str(
                workflow["20"]["inputs"].get("ckpt_name", "sd_xl_turbo_1.0_fp16.safetensors")
            )
        else:
            resolved_ckpt = checkpoint or "sd_xl_turbo_1.0_fp16.safetensors"
        return workflow, resolved_ckpt

    resolved_ckpt = checkpoint or "sd_xl_turbo_1.0_fp16.safetensors"
    fallback = {
        "3": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": steps,
                "cfg": cfg,
                "sampler_name": sampler_name,
                "scheduler": scheduler,
                "denoise": 1.0,
                "model": ["4", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": ["5", 0],
            },
        },
        "4": {
            "class_type": "CheckpointLoaderSimple",
            "inputs": {"ckpt_name": resolved_ckpt},
        },
        "5": {
            "class_type": "EmptyLatentImage",
            "inputs": {"width": width, "height": height, "batch_size": 1},
        },
        "6": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": prompt, "clip": ["4", 1]},
        },
        "7": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": negative_prompt, "clip": ["4", 1]},
        },
        "8": {
            "class_type": "VAEDecode",
            "inputs": {"samples": ["3", 0], "vae": ["4", 2]},
        },
        "9": {
            "class_type": "SaveImage",
            "inputs": {"filename_prefix": "VideoCreator", "images": ["8", 0]},
        },
    }
    return fallback, resolved_ckpt


def _resolve_base_url(override: str | None) -> str:
    return (override or COMFYUI_URL).strip().rstrip("/")


async def get_comfyui_status(comfyui_url: str | None = None) -> ComfyUIStatusResponse:
    """Check ComfyUI connectivity and list available checkpoints, samplers, and schedulers."""
    base_url = _resolve_base_url(comfyui_url)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            stats_res = await client.get(f"{base_url}/system_stats")
            stats_res.raise_for_status()

            checkpoints: list[str] = []
            samplers: list[str] = ["euler", "euler_ancestral", "dpmpp_2m", "dpmpp_2m_sde"]
            schedulers: list[str] = ["normal", "karras", "exponential", "simple"]

            ckpt_res = await client.get(f"{base_url}/object_info/CheckpointLoaderSimple")
            if ckpt_res.status_code == 200:
                ckpt_data = ckpt_res.json()
                ckpt_names = (
                    ckpt_data.get("CheckpointLoaderSimple", {})
                    .get("input", {})
                    .get("required", {})
                    .get("ckpt_name", [[]])[0]
                )
                if isinstance(ckpt_names, list):
                    checkpoints = [str(c) for c in ckpt_names]

            ks_res = await client.get(f"{base_url}/object_info/KSampler")
            if ks_res.status_code == 200:
                ks_req = (
                    ks_res.json()
                    .get("KSampler", {})
                    .get("input", {})
                    .get("required", {})
                )
                s_list = ks_req.get("sampler_name", [[]])[0]
                sch_list = ks_req.get("scheduler", [[]])[0]
                if isinstance(s_list, list) and s_list:
                    samplers = [str(s) for s in s_list]
                if isinstance(sch_list, list) and sch_list:
                    schedulers = [str(s) for s in sch_list]

            return ComfyUIStatusResponse(
                online=True,
                comfyui_url=base_url,
                checkpoints=checkpoints,
                samplers=samplers,
                schedulers=schedulers,
            )
    except Exception as exc:
        return ComfyUIStatusResponse(
            online=False,
            comfyui_url=base_url,
            checkpoints=[],
            samplers=["euler", "euler_ancestral", "dpmpp_2m"],
            schedulers=["normal", "karras", "simple"],
            error=str(exc),
        )


async def generate_comfyui_image(payload: ImageGenerateRequest) -> ImageRecord:
    """Submit a txt2img (or custom) workflow to ComfyUI, wait for completion, and save PNG."""
    base_url = _resolve_base_url(payload.comfyui_url)
    seed = payload.seed if payload.seed >= 0 else random.randint(0, 2**32 - 1)
    checkpoint = payload.checkpoint

    async with httpx.AsyncClient(timeout=30.0) as client:
        if payload.workflow_json is not None:
            workflow = payload.workflow_json
            resolved_ckpt = checkpoint or "custom_workflow"
        else:
            workflow, resolved_ckpt = _build_default_txt2img_workflow(
                prompt=payload.prompt,
                negative_prompt=payload.negative_prompt,
                checkpoint=checkpoint,
                width=payload.width,
                height=payload.height,
                steps=payload.steps,
                cfg=payload.cfg,
                sampler_name=payload.sampler_name,
                scheduler=payload.scheduler,
                seed=seed,
            )
        checkpoint = resolved_ckpt

        client_id = uuid.uuid4().hex
        queue_res = await client.post(
            f"{base_url}/prompt",
            json={"prompt": workflow, "client_id": client_id},
        )
        if queue_res.status_code != 200:
            raise RuntimeError(
                f"ComfyUI rejected prompt ({queue_res.status_code}): {queue_res.text}"
            )

        prompt_id = queue_res.json().get("prompt_id")
        if not prompt_id:
            raise RuntimeError("ComfyUI did not return a prompt_id.")

        output_image_meta: dict[str, Any] | None = None
        deadline = time.monotonic() + COMFYUI_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            hist_res = await client.get(f"{base_url}/history/{prompt_id}")
            if hist_res.status_code == 200:
                hist_data = hist_res.json()
                if prompt_id in hist_data:
                    entry = hist_data[prompt_id]
                    status_info = entry.get("status", {})
                    if status_info.get("status_str") == "error":
                        raise RuntimeError(f"ComfyUI execution error: {status_info}")
                    outputs = entry.get("outputs", {})
                    for node_output in outputs.values():
                        images = node_output.get("images")
                        if images:
                            output_image_meta = images[0]
                            break
                    if output_image_meta is not None:
                        break
                    if status_info.get("completed"):
                        raise RuntimeError(
                            "ComfyUI finished execution without producing any images."
                        )
            await asyncio.sleep(1.0)

        if output_image_meta is None:
            raise TimeoutError(
                f"Timed out after {COMFYUI_TIMEOUT_SECONDS}s waiting for ComfyUI to finish generating the image."
            )

        view_res = await client.get(
            f"{base_url}/view",
            params={
                "filename": output_image_meta["filename"],
                "subfolder": output_image_meta.get("subfolder", ""),
                "type": output_image_meta.get("type", "output"),
            },
        )
        view_res.raise_for_status()

        return _save_image_record(
            image_bytes=view_res.content,
            prompt=payload.prompt,
            negative_prompt=payload.negative_prompt,
            checkpoint=checkpoint or "custom_workflow",
            width=payload.width,
            height=payload.height,
            steps=payload.steps,
            cfg=payload.cfg,
            seed=seed,
        )


async def _upload_image_to_comfyui(
    client: httpx.AsyncClient,
    base_url: str,
    image_bytes: bytes,
    filename: str,
) -> str:
    """Upload PNG/image bytes to ComfyUI's input folder and return the stored filename."""
    res = await client.post(
        f"{base_url}/upload/image",
        files={"image": (filename, image_bytes, "image/png")},
        data={"overwrite": "true"},
    )
    if res.status_code != 200:
        raise RuntimeError(f"ComfyUI image upload failed ({res.status_code}): {res.text}")
    name = res.json().get("name")
    if not name:
        raise RuntimeError("ComfyUI did not return an uploaded filename.")
    return str(name)


async def _submit_and_wait_for_image(
    client: httpx.AsyncClient,
    base_url: str,
    workflow: dict[str, Any],
) -> bytes:
    """Queue a ComfyUI workflow, poll until completion, and return output PNG bytes."""
    client_id = uuid.uuid4().hex
    queue_res = await client.post(
        f"{base_url}/prompt",
        json={"prompt": workflow, "client_id": client_id},
    )
    if queue_res.status_code != 200:
        raise RuntimeError(
            f"ComfyUI rejected prompt ({queue_res.status_code}): {queue_res.text}"
        )

    prompt_id = queue_res.json().get("prompt_id")
    if not prompt_id:
        raise RuntimeError("ComfyUI did not return a prompt_id.")

    output_image_meta: dict[str, Any] | None = None
    deadline = time.monotonic() + COMFYUI_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        hist_res = await client.get(f"{base_url}/history/{prompt_id}")
        if hist_res.status_code == 200:
            hist_data = hist_res.json()
            if prompt_id in hist_data:
                entry = hist_data[prompt_id]
                status_info = entry.get("status", {})
                if status_info.get("status_str") == "error":
                    raise RuntimeError(f"ComfyUI execution error: {status_info}")
                outputs = entry.get("outputs", {})
                for node_output in outputs.values():
                    images = node_output.get("images")
                    if images:
                        output_image_meta = images[0]
                        break
                if output_image_meta is not None:
                    break
                if status_info.get("completed"):
                    raise RuntimeError(
                        "ComfyUI finished execution without producing any images."
                    )
        await asyncio.sleep(1.0)

    if output_image_meta is None:
        raise TimeoutError(
            f"Timed out after {COMFYUI_TIMEOUT_SECONDS}s waiting for ComfyUI."
        )

    view_res = await client.get(
        f"{base_url}/view",
        params={
            "filename": output_image_meta["filename"],
            "subfolder": output_image_meta.get("subfolder", ""),
            "type": output_image_meta.get("type", "output"),
        },
    )
    view_res.raise_for_status()
    return view_res.content


async def upscale_comfyui_image(
    image_bytes: bytes,
    filename: str = "source.png",
    model_name: str = "RealESRGAN_x4plus.pth",
    prompt_label: str = "Upscaled 4x (RealESRGAN_x4plus)",
    comfyui_url: str | None = None,
) -> ImageRecord:
    """Upscale an image 4x using RealESRGAN_x4plus via ComfyUI."""
    base_url = _resolve_base_url(comfyui_url)
    async with httpx.AsyncClient(timeout=30.0) as client:
        uploaded_name = await _upload_image_to_comfyui(
            client, base_url, image_bytes, filename
        )
        workflow: dict[str, Any] = {
            "1": {
                "class_type": "LoadImage",
                "inputs": {"image": uploaded_name},
            },
            "2": {
                "class_type": "UpscaleModelLoader",
                "inputs": {"model_name": model_name},
            },
            "3": {
                "class_type": "ImageUpscaleWithModel",
                "inputs": {"upscale_model": ["2", 0], "image": ["1", 0]},
            },
            "4": {
                "class_type": "SaveImage",
                "inputs": {"filename_prefix": "VideoCreator_Upscale", "images": ["3", 0]},
            },
        }
        out_bytes = await _submit_and_wait_for_image(client, base_url, workflow)

    with Image.open(io.BytesIO(out_bytes)) as img:
        width, height = img.size

    return _save_image_record(
        image_bytes=out_bytes,
        prompt=prompt_label,
        negative_prompt="",
        checkpoint=model_name,
        width=width,
        height=height,
        steps=1,
        cfg=1.0,
        seed=0,
    )


async def inpaint_comfyui_image(
    image_bytes: bytes,
    mask_bytes: bytes,
    prompt: str,
    negative_prompt: str = "text, watermark, blurry, low quality",
    checkpoint: str = "sd-v1-5-inpainting.safetensors",
    steps: int = 20,
    cfg: float = 7.5,
    denoise: float = 1.0,
    seed: int = -1,
    comfyui_url: str | None = None,
) -> ImageRecord:
    """Inpaint a masked region of an image using SD 1.5 Inpainting via ComfyUI."""
    base_url = _resolve_base_url(comfyui_url)
    resolved_seed = seed if seed >= 0 else random.randint(0, 2**32 - 1)

    async with httpx.AsyncClient(timeout=30.0) as client:
        img_name = await _upload_image_to_comfyui(
            client, base_url, image_bytes, f"inpaint_src_{uuid.uuid4().hex[:8]}.png"
        )
        mask_name = await _upload_image_to_comfyui(
            client, base_url, mask_bytes, f"inpaint_mask_{uuid.uuid4().hex[:8]}.png"
        )

        workflow: dict[str, Any] = {
            "1": {
                "class_type": "LoadImage",
                "inputs": {"image": img_name},
            },
            "2": {
                "class_type": "LoadImage",
                "inputs": {"image": mask_name},
            },
            "3": {
                "class_type": "ImageToMask",
                "inputs": {"channel": "red", "image": ["2", 0]},
            },
            "4": {
                "class_type": "CheckpointLoaderSimple",
                "inputs": {"ckpt_name": checkpoint},
            },
            "5": {
                "class_type": "VAEEncodeForInpaint",
                "inputs": {
                    "grow_mask_by": 6,
                    "pixels": ["1", 0],
                    "vae": ["4", 2],
                    "mask": ["3", 0],
                },
            },
            "6": {
                "class_type": "CLIPTextEncode",
                "inputs": {"text": prompt, "clip": ["4", 1]},
            },
            "7": {
                "class_type": "CLIPTextEncode",
                "inputs": {"text": negative_prompt, "clip": ["4", 1]},
            },
            "8": {
                "class_type": "KSampler",
                "inputs": {
                    "seed": resolved_seed,
                    "steps": steps,
                    "cfg": cfg,
                    "sampler_name": "euler",
                    "scheduler": "normal",
                    "denoise": denoise,
                    "model": ["4", 0],
                    "positive": ["6", 0],
                    "negative": ["7", 0],
                    "latent_image": ["5", 0],
                },
            },
            "9": {
                "class_type": "VAEDecode",
                "inputs": {"samples": ["8", 0], "vae": ["4", 2]},
            },
            "10": {
                "class_type": "SaveImage",
                "inputs": {"filename_prefix": "VideoCreator_Inpaint", "images": ["9", 0]},
            },
        }
        out_bytes = await _submit_and_wait_for_image(client, base_url, workflow)

    with Image.open(io.BytesIO(out_bytes)) as img:
        width, height = img.size

    return _save_image_record(
        image_bytes=out_bytes,
        prompt=prompt,
        negative_prompt=negative_prompt,
        checkpoint=checkpoint,
        width=width,
        height=height,
        steps=steps,
        cfg=cfg,
        seed=resolved_seed,
    )


async def generate_comfyui_batch(
    payload: BatchImageGenerateRequest,
) -> list[ImageRecord]:
    """Generate a batch of images sequentially from a list of prompts."""
    created: list[ImageRecord] = []
    for raw_prompt in payload.prompts:
        cleaned = raw_prompt.strip()
        if not cleaned:
            continue
        for _ in range(payload.variations_per_prompt):
            record = await generate_comfyui_image(
                ImageGenerateRequest(
                    prompt=cleaned,
                    negative_prompt=payload.negative_prompt,
                    checkpoint=payload.checkpoint,
                    width=payload.width,
                    height=payload.height,
                    steps=payload.steps,
                    cfg=payload.cfg,
                    sampler_name=payload.sampler_name,
                    scheduler=payload.scheduler,
                    seed=-1,
                    comfyui_url=payload.comfyui_url,
                )
            )
            created.append(record)
    return created
