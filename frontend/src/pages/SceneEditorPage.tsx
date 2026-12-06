import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Player } from "@remotion/player";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Copy,
  FileText,
  Film,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import {
  AudioRecord,
  cancelRenderJob,
  enqueueLectureRenderJob,
  fetchHistory,
  fetchImageHistory,
  generateComfyUIImage,
  getAssetUrl,
  getComfyUIImageUrl,
  getHistoryAudioUrl,
  getProject,
  getVideoFileUrl,
  ImageRecord,
  importScriptFile,
  listAssets,
  listRenderJobs,
  planScenesFromScript,
  RenderJobRecord,
  StudioLesson,
  StudioProject,
  StudioScene,
  updateProject,
} from "../api";
import { MedicalLectureComposition } from "../../../remotion/src/MedicalLectureComposition";
import {
  calculateLessonDurationInFrames,
  MedicalLectureProps,
  normalizeSceneStartFrames,
} from "../../../remotion/src/schema/project";

const TEMPLATES: StudioScene["templateId"][] = [
  "Title",
  "Section",
  "TextImage",
  "Process",
  "Comparison",
  "Infographic",
  "Warning",
  "Summary",
];

const BACKGROUNDS: StudioScene["background"][] = [
  "white",
  "mint",
  "sky",
  "warm",
  "alert",
];

function createEmptyScene(index: number): StudioScene {
  return {
    id: `scene_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: "text_image",
    title: `Cảnh ${index + 1}`,
    narration: "",
    startFrame: 0,
    durationInFrames: 150,
    templateId: "TextImage",
    background: "white",
    elements: [],
    animation: {
      enter: "fadeIn",
      exit: "fadeOut",
      durationFrames: 15,
      delayFrames: 0,
      easing: "smooth",
    },
    assets: [],
    notes: "",
    data: { bullets: [], steps: [], stats: [] },
  };
}

export default function SceneEditorPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<StudioProject | null>(null);
  const activeLessonIdx = 0;
  const [selectedSceneId, setSelectedSceneId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [audios, setAudios] = useState<AudioRecord[]>([]);
  const [comfyImages, setComfyImages] = useState<ImageRecord[]>([]);
  const [assetImages, setAssetImages] = useState<{ id: string; name: string; url: string }[]>([]);
  const [jobs, setJobs] = useState<RenderJobRecord[]>([]);

  // Import & AI Planner Modal
  const [showPlanner, setShowPlanner] = useState(false);
  const [scriptText, setScriptText] = useState("");
  const [planning, setPlanning] = useState(false);
  const [generatingImg, setGeneratingImg] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    void getProject(projectId)
      .then((proj) => {
        setProject(proj);
        const firstScene = proj.lessons[0]?.scenes[0];
        if (firstScene) setSelectedSceneId(firstScene.id);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Không thể mở dự án.")
      );

    void fetchHistory().then((r) => setAudios(r.items)).catch(() => {});
    void fetchImageHistory().then(setComfyImages).catch(() => {});
    void listAssets({ file_type: "image" })
      .then((items) =>
        setAssetImages(
          items.map((a) => ({ id: a.id, name: a.name, url: getAssetUrl(a.filePath) }))
        )
      )
      .catch(() => {});
    void listRenderJobs().then(setJobs).catch(() => {});
  }, [projectId]);

  // Poll active render jobs
  useEffect(() => {
    const hasActive = jobs.some(
      (j) => j.status === "queued" || j.status === "rendering"
    );
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void listRenderJobs().then(setJobs).catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [jobs]);

  const lesson: StudioLesson | null = project?.lessons[activeLessonIdx] ?? null;

  const selectedScene = useMemo(
    () => lesson?.scenes.find((s) => s.id === selectedSceneId) ?? lesson?.scenes[0] ?? null,
    [lesson, selectedSceneId]
  );

  const updateActiveLesson = (updater: (prev: StudioLesson) => StudioLesson) => {
    setProject((prev) => {
      if (!prev) return prev;
      const lessons = prev.lessons.map((l, idx) =>
        idx === activeLessonIdx ? updater(l) : l
      );
      return { ...prev, lessons };
    });
  };

  const updateSelectedScene = (updater: (prev: StudioScene) => StudioScene) => {
    if (!selectedScene) return;
    updateActiveLesson((l) => ({
      ...l,
      scenes: l.scenes.map((s) => (s.id === selectedScene.id ? updater(s) : s)),
    }));
  };

  const handleSave = async (note = "Manual save") => {
    if (!project) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await updateProject(project.id, {
        name: project.name,
        description: project.description,
        lessons: project.lessons,
        versionNote: note,
      });
      setProject(saved);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lưu dự án thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const res = await importScriptFile(file);
      setScriptText(res.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import thất bại.");
    }
  };

  const handleApplyPlan = async () => {
    if (!lesson || !scriptText.trim()) return;
    setPlanning(true);
    setError(null);
    try {
      const planned = await planScenesFromScript({
        script: scriptText,
        lessonTitle: lesson.title,
        fps: lesson.fps,
      });
      const scenes = planned.map((p) => p.scene);
      updateActiveLesson((l) => ({ ...l, scenes }));
      if (scenes[0]) setSelectedSceneId(scenes[0].id);
      setShowPlanner(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Phân cảnh thất bại.");
    } finally {
      setPlanning(false);
    }
  };

  const handleGenerateSceneIllustration = async () => {
    if (!selectedScene) return;
    setGeneratingImg(true);
    setError(null);
    try {
      const prompt = `clean flat vector medical illustration of ${selectedScene.title}, educational infographic, soft mint and sky blue palette, minimalist, no text`;
      const img = await generateComfyUIImage({
        prompt,
        width: 1280,
        height: 720,
        steps: 1,
        cfg: 1.0,
        sampler_name: "euler_ancestral",
        scheduler: "normal",
        seed: -1,
      });
      setComfyImages((prev) => [img, ...prev]);
      updateSelectedScene((s) => ({
        ...s,
        data: { ...s.data, imageUrl: getComfyUIImageUrl(img.image_url) },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tạo ảnh ComfyUI thất bại.");
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleExportMP4 = async () => {
    if (!project || !lesson) return;
    setError(null);
    try {
      const job = await enqueueLectureRenderJob({
        projectName: project.name,
        lesson,
      });
      setJobs((prev) => [job, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đưa vào hàng đợi.");
    }
  };

  if (!project || !lesson) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Đang tải Scene Editor...
      </div>
    );
  }

  const normalizedScenes = normalizeSceneStartFrames(
    lesson.scenes as unknown as Parameters<typeof normalizeSceneStartFrames>[0]
  );
  const totalFrames = calculateLessonDurationInFrames(normalizedScenes);

  const playerProps: MedicalLectureProps = {
    projectName: project.name,
    lesson: {
      ...(lesson as unknown as MedicalLectureProps["lesson"]),
      scenes: normalizedScenes.map((s) => ({
        ...s,
        data: {
          ...s.data,
          imageUrl: s.data.imageUrl
            ? s.data.imageUrl.startsWith("http")
              ? s.data.imageUrl
              : getComfyUIImageUrl(s.data.imageUrl)
            : undefined,
        },
      })),
      audioTracks: lesson.audioTracks.map((t) => ({
        ...t,
        url: t.url.startsWith("http") ? t.url : getHistoryAudioUrl(t.url),
      })),
    },
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/projects")}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-base font-bold text-white">{project.name}</h2>
            <p className="text-[11px] text-slate-400">
              {lesson.title} • v{project.currentVersion} • {lesson.width}×
              {lesson.height} @ {lesson.fps}fps
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={`${lesson.width}x${lesson.height}`}
            onChange={(e) => {
              const [w, h] = e.target.value.split("x").map(Number);
              updateActiveLesson((l) => ({ ...l, width: w, height: h }));
            }}
            className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="1280x720">1280×720 (HD)</option>
            <option value="1920x1080">1920×1080 (Full HD)</option>
          </select>

          <button
            type="button"
            onClick={() => setShowPlanner(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-sky-400" />
            Import & Phân cảnh
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave("Lưu thủ công")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
          >
            {savedNotice ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Save className="h-3.5 w-3.5 text-sky-400" />
            )}
            {savedNotice ? "Đã lưu" : "Lưu dự án"}
          </button>

          <button
            type="button"
            onClick={() => void handleExportMP4()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            <Film className="h-3.5 w-3.5" />
            Xuất MP4 (Queue)
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 3-Pane Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Scene List */}
        <aside className="lg:col-span-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cảnh ({lesson.scenes.length})
            </span>
            <button
              type="button"
              onClick={() => {
                const next = createEmptyScene(lesson.scenes.length);
                updateActiveLesson((l) => ({ ...l, scenes: [...l.scenes, next] }));
                setSelectedSceneId(next.id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              Thêm
            </button>
          </div>

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {lesson.scenes.map((scene, idx) => {
              const active = selectedScene?.id === scene.id;
              return (
                <div
                  key={scene.id}
                  onClick={() => setSelectedSceneId(scene.id)}
                  className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                    active
                      ? "border-sky-500/50 bg-sky-500/10"
                      : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-white truncate">
                      {idx + 1}. {scene.title}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {(scene.durationInFrames / lesson.fps).toFixed(1)}s
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-sky-300">
                      {scene.templateId}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (idx === 0) return;
                          updateActiveLesson((l) => {
                            const arr = [...l.scenes];
                            [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                            return { ...l, scenes: arr };
                          });
                        }}
                        className="p-0.5 text-slate-400 hover:text-white"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (idx === lesson.scenes.length - 1) return;
                          updateActiveLesson((l) => {
                            const arr = [...l.scenes];
                            [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                            return { ...l, scenes: arr };
                          });
                        }}
                        className="p-0.5 text-slate-400 hover:text-white"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const copy: StudioScene = {
                            ...scene,
                            id: `scene_${Date.now()}`,
                            title: `${scene.title} (Copy)`,
                          };
                          updateActiveLesson((l) => ({
                            ...l,
                            scenes: [...l.scenes, copy],
                          }));
                        }}
                        className="p-0.5 text-slate-400 hover:text-white"
                        title="Duplicate"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (lesson.scenes.length <= 1) return;
                          updateActiveLesson((l) => ({
                            ...l,
                            scenes: l.scenes.filter((s) => s.id !== scene.id),
                          }));
                        }}
                        className="p-0.5 text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center: Live Remotion Player */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/60 p-3 flex flex-col justify-between gap-3">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <Player
              component={MedicalLectureComposition}
              inputProps={playerProps}
              durationInFrames={totalFrames}
              compositionWidth={lesson.width}
              compositionHeight={lesson.height}
              fps={lesson.fps}
              controls
              style={{ width: "100%", aspectRatio: "16 / 9" }}
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                Audio thuyết minh
              </span>
              <span className="text-slate-500">
                Tổng: {(totalFrames / lesson.fps).toFixed(1)}s ({totalFrames} frames)
              </span>
            </div>
            <select
              value={lesson.audioTracks[0]?.url || ""}
              onChange={(e) => {
                const url = e.target.value;
                const found = audios.find((a) => a.audio_url === url);
                updateActiveLesson((l) => ({
                  ...l,
                  audioTracks: found
                    ? [
                        {
                          id: "main_audio",
                          url: found.audio_url,
                          title: found.title,
                          durationSeconds: found.duration_seconds,
                          startFrame: 0,
                          volume: 1,
                        },
                      ]
                    : [],
                }));
              }}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="">Không có audio</option>
              {audios.map((a) => (
                <option key={a.id} value={a.audio_url}>
                  {a.title} ({a.duration_seconds.toFixed(1)}s)
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Right: Scene Properties */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3 max-h-[540px] overflow-y-auto">
          {selectedScene ? (
            <>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Thuộc tính cảnh
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Template
                  </label>
                  <select
                    value={selectedScene.templateId}
                    onChange={(e) =>
                      updateSelectedScene((s) => ({
                        ...s,
                        templateId: e.target.value as StudioScene["templateId"],
                      }))
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {TEMPLATES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Nền (Background)
                  </label>
                  <select
                    value={selectedScene.background}
                    onChange={(e) =>
                      updateSelectedScene((s) => ({
                        ...s,
                        background: e.target.value as StudioScene["background"],
                      }))
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {BACKGROUNDS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Tiêu đề cảnh
                </label>
                <input
                  type="text"
                  value={selectedScene.title}
                  onChange={(e) =>
                    updateSelectedScene((s) => ({ ...s, title: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Badge / Nhãn
                  </label>
                  <input
                    type="text"
                    value={selectedScene.data.badge || ""}
                    onChange={(e) =>
                      updateSelectedScene((s) => ({
                        ...s,
                        data: { ...s.data, badge: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Thời lượng (giây)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    step={0.5}
                    value={Number(
                      (selectedScene.durationInFrames / lesson.fps).toFixed(1)
                    )}
                    onChange={(e) => {
                      const frames = Math.max(
                        15,
                        Math.round(Number(e.target.value) * lesson.fps)
                      );
                      updateSelectedScene((s) => ({
                        ...s,
                        durationInFrames: frames,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Các ý chính (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={3}
                  value={(selectedScene.data.bullets || []).join("\n")}
                  onChange={(e) =>
                    updateSelectedScene((s) => ({
                      ...s,
                      data: {
                        ...s.data,
                        bullets: e.target.value
                          .split(/\r?\n/)
                          .map((l) => l.trim())
                          .filter(Boolean),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-slate-400">
                    Hình minh họa
                  </label>
                  <button
                    type="button"
                    disabled={generatingImg}
                    onClick={() => void handleGenerateSceneIllustration()}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    {generatingImg ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="h-3 w-3" />
                    )}
                    Tạo bằng ComfyUI
                  </button>
                </div>
                <select
                  value={selectedScene.data.imageUrl || ""}
                  onChange={(e) =>
                    updateSelectedScene((s) => ({
                      ...s,
                      data: { ...s.data, imageUrl: e.target.value || undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="">Không chọn ảnh</option>
                  {comfyImages.map((img) => (
                    <option
                      key={img.id}
                      value={getComfyUIImageUrl(img.image_url)}
                    >
                      [ComfyUI] {img.prompt.slice(0, 42)}
                    </option>
                  ))}
                  {assetImages.map((a) => (
                    <option key={a.id} value={a.url}>
                      [Asset] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Lời thuyết minh (Narration)
                </label>
                <textarea
                  rows={2}
                  value={selectedScene.narration}
                  onChange={(e) =>
                    updateSelectedScene((s) => ({
                      ...s,
                      narration: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
            </>
          ) : null}
        </aside>
      </div>

      {/* Bottom Timeline */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Timeline ({lesson.scenes.length} cảnh)</span>
          <span>Click để chọn cảnh</span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {normalizedScenes.map((scene, idx) => {
            const widthPct = Math.max(
              8,
              Math.round((scene.durationInFrames / totalFrames) * 100)
            );
            const active = selectedScene?.id === scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => setSelectedSceneId(scene.id)}
                style={{ minWidth: `${widthPct}%` }}
                className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer ${
                  active
                    ? "bg-sky-500/20 border-sky-400 text-white"
                    : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="text-[11px] font-semibold truncate">
                  {idx + 1}. {scene.title}
                </div>
                <div className="text-[10px] text-slate-400">
                  {scene.templateId} • {(scene.durationInFrames / lesson.fps).toFixed(1)}s
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Render Queue */}
      {jobs.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Hàng đợi Render MP4 ({jobs.length})
          </h3>
          <div className="space-y-2">
            {jobs.map((job) => (
              <div
                key={job.job_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{job.title}</span>
                  <span className="ml-2 text-slate-400">
                    ({job.width}×{job.height} @ {job.fps}fps)
                  </span>
                  {job.error && (
                    <p className="text-rose-400 text-[11px] mt-0.5">{job.error}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-sky-300 uppercase text-[10px] font-semibold">
                    {job.status}
                  </span>
                  {(job.status === "queued" || job.status === "rendering") && (
                    <button
                      type="button"
                      onClick={() => void cancelRenderJob(job.job_id).then(() => listRenderJobs().then(setJobs))}
                      className="px-2 py-1 rounded bg-rose-500/15 text-rose-300 text-[11px] cursor-pointer"
                    >
                      Hủy
                    </button>
                  )}
                  {job.status === "completed" && job.output && (
                    <a
                      href={getVideoFileUrl(job.output.video_url)}
                      download={`${job.output.id}.mp4`}
                      className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold"
                    >
                      Tải MP4
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Import & AI Scene Planner Modal */}
      {showPlanner && (
        <div
          onClick={() => setShowPlanner(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-400" />
                Import nội dung & Tự động đề xuất phân cảnh
              </h3>
              <button
                type="button"
                onClick={() => setShowPlanner(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-200 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              Nhập từ file (.txt, .md, .docx, .json)
              <input
                type="file"
                accept=".txt,.md,.docx,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </label>

            <textarea
              rows={8}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder={"Dán nội dung bài giảng y khoa (mỗi đoạn cách nhau 1 dòng trống)...\n\nVí dụ:\nQuy trình sát khuẩn tay\n- Bước 1: Làm ướt tay\n- Bước 2: Xoa dung dịch 20 giây\n\nLưu ý an toàn\nKhông dùng khi da đang tổn thương hở."}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-100"
            />

            <button
              type="button"
              disabled={planning || !scriptText.trim()}
              onClick={() => void handleApplyPlan()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-50 cursor-pointer"
            >
              {planning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Phân tích & Tạo danh sách cảnh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
