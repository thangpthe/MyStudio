import { ChangeEvent, useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Film, Loader2, Save, Upload } from "lucide-react";
import { Player } from "@remotion/player";
import {
  AssetItem,
  enqueueLectureRenderJob,
  getAssetUrl,
  getHistoryAudioUrl,
  getProject,
  listAssets,
  StudioLesson,
  StudioProject,
  StudioTimeline,
  StudioTimelineClip,
  updateProject,
  uploadAsset,
} from "../api";
import GenericTimeline from "../components/editor/GenericTimeline";
import { TimelineComposition } from "../../../remotion/src/TimelineComposition";
import { calculateTimelineDurationInFrames } from "../../../remotion/src/schema/timeline";

function legacyTimeline(lesson: StudioLesson): StudioTimeline {
  const clips: StudioTimelineClip[] = [];
  for (const scene of lesson.scenes ?? []) {
    if (scene.data.imageUrl) {
      clips.push({
        id: `${scene.id}:image`,
        type: "image",
        startFrame: scene.startFrame,
        durationInFrames: Math.max(1, scene.durationInFrames),
        layer: 0,
        sourceUrl: scene.data.imageUrl,
      });
    }
  }
  for (const track of lesson.audioTracks ?? []) {
    clips.push({
      id: track.id,
      type: "audio",
      startFrame: track.startFrame,
      durationInFrames: Math.max(1, track.clipDurationInFrames ?? Math.round(track.durationSeconds * lesson.fps)),
      layer: 1000,
      sourceUrl: track.url,
      sourceOffsetInFrames: track.trimStartFrame ?? 0,
      volume: track.volume,
    });
  }
  return { clips };
}

function sourceUrl(source: string | null | undefined): string | undefined {
  if (!source) return undefined;
  if (/^(?:https?:\/\/|data:)/i.test(source)) return source;
  if (source.startsWith("/assets/files/")) return getAssetUrl(source);
  if (source.startsWith("/audio/files/") || source.startsWith("/history/")) return getHistoryAudioUrl(source);
  return source;
}

const mediaTypes = new Set(["image", "video", "audio"]);

export default function TimelineEditorPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    Promise.all([getProject(projectId), listAssets()])
      .then(([loadedProject, loadedAssets]) => {
        const lessons = loadedProject.lessons.map((lesson, index) =>
          index === 0 && !lesson.timeline
            ? { ...lesson, timeline: legacyTimeline(lesson) }
            : lesson,
        );
        setProject({ ...loadedProject, lessons });
        setAssets(loadedAssets.filter((asset) => !asset.missing && mediaTypes.has(asset.fileType)));
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load editor."))
      .finally(() => setLoading(false));
  }, [projectId]);

  const lesson = project?.lessons[0] ?? null;
  const timeline = lesson?.timeline ?? { clips: [] };
  const totalFrames = useMemo(
    () => calculateTimelineDurationInFrames(timeline as Parameters<typeof calculateTimelineDurationInFrames>[0], lesson?.fps ?? 30),
    [lesson?.fps, timeline],
  );
  const previewStartFrame = useMemo(
    () => timeline.clips
      .filter((clip) => (clip.type === "image" || clip.type === "video") && clip.sourceUrl)
      .reduce((start, clip) => Math.min(start, clip.startFrame), totalFrames > 0 ? totalFrames - 1 : 0),
    [timeline.clips, totalFrames],
  );

  useEffect(() => {
    let cancelled = false;
    const readable = assets.filter((asset) => asset.fileType === "audio" || asset.fileType === "video");
    readable.forEach((asset) => {
      const media = document.createElement(asset.fileType === "audio" ? "audio" : "video");
      media.preload = "metadata";
      media.src = getAssetUrl(asset.filePath);
      media.onloadedmetadata = () => {
        if (!cancelled && Number.isFinite(media.duration) && media.duration > 0) {
          setDurations((current) => ({ ...current, [asset.id]: media.duration }));
        }
      };
    });
    return () => { cancelled = true; };
  }, [assets]);

  const updateTimeline = (updater: (current: StudioTimelineClip[]) => StudioTimelineClip[]) => {
    setProject((current) => {
      if (!current) return current;
      return {
        ...current,
        lessons: current.lessons.map((item, index) => index === 0
          ? { ...item, timeline: { clips: updater(item.timeline?.clips ?? []) } }
          : item),
      };
    });
  };

  const addClip = (media: { type: "image" | "video" | "audio"; sourceUrl: string; title: string }, startFrame: number) => {
    const asset = assets.find((item) => item.filePath === media.sourceUrl);
    const duration = asset && durations[asset.id] ? Math.ceil(durations[asset.id] * (lesson?.fps ?? 30)) : Math.round((lesson?.fps ?? 30) * 4);
    updateTimeline((clips) => [...clips, {
      id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: media.type,
      startFrame: Math.max(0, Math.round(startFrame)),
      durationInFrames: Math.max(1, duration),
      layer: media.type === "audio" ? 1000 : 0,
      sourceUrl: media.sourceUrl,
      sourceOffsetInFrames: 0,
      volume: media.type === "audio" ? 1 : undefined,
      text: media.title,
    }]);
  };

  const uploadToLibrary = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const asset = await uploadAsset(file);
      if (!mediaTypes.has(asset.fileType)) throw new Error("Only image, video, and audio assets are supported.");
      setAssets((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not import media.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!project) return;
    setSaving(true);
    setError(null);
    try {
      const savedProject = await updateProject(project.id, { lessons: project.lessons, versionNote: "Timeline editor save" });
      setProject((current) => current ? { ...current, currentVersion: savedProject.currentVersion, versions: savedProject.versions, updatedAt: savedProject.updatedAt } : current);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save project.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !lesson || !project) return <div className="flex min-h-72 items-center justify-center text-sm text-slate-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading timeline editor…</div>;

  const playerProps = {
    fps: lesson.fps,
    width: lesson.width,
    height: lesson.height,
    timeline: { clips: timeline.clips.map((clip) => ({ ...clip, sourceUrl: sourceUrl(clip.sourceUrl), sourceOffsetInFrames: clip.sourceOffsetInFrames ?? 0, volume: clip.volume ?? 1, style: clip.style ?? {} })) },
  };

  return <div className="flex h-[calc(100vh-3rem)] min-h-0 flex-col gap-3 overflow-hidden">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
      <div className="flex items-center gap-3"><button type="button" onClick={() => navigate("/projects")} className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:text-white"><ArrowLeft className="h-4 w-4" /></button><div><h1 className="text-base font-bold text-white">{project.name}</h1><p className="text-[11px] text-slate-400">Edit Video · timeline-first · {lesson.width}×{lesson.height} @ {lesson.fps}fps</p></div></div>
      <div className="flex gap-2"><button type="button" disabled={saving} onClick={() => void save()} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs text-slate-100"><Save className="h-3.5 w-3.5 text-sky-400" />{saved ? "Saved" : "Save"}</button><button type="button" onClick={() => void enqueueLectureRenderJob({ projectName: project.name, lesson })} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-3 py-1.5 text-xs font-semibold text-slate-950"><Film className="h-3.5 w-3.5" />Export MP4</button></div>
    </header>
    {error && <div role="alert" className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">{error}</div>}
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
      <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 p-3 lg:col-span-3"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Media Library</h2><p className="text-[10px] text-slate-500">Import here, then drag to a compatible lane.</p></div><label className="cursor-pointer rounded-lg bg-slate-800 px-2 py-1.5 text-[10px] text-slate-200"><Upload className="mr-1 inline h-3 w-3" />{uploading ? "Importing…" : "Import"}<input type="file" accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.mp3,.wav,.ogg,.flac" onChange={(event) => void uploadToLibrary(event)} className="sr-only" /></label></div><div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">{assets.length === 0 ? <p className="rounded-lg border border-dashed border-slate-800 p-3 text-xs text-slate-500">No media assets.</p> : assets.map((asset) => { const type = asset.fileType as "image" | "video" | "audio"; return <button key={asset.id} type="button" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-mystudio-media", JSON.stringify({ type, sourceUrl: asset.filePath, title: asset.name })); }} onClick={() => addClip({ type, sourceUrl: asset.filePath, title: asset.name }, totalFrames)} className="flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-left hover:border-sky-400/50">{type === "image" ? <img src={getAssetUrl(asset.filePath)} alt="" className="h-10 w-14 rounded object-cover" /> : type === "video" ? <video src={getAssetUrl(asset.filePath)} muted className="h-10 w-14 rounded object-cover" /> : <span className="flex h-10 w-14 items-center justify-center rounded bg-slate-800 text-[10px] uppercase text-slate-400">Audio</span>}<span className="min-w-0 flex-1 truncate text-xs text-slate-200">{asset.name}</span><span className="text-[9px] uppercase text-slate-500">{durations[asset.id] ? `${durations[asset.id].toFixed(1)}s` : type}</span></button>; })}</div></aside>
      <main className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-3 lg:col-span-9"><section className="flex shrink-0 items-center justify-between"><div><h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Preview</h2><p className="text-[10px] text-slate-500">Rendered from the same persisted timeline clips.</p></div><span className="text-[10px] text-slate-500">{(totalFrames / lesson.fps).toFixed(1)}s</span></section><div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950"><Player component={TimelineComposition as unknown as ComponentType<Record<string, unknown>>} inputProps={playerProps} durationInFrames={totalFrames} initialFrame={previewStartFrame} compositionWidth={lesson.width} compositionHeight={lesson.height} fps={lesson.fps} controls style={{ width: "100%", aspectRatio: "16 / 9" }} /></div><GenericTimeline clips={timeline.clips} fps={lesson.fps} selectedClipIds={selectedClipIds} onSelectClip={(id, additive) => setSelectedClipIds((ids) => additive ? ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] : [id])} onMoveClip={(id, startFrame) => updateTimeline((clips) => clips.map((clip) => clip.id === id ? { ...clip, startFrame: Math.max(0, Math.round(startFrame)) } : clip))} onResizeClip={(id, patch) => updateTimeline((clips) => clips.map((clip) => clip.id === id ? { ...clip, ...patch, startFrame: Math.max(0, Math.round(patch.startFrame ?? clip.startFrame)), durationInFrames: Math.max(1, Math.round(patch.durationInFrames)) } : clip))} onDeleteClip={(id) => { updateTimeline((clips) => clips.filter((clip) => clip.id !== id)); setSelectedClipIds((ids) => ids.filter((item) => item !== id)); }} onDropMedia={addClip} onAddText={() => undefined} showText={false} /></main>
    </div>
  </div>;
}
