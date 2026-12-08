
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  GripVertical,
  Image as ImageIcon,
  Music2,
  Scissors,
} from "lucide-react";
import type { StudioAudioTrack, StudioScene } from "../../api";
import {
  AUDIO_TIMELINE_PIXELS_PER_SECOND,
  audioClipDurationInFrames,
  audioClipSourceRange,
  audioFrameFromPointer,
  type AudioClipTimingPatch,
  trimAudioClipEnd,
  trimAudioClipStart,
} from "./audioClipEditing";

interface SceneTimelineProps {
  scenes: StudioScene[];
  audioTracks: StudioAudioTrack[];
  fps: number;
  selectedSceneId: string;
  selectedAudioTrackId: string | null;
  onSelectScene: (sceneId: string) => void;
  onSelectAudioTrack: (trackId: string) => void;
  onReorderScenes: (fromIndex: number, toIndex: number) => void;
  onMoveAudioTrack: (trackId: string, startFrame: number) => void;
  onTrimAudioTrack: (trackId: string, patch: AudioClipTimingPatch) => void;
  onSplitAudioTrack: (trackId: string, splitFrame: number) => void;
  onMoveScene: (sceneId: string, startFrame: number) => void;
  onResizeScene: (sceneId: string, durationInFrames: number) => void;
  onDropImage: (image: { imageUrl: string; title: string }, startFrame: number) => void;
}

const LABEL_WIDTH = 104;

interface AudioDragState {
  trackId: string;
  pointerOffsetX: number;
  previewStartFrame: number;
}

interface AudioTrimState {
  track: StudioAudioTrack;
  edge: "start" | "end";
  pointerId: number;
  pointerStartX: number;
  preview: AudioClipTimingPatch;
}

interface SplitSelection {
  trackId: string;
  frame: number;
}

export function sceneClipGeometry(
  startFrame: number,
  durationInFrames: number,
  fps: number
): { left: number; width: number } {
  const safeFps = Math.max(1, fps);
  return {
    left: Math.max(0, startFrame) / safeFps * AUDIO_TIMELINE_PIXELS_PER_SECOND,
    width: Math.max(1, durationInFrames) / safeFps * AUDIO_TIMELINE_PIXELS_PER_SECOND,
  };
}

interface SceneMoveState {
  sceneId: string;
  pointerId: number;
  pointerStartX: number;
  startFrame: number;
}

interface SceneResizeState {
  sceneId: string;
  pointerId: number;
  pointerStartX: number;
  durationInFrames: number;
}

export function audioStartFrameFromPointer(
  pointerX: number,
  laneLeft: number,
  pointerOffsetX: number,
  fps: number
): number {
  const offsetPx = Math.max(0, pointerX - laneLeft - pointerOffsetX);
  return audioFrameFromPointer(laneLeft + offsetPx, laneLeft, fps);
}

export default function SceneTimeline({
  scenes,
  audioTracks,
  fps,
  selectedSceneId,
  selectedAudioTrackId,
  onSelectScene,
  onSelectAudioTrack,
  onReorderScenes,
  onMoveAudioTrack,
  onTrimAudioTrack,
  onSplitAudioTrack,
  onMoveScene,
  onResizeScene,
  onDropImage,
}: SceneTimelineProps) {
  const [draggingSceneId, setDraggingSceneId] = useState<string | null>(null);
  const [audioDrag, setAudioDrag] = useState<AudioDragState | null>(null);
  const [audioTrim, setAudioTrim] = useState<AudioTrimState | null>(null);
  const [splitSelection, setSplitSelection] =
    useState<SplitSelection | null>(null);
  const [sceneInsertionIndex, setSceneInsertionIndex] = useState<number | null>(
    null
  );
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [sceneMove, setSceneMove] = useState<SceneMoveState | null>(null);
  const [sceneResize, setSceneResize] = useState<SceneResizeState | null>(null);
  const suppressSceneClickRef = useRef(false);
  const suppressAudioClickRef = useRef(false);
  const audioClipRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (!selectedAudioTrackId) return;
    audioClipRefs.current
      .get(selectedAudioTrackId)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedAudioTrackId]);

  const sceneClips = useMemo(() => {
    return scenes.map((scene, index) => {
      const duration = Math.max(1, scene.durationInFrames) / fps;
      const geometry = sceneClipGeometry(scene.startFrame, scene.durationInFrames, fps);
      const clip = {
        scene,
        index,
        startSeconds: Math.max(0, scene.startFrame) / Math.max(1, fps),
        left: geometry.left,
        durationSeconds: duration,
        width: geometry.width,
      };

      return clip;
    });
  }, [scenes, fps]);

  const totalDuration = useMemo(() => {
    const sceneDuration = scenes.reduce(
      (max, scene) => Math.max(max, (Math.max(0, scene.startFrame) + Math.max(1, scene.durationInFrames)) / Math.max(1, fps)),
      0
    );

    const audioDuration = audioTracks.reduce(
      (max, track) =>
        Math.max(
          max,
          track.startFrame / fps +
            audioClipDurationInFrames(track, fps) / Math.max(1, fps)
        ),
      0
    );

    return Math.max(10, sceneDuration, audioDuration);
  }, [scenes, audioTracks, fps]);

  const sceneTrackWidth = useMemo(
    () => sceneClips.reduce((max, clip) => Math.max(max, clip.startSeconds * AUDIO_TIMELINE_PIXELS_PER_SECOND + clip.width), 0),
    [sceneClips]
  );

  const frameFromPointer = (clientX: number, laneLeft: number) => {
    const raw = Math.max(0, Math.round(((clientX - laneLeft) * Math.max(1, fps)) / AUDIO_TIMELINE_PIXELS_PER_SECOND));
    return snapEnabled ? Math.round(raw / Math.max(1, Math.round(fps / 2))) * Math.max(1, Math.round(fps / 2)) : raw;
  };

  const timelineWidth = useMemo(
    () =>
      Math.max(
        totalDuration * AUDIO_TIMELINE_PIXELS_PER_SECOND,
        sceneTrackWidth
      ),
    [sceneTrackWidth, totalDuration]
  );

  const rulerTicks = useMemo(
    () =>
      Array.from(
        { length: Math.floor(totalDuration / 5) + 1 },
        (_, index) => index * 5
      ),
    [totalDuration]
  );

  const handleSceneDragStart = (
    event: DragEvent<HTMLDivElement>,
    sceneId: string
  ) => {
    setDraggingSceneId(sceneId);
    suppressSceneClickRef.current = true;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-mystudio-scene", sceneId);
  };

  const getSceneInsertionIndex = (
    event: DragEvent<HTMLDivElement>,
    targetIndex: number
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return targetIndex + (event.clientX >= rect.left + rect.width / 2 ? 1 : 0);
  };

  const handleSceneDragOver = (
    event: DragEvent<HTMLDivElement>,
    targetIndex: number
  ) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    const sourceIndex = scenes.findIndex(
      (scene) => scene.id === draggingSceneId
    );
    if (sourceIndex < 0) return;

    const insertionIndex = getSceneInsertionIndex(event, targetIndex);
    const destinationIndex =
      insertionIndex > sourceIndex ? insertionIndex - 1 : insertionIndex;
    setSceneInsertionIndex(
      destinationIndex === sourceIndex ? null : insertionIndex
    );
  };

  const handleSceneDrop = (
    event: DragEvent<HTMLDivElement>,
    targetIndex: number
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const sceneId = event.dataTransfer.getData(
      "application/x-mystudio-scene"
    );

    const sourceIndex = scenes.findIndex((scene) => scene.id === sceneId);
    const insertionIndex = getSceneInsertionIndex(event, targetIndex);
    const destinationIndex =
      insertionIndex > sourceIndex ? insertionIndex - 1 : insertionIndex;

    if (sourceIndex >= 0 && sourceIndex !== destinationIndex) {
      onReorderScenes(sourceIndex, destinationIndex);
    }

    setDraggingSceneId(null);
    setSceneInsertionIndex(null);
  };

  const handleAudioDragStart = (
    event: DragEvent<HTMLDivElement>,
    track: StudioAudioTrack
  ) => {
    onSelectAudioTrack(track.id);
    suppressAudioClickRef.current = true;
    const clipRect = event.currentTarget.getBoundingClientRect();
    setAudioDrag({
      trackId: track.id,
      pointerOffsetX: Math.max(
        0,
        Math.min(clipRect.width, event.clientX - clipRect.left)
      ),
      previewStartFrame: track.startFrame,
    });
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-mystudio-audio", track.id);
  };

  const getAudioTrimPreview = (
    state: AudioTrimState,
    pointerX: number
  ): AudioClipTimingPatch | null => {
    const deltaFrames = Math.round(
      ((pointerX - state.pointerStartX) * Math.max(1, fps)) /
        AUDIO_TIMELINE_PIXELS_PER_SECOND
    );
    if (state.edge === "start") {
      return trimAudioClipStart(
        state.track,
        state.track.startFrame + deltaFrames,
        fps
      );
    }

    return trimAudioClipEnd(
      state.track,
      state.track.startFrame +
        audioClipDurationInFrames(state.track, fps) +
        deltaFrames,
      fps
    );
  };

  const handleAudioTrimStart = (
    event: ReactPointerEvent<HTMLButtonElement>,
    track: StudioAudioTrack,
    edge: AudioTrimState["edge"]
  ) => {
    event.preventDefault();
    event.stopPropagation();
    onSelectAudioTrack(track.id);
    const duration = audioClipDurationInFrames(track, fps);
    if (duration < 1) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setAudioTrim({
      track,
      edge,
      pointerId: event.pointerId,
      pointerStartX: event.clientX,
      preview: {
        startFrame: track.startFrame,
        trimStartFrame: Math.max(0, track.trimStartFrame ?? 0),
        clipDurationInFrames: duration,
      },
    });
  };

  const handleAudioTrimMove = (
    event: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (!audioTrim || audioTrim.pointerId !== event.pointerId) return;
    const preview = getAudioTrimPreview(audioTrim, event.clientX);
    if (preview) setAudioTrim({ ...audioTrim, preview });
  };

  const handleAudioTrimEnd = (
    event: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (!audioTrim || audioTrim.pointerId !== event.pointerId) return;
    const patch = getAudioTrimPreview(audioTrim, event.clientX);
    if (patch) onTrimAudioTrack(audioTrim.track.id, patch);
    setAudioTrim(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleAudioClipClick = (
    event: ReactMouseEvent<HTMLDivElement>,
    track: StudioAudioTrack
  ) => {
    if (suppressAudioClickRef.current) {
      suppressAudioClickRef.current = false;
      return;
    }
    onSelectAudioTrack(track.id);
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))
    );
    const duration = audioClipDurationInFrames(track, fps);
    setSplitSelection({
      trackId: track.id,
      frame: track.startFrame + Math.round(duration * ratio),
    });
  };

  const handleAudioClipKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    trackId: string
  ) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelectAudioTrack(trackId);
  };

  const handleSplitAudioTrack = (track: StudioAudioTrack) => {
    if (splitSelection?.trackId !== track.id) return;
    const duration = audioClipDurationInFrames(track, fps);
    if (
      splitSelection.frame <= track.startFrame ||
      splitSelection.frame >= track.startFrame + duration
    ) {
      return;
    }
    onSplitAudioTrack(track.id, splitSelection.frame);
    setSplitSelection(null);
  };

  const handleAudioDragOver = (
    event: DragEvent<HTMLDivElement>,
    trackId: string
  ) => {
    if (!audioDrag || audioDrag.trackId !== trackId) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    const laneRect = event.currentTarget.getBoundingClientRect();
    const previewStartFrame = audioStartFrameFromPointer(
      event.clientX,
      laneRect.left,
      audioDrag.pointerOffsetX,
      fps
    );
    setAudioDrag((current) =>
      current?.trackId === trackId &&
      current.previewStartFrame !== previewStartFrame
        ? { ...current, previewStartFrame }
        : current
    );
  };

  const handleImageDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("application/x-mystudio-image")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    const raw = event.dataTransfer.getData("application/x-mystudio-image");
    if (!raw) return;
    event.preventDefault();
    try {
      const image = JSON.parse(raw) as { imageUrl?: string; title?: string };
      if (!image.imageUrl) return;
      const rect = event.currentTarget.getBoundingClientRect();
      onDropImage({ imageUrl: image.imageUrl, title: image.title || "Image" }, frameFromPointer(event.clientX, rect.left));
    } catch {
      // Ignore malformed external drag payloads.
    }
  };

  const handleSceneMoveStart = (event: ReactPointerEvent<HTMLElement>, scene: StudioScene) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.button !== 0 || !target?.closest("[data-scene-move-handle]") || target.closest("[data-scene-resize-handle]")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSceneMove({ sceneId: scene.id, pointerId: event.pointerId, pointerStartX: event.clientX, startFrame: Math.max(0, scene.startFrame) });
  };

  const handleSceneMove = (event: ReactPointerEvent<HTMLDivElement>, laneLeft: number) => {
    if (!sceneMove || sceneMove.pointerId !== event.pointerId) return;
    const delta = frameFromPointer(event.clientX, laneLeft) - frameFromPointer(sceneMove.pointerStartX, laneLeft);
    onMoveScene(sceneMove.sceneId, Math.max(0, sceneMove.startFrame + delta));
  };

  const handleSceneMoveEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!sceneMove || sceneMove.pointerId !== event.pointerId) return;
    setSceneMove(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleSceneResizeStart = (event: ReactPointerEvent<HTMLButtonElement>, scene: StudioScene) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSceneResize({ sceneId: scene.id, pointerId: event.pointerId, pointerStartX: event.clientX, durationInFrames: Math.max(1, scene.durationInFrames) });
  };

  const handleSceneResizeMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!sceneResize || sceneResize.pointerId !== event.pointerId) return;
    const delta = Math.round(((event.clientX - sceneResize.pointerStartX) * Math.max(1, fps)) / AUDIO_TIMELINE_PIXELS_PER_SECOND);
    const next = Math.max(Math.round(fps / 2), sceneResize.durationInFrames + delta);
    onResizeScene(sceneResize.sceneId, snapEnabled ? Math.round(next / Math.max(1, Math.round(fps / 2))) * Math.max(1, Math.round(fps / 2)) : next);
  };

  const handleSceneResizeEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!sceneResize || sceneResize.pointerId !== event.pointerId) return;
    setSceneResize(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleAudioDrop = (
    event: DragEvent<HTMLDivElement>,
    trackId: string
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const draggedTrackId = event.dataTransfer.getData(
      "application/x-mystudio-audio"
    );

    if (
      !audioDrag ||
      audioDrag.trackId !== trackId ||
      (draggedTrackId && draggedTrackId !== trackId)
    ) {
      return;
    }

    const laneRect = event.currentTarget.getBoundingClientRect();
    const startFrame = audioStartFrameFromPointer(
      event.clientX,
      laneRect.left,
      audioDrag.pointerOffsetX,
      fps
    );
    onMoveAudioTrack(trackId, startFrame);
    setAudioDrag(null);
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Timeline
          </h3>
          <p className="text-[10px] text-slate-500 mt-1">
            Kéo Scene để đổi thứ tự. Kéo audio để di chuyển, kéo cạnh để trim;
            nhấp clip rồi dùng ✂ để tách.
          </p>
        </div>

        <span className="text-[10px] text-slate-400">
          {totalDuration.toFixed(1)}s • {fps} FPS
        </span>
        <button type="button" onClick={() => setSnapEnabled((value) => !value)} aria-pressed={snapEnabled} className={`rounded-md border px-2 py-1 text-[10px] font-semibold ${snapEnabled ? "border-sky-400/50 bg-sky-500/15 text-sky-200" : "border-slate-700 text-slate-500"}`}>
          Snap {snapEnabled ? "ON" : "OFF"}
        </button>
      </div>

      <div className="max-h-112 overflow-auto overscroll-contain rounded-xl border border-slate-800 bg-slate-950">
        <div
          className="min-w-max"
          style={{ width: LABEL_WIDTH + timelineWidth }}
        >
          {/* Time ruler */}
          <div className="sticky top-0 z-30 flex border-b border-slate-800 bg-slate-950">
            <div
              className="sticky left-0 z-20 shrink-0 border-r border-slate-800 bg-slate-950 px-3 py-2 text-[10px] text-slate-500"
              style={{ width: LABEL_WIDTH }}
            >
              THỜI GIAN
            </div>

            <div
              className="relative h-8"
              style={{ width: timelineWidth }}
            >
              {rulerTicks.map((second) => (
                <div
                  key={second}
                  className="absolute top-0 h-full border-l border-slate-800"
                  style={{
                    left: second * AUDIO_TIMELINE_PIXELS_PER_SECOND,
                  }}
                >
                  <span className="pl-1 text-[9px] text-slate-500">
                    {`00:${String(second).padStart(2, "0")}`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Scene track */}
          <div className="flex border-b border-slate-800">
            <div
              className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-slate-800 bg-slate-950 px-3 py-3"
              style={{ width: LABEL_WIDTH }}
            >
              <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
              <span className="text-[10px] font-semibold text-slate-300">
                SCENE
              </span>
            </div>

            <div
              className="relative min-h-[4.25rem] py-2"
              style={{ width: timelineWidth }}
              onDragOver={handleImageDragOver}
              onDrop={handleImageDrop}
            >
              {sceneClips.length === 0 ? (
                <div className="pointer-events-none absolute inset-0 flex items-center px-3 text-[10px] text-slate-500">
                  No scenes yet. Add a scene to begin.
                </div>
              ) : (
                sceneClips.map((clip) => {
                  const active = clip.scene.id === selectedSceneId;
                  const hasImage = Boolean(clip.scene.data.imageUrl);
                  const showInsertionBefore =
                    sceneInsertionIndex === clip.index;
                  const showInsertionAfter =
                    clip.index === scenes.length - 1 &&
                    sceneInsertionIndex === scenes.length;

                  return (
                    <div
                      key={clip.scene.id}
                      draggable
                      onDragStart={(event) =>
                        handleSceneDragStart(event, clip.scene.id)
                      }
                      onDragOver={(event) =>
                        handleSceneDragOver(event, clip.index)
                      }
                      onDrop={(event) =>
                        handleSceneDrop(event, clip.index)
                      }
                      onDragEnd={() => {
                        setDraggingSceneId(null);
                        setSceneInsertionIndex(null);
                      }}
                      onPointerDown={() => {
                        if (draggingSceneId === null) {
                          suppressSceneClickRef.current = false;
                        }
                      }}
                      onPointerDownCapture={(event) => handleSceneMoveStart(event, clip.scene)}
                      onPointerMove={(event) => {
                        const lane = event.currentTarget.parentElement;
                        if (lane) handleSceneMove(event, lane.getBoundingClientRect().left);
                      }}
                      onPointerUp={handleSceneMoveEnd}
                      onPointerCancel={handleSceneMoveEnd}
                      onClick={() => {
                        if (suppressSceneClickRef.current) {
                          suppressSceneClickRef.current = false;
                          return;
                        }
                        onSelectScene(clip.scene.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelectScene(clip.scene.id);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-pressed={active}
                      aria-label={`Scene ${clip.index + 1}: ${clip.scene.title}`}
                      title={`${clip.scene.title} • ${clip.durationSeconds.toFixed(1)}s`}
                      className={`group relative h-17 shrink-0 overflow-hidden rounded-none border text-left transition ${
                        active
                          ? "border-sky-400 bg-sky-500/20 ring-1 ring-sky-400/40"
                          : "border-slate-700 bg-slate-800 hover:border-slate-500"
                      } ${
                        draggingSceneId === clip.scene.id
                          ? "opacity-40"
                          : "opacity-100"
                      } cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300`}
                      style={{ width: clip.width, left: clip.left, position: "absolute" }}
                    >
                      {hasImage && (
                        <div
                          className="absolute inset-0 bg-cover bg-center opacity-20"
                          style={{
                            backgroundImage: `url("${clip.scene.data.imageUrl}")`,
                          }}
                        />
                      )}

                      {(showInsertionBefore || showInsertionAfter) && (
                        <>
                          <span
                            aria-hidden="true"
                            className={`absolute inset-y-0 z-20 w-1 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.9)] ${
                              showInsertionBefore ? "left-0" : "right-0"
                            }`}
                          />
                          <span
                            aria-hidden="true"
                            className={`absolute top-1 z-20 rounded bg-amber-300 px-1 py-0.5 text-[8px] font-bold leading-none text-slate-950 ${
                              showInsertionBefore ? "left-1" : "right-1"
                            }`}
                          >
                            DROP
                          </span>
                        </>
                      )}

                      <div className="relative flex h-full flex-col justify-between p-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] font-semibold text-white">
                            {clip.index + 1}. {clip.scene.title}
                          </span>
                          <button type="button" data-scene-move-handle="true" aria-label={`Move ${clip.scene.title}`} className="cursor-grab rounded text-slate-400 opacity-60 hover:text-white">
                            <GripVertical className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] text-sky-200">
                            {clip.durationSeconds.toFixed(1)}s
                          </span>
                          <span className="text-[9px] text-slate-400">
                            {hasImage ? "Có ảnh" : "Chưa có ảnh"}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-scene-resize-handle="true"
                        aria-label={`Resize ${clip.scene.title}`}
                        className="absolute inset-y-0 right-0 z-30 w-2 cursor-ew-resize bg-sky-300/20 opacity-0 transition group-hover:opacity-100"
                        onPointerDown={(event) => handleSceneResizeStart(event, clip.scene)}
                        onPointerMove={handleSceneResizeMove}
                        onPointerUp={handleSceneResizeEnd}
                        onPointerCancel={handleSceneResizeEnd}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Audio tracks */}
          {audioTracks.length === 0 ? (
            <div className="flex border-b border-slate-800">
              <div
                className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-slate-800 bg-slate-950 px-3 py-3"
                style={{ width: LABEL_WIDTH }}
              >
                <Music2 className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-[10px] font-semibold text-slate-300">
                  AUDIO
                </span>
              </div>
              <div className="flex items-center px-3 py-3">
                <span className="text-[10px] text-slate-600">
                  Chưa có audio trong timeline
                </span>
              </div>
            </div>
          ) : (
            audioTracks.map((track, index) => {
              const isDragging = audioDrag?.trackId === track.id;
              const trimPreview =
                audioTrim?.track.id === track.id ? audioTrim.preview : null;
              const isTrimming = trimPreview !== null;
              const startFrame = trimPreview
                ? trimPreview.startFrame
                : isDragging
                  ? audioDrag.previewStartFrame
                  : track.startFrame;
              const durationInFrames = isTrimming
                ? trimPreview?.clipDurationInFrames ?? 0
                : audioClipDurationInFrames(track, fps);
              const displayedTrimStart = isTrimming
                ? trimPreview?.trimStartFrame ?? 0
                : Math.max(0, track.trimStartFrame ?? 0);
              const sourceRange = audioClipSourceRange(track, fps);
              const startSeconds = startFrame / fps;
              const left = startSeconds * AUDIO_TIMELINE_PIXELS_PER_SECOND;
              const width =
                (durationInFrames / Math.max(1, fps)) *
                AUDIO_TIMELINE_PIXELS_PER_SECOND;
              const isSelected = selectedAudioTrackId === track.id;
              const isSplitSelected = splitSelection?.trackId === track.id;
              const splitOffsetFrames = isSplitSelected
                ? splitSelection.frame - startFrame
                : -1;
              const canSplit =
                isSplitSelected &&
                splitOffsetFrames > 0 &&
                splitOffsetFrames < durationInFrames;
              const splitMarkerLeft =
                (splitOffsetFrames / Math.max(1, durationInFrames)) * width;

              return (
                <div
                  key={track.id}
                  className="flex border-b border-slate-800 last:border-b-0"
                >
                  <div
                    className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-slate-800 bg-slate-950 px-3 py-3"
                    style={{ width: LABEL_WIDTH }}
                  >
                    <Music2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="truncate text-[10px] font-semibold text-slate-300">
                      AUDIO {index + 1}
                    </span>
                    {isSplitSelected && (
                      <button
                        type="button"
                        disabled={!canSplit}
                        onClick={() => handleSplitAudioTrack(track)}
                        className="rounded p-1 text-amber-300 hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={`Split ${track.title} at frame ${splitSelection.frame}`}
                        title={
                          canSplit
                            ? `Split at ${(splitSelection.frame / fps).toFixed(2)}s`
                            : "Select a point inside the clip to split"
                        }
                      >
                        <Scissors className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div
                    data-audio-track-id={track.id}
                    className="relative h-13.5"
                    style={{ width: timelineWidth }}
                    onDragOver={(event) =>
                      handleAudioDragOver(event, track.id)
                    }
                    onDrop={(event) => handleAudioDrop(event, track.id)}
                  >
                    <div
                      ref={(element) => {
                        if (element) audioClipRefs.current.set(track.id, element);
                        else audioClipRefs.current.delete(track.id);
                      }}
                      draggable
                      onDragStart={(event) => {
                        if (audioTrim) {
                          event.preventDefault();
                          return;
                        }
                        handleAudioDragStart(event, track);
                      }}
                      onDragEnd={() => {
                        setAudioDrag(null);
                        window.setTimeout(
                          () => (suppressAudioClickRef.current = false),
                          0
                        );
                      }}
                      onClick={(event) => handleAudioClipClick(event, track)}
                      onKeyDown={(event) =>
                        handleAudioClipKeyDown(event, track.id)
                      }
                      title={`${track.title} • Bắt đầu: ${startSeconds.toFixed(2)}s • Clip: ${(durationInFrames / fps).toFixed(1)}s • Offset: ${(displayedTrimStart / fps).toFixed(2)}s${sourceRange.isEdited ? " • Edited source range" : ""}`}
                      aria-label={`Audio clip ${track.title} starting at ${startSeconds.toFixed(2)} seconds, duration ${(durationInFrames / fps).toFixed(2)} seconds`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      className={`absolute top-2 h-9 cursor-grab overflow-visible rounded-lg active:cursor-grabbing ${
                        isDragging || isTrimming
                          ? "z-30 ring-2 ring-amber-300/80 shadow-lg"
                          : isSelected
                            ? "z-10 ring-2 ring-violet-300 ring-offset-1 ring-offset-slate-950"
                            : "z-0"
                      }`}
                      style={{
                        left,
                        width,
                      }}
                    >
                      <div
                        className={`absolute inset-0 overflow-hidden rounded-lg border ${
                          isDragging || isTrimming
                            ? "border-amber-300 bg-emerald-500/30"
                            : isSelected
                              ? "border-violet-200 bg-emerald-500/30"
                              : "border-emerald-500/40 bg-emerald-500/20"
                        }`}
                      >
                        {width >= 38 && (
                          <div className="flex h-full min-w-0 items-center gap-1.5 px-2 pb-1 pointer-events-none">
                            <GripVertical className="h-3 w-3 shrink-0 text-emerald-300" />
                            <span className="min-w-0 truncate text-[10px] font-medium text-emerald-100">
                              {track.title}
                            </span>
                            {sourceRange.isEdited && width >= 112 && (
                              <span className="shrink-0 rounded bg-slate-950/60 px-1 py-0.5 text-[8px] font-semibold uppercase text-amber-200">
                                Edited
                              </span>
                            )}
                          </div>
                        )}
                        {width >= 112 && (
                          <span className="pointer-events-none absolute bottom-1 left-2 right-2 truncate text-[9px] text-emerald-100">
                            {startSeconds.toFixed(1)}s ·{" "}
                            {(durationInFrames / fps).toFixed(1)}s · offset{" "}
                            {(displayedTrimStart / fps).toFixed(1)}s
                          </span>
                        )}
                        {sourceRange.isEdited && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2 right-2 top-0.5 h-1 rounded bg-slate-950/70"
                            title={`Source offset ${(displayedTrimStart / fps).toFixed(2)}s; clip ${(durationInFrames / fps).toFixed(2)}s of ${track.durationSeconds.toFixed(2)}s`}
                          >
                            <span
                              className="absolute inset-y-0 rounded bg-emerald-200"
                              style={{
                                left: `${sourceRange.offsetPercent}%`,
                                width: `${sourceRange.durationPercent}%`,
                              }}
                            />
                          </span>
                        )}
                        {isSplitSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 z-10 w-0.5 bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]"
                            style={{ left: splitMarkerLeft }}
                          />
                        )}
                      </div>
                      <button
                        type="button"
                        data-audio-trim-handle="start"
                        draggable={false}
                        onDragStart={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onPointerDown={(event) =>
                          handleAudioTrimStart(event, track, "start")
                        }
                        onPointerMove={handleAudioTrimMove}
                        onPointerUp={handleAudioTrimEnd}
                        onPointerCancel={() => setAudioTrim(null)}
                        onLostPointerCapture={() => setAudioTrim(null)}
                        onClick={(event) => event.stopPropagation()}
                        className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize border-r-2 border-amber-300 bg-amber-300/70 touch-none"
                        aria-label={`Trim start of ${track.title}`}
                        title="Drag to trim the beginning"
                      />
                      <button
                        type="button"
                        data-audio-trim-handle="end"
                        draggable={false}
                        onDragStart={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onPointerDown={(event) =>
                          handleAudioTrimStart(event, track, "end")
                        }
                        onPointerMove={handleAudioTrimMove}
                        onPointerUp={handleAudioTrimEnd}
                        onPointerCancel={() => setAudioTrim(null)}
                        onLostPointerCapture={() => setAudioTrim(null)}
                        onClick={(event) => event.stopPropagation()}
                        className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize border-l-2 border-amber-300 bg-amber-300/70 touch-none"
                        aria-label={`Trim end of ${track.title}`}
                        title="Drag to trim the end"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-[10px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-sky-400" />
          Scene / Hình ảnh
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-400" />
          Audio · drag to move, drag edges to trim, click to select split point
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-amber-300" />
          Trim / split
        </span>
      </div>
    </section>
  );
}
