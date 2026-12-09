import { useEffect, useMemo, useState } from "react";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import type { DragEvent, PointerEvent as ReactPointerEvent } from "react";
import type { StudioTimelineClip } from "../../api";
import { AUDIO_TIMELINE_PIXELS_PER_SECOND } from "./audioClipEditing";

interface GenericTimelineProps {
  clips: StudioTimelineClip[];
  fps: number;
  selectedClipIds: string[];
  onSelectClip: (clipId: string, additive: boolean) => void;
  onMoveClip: (clipId: string, startFrame: number) => void;
  onResizeClip: (clipId: string, patch: { startFrame?: number; durationInFrames: number; sourceOffsetInFrames?: number }) => void;
  onDeleteClip: (clipId: string) => void;
  onDropMedia: (payload: { type: "image" | "video" | "audio"; sourceUrl: string; title: string }, startFrame: number) => void;
  onAddText: (startFrame: number) => void;
  showText?: boolean;
}

type Lane = "visual" | "audio" | "text";
const laneTypes: Record<Lane, StudioTimelineClip["type"][]> = { visual: ["image", "video"], audio: ["audio"], text: ["text"] };
const laneLabels: Record<Lane, string> = { visual: "VISUAL", audio: "AUDIO", text: "TEXT" };

export default function GenericTimeline({ clips, fps, selectedClipIds, onSelectClip, onMoveClip, onResizeClip, onDeleteClip, onDropMedia, onAddText, showText = true }: GenericTimelineProps) {
  void showText;
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [moving, setMoving] = useState<{ id: string; startX: number; startFrame: number } | null>(null);
  const [resizing, setResizing] = useState<{ id: string; startX: number; startFrame: number; duration: number; edge: "start" | "end" } | null>(null);
  const snap = (frame: number) => snapEnabled ? Math.round(frame / Math.max(1, Math.round(fps / 2))) * Math.max(1, Math.round(fps / 2)) : Math.round(frame);
  const frameAt = (clientX: number, left: number) => snap(((clientX - left) * Math.max(1, fps)) / AUDIO_TIMELINE_PIXELS_PER_SECOND);
  const duration = useMemo(() => Math.max(10, clips.reduce((end, clip) => Math.max(end, clip.startFrame + clip.durationInFrames), 0) / Math.max(1, fps)), [clips, fps]);
  const timelineWidth = duration * AUDIO_TIMELINE_PIXELS_PER_SECOND;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.key !== "Delete" && event.key !== "Backspace") || !selectedClipIds.length) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      selectedClipIds.forEach(onDeleteClip);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onDeleteClip, selectedClipIds]);

  const handleDrop = (event: DragEvent<HTMLDivElement>, lane: Lane) => {
    const raw = event.dataTransfer.getData("application/x-mystudio-media");
    if (!raw) return;
    event.preventDefault();
    try {
      const payload = JSON.parse(raw) as { type?: "image" | "video" | "audio"; sourceUrl?: string; title?: string };
      if (!payload.type || !payload.sourceUrl) return;
      if (!laneTypes[lane].includes(payload.type)) return;
      const laneRect = event.currentTarget.getBoundingClientRect();
      const timelineLeft = laneRect.left + 92;
      onDropMedia({ type: payload.type, sourceUrl: payload.sourceUrl, title: payload.title || payload.type }, frameAt(event.clientX, timelineLeft));
    } catch { /* Ignore malformed external drag data. */ }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>, clip: StudioTimelineClip) => {
    if (moving?.id === clip.id) onMoveClip(clip.id, Math.max(0, snap(clip.startFrame + ((event.clientX - moving.startX) * fps) / AUDIO_TIMELINE_PIXELS_PER_SECOND)));
    if (resizing?.id === clip.id) {
      const delta = snap(((event.clientX - resizing.startX) * fps) / AUDIO_TIMELINE_PIXELS_PER_SECOND);
      if (resizing.edge === "end") {
        onResizeClip(clip.id, { durationInFrames: Math.max(1, resizing.duration + delta) });
      } else {
        const endFrame = resizing.startFrame + resizing.duration;
        const nextStart = Math.max(0, Math.min(endFrame - 1, snap(resizing.startFrame + delta)));
        const startDelta = nextStart - resizing.startFrame;
        onResizeClip(clip.id, { startFrame: nextStart, durationInFrames: endFrame - nextStart, sourceOffsetInFrames: Math.max(0, (clip.sourceOffsetInFrames ?? 0) + startDelta) });
      }
    }
  };

  const renderLane = (lane: Lane) => {
    const laneClips = clips.filter((clip) => laneTypes[lane].includes(clip.type));
    return (
      <div key={lane} className="relative flex min-h-[4.25rem] border-b border-slate-800 last:border-b-0" onDragOver={(event) => { if (event.dataTransfer.types.includes("application/x-mystudio-media")) event.preventDefault(); }} onDrop={(event) => handleDrop(event, lane)}>
        <div className="sticky left-0 z-20 flex w-[92px] shrink-0 items-center border-r border-slate-800 bg-slate-950 px-3 text-[10px] font-semibold tracking-wide text-slate-400">{laneLabels[lane]}</div>
        <div className="relative flex-1" style={{ width: timelineWidth }}>
          {laneClips.map((clip) => {
            const left = clip.startFrame / Math.max(1, fps) * AUDIO_TIMELINE_PIXELS_PER_SECOND;
            const clipWidth = Math.max(4, clip.durationInFrames / Math.max(1, fps) * AUDIO_TIMELINE_PIXELS_PER_SECOND);
            const selected = selectedClipIds.includes(clip.id);
            return (
              <div key={clip.id} role="button" tabIndex={0} aria-label={`Timeline ${clip.type} ${clip.id}`} className={`group absolute inset-y-2 overflow-hidden border text-left ${selected ? "border-sky-300 bg-sky-500/20 ring-1 ring-sky-300/50" : "border-slate-700 bg-slate-800"}`} style={{ left, width: clipWidth, zIndex: clip.layer + 10 }} onClick={(event) => onSelectClip(clip.id, event.shiftKey)} onPointerDown={(event) => { if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return; onSelectClip(clip.id, event.shiftKey); event.currentTarget.setPointerCapture(event.pointerId); setMoving({ id: clip.id, startX: event.clientX, startFrame: clip.startFrame }); }} onPointerMove={(event) => handlePointerMove(event, clip)} onPointerUp={(event) => { setMoving(null); setResizing(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { setMoving(null); setResizing(null); }}>
                <div className="flex items-center gap-1 truncate px-2 py-1 text-[10px] text-slate-100"><GripVertical className="h-3 w-3 shrink-0" />{clip.type}</div>
                <div className="truncate px-2 text-[9px] text-slate-400">{clip.text || clip.sourceUrl || clip.id}</div>
                <button type="button" aria-label={`Delete ${clip.id}`} onClick={(event) => { event.stopPropagation(); onDeleteClip(clip.id); }} className={`absolute right-1 top-1 rounded p-0.5 ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}><Trash2 className="h-3 w-3 text-rose-300" /></button>
                <button type="button" aria-label={`Resize start ${clip.id}`} onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setResizing({ id: clip.id, startX: event.clientX, startFrame: clip.startFrame, duration: clip.durationInFrames, edge: "start" }); }} onPointerMove={(event) => handlePointerMove(event as unknown as ReactPointerEvent<HTMLDivElement>, clip)} onPointerUp={() => setResizing(null)} className="absolute inset-y-0 left-0 z-10 w-2 cursor-ew-resize bg-sky-300/20 opacity-0 group-hover:opacity-100" />
                <button type="button" aria-label={`Resize end ${clip.id}`} onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setResizing({ id: clip.id, startX: event.clientX, startFrame: clip.startFrame, duration: clip.durationInFrames, edge: "end" }); }} onPointerMove={(event) => handlePointerMove(event as unknown as ReactPointerEvent<HTMLDivElement>, clip)} onPointerUp={() => setResizing(null)} className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize bg-sky-300/20 opacity-0 group-hover:opacity-100" />
              </div>
            );
          })}
          {!laneClips.length && <span className="pointer-events-none absolute inset-0 flex items-center px-3 text-[10px] text-slate-600">Drop {lane === "visual" ? "image or video" : lane} here</span>}
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Timeline</h3><p className="mt-1 text-[10px] text-slate-500">Independent clips · gaps and overlaps are preserved</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => setSnapEnabled((value) => !value)} aria-pressed={snapEnabled} className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300">Snap {snapEnabled ? "ON" : "OFF"}</button><button type="button" onClick={() => onAddText(0)} className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300"><Plus className="h-3 w-3" /> Text</button><span className="text-[10px] text-slate-400">{duration.toFixed(1)}s · {fps} FPS</span></div></div>
      <div className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950"><div className="min-w-max" style={{ width: 92 + timelineWidth }}><div className="flex border-b border-slate-800 text-[9px] text-slate-500"><div className="sticky left-0 z-20 w-[92px] shrink-0 border-r border-slate-800 bg-slate-950 px-3 py-2">TIME</div><div className="relative h-7" style={{ width: timelineWidth }}>{Array.from({ length: Math.floor(duration / 5) + 1 }, (_, index) => <span key={index} className="absolute top-0 border-l border-slate-800 pl-1" style={{ left: index * 5 * AUDIO_TIMELINE_PIXELS_PER_SECOND }}>{`00:${String(index * 5).padStart(2, "0")}`}</span>)}</div></div>{renderLane("visual")}{renderLane("audio")}{renderLane("text")}</div></div>
    </section>
  );
}
