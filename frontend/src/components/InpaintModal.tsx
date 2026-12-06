import { FormEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { Eraser, Loader2, Paintbrush, Sparkles, X } from "lucide-react";
import { ImageRecord, inpaintComfyUIImage } from "../api";

interface InpaintModalProps {
  imageUrl: string;
  sourceImageId?: string;
  uploadedFile?: File;
  defaultPrompt?: string;
  onClose: () => void;
  onSuccess: (created: ImageRecord) => void;
}

export default function InpaintModal({
  imageUrl,
  sourceImageId,
  uploadedFile,
  defaultPrompt = "",
  onClose,
  onSuccess,
}: InpaintModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [brushSize, setBrushSize] = useState(36);
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1280,
    h: 720,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleImageLoad = () => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    const w = img.naturalWidth || 1280;
    const h = img.naturalHeight || 720;
    setNaturalSize({ w, h });
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, w, h);
  };

  const getCoords = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const paintAt = (x: number, y: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(x, y, brushSize, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    setDrawing(true);
    const { x, y } = getCoords(e);
    paintAt(x, y);
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const { x, y } = getCoords(e);
    paintAt(x, y);
  };

  const clearMask = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const exportMaskBlob = async (): Promise<Blob> => {
    const drawCanvas = canvasRef.current;
    if (!drawCanvas) throw new Error("Mask canvas not ready.");

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = naturalSize.w;
    exportCanvas.height = naturalSize.h;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    const srcCtx = drawCanvas.getContext("2d");
    if (srcCtx) {
      const imgData = srcCtx.getImageData(
        0,
        0,
        drawCanvas.width,
        drawCanvas.height
      );
      const outData = ctx.getImageData(
        0,
        0,
        exportCanvas.width,
        exportCanvas.height
      );
      let hasMask = false;
      for (let i = 0; i < imgData.data.length; i += 4) {
        if (imgData.data[i + 3] > 10) {
          hasMask = true;
          outData.data[i] = 255;
          outData.data[i + 1] = 255;
          outData.data[i + 2] = 255;
          outData.data[i + 3] = 255;
        }
      }
      if (!hasMask) {
        throw new Error("Vui lòng tô vùng cần sửa (Inpaint) trên ảnh.");
      }
      ctx.putImageData(outData, 0, 0);
    }

    return new Promise((resolve, reject) => {
      exportCanvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Failed to encode mask."))),
        "image/png"
      );
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setError("Vui lòng nhập prompt mô tả phần cần vẽ lại.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const maskBlob = await exportMaskBlob();
      const created = await inpaintComfyUIImage({
        image: uploadedFile,
        sourceImageId,
        mask: maskBlob,
        prompt: prompt.trim(),
        checkpoint: "sd-v1-5-inpainting.safetensors",
        steps: 20,
        cfg: 7.5,
        denoise: 1.0,
      });
      onSuccess(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Inpainting thất bại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4 shadow-2xl max-h-[94vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Paintbrush className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">
              SD 1.5 Inpainting — Tô vùng cần sửa trên ảnh
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative w-full flex justify-center bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
          <div className="relative inline-block max-w-full">
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Inpaint source"
              onLoad={handleImageLoad}
              className="block max-h-[52vh] w-auto select-none"
              draggable={false}
            />
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={() => setDrawing(false)}
              onMouseLeave={() => setDrawing(false)}
              className="absolute inset-0 w-full h-full cursor-crosshair"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-300">
              Cỡ cọ: <span className="text-sky-400 font-semibold">{brushSize}px</span>
            </label>
            <input
              type="range"
              min={8}
              max={120}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-36 accent-sky-400"
            />
          </div>

          <button
            type="button"
            onClick={clearMask}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <Eraser className="h-3.5 w-3.5" />
            Xóa vùng tô
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="Nhập mô tả chi tiết cho vùng vừa tô..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang Inpaint với SD 1.5...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Tạo ảnh Inpaint
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
