import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Copy,
  FolderOpen,
  FolderPlus,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  createProject,
  deleteProject,
  duplicateProject,
  listProjects,
  ProjectSummary,
} from "../api";

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [lessonTitle, setLessonTitle] = useState("Bài 1: Mở đầu");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setProjects(await listProjects());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dự án.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createProject({
        name: name.trim(),
        description: description.trim(),
        lessonTitle: lessonTitle.trim() || "Bài 1",
      });
      navigate(`/projects/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo dự án.");
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const copied = await duplicateProject(id);
      setProjects((prev) => [
        {
          id: copied.id,
          name: copied.name,
          description: copied.description,
          currentVersion: copied.currentVersion,
          lessonCount: copied.lessons.length,
          updatedAt: copied.updatedAt,
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nhân bản.");
    }
  };

  const handleDelete = async (id: string, projName: string) => {
    if (!window.confirm(`Xóa dự án "${projName}"?`)) return;
    try {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa.");
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Medical Motion Graphics Studio — Dự án
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Tạo, quản lý và mở lại các dự án bài giảng y khoa nhiều phiên bản.
        </p>
      </header>

      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <FolderPlus className="h-4 w-4 text-sky-400" />
          Tạo dự án bài giảng mới
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên dự án (VD: Kiểm soát nhiễm khuẩn)"
            className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100"
            required
          />
          <input
            type="text"
            value={lessonTitle}
            onChange={(e) => setLessonTitle(e.target.value)}
            placeholder="Tên bài học đầu tiên"
            className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn (tùy chọn)"
            className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
        >
          {creating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FolderPlus className="h-4 w-4" />
          )}
          Tạo & Mở Scene Editor
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải danh sách dự án...
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center text-sm text-slate-400">
          Chưa có dự án nào. Hãy tạo dự án đầu tiên ở form phía trên.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <article
              key={p.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-white truncate">
                    {p.name}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-sky-500/15 text-sky-300 border border-sky-500/25">
                    v{p.currentVersion}
                  </span>
                </div>
                {p.description && (
                  <p className="text-xs text-slate-400 line-clamp-2">
                    {p.description}
                  </p>
                )}
                <p className="text-[11px] text-slate-500">
                  {p.lessonCount} bài học • Cập nhật{" "}
                  {new Date(p.updatedAt).toLocaleString("vi-VN")}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/projects/${p.id}`)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 px-3 py-2 text-xs font-semibold cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Mở Editor
                </button>
                <button
                  type="button"
                  onClick={() => void handleDuplicate(p.id)}
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                  title="Nhân bản dự án"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(p.id, p.name)}
                  className="p-2 rounded-xl bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  title="Xóa dự án"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
