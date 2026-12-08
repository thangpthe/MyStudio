import { ChangeEvent, useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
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
  AssetItem,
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
  synthesizeSpeech,
  transcribeAudio,
  StudioLesson,
  StudioProject,
  StudioScene,
  StudioAudioTrack,
  StudioTimeline,
  StudioTimelineClip,
  uploadAsset,
  updateProject,
} from "../api";
import AudioTrackManager, {
  resolveStudioAudioUrl,
} from "../components/AudioTrackManager";
import ProjectBriefPanel from "../components/ProjectBriefPanel";
import GenericTimeline from "../components/editor/GenericTimeline";
import { TimelineComposition } from "../../../remotion/src/TimelineComposition";
import {
  calculateTimelineDurationInFrames,
} from "../../../remotion/src/schema/timeline";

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

function getTranscriptSubtitleCues(
  transcript: Awaited<ReturnType<typeof transcribeAudio>>,
  sceneStartSeconds: number,
): EditorSubtitleCue[] {
  const wordCues = transcript.segments.flatMap((segment) =>
    segment.words
      .filter(
        (word) =>
          word.start !== null &&
          word.end !== null &&
          word.end > word.start &&
          word.word.trim().length > 0,
      )
      .map((word) => ({
        start: sceneStartSeconds + (word.start as number),
        end: sceneStartSeconds + (word.end as number),
        text: word.word.trim(),
      })),
  );

  if (wordCues.length > 0) {
    return wordCues;
  }

  // Keep compatibility with older transcription responses that do not
  // include word timestamps. Segment timestamps are still model-provided;
  // no timing is estimated from text length or scene duration.
  return transcript.segments
    .filter((segment) => segment.end > segment.start && segment.text.trim())
    .map((segment) => ({
      start: sceneStartSeconds + segment.start,
      end: sceneStartSeconds + segment.end,
      text: segment.text.trim(),
    }));
}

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

function createTimelineFromLegacy(lesson: StudioLesson): StudioTimeline {
  const clips: StudioTimelineClip[] = [];
  for (const scene of lesson.scenes ?? []) {
    const startFrame = Math.max(0, scene.startFrame);
    const durationInFrames = Math.max(1, scene.durationInFrames);
    if (scene.data.imageUrl) {
      clips.push({ id: `${scene.id}:image`, type: "image", startFrame, durationInFrames, layer: 0, sourceUrl: scene.data.imageUrl });
    } else if (scene.title) {
      clips.push({ id: `${scene.id}:text`, type: "text", startFrame, durationInFrames, layer: 0, text: scene.title, style: { color: "#ffffff", fontSize: 42, display: "flex", alignItems: "center", justifyContent: "center" } });
    }
  }
  for (const track of lesson.audioTracks ?? []) {
    clips.push({ id: track.id, type: "audio", startFrame: track.startFrame, durationInFrames: Math.max(1, track.clipDurationInFrames ?? Math.round(track.durationSeconds * lesson.fps)), layer: 1000, sourceUrl: track.url, sourceOffsetInFrames: track.trimStartFrame ?? 0, volume: track.volume });
  }
  for (const [index, cue] of (lesson.subtitles ?? []).entries()) {
    const startFrame = Math.max(0, Math.floor(cue.start * lesson.fps));
    const endFrame = Math.max(startFrame + 1, Math.ceil(cue.end * lesson.fps));
    clips.push({ id: `subtitle:${index}`, type: "text", startFrame, durationInFrames: endFrame - startFrame, layer: 2000, text: cue.text, style: { color: "#ffffff", fontSize: 28, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 32 } });
  }
  return { clips };
}

type SceneImageSource = { sourceUrl: string; title?: string };

function isSceneImageClip(clip: StudioTimelineClip, sceneId: string): boolean {
  return clip.type === "image" && (
    clip.id === `${sceneId}:image` || clip.id.startsWith(`${sceneId}:image:`)
  );
}

function getSceneImageClips(
  lesson: StudioLesson,
  scene: StudioScene,
): StudioTimelineClip[] {
  return (lesson.timeline?.clips ?? [])
    .filter((clip) => isSceneImageClip(clip, scene.id))
    .sort((a, b) => a.startFrame - b.startFrame || a.id.localeCompare(b.id));
}

function setSceneImageSources(
  lesson: StudioLesson,
  scene: StudioScene,
  sources: SceneImageSource[],
): StudioLesson {
  const existing = lesson.timeline?.clips ?? createTimelineFromLegacy({ ...lesson, timeline: null }).clips;
  const withoutSceneImages = existing.filter((clip) => !isSceneImageClip(clip, scene.id));
  const totalDuration = Math.max(1, scene.durationInFrames);
  const baseDuration = Math.max(1, Math.floor(totalDuration / Math.max(1, sources.length)));
  const imageClips: StudioTimelineClip[] = [];
  let offset = 0;

  sources.forEach((source, index) => {
    const remaining = totalDuration - offset;
    const duration = index === sources.length - 1
      ? Math.max(1, remaining)
      : Math.max(1, Math.min(baseDuration, remaining));
    imageClips.push({
      id: sources.length === 1 ? `${scene.id}:image` : `${scene.id}:image:${index}`,
      type: "image",
      startFrame: scene.startFrame + offset,
      durationInFrames: duration,
      layer: 0,
      sourceUrl: source.sourceUrl,
      text: source.title,
    });
    offset += duration;
  });

  return {
    ...lesson,
    scenes: lesson.scenes.map((item) => item.id === scene.id
      ? { ...item, data: { ...item.data, imageUrl: sources[0]?.sourceUrl } }
      : item),
    timeline: { clips: [...withoutSceneImages, ...imageClips] },
  };
}

function syncSceneTimeline(lesson: StudioLesson, scene: StudioScene): StudioLesson {
  const existing = lesson.timeline?.clips ?? createTimelineFromLegacy({ ...lesson, timeline: null }).clips;
  const textId = `${scene.id}:text`;
  const imageClips = existing
    .filter((clip) => isSceneImageClip(clip, scene.id))
    .sort((a, b) => a.startFrame - b.startFrame || a.id.localeCompare(b.id));
  if (scene.data.imageUrl && imageClips.length === 0) {
    return setSceneImageSources(lesson, scene, [{ sourceUrl: scene.data.imageUrl }]);
  }
  if (imageClips.length > 0) {
    const sources = imageClips.map((clip, index) => ({
      sourceUrl: index === 0 && scene.data.imageUrl ? scene.data.imageUrl : clip.sourceUrl || "",
      title: clip.text || undefined,
    })).filter((source) => source.sourceUrl);
    return setSceneImageSources(lesson, scene, sources);
  }

  const withoutSceneText = existing.filter((clip) => clip.id !== textId);
  const visualClip: StudioTimelineClip = {
    id: textId,
    type: "text",
    startFrame: scene.startFrame,
    durationInFrames: Math.max(1, scene.durationInFrames),
    layer: 0,
    text: scene.title,
    style: { color: "#ffffff", fontSize: 42, display: "flex", alignItems: "center", justifyContent: "center" },
  };
  return { ...lesson, timeline: { clips: [...withoutSceneText, visualClip] } };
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
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [leftPanelTab, setLeftPanelTab] = useState<"scenes" | "media" | "audio">("scenes");
  const [inspectorTab, setInspectorTab] = useState<"scene" | "image" | "audio">("scene");
  const [saving, setSaving] = useState(false);
  const [workflowGenerating, setWorkflowGenerating] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);

  const [audios, setAudios] = useState<AudioRecord[]>([]);
  const [comfyImages, setComfyImages] = useState<ImageRecord[]>([]);
  const [assetImages, setAssetImages] = useState<
    { id: string; name: string; filePath: string; url: string; fileType: string }[]
  >([]);
  const [mediaAssets, setMediaAssets] = useState<AssetItem[]>([]);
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
        const firstLesson = proj.lessons[0];
        const normalizedProject = firstLesson && !firstLesson.timeline
          ? { ...proj, lessons: proj.lessons.map((item, index) => index === 0 ? { ...item, timeline: createTimelineFromLegacy(item) } : item) }
          : proj;
        setProject(normalizedProject);
        const firstScene = firstLesson?.scenes[0];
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
    void listAssets()
      .then((items) => {
        const available = items.filter(
          (a) => !a.missing && ["image", "video", "audio"].includes(a.fileType),
        );
        setMediaAssets(available);
        setAssetImages(
          available
            .filter((a) => a.fileType === "image" || a.fileType === "video")
            .map((a) => ({
              id: a.id,
              name: a.name,
              filePath: a.filePath,
              url: getAssetUrl(a.filePath),
              fileType: a.fileType,
            }))
        );
      })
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

  const timeline = lesson?.timeline ?? { clips: [] };
  const totalFrames = useMemo(
    () => calculateTimelineDurationInFrames(timeline as Parameters<typeof calculateTimelineDurationInFrames>[0], lesson?.fps ?? 30),
    [timeline, lesson?.fps]
  );

  const selectedScene = useMemo(
    () => lesson?.scenes.find((s) => s.id === selectedSceneId) ?? lesson?.scenes[0] ?? null,
    [lesson, selectedSceneId]
  );

  const selectedTimelineClip = useMemo(
    () => timeline.clips.find((clip) => clip.id === selectedClipIds[0]) ?? null,
    [timeline, selectedClipIds]
  );

  const selectedSceneImages = useMemo(
    () => lesson && selectedScene ? getSceneImageClips(lesson, selectedScene) : [],
    [lesson, selectedScene]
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
    updateActiveLesson((l) => {
      const nextScene = updater(selectedScene);
      return syncSceneTimeline(
        { ...l, scenes: l.scenes.map((s) => (s.id === selectedScene.id ? nextScene : s)) },
        nextScene,
      );
    });
  };

  const updateSelectedSceneImages = (sources: SceneImageSource[]) => {
    if (!selectedScene) return;
    updateActiveLesson((currentLesson) => {
      const currentScene = currentLesson.scenes.find((scene) => scene.id === selectedScene.id);
      return currentScene ? setSceneImageSources(currentLesson, currentScene, sources) : currentLesson;
    });
  };

  const addSelectedSceneImage = (source: SceneImageSource) => {
    updateSelectedSceneImages([
      ...selectedSceneImages.map((clip) => ({ sourceUrl: clip.sourceUrl || "", title: clip.text || undefined })),
      source,
    ].filter((item) => item.sourceUrl));
  };

  const replaceSelectedSceneImage = (index: number, source: SceneImageSource) => {
    updateSelectedSceneImages(selectedSceneImages.map((clip, clipIndex) =>
      clipIndex === index ? source : { sourceUrl: clip.sourceUrl || "", title: clip.text || undefined }
    ).filter((item) => item.sourceUrl));
  };

  const removeSelectedSceneImage = (index: number) => {
    updateSelectedSceneImages(selectedSceneImages
      .filter((_, clipIndex) => clipIndex !== index)
      .map((clip) => ({ sourceUrl: clip.sourceUrl || "", title: clip.text || undefined })));
  };

  const moveSelectedSceneImage = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= selectedSceneImages.length) return;
    const sources = selectedSceneImages.map((clip) => ({ sourceUrl: clip.sourceUrl || "", title: clip.text || undefined }));
    [sources[index], sources[nextIndex]] = [sources[nextIndex], sources[index]];
    updateSelectedSceneImages(sources.filter((item) => item.sourceUrl));
  };

  const updateAudioTracks = (
    updater: (tracks: StudioAudioTrack[]) => StudioAudioTrack[]
  ) => {
    updateActiveLesson((l) => {
      const audioTracks = updater(l.audioTracks ?? []);
      return {
      ...l,
      audioTracks,
      timeline: {
        clips: [
          ...(l.timeline?.clips ?? []).filter((clip) => clip.type !== "audio"),
          ...audioTracks.map((track) => ({
            id: track.id,
            type: "audio" as const,
            startFrame: track.startFrame,
            durationInFrames: Math.max(1, track.clipDurationInFrames ?? Math.round(track.durationSeconds * l.fps)),
            layer: 1000,
            sourceUrl: track.url,
            sourceOffsetInFrames: track.trimStartFrame ?? 0,
            volume: track.volume,
          })),
        ],
      },
      };
    });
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

  const addTimelineClip = (media: { type: "image" | "video" | "audio"; sourceUrl: string; title: string }, startFrame: number) => {
    const clip: StudioTimelineClip = {
      id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: media.type,
      startFrame: Math.max(0, Math.round(startFrame)),
      durationInFrames: media.type === "audio" ? Math.max(1, Math.round((lesson?.fps ?? 30) * 4)) : Math.max(1, Math.round((lesson?.fps ?? 30) * 4)),
      layer: media.type === "audio" ? 1000 : 0,
      sourceUrl: media.sourceUrl,
      volume: media.type === "audio" ? 1 : undefined,
      text: media.title,
    };
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: [...(currentLesson.timeline?.clips ?? []), clip] } }));
  };

  const addLibraryAssetToTimeline = (asset: AssetItem) => {
    if (asset.fileType !== "image" && asset.fileType !== "video" && asset.fileType !== "audio") return;
    const type: "image" | "video" | "audio" = asset.fileType;
    const endFrame = timeline.clips.reduce(
      (end, clip) => Math.max(end, clip.startFrame + clip.durationInFrames),
      0,
    );
    addTimelineClip(
      {
        type,
        sourceUrl: asset.filePath,
        title: asset.name,
      },
      endFrame,
    );
  };

  const handleUploadLibraryAsset = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const supported = new Set([
      ".png", ".jpg", ".jpeg", ".webp", ".mp4", ".webm", ".mov",
      ".mp3", ".wav", ".ogg", ".flac",
    ]);
    if (!supported.has(extension) || file.size === 0) {
      setError("Choose a non-empty image, video, or audio file supported by the media library.");
      return;
    }
    try {
      const asset = await uploadAsset(file);
      if (asset.missing) throw new Error("The uploaded media asset is unavailable.");
      setMediaAssets((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
      if (asset.fileType === "image" || asset.fileType === "video") {
        setAssetImages((current) => [
          { id: asset.id, name: asset.name, filePath: asset.filePath, url: getAssetUrl(asset.filePath), fileType: asset.fileType },
          ...current.filter((item) => item.id !== asset.id),
        ]);
      }
      addLibraryAssetToTimeline(asset);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload media.");
    }
  };

  const moveTimelineClip = (clipId: string, startFrame: number) => {
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: (currentLesson.timeline?.clips ?? []).map((clip) => clip.id === clipId ? { ...clip, startFrame: Math.max(0, Math.round(startFrame)) } : clip) } }));
  };

  const resizeTimelineClip = (clipId: string, patch: { startFrame?: number; durationInFrames: number; sourceOffsetInFrames?: number }) => {
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: (currentLesson.timeline?.clips ?? []).map((clip) => clip.id === clipId ? { ...clip, ...patch, startFrame: patch.startFrame ?? clip.startFrame, durationInFrames: Math.max(1, Math.round(patch.durationInFrames)), sourceOffsetInFrames: patch.sourceOffsetInFrames ?? clip.sourceOffsetInFrames } : clip) } }));
  };

  const updateTimelineClip = (clipId: string, patch: Partial<StudioTimelineClip>) => {
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: (currentLesson.timeline?.clips ?? []).map((clip) => clip.id === clipId ? { ...clip, ...patch } : clip) } }));
  };

  const deleteTimelineClip = (clipId: string) => {
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: (currentLesson.timeline?.clips ?? []).filter((clip) => clip.id !== clipId) } }));
    setSelectedClipIds((ids) => ids.filter((id) => id !== clipId));
  };

  const selectTimelineClip = (clipId: string, additive: boolean) => {
    setSelectedClipIds((ids) => additive ? ids.includes(clipId) ? ids.filter((id) => id !== clipId) : [...ids, clipId] : [clipId]);
  };

  const addTextClip = (startFrame: number) => {
    const clip: StudioTimelineClip = { id: `text_${Date.now()}`, type: "text", startFrame, durationInFrames: Math.max(1, Math.round((lesson?.fps ?? 30) * 3)), layer: 2000, text: "Text" };
    updateActiveLesson((currentLesson) => ({ ...currentLesson, timeline: { clips: [...(currentLesson.timeline?.clips ?? []), clip] } }));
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
      updateActiveLesson((l) => {
        const nextLesson = { ...l, scenes, timeline: null };
        return { ...nextLesson, timeline: createTimelineFromLegacy(nextLesson) };
      });
      if (scenes[0]) setSelectedSceneId(scenes[0].id);
      setShowPlanner(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Phân cảnh thất bại.");
    } finally {
      setPlanning(false);
    }
  };

  const handleGenerateWorkflow = async () => {
    if (!lesson) return;
    const narratedScenes = lesson.scenes.filter((scene) => scene.narration.trim());
    if (!narratedScenes.length) {
      setError("Add approved narration to at least one scene before generating audio.");
      return;
    }

    setWorkflowGenerating(true);
    setError(null);
    try {
      const generatedTracks: StudioAudioTrack[] = [];
      const generatedCues: StudioLesson["subtitles"] = [];

      for (const scene of narratedScenes) {
        const audio = await synthesizeSpeech({
          text: scene.narration,
          lang_code: "a",
          voice: "af_heart",
          speed: 1,
          save_to_history: true,
          title: `${lesson.title} - ${scene.title}`,
        });
        if (!audio.audioId) {
          throw new Error(`Audio history record was not created for scene "${scene.title}".`);
        }

        const durationSeconds = audio.durationSeconds ?? scene.durationInFrames / lesson.fps;
        const audioUrl = getHistoryAudioUrl(`/history/${audio.audioId}/audio`);
        generatedTracks.push({
          id: `tts:${scene.id}`,
          assetId: audio.audioId,
          url: audioUrl,
          title: scene.title,
          durationSeconds,
          startFrame: scene.startFrame,
          volume: 1,
          trimStartFrame: 0,
          clipDurationInFrames: Math.max(1, Math.ceil(durationSeconds * lesson.fps)),
        });

        const transcript = await transcribeAudio({
          audio: new File([audio.blob], `${scene.id}.wav`, { type: "audio/wav" }),
          model_size: "tiny",
          language: "auto",
          device: "cpu",
          compute_type: "auto",
          word_timestamps: true,
          vad_filter: true,
        });
        generatedCues.push(
          ...getTranscriptSubtitleCues(
            transcript,
            scene.startFrame / lesson.fps,
          ),
        );
      }

      updateActiveLesson((currentLesson) => {
        const baseClips = currentLesson.timeline?.clips ?? createTimelineFromLegacy({ ...currentLesson, timeline: null }).clips;
        const preserved = baseClips.filter((clip) => !clip.id.startsWith("tts:") && !clip.id.startsWith("subtitle:"));
        const audioClips: StudioTimelineClip[] = generatedTracks.map((track) => ({
          id: track.id,
          type: "audio",
          startFrame: track.startFrame,
          durationInFrames: Math.max(1, track.clipDurationInFrames ?? Math.ceil(track.durationSeconds * currentLesson.fps)),
          layer: 1000,
          sourceUrl: track.url,
          sourceOffsetInFrames: track.trimStartFrame ?? 0,
          volume: track.volume,
        }));
        const subtitleClips: StudioTimelineClip[] = generatedCues.map((cue, index) => ({
          id: `subtitle:${index}`,
          type: "text",
          startFrame: Math.max(0, Math.floor(cue.start * currentLesson.fps)),
          durationInFrames: Math.max(1, Math.ceil((cue.end - cue.start) * currentLesson.fps)),
          layer: 2000,
          text: cue.text,
          style: { color: "#ffffff", fontSize: 28, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 32 },
        }));
        return { ...currentLesson, audioTracks: [...(currentLesson.audioTracks ?? []).filter((track) => !track.id.startsWith("tts:")), ...generatedTracks], subtitles: generatedCues, timeline: { clips: [...preserved, ...audioClips, ...subtitleClips] } };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio and subtitle generation failed.");
    } finally {
      setWorkflowGenerating(false);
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
          fileType: asset.fileType,
        },
        ...prev.filter((item) => item.id !== asset.id),
      ]);
      updateActiveLesson((currentLesson) => {
        const nextScene = currentLesson.scenes.find((scene) => scene.id === targetSceneId);
        if (!nextScene) return currentLesson;
        const updatedScene = { ...nextScene, data: { ...nextScene.data, imageUrl: asset.filePath } };
        return syncSceneTimeline(
          { ...currentLesson, scenes: currentLesson.scenes.map((scene) => scene.id === targetSceneId ? updatedScene : scene) },
          updatedScene,
        );
      });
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

  const playerProps =
    project && lesson
      ? {
          fps: lesson.fps,
          width: lesson.width,
          height: lesson.height,
          timeline: {
            clips: timeline.clips.map((clip) => ({
              ...clip,
              sourceOffsetInFrames: clip.sourceOffsetInFrames ?? 0,
              volume: clip.volume ?? 1,
              style: clip.style ?? {},
              sourceUrl: clip.sourceUrl
                ? clip.sourceUrl.startsWith("/assets/files/")
                  ? getAssetUrl(clip.sourceUrl)
                  : clip.sourceUrl.startsWith("/audio/files/")
                    ? resolveStudioAudioUrl(clip.sourceUrl)
                    : resolveSceneImageUrl(clip.sourceUrl)
                : clip.sourceUrl,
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
            Import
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
            disabled={workflowGenerating || saving}
            onClick={() => void handleGenerateWorkflow()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
          >
            {workflowGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {workflowGenerating ? "Generating audio…" : "Build audio & subtitles"}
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

          <div className="mb-3 grid shrink-0 grid-cols-3 rounded-lg bg-slate-950/70 p-1">
            {(["scenes", "media", "audio"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setLeftPanelTab(tab)} className={`rounded-md px-2 py-1.5 text-[11px] font-semibold capitalize ${leftPanelTab === tab ? "bg-sky-500/15 text-sky-300" : "text-slate-500 hover:text-slate-200"}`}>
                {tab}
              </button>
            ))}
          </div>

          {leftPanelTab === "media" ? (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2">
                <span className="text-[11px] text-slate-400">Media Library · drag to timeline</span>
                <label className="cursor-pointer rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700">
                  Import
                  <input type="file" accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.mp3,.wav,.ogg,.flac" onChange={(event) => void handleUploadLibraryAsset(event)} className="sr-only" />
                </label>
              </div>
              {!assetImagesLoading && mediaAssets.map((asset) => {
                const type = asset.fileType === "video" ? "video" : asset.fileType === "audio" ? "audio" : "image";
                return <button key={`library-${asset.id}`} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-media", JSON.stringify({ type, sourceUrl: asset.filePath, title: asset.name })); }} onClick={() => addLibraryAssetToTimeline(asset)} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-sky-400/40">
                  {type === "video" ? <video src={getAssetUrl(asset.filePath)} muted className="h-8 w-12 rounded object-cover" /> : type === "image" ? <img src={getAssetUrl(asset.filePath)} alt="" className="h-8 w-12 rounded object-cover" /> : <span className="flex h-8 w-12 items-center justify-center rounded bg-slate-800 text-[9px] uppercase text-slate-400">Audio</span>}
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{asset.name}</span>
                  <span className="text-[9px] uppercase text-slate-500">{type}</span>
                </button>;
              })}
              <p className="text-[11px] text-slate-500">Uploaded images and generated visuals</p>
              {assetImagesLoading ? <p className="text-xs text-slate-500">Loading media…</p> : assetImages.length === 0 ? <p className="rounded-lg border border-dashed border-slate-800 p-3 text-xs text-slate-500">No media assets yet.</p> : assetImages.map((asset) => <button key={asset.id} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-media", JSON.stringify({ type: asset.fileType === "video" ? "video" : "image", sourceUrl: asset.filePath, title: asset.name })); }} onClick={() => addTimelineClip({ type: asset.fileType === "video" ? "video" : "image", sourceUrl: asset.filePath, title: asset.name }, 0)} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-sky-400/40">{asset.fileType === "video" ? <video src={asset.url} muted className="h-10 w-14 rounded object-cover" /> : <img src={asset.url} alt="" className="h-10 w-14 rounded object-cover" />}<span className="min-w-0 truncate text-xs text-slate-200">{asset.name}</span></button>)}
              {comfyImages.map((image) => (
                <button key={image.id} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-media", JSON.stringify({ type: "image", sourceUrl: image.image_url, title: image.prompt })); }} onClick={() => updateSelectedScene((scene) => ({ ...scene, data: { ...scene.data, imageUrl: image.image_url } }))} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-indigo-400/40">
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
              component={TimelineComposition as unknown as ComponentType<Record<string, unknown>>}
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
          {selectedTimelineClip?.type === "text" ? (
            <section className="mb-4 space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Text Clip Inspector
              </h3>
              <label className="block text-[11px] text-slate-400">
                Content
                <textarea
                  aria-label="Timeline text content"
                  value={selectedTimelineClip.text ?? ""}
                  onChange={(e) => updateTimelineClip(selectedTimelineClip.id, { text: e.target.value })}
                  rows={3}
                  className="mt-1 w-full resize-y rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-400">
                  Color
                  <input
                    aria-label="Timeline text color"
                    type="color"
                    value={typeof selectedTimelineClip.style?.color === "string" ? selectedTimelineClip.style.color : "#ffffff"}
                    onChange={(e) => updateTimelineClip(selectedTimelineClip.id, { style: { ...selectedTimelineClip.style, color: e.target.value } })}
                    className="mt-1 h-8 w-full rounded border border-slate-800 bg-slate-950"
                  />
                </label>
                <label className="text-[11px] text-slate-400">
                  Font size
                  <input
                    aria-label="Timeline text font size"
                    type="number"
                    min={8}
                    max={240}
                    value={Number(selectedTimelineClip.style?.fontSize ?? 32)}
                    onChange={(e) => updateTimelineClip(selectedTimelineClip.id, { style: { ...selectedTimelineClip.style, fontSize: Number(e.target.value) } })}
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </label>
              </div>
            </section>
          ) : null}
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
                    Nhãn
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

              <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Scene images ({selectedSceneImages.length})
                  </span>
                  <span className="text-[10px] text-slate-500">Timeline order</span>
                </div>
                {selectedSceneImages.map((clip, index) => {
                  const currentSource = clip.sourceUrl || "";
                  return (
                    <div key={clip.id} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5">
                      <img src={resolveSceneImageUrl(currentSource)} alt="" className="h-9 w-14 rounded object-cover" />
                      <select
                        aria-label={`Replace scene image ${index + 1}`}
                        value={currentSource}
                        onChange={(event) => replaceSelectedSceneImage(index, { sourceUrl: event.target.value })}
                        className="min-w-0 flex-1 rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[10px] text-slate-200"
                      >
                        <option value={currentSource}>{clip.text || `Image ${index + 1}`}</option>
                        {assetImages.filter((asset) => asset.filePath !== currentSource).map((asset) => (
                          <option key={asset.id} value={asset.filePath}>{asset.name}</option>
                        ))}
                      </select>
                      <button type="button" aria-label={`Move scene image ${index + 1} up`} disabled={index === 0} onClick={() => moveSelectedSceneImage(index, -1)} className="text-slate-400 enabled:hover:text-white disabled:opacity-30"><ArrowUp className="h-3 w-3" /></button>
                      <button type="button" aria-label={`Move scene image ${index + 1} down`} disabled={index === selectedSceneImages.length - 1} onClick={() => moveSelectedSceneImage(index, 1)} className="text-slate-400 enabled:hover:text-white disabled:opacity-30"><ArrowDown className="h-3 w-3" /></button>
                      <button type="button" aria-label={`Remove scene image ${index + 1}`} onClick={() => removeSelectedSceneImage(index)} className="text-rose-300 hover:text-rose-200"><Trash2 className="h-3 w-3" /></button>
                    </div>
                  );
                })}
                {assetImages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {assetImages.map((asset) => (
                      <button key={asset.id} type="button" onClick={() => addSelectedSceneImage({ sourceUrl: asset.filePath, title: asset.name })} className="rounded border border-slate-700 px-2 py-1 text-[10px] text-sky-300 hover:border-sky-400/60">
                        + {asset.name}
                      </button>
                    ))}
                  </div>
                )}
              </section>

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
                    onClick={() => removeSelectedSceneImage(0)}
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
                  <label className="text-[11px] text-slate-400">Phụ đề(Subtitles)</label>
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
        <div className="max-h-[220px] overflow-x-auto overflow-y-hidden p-3">
          <GenericTimeline
            clips={timeline.clips}
            fps={lesson.fps}
            selectedClipIds={selectedClipIds}
            onSelectClip={selectTimelineClip}
            onMoveClip={moveTimelineClip}
            onResizeClip={resizeTimelineClip}
            onDeleteClip={deleteTimelineClip}
            onDropMedia={addTimelineClip}
            onAddText={addTextClip}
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
              placeholder={"Ý tưởng phân cảnh"}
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
