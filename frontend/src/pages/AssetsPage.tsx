import { ChangeEvent, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Search, Trash2, Upload } from "lucide-react";
import {
  AssetItem,
  deleteAsset,
  getAssetUrl,
  listAssets,
  uploadAsset,
} from "../api";

export default function AssetsPage() {
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [query, setQuery] = useState("");
  const [fileType, setFileType] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setAssets(
        await listAssets({
          q: query.trim() || undefined,
          file_type: fileType || undefined,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải tài nguyên.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [fileType]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const created = await uploadAsset(file, tags);
      setAssets((prev) => [created, ...prev]);
      setTags("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload thất bại.");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Xóa tài nguyên "${name}"?`)) return;
    try {
      await deleteAsset(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa.");
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Kho Tài nguyên (Assets)
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Quản lý hình minh họa, SVG, icon, audio và kiểm tra file bị thiếu.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Tags (cách nhau dấu phẩy)"
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100"
          />
          <label className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer">
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Import Asset
            <input
              type="file"
              accept="image/*,.svg,audio/*,video/*"
              onChange={handleUpload}
              className="hidden"
            />
          </label>
        </div>
      </header>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void load();
            }}
            placeholder="Tìm theo tên, mô tả hoặc tag (Enter)..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900/70 pl-10 pr-4 py-2 text-sm text-slate-100"
          />
        </div>

        <select
          value={fileType}
          onChange={(e) => setFileType(e.target.value)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">Tất cả loại</option>
          <option value="image">Hình ảnh</option>
          <option value="svg">SVG / Icon</option>
          <option value="audio">Audio</option>
          <option value="video">Video</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải tài nguyên...
        </div>
      ) : assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center text-sm text-slate-400">
          Chưa có tài nguyên nào phù hợp.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {assets.map((asset) => {
            const url = getAssetUrl(asset.filePath);
            return (
              <article
                key={asset.id}
                className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden flex flex-col justify-between"
              >
                <div className="aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
                  {asset.missing ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                      <AlertTriangle className="h-4 w-4" />
                      Thiếu file
                    </span>
                  ) : asset.fileType === "image" || asset.fileType === "svg" ? (
                    <img
                      src={url}
                      alt={asset.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs uppercase text-slate-400">
                      {asset.fileType}
                    </span>
                  )}
                </div>
                <div className="p-3 space-y-2">
                  <p className="text-xs font-semibold text-white truncate">
                    {asset.name}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {asset.dimensions
                        ? `${asset.dimensions.width}×${asset.dimensions.height}`
                        : asset.fileType}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDelete(asset.id, asset.name)}
                      className="p-1 rounded bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
