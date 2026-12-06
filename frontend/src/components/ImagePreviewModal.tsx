import { useEffect } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  Download,
  Loader2,
  Paintbrush,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { getComfyUIImageUrl, ImageRecord } from "../api";

interface ImagePreviewModalProps {
  item: ImageRecord;
  hasPrev: boolean;
  hasNext: boolean;
  isCopied: boolean;
  isRegenerating: boolean;
  isUpscaling: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onCopyPrompt: (id: string, prompt: string) => void;
  onRegenerate: (item: ImageRecord) => void;
  onUpscale: (item: ImageRecord) => void;
  onInpaint: (item: ImageRecord) => void;
  onDelete: (id: string) => void;
}

export default function ImagePreviewModal({
  item,
  hasPrev,
  hasNext,
  isCopied,
  isRegenerating,
  isUpscaling,
  onPrev,
  onNext,
  onClose,
  onCopyPrompt,
  onRegenerate,
  onUpscale,
  onInpaint,
  onDelete,
}: ImagePreviewModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && hasPrev) onPrev();
      if (e.key === "ArrowRight" && hasNext) onNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  const imgUrl = getComfyUIImageUrl(item.image_url);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl overflow-hidden flex flex-col lg:flex-row"
      >
        {/* Left: Image Stage */}
        <div className="relative flex-1 bg-slate-950 flex items-center justify-center min-h-[300px] lg:min-h-[560px] p-4">
          <img
            src={imgUrl}
            alt={item.prompt}
            className="max-w-full max-h-[75vh] lg:max-h-[84vh] object-contain rounded-lg select-none"
          />

          {hasPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-slate-900/80 border border-slate-700/80 text-slate-200 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              title="Ảnh trước (←)"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          {hasNext && (
            <button
              type="button"
              onClick={onNext}
              className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-slate-900/80 border border-slate-700/80 text-slate-200 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              title="Ảnh tiếp theo (→)"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Right: Details & Actions Sidebar */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-5 overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                {item.width} × {item.height}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title="Đóng (Esc)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Prompt
                </span>
                <button
                  type="button"
                  onClick={() => onCopyPrompt(item.id, item.prompt)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Sao chép
                    </>
                  )}
                </button>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-200 leading-relaxed max-h-40 overflow-y-auto">
                {item.prompt}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-2.5 py-2">
                <span className="block text-slate-500">Model</span>
                <span className="text-slate-300 font-medium truncate block">
                  {item.checkpoint}
                </span>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-2.5 py-2">
                <span className="block text-slate-500">Seed</span>
                <span className="text-slate-300 font-medium truncate block">
                  {item.seed}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              disabled={isRegenerating}
              onClick={() => onRegenerate(item)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {isRegenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Tạo lại ảnh từ Prompt này
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isUpscaling}
                onClick={() => onUpscale(item)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/25 px-3 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {isUpscaling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                )}
                Upscale 4x
              </button>

              <button
                type="button"
                onClick={() => onInpaint(item)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/25 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Paintbrush className="h-3.5 w-3.5" />
                Inpaint
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={imgUrl}
                download={`${item.id}.png`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Tải PNG
              </a>

              <button
                type="button"
                onClick={() => onDelete(item.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 text-rose-300 border border-rose-500/20 hover:bg-rose-500/20 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa ảnh
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
