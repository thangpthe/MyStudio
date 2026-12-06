"""ComfyUI image generation and gallery endpoints."""

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse

from app.schemas import (
    BatchImageGenerateRequest,
    ComfyUIStatusResponse,
    ImageGenerateRequest,
    ImageHistoryResponse,
    ImageRecord,
)
from app.services.comfyui import (
    delete_image_record,
    generate_comfyui_batch,
    generate_comfyui_image,
    get_comfyui_status,
    get_image_file_path,
    inpaint_comfyui_image,
    list_image_records,
    upscale_comfyui_image,
)

router = APIRouter(prefix="/comfyui", tags=["ComfyUI"])


@router.get("/status", response_model=ComfyUIStatusResponse)
async def comfyui_status(
    comfyui_url: Annotated[
        str | None, Query(description="Optional ComfyUI base URL.")
    ] = None,
) -> ComfyUIStatusResponse:
    """Check ComfyUI connectivity and list available checkpoints/samplers."""
    return await get_comfyui_status(comfyui_url)


@router.post("/generate", response_model=ImageRecord)
async def comfyui_generate(payload: ImageGenerateRequest) -> ImageRecord:
    """Generate an image using ComfyUI and store it in the gallery."""
    try:
        return await generate_comfyui_image(payload)
    except ConnectionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"ComfyUI generation failed: {exc}"
        ) from exc


@router.post("/batch", response_model=ImageHistoryResponse)
async def comfyui_batch_generate(
    payload: BatchImageGenerateRequest,
) -> ImageHistoryResponse:
    """Generate multiple images sequentially from a list of prompts."""
    try:
        items = await generate_comfyui_batch(payload)
        return ImageHistoryResponse(items=items)
    except ConnectionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"ComfyUI batch generation failed: {exc}"
        ) from exc


@router.get("/history", response_model=ImageHistoryResponse)
def comfyui_history() -> ImageHistoryResponse:
    """List all generated ComfyUI images."""
    return ImageHistoryResponse(items=list_image_records())


@router.get("/images/{image_id}")
def get_comfyui_image(image_id: str) -> FileResponse:
    """Serve or download a generated PNG image by ID."""
    img_path = get_image_file_path(image_id)
    if img_path is None:
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path=img_path, media_type="image/png", filename=f"{image_id}.png")


@router.delete("/history/{image_id}")
def delete_comfyui_image(image_id: str) -> dict[str, str]:
    """Delete a generated image and its metadata."""
    if not delete_image_record(image_id):
        raise HTTPException(status_code=404, detail="Image not found.")
    return {"status": "deleted", "id": image_id}


async def _resolve_source_image_bytes(
    image: UploadFile | None,
    source_image_id: str | None,
) -> tuple[bytes, str]:
    if image is not None:
        content = await image.read()
        if not content:
            raise HTTPException(status_code=400, detail="Uploaded image is empty.")
        return content, image.filename or "upload.png"

    if source_image_id:
        img_path = get_image_file_path(source_image_id)
        if img_path is None:
            raise HTTPException(status_code=404, detail="Source image not found.")
        return img_path.read_bytes(), f"{source_image_id}.png"

    raise HTTPException(
        status_code=400, detail="Provide either an uploaded image or source_image_id."
    )


@router.post("/upscale", response_model=ImageRecord)
async def comfyui_upscale(
    image: Annotated[UploadFile | None, File()] = None,
    source_image_id: Annotated[str | None, Form()] = None,
    model_name: Annotated[str, Form()] = "RealESRGAN_x4plus.pth",
    prompt_label: Annotated[str, Form()] = "Upscaled 4x (RealESRGAN_x4plus)",
    comfyui_url: Annotated[str | None, Form()] = None,
) -> ImageRecord:
    """Upscale an image 4x using RealESRGAN_x4plus via ComfyUI."""
    img_bytes, filename = await _resolve_source_image_bytes(image, source_image_id)
    try:
        return await upscale_comfyui_image(
            image_bytes=img_bytes,
            filename=filename,
            model_name=model_name,
            prompt_label=prompt_label,
            comfyui_url=comfyui_url,
        )
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"ComfyUI upscale failed: {exc}"
        ) from exc


@router.post("/inpaint", response_model=ImageRecord)
async def comfyui_inpaint(
    mask: Annotated[UploadFile, File(...)],
    prompt: Annotated[str, Form(..., min_length=1, max_length=2000)],
    image: Annotated[UploadFile | None, File()] = None,
    source_image_id: Annotated[str | None, Form()] = None,
    negative_prompt: Annotated[str, Form()] = "text, watermark, blurry, low quality",
    checkpoint: Annotated[str, Form()] = "sd-v1-5-inpainting.safetensors",
    steps: Annotated[int, Form(ge=1, le=100)] = 20,
    cfg: Annotated[float, Form(ge=0.5, le=30.0)] = 7.5,
    denoise: Annotated[float, Form(ge=0.05, le=1.0)] = 1.0,
    seed: Annotated[int, Form()] = -1,
    comfyui_url: Annotated[str | None, Form()] = None,
) -> ImageRecord:
    """Inpaint a masked region of an image using SD 1.5 Inpainting via ComfyUI."""
    img_bytes, _ = await _resolve_source_image_bytes(image, source_image_id)
    mask_bytes = await mask.read()
    if not mask_bytes:
        raise HTTPException(status_code=400, detail="Mask image is empty.")

    try:
        return await inpaint_comfyui_image(
            image_bytes=img_bytes,
            mask_bytes=mask_bytes,
            prompt=prompt,
            negative_prompt=negative_prompt,
            checkpoint=checkpoint,
            steps=steps,
            cfg=cfg,
            denoise=denoise,
            seed=seed,
            comfyui_url=comfyui_url,
        )
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"ComfyUI inpainting failed: {exc}"
        ) from exc
