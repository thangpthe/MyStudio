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
  StudioAudioTrack,
  uploadAsset,
  updateProject,
} from "../api";
import AudioTrackManager, {
  resolveStudioAudioUrl,
} from "../components/AudioTrackManager";
import ProjectBriefPanel from "../components/ProjectBriefPanel";
import SceneTimeline from "../components/editor/SceneTimeline";
import {
  splitAudioClip as createAudioClipSplit,
  type AudioClipTimingPatch,
} from "../components/editor/audioClipEditing";
import { MedicalLectureComposition } from "../../../remotion/src/MedicalLectureComposition";
import {
  calculateLessonDurationInFrames,
  MedicalLectureProps,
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

const SUPPORTED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function resolveSceneImageUrl(imageUrl: string): string {
  if (/^(?:https?:\/\/|data:)/i.test(imageUrl)) return imageUrl;
  if (imageUrl.startsWith("/assets/files/")) return getAssetUrl(imageUrl);
  return getComfyUIImageUrl(imageUrl);
}

type EditorSubtitleCue = { start: number; end: number; text: string };

function formatSubtitleCues(cues: EditorSubtitleCue[]): string {
  return cues
    .map((cue) => `${cue.start.toFixed(1)} - ${cue.end.toFixed(1)} | ${cue.text}`)
    .join("\n");
}

function parseSubtitleCues(raw: string): EditorSubtitleCue[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const match = line.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\|\s*(.+)$/);
      if (!match) return [];
      const start = Number(match[1]);
      const end = Number(match[2]);
      return end > start ? [{ start, end, text: match[3].trim() }] : [];
    });
}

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
  const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<
    string | null
  >(null);
  const [leftPanelTab, setLeftPanelTab] = useState<"scenes" | "media" | "audio">("scenes");
  const [inspectorTab, setInspectorTab] = useState<"scene" | "image" | "audio">("scene");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);

  const [audios, setAudios] = useState<AudioRecord[]>([]);
  const [comfyImages, setComfyImages] = useState<ImageRecord[]>([]);
  const [assetImages, setAssetImages] = useState<
    { id: string; name: string; filePath: string; url: string }[]
  >([]);
  const [assetImagesLoading, setAssetImagesLoading] = useState(true);
  const [jobs, setJobs] = useState<RenderJobRecord[]>([]);

  // Import & AI Planner Modal
  const [showPlanner, setShowPlanner] = useState(false);
  const [scriptText, setScriptText] = useState("");
  const [planning, setPlanning] = useState(false);
  const [generatingImg, setGeneratingImg] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreviewFailed, setImagePreviewFailed] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    setSelectedAudioTrackId(null);
    void getProject(projectId)
      .then((proj) => {
        setProject(proj);
        const firstScene = proj.lessons[0]?.scenes[0];
        if (firstScene) setSelectedSceneId(firstScene.id);
      })
      .catch((err) =>
        setProjectLoadError(
          err instanceof Error ? err.message : "Không thể mở dự án."
        )
      );

    void fetchHistory()
      .then((r) => setAudios(r.items))
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "Could not load audio history."
        )
      );
    void fetchImageHistory().then(setComfyImages).catch(() => {});
    setAssetImagesLoading(true);
    void listAssets({ file_type: "image" })
      .then((items) =>
        setAssetImages(
          items
            .filter((a) => !a.missing)
            .map((a) => ({
              id: a.id,
              name: a.name,
              filePath: a.filePath,
              url: getAssetUrl(a.filePath),
            }))
        )
      )
      .catch((err) =>
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải thư viện hình ảnh."
        )
      )
      .finally(() => setAssetImagesLoading(false));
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

  const normalizedScenes = (lesson?.scenes ?? []) as unknown as Parameters<typeof calculateLessonDurationInFrames>[0];
  const totalFrames = useMemo(
    () => calculateLessonDurationInFrames(
      normalizedScenes,
      (lesson?.audioTracks ?? []) as unknown as Parameters<typeof calculateLessonDurationInFrames>[1],
      (lesson?.subtitles ?? []) as unknown as Parameters<typeof calculateLessonDurationInFrames>[2],
      lesson?.fps ?? 30
    ),
    [normalizedScenes, lesson?.audioTracks, lesson?.subtitles, lesson?.fps]
  );

  const selectedScene = useMemo(
    () => lesson?.scenes.find((s) => s.id === selectedSceneId) ?? lesson?.scenes[0] ?? null,
    [lesson, selectedSceneId]
  );

  useEffect(() => {
    setImagePreviewFailed(false);
  }, [selectedScene?.data.imageUrl]);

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

  const updateAudioTracks = (
    updater: (tracks: StudioAudioTrack[]) => StudioAudioTrack[]
  ) => {
    updateActiveLesson((l) => ({
      ...l,
      audioTracks: updater(l.audioTracks ?? []),
    }));
  };

  const reorderScenes = (fromIndex: number, toIndex: number) => {
    updateActiveLesson((currentLesson) => {
      if (
        fromIndex < 0 ||
        fromIndex >= currentLesson.scenes.length ||
        toIndex < 0 ||
        toIndex >= currentLesson.scenes.length ||
        fromIndex === toIndex
      ) {
        return currentLesson;
      }

      const scenes = [...currentLesson.scenes];
      const [movedScene] = scenes.splice(fromIndex, 1);
      if (!movedScene) return currentLesson;
      scenes.splice(toIndex, 0, movedScene);

      return { ...currentLesson, scenes };
    });
  };

  const moveScene = (sceneId: string, startFrame: number) => {
    updateActiveLesson((currentLesson) => ({
      ...currentLesson,
      scenes: currentLesson.scenes.map((scene) => scene.id === sceneId ? { ...scene, startFrame: Math.max(0, Math.round(startFrame)) } : scene),
    }));
  };

  const resizeScene = (sceneId: string, durationInFrames: number) => {
    updateActiveLesson((currentLesson) => ({
      ...currentLesson,
      scenes: currentLesson.scenes.map((scene) => scene.id === sceneId ? { ...scene, durationInFrames: Math.max(1, Math.round(durationInFrames)) } : scene),
    }));
  };

  const dropImageOnTimeline = (image: { imageUrl: string; title: string }, startFrame: number) => {
    if (!lesson) return;
    const template = createEmptyScene(lesson.scenes.length);
    const next = {
      ...template,
      title: image.title,
      startFrame: Math.max(0, Math.round(startFrame)),
      data: { ...template.data, imageUrl: image.imageUrl },
    };
    updateActiveLesson((currentLesson) => ({ ...currentLesson, scenes: [...currentLesson.scenes, next] }));
    setSelectedSceneId(next.id);
  };

  const moveAudioTrack = (trackId: string, startFrame: number) => {
    updateAudioTracks((tracks) =>
      tracks.map((track) =>
        track.id === trackId ? { ...track, startFrame } : track
      )
    );
  };

  const trimAudioTrack = (
    trackId: string,
    patch: AudioClipTimingPatch
  ) => {
    updateAudioTracks((tracks) =>
      tracks.map((track) =>
        track.id === trackId ? { ...track, ...patch } : track
      )
    );
  };

  const splitAudioTrack = (trackId: string, splitFrame: number) => {
    updateAudioTracks((tracks) => {
      const trackIndex = tracks.findIndex((track) => track.id === trackId);
      if (trackIndex < 0 || !lesson) return tracks;

      const track = tracks[trackIndex];
      if (!track) return tracks;
      const splitTracks = createAudioClipSplit(
        track,
        splitFrame,
        lesson.fps,
        new Set(tracks.map((item) => item.id))
      );
      if (!splitTracks) return tracks;

      return [
        ...tracks.slice(0, trackIndex),
        ...splitTracks,
        ...tracks.slice(trackIndex + 1),
      ];
    });
  };

  const hasActiveRender = jobs.some(
    (job) => job.status === "queued" || job.status === "rendering"
  );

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
      setProject((current) => {
        if (!current || current.id !== saved.id) return current;
        if (current === project) return saved;
        return {
          ...current,
          currentVersion: saved.currentVersion,
          versions: saved.versions,
          updatedAt: saved.updatedAt,
        };
      });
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
        data: { ...s.data, imageUrl: img.image_url },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tạo ảnh ComfyUI thất bại.");
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleUploadSceneImage = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedScene) return;
    const targetSceneId = selectedScene.id;

    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTENSIONS.has(extension)) {
      setError("Chỉ hỗ trợ ảnh PNG, JPG, JPEG hoặc WEBP.");
      return;
    }

    setUploadingImage(true);
    setError(null);
    try {
      const asset = await uploadAsset(file);
      if (asset.fileType !== "image") {
        throw new Error("Tệp tải lên không được nhận dạng là hình ảnh.");
      }

      setAssetImages((prev) => [
        {
          id: asset.id,
          name: asset.name,
          filePath: asset.filePath,
          url: getAssetUrl(asset.filePath),
        },
        ...prev.filter((item) => item.id !== asset.id),
      ]);
      updateActiveLesson((currentLesson) => ({
        ...currentLesson,
        scenes: currentLesson.scenes.map((scene) =>
          scene.id === targetSceneId
            ? { ...scene, data: { ...scene.data, imageUrl: asset.filePath } }
            : scene
        ),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải hình ảnh thất bại.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleExportMP4 = async () => {
    if (!project || !lesson) return;
    if (hasActiveRender) {
      setError("A render is already queued or rendering for this workspace.");
      return;
    }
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

  const handleCancelRenderJob = async (jobId: string) => {
    try {
      await cancelRenderJob(jobId);
      setJobs(await listRenderJobs());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to cancel render.");
    }
  };

  const playerProps: MedicalLectureProps | null =
    project && lesson
      ? {
          projectName: project.name,
          lesson: {
            ...(lesson as unknown as MedicalLectureProps["lesson"]),
            scenes: normalizedScenes.map((scene) => ({
              ...scene,
              data: {
                ...scene.data,
                imageUrl: scene.data.imageUrl
                  ? resolveSceneImageUrl(scene.data.imageUrl)
                  : undefined,
              },
            })),
            audioTracks: (lesson.audioTracks ?? []).map((track) => ({
              ...track,
              url: resolveStudioAudioUrl(track.url),
            })),
          },
        }
      : null;

  if (!project || !lesson) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 text-sm gap-2">
        {projectLoadError ? (
          <p role="alert" className="text-rose-300">
            {projectLoadError}
          </p>
        ) : (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải Scene Editor...
          </>
        )}
      </div>
    );
  }

  const selectedImageUrl = selectedScene?.data.imageUrl || "";
  const selectedImageAsset = assetImages.find(
    (asset) =>
      asset.filePath === selectedImageUrl || asset.url === selectedImageUrl
  );
  const selectedImageValue = selectedImageAsset?.filePath || selectedImageUrl;
  const isSelectedImageListed =
    Boolean(selectedImageAsset) ||
    comfyImages.some(
      (image) =>
        image.image_url === selectedImageUrl ||
        getComfyUIImageUrl(image.image_url) === selectedImageUrl
    );
  const selectedImagePreviewUrl = selectedImageUrl
    ? resolveSceneImageUrl(selectedImageUrl)
    : "";

  return (
    <div className="editor-page flex h-[calc(100vh-3rem)] max-h-[calc(100vh-3rem)] min-h-0 flex-col gap-3 overflow-hidden">
      {/* Top Toolbar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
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
            disabled={hasActiveRender}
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

      {projectId && <div className="shrink-0"><ProjectBriefPanel projectId={projectId} /></div>}

      {/* 3-Pane Editor */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left: Scene List */}
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 p-3 lg:col-span-3">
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

          <div className="mb-3 grid shrink-0 grid-cols-2 rounded-lg bg-slate-950/70 p-1">
            {(["scenes", "media", "audio"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setLeftPanelTab(tab)} className={`rounded-md px-2 py-1.5 text-[11px] font-semibold capitalize ${leftPanelTab === tab ? "bg-sky-500/15 text-sky-300" : "text-slate-500 hover:text-slate-200"}`}>
                {tab}
              </button>
            ))}
          </div>

          {leftPanelTab === "media" ? (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              <p className="text-[11px] text-slate-500">Uploaded images and generated visuals</p>
              {assetImagesLoading ? <p className="text-xs text-slate-500">Loading media…</p> : assetImages.length === 0 ? <p className="rounded-lg border border-dashed border-slate-800 p-3 text-xs text-slate-500">No image assets yet. Import an image from the inspector.</p> : assetImages.map((asset) => <button key={asset.id} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-image", JSON.stringify({ imageUrl: asset.filePath, title: asset.name })); }} onClick={() => updateSelectedScene((scene) => ({ ...scene, data: { ...scene.data, imageUrl: asset.filePath } }))} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-sky-400/40"><img src={asset.url} alt="" className="h-10 w-14 rounded object-cover" /><span className="min-w-0 truncate text-xs text-slate-200">{asset.name}</span></button>)}
              {comfyImages.map((image) => (
                <button key={image.id} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-image", JSON.stringify({ imageUrl: image.image_url, title: image.prompt })); }} onClick={() => updateSelectedScene((scene) => ({ ...scene, data: { ...scene.data, imageUrl: image.image_url } }))} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-indigo-400/40">
                  <img src={getComfyUIImageUrl(image.image_url)} alt="" className="h-10 w-14 rounded object-cover" />
                  <span className="min-w-0 truncate text-xs text-slate-200">{image.prompt}</span>
                </button>
              ))}
            </div>
          ) : leftPanelTab === "audio" ? (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <AudioTrackManager
                audioHistory={audios}
                audioTracks={lesson.audioTracks ?? []}
                selectedAudioTrackId={selectedAudioTrackId}
                fps={lesson.fps}
                videoDurationSeconds={totalFrames / lesson.fps}
                onSelectAudioTrack={setSelectedAudioTrackId}
                onAudioTracksChange={updateAudioTracks}
              />
            </div>
          ) : <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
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
                          reorderScenes(idx, idx - 1);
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
                          reorderScenes(idx, idx + 1);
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
          }
        </aside>

        {/* Center: Live Remotion Player */}
        <section className="flex min-h-0 flex-col gap-3 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-800 bg-slate-900/60 p-3 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <Player
              component={MedicalLectureComposition}
              inputProps={playerProps!}
              durationInFrames={totalFrames}
              compositionWidth={lesson.width}
              compositionHeight={lesson.height}
              fps={lesson.fps}
              controls
              style={{ width: "100%", aspectRatio: "16 / 9" }}
            />
          </div>

        </section>

        {/* Right: Scene Properties */}
        <aside className="min-h-0 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-4">
          <div className="mb-4 grid grid-cols-3 rounded-lg bg-slate-950/70 p-1">
            {(["scene", "image", "audio"] as const).map((tab) => <button key={tab} type="button" onClick={() => { setInspectorTab(tab); if (tab === "audio") setLeftPanelTab("audio"); }} className={`rounded-md px-2 py-1.5 text-[11px] font-semibold capitalize ${inspectorTab === tab ? "bg-sky-500/15 text-sky-300" : "text-slate-500 hover:text-slate-200"}`}>{tab}</button>)}
          </div>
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
                  <div className="flex items-center gap-3">
                    <label
                      className={`inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 ${
                        uploadingImage
                          ? "pointer-events-none opacity-60"
                          : "cursor-pointer"
                      }`}
                    >
                      {uploadingImage ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      {uploadingImage ? "Đang tải..." : "Tải ảnh lên"}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        onChange={(event) => void handleUploadSceneImage(event)}
                        disabled={uploadingImage}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={generatingImg}
                      onClick={() => void handleGenerateSceneIllustration()}
                      className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer disabled:opacity-60"
                    >
                      {generatingImg ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wand2 className="h-3 w-3" />
                      )}
                      Tạo bằng ComfyUI
                    </button>
                  </div>
                </div>
                <select
                  value={selectedImageValue}
                  onChange={(e) =>
                    updateSelectedScene((s) => ({
                      ...s,
                      data: { ...s.data, imageUrl: e.target.value || undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="">Không chọn ảnh</option>
                  {selectedImageUrl && !isSelectedImageListed && (
                    <option value={selectedImageUrl}>Ảnh hiện tại</option>
                  )}
                  {assetImages.length > 0 && (
                    <optgroup label="Thư viện ảnh">
                      {assetImages.map((asset) => (
                        <option key={asset.id} value={asset.filePath}>
                          {asset.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {comfyImages.length > 0 && (
                    <optgroup label="Ảnh ComfyUI">
                      {comfyImages.map((img) => (
                        <option
                          key={img.id}
                          value={img.image_url}
                        >
                          {img.prompt.slice(0, 42)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {assetImagesLoading && (
                  <p className="text-[10px] text-slate-500">
                    Đang tải thư viện ảnh...
                  </p>
                )}
                {selectedImagePreviewUrl ? (
                  <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                    {imagePreviewFailed ? (
                      <div className="flex h-32 items-center justify-center px-3 text-center text-[11px] text-rose-300">
                        Không thể tải ảnh xem trước.
                      </div>
                    ) : (
                      <img
                        key={selectedImageUrl}
                        src={selectedImagePreviewUrl}
                        alt={`Hình minh họa: ${selectedScene.title}`}
                        onError={() => setImagePreviewFailed(true)}
                        className="h-36 w-full object-contain"
                      />
                    )}
                  </div>
                ) : (
                  <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-slate-800 text-[11px] text-slate-500">
                    Cảnh này chưa có ảnh.
                  </div>
                )}
                {selectedImageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedScene((scene) => ({
                        ...scene,
                        data: { ...scene.data, imageUrl: undefined },
                      }))
                    }
                    className="text-[11px] text-rose-300 hover:text-rose-200"
                  >
                    Xóa ảnh khỏi cảnh
                  </button>
                )}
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

              <div className="space-y-1.5 border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-slate-400">Subtitles</label>
                  <span className="text-[10px] text-slate-500">start - end | text</span>
                </div>
                <textarea
                  rows={3}
                  aria-label="Scene subtitles"
                  value={formatSubtitleCues(lesson.subtitles ?? [])}
                  onChange={(event) => updateActiveLesson((currentLesson) => ({
                    ...currentLesson,
                    subtitles: parseSubtitleCues(event.target.value),
                  }))}
                  placeholder="0.0 - 3.5 | Subtitle text"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>
            </>
          ) : null}
        </aside>
      </div>

      <section className="shrink-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Timeline</span>
          <span className="text-[10px] text-slate-500">Scene + Audio tracks · drag, trim, snap</span>
        </div>
        <div className="max-h-[220px] overflow-x-auto overflow-y-hidden p-3">
          <SceneTimeline
            scenes={lesson.scenes}
            audioTracks={lesson.audioTracks ?? []}
            fps={lesson.fps}
            selectedSceneId={selectedScene?.id ?? ""}
            selectedAudioTrackId={selectedAudioTrackId}
            onSelectScene={setSelectedSceneId}
            onSelectAudioTrack={setSelectedAudioTrackId}
            onReorderScenes={reorderScenes}
            onMoveAudioTrack={moveAudioTrack}
            onTrimAudioTrack={trimAudioTrack}
            onSplitAudioTrack={splitAudioTrack}
            onMoveScene={moveScene}
            onResizeScene={resizeScene}
            onDropImage={dropImageOnTimeline}
          />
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
                      onClick={() => void handleCancelRenderJob(job.job_id)}
                      className="px-2 py-1 rounded bg-rose-500/15 text-rose-300 text-[11px] cursor-pointer"
                    >
                      Hủy
                    </button>
                  )}
                  {job.status === "failed" && (
                    <span className="max-w-xl text-rose-300" role="alert">
                      {job.error || "Render failed."}
                    </span>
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
