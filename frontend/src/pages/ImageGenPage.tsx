import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Layers,
  Loader2,
  Maximize2,
  Paintbrush,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ComfyUIStatusResponse,
  deleteImageHistoryItem,
  fetchComfyUIStatus,
  fetchImageHistory,
  generateComfyUIImage,
  getComfyUIImageUrl,
  ImageRecord,
  upscaleComfyUIImage,
} from "../api";
import ImagePreviewModal from "../components/ImagePreviewModal";
import InpaintModal from "../components/InpaintModal";

export default function ImageGenPage() {
  const [status, setStatus] = useState<ComfyUIStatusResponse | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [mode, setMode] = useState<"single" | "batch">("single");
  const [prompt, setPrompt] = useState(
    "cinematic landscape of ancient Vietnamese mountains at golden hour, volumetric lighting, ultra detailed, 8k"
  );
  const [batchPromptsText, setBatchPromptsText] = useState(
    "cinematic landscape of ancient Vietnamese mountains at golden hour, 8k\nmisty bamboo forest in northern Vietnam at dawn, volumetric light\ntraditional wooden boat on Ha Long Bay at sunset, ultra detailed"
  );
  const [variationsPerPrompt, setVariationsPerPrompt] = useState(1);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const stopBatchRef = useRef(false);

  const [generating, setGenerating] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [upscalingId, setUpscalingId] = useState<string | null>(null);
  const [uploadingUpscale, setUploadingUpscale] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gallery, setGallery] = useState<ImageRecord[]>([]);
  const [lightboxItem, setLightboxItem] = useState<ImageRecord | null>(null);
  const [inpaintTarget, setInpaintTarget] = useState<{
    imageUrl: string;
    sourceImageId?: string;
    uploadedFile?: File;
    defaultPrompt?: string;
  } | null>(null);

  const lightboxIndex = lightboxItem
    ? gallery.findIndex((g) => g.id === lightboxItem.id)
    : -1;

  const checkComfyStatus = async () => {
    setCheckingStatus(true);
    try {
      const res = await fetchComfyUIStatus();
      setStatus(res);
    } catch {
      setStatus(null);
    } finally {
      setCheckingStatus(false);
    }
  };

  const loadGallery = async () => {
    try {
      const items = await fetchImageHistory();
      setGallery(items);
    } catch {
      // Ignore if backend is offline.
    }
  };

  useEffect(() => {
    void checkComfyStatus();
    void loadGallery();
  }, []);

  const runGenerate = async (promptText: string, itemId?: string) => {
    if (!promptText.trim()) {
      setError("Vui lòng nhập prompt để tạo ảnh.");
      return;
    }

    if (itemId) {
      setRegeneratingId(itemId);
    } else {
      setGenerating(true);
    }
    setError(null);

    try {
      const created = await generateComfyUIImage({
        prompt: promptText.trim(),
        width: 1280,
        height: 720,
        steps: 1,
        cfg: 1.0,
        sampler_name: "euler_ancestral",
        scheduler: "normal",
        seed: -1,
      });
      setGallery((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tạo ảnh từ ComfyUI."
      );
    } finally {
      setGenerating(false);
      setRegeneratingId(null);
    }
  };

  const parsedBatchPrompts = useMemo(
    () =>
      batchPromptsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [batchPromptsText]
  );

  const totalBatchImages = parsedBatchPrompts.length * variationsPerPrompt;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (mode === "single") {
      await runGenerate(prompt);
      return;
    }

    if (parsedBatchPrompts.length === 0) {
      setError("Vui lòng nhập ít nhất 1 prompt (mỗi dòng 1 prompt).");
      return;
    }

    const queue: string[] = [];
    for (const p of parsedBatchPrompts) {
      for (let i = 0; i < variationsPerPrompt; i++) {
        queue.push(p);
      }
    }

    stopBatchRef.current = false;
    setGenerating(true);
    setError(null);
    setBatchProgress({ current: 0, total: queue.length });

    try {
      for (let idx = 0; idx < queue.length; idx++) {
        if (stopBatchRef.current) break;
        setBatchProgress({ current: idx + 1, total: queue.length });
        const created = await generateComfyUIImage({
          prompt: queue[idx],
          width: 1280,
          height: 720,
          steps: 1,
          cfg: 1.0,
          sampler_name: "euler_ancestral",
          scheduler: "normal",
          seed: -1,
        });
        setGallery((prev) => [created, ...prev]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Lỗi khi tạo hàng loạt ảnh."
      );
    } finally {
      setGenerating(false);
      setBatchProgress(null);
      stopBatchRef.current = false;
    }
  };

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      setPrompt(text);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteImageHistoryItem(id);
      setGallery((prev) => prev.filter((item) => item.id !== id));
      if (lightboxItem?.id === id) setLightboxItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa ảnh.");
    }
  };

  const handleUpscaleItem = async (item: ImageRecord) => {
    setUpscalingId(item.id);
    setError(null);
    try {
      const upscaled = await upscaleComfyUIImage({
        sourceImageId: item.id,
        promptLabel: `[4x Upscale] ${item.prompt}`,
      });
      setGallery((prev) => [upscaled, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upscale thất bại.");
    } finally {
      setUpscalingId(null);
    }
  };

  const handleUploadUpscale = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingUpscale(true);
    setError(null);
    try {
      const upscaled = await upscaleComfyUIImage({
        image: file,
        promptLabel: `[4x Upscale] ${file.name}`,
      });
      setGallery((prev) => [upscaled, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upscale thất bại.");
    } finally {
      setUploadingUpscale(false);
    }
  };

  const handleUploadInpaint = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    setInpaintTarget({
      imageUrl: previewUrl,
      uploadedFile: file,
      defaultPrompt: prompt,
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Image Generator
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Tạo ảnh 1280×720 tự động qua ComfyUI. Nhấn vào ảnh để phóng to.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              status?.online
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                : "bg-rose-500/10 text-rose-300 border-rose-500/30"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                status?.online ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            {status?.online ? "ComfyUI Online" : "ComfyUI Offline"}
          </span>

          <button
            type="button"
            disabled={checkingStatus}
            onClick={() => void checkComfyStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingStatus ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-4 shadow-xl shadow-black/20"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-950/90 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === "single"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Tạo 1 ảnh
            </button>
            <button
              type="button"
              onClick={() => setMode("batch")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === "batch"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Tạo hàng loạt
            </button>
          </div>

          {mode === "batch" && (
            <div className="flex items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-300">
                <span>Ảnh / prompt:</span>
                <select
                  value={variationsPerPrompt}
                  onChange={(e) =>
                    setVariationsPerPrompt(Number(e.target.value))
                  }
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <span className="px-2.5 py-1 rounded-full bg-slate-950 border border-slate-800 text-sky-300 font-medium">
                {parsedBatchPrompts.length} prompt → {totalBatchImages} ảnh
              </span>
            </div>
          )}
        </div>

        {mode === "single" ? (
          <div>
            <label
              htmlFor="img-prompt"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Prompt
            </label>
            <textarea
              id="img-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Nhập mô tả ảnh cần tạo..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
            />
          </div>
        ) : (
          <div>
            <label
              htmlFor="batch-prompts"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Danh sách Prompt (mỗi dòng 1 prompt)
            </label>
            <textarea
              id="batch-prompts"
              value={batchPromptsText}
              onChange={(e) => setBatchPromptsText(e.target.value)}
              rows={5}
              placeholder={"Prompt cảnh 1...\nPrompt cảnh 2...\nPrompt cảnh 3..."}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
            />
          </div>
        )}

        {batchProgress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>
                Đang tạo ảnh {batchProgress.current} / {batchProgress.total}...
              </span>
              <span>
                {Math.round(
                  (batchProgress.current / batchProgress.total) * 100
                )}
                %
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-950 overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-indigo-500 transition-all duration-300"
                style={{
                  width: `${
                    (batchProgress.current / batchProgress.total) * 100
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={generating}
            className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {batchProgress
                  ? `Đang tạo ${batchProgress.current}/${batchProgress.total}...`
                  : "Đang tạo ảnh 1280×720..."}
              </>
            ) : (
              <>
                {mode === "batch" ? (
                  <Layers className="h-4 w-4" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {mode === "batch"
                  ? `Tạo hàng loạt (${totalBatchImages} ảnh)`
                  : "Tạo ảnh"}
              </>
            )}
          </button>

          {batchProgress && (
            <button
              type="button"
              onClick={() => {
                stopBatchRef.current = true;
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Dừng
            </button>
          )}

          <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-xs font-medium text-slate-200 hover:border-slate-700 cursor-pointer">
            {uploadingUpscale ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-sky-400" />
            )}
            <span>Upscale ảnh (4x)</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleUploadUpscale}
              disabled={uploadingUpscale}
              className="hidden"
            />
          </label>

          <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-xs font-medium text-slate-200 hover:border-slate-700 cursor-pointer">
            <Paintbrush className="h-3.5 w-3.5 text-indigo-400" />
            <span>Inpaint ảnh</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleUploadInpaint}
              className="hidden"
            />
          </label>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {gallery.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-lg font-semibold text-white">
            Ảnh đã tạo ({gallery.length})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {gallery.map((item) => {
              const imgUrl = getComfyUIImageUrl(item.image_url);
              const isRegenerating = regeneratingId === item.id;
              const isCopied = copiedId === item.id;

              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxItem(item)}
                    className="group relative w-full aspect-video bg-slate-950 overflow-hidden cursor-pointer"
                    title="Nhấn để phóng to"
                  >
                    <img
                      src={imgUrl}
                      alt={item.prompt}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                      <Maximize2 className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                    </span>
                  </button>

                  <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                    <p
                      className="text-xs text-slate-300 line-clamp-2"
                      title={item.prompt}
                    >
                      {item.prompt}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={isRegenerating || generating}
                        onClick={() => void runGenerate(item.prompt, item.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                        title="Tạo lại ảnh từ prompt này"
                      >
                        {isRegenerating ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Tạo ảnh
                      </button>

                      <button
                        type="button"
                        disabled={upscalingId === item.id || generating}
                        onClick={() => void handleUpscaleItem(item)}
                        className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                        title="Upscale 4x với RealESRGAN_x4plus"
                      >
                        {upscalingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                        4x
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setInpaintTarget({
                            imageUrl: imgUrl,
                            sourceImageId: item.id,
                            defaultPrompt: item.prompt,
                          })
                        }
                        className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/25 cursor-pointer"
                        title="Inpaint vùng chọn với SD 1.5"
                      >
                        <Paintbrush className="h-3 w-3" />
                        Inpaint
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(item.id, item.prompt)}
                        className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
                        title="Sao chép prompt"
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {isCopied ? "Đã chép" : "Copy"}
                      </button>

                      <a
                        href={imgUrl}
                        download={`${item.id}.png`}
                        className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                        title="Tải ảnh PNG"
                      >
                        <Download className="h-3 w-3" />
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        title="Xóa ảnh"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {lightboxItem && (
        <ImagePreviewModal
          item={lightboxItem}
          hasPrev={lightboxIndex > 0}
          hasNext={lightboxIndex >= 0 && lightboxIndex < gallery.length - 1}
          isCopied={copiedId === lightboxItem.id}
          isRegenerating={regeneratingId === lightboxItem.id}
          isUpscaling={upscalingId === lightboxItem.id}
          onPrev={() => {
            if (lightboxIndex > 0) setLightboxItem(gallery[lightboxIndex - 1]);
          }}
          onNext={() => {
            if (lightboxIndex < gallery.length - 1) {
              setLightboxItem(gallery[lightboxIndex + 1]);
            }
          }}
          onClose={() => setLightboxItem(null)}
          onCopyPrompt={(id, text) => void handleCopyPrompt(id, text)}
          onRegenerate={(item) => void runGenerate(item.prompt, item.id)}
          onUpscale={(item) => void handleUpscaleItem(item)}
          onInpaint={(item) => {
            setLightboxItem(null);
            setInpaintTarget({
              imageUrl: getComfyUIImageUrl(item.image_url),
              sourceImageId: item.id,
              defaultPrompt: item.prompt,
            });
          }}
          onDelete={(id) => void handleDelete(id)}
        />
      )}

      {inpaintTarget && (
        <InpaintModal
          imageUrl={inpaintTarget.imageUrl}
          sourceImageId={inpaintTarget.sourceImageId}
          uploadedFile={inpaintTarget.uploadedFile}
          defaultPrompt={inpaintTarget.defaultPrompt}
          onClose={() => {
            if (inpaintTarget.uploadedFile) {
              URL.revokeObjectURL(inpaintTarget.imageUrl);
            }
            setInpaintTarget(null);
          }}
          onSuccess={(created) => {
            setGallery((prev) => [created, ...prev]);
          }}
        />
      )}
    </div>
  );
}
