import type { StudioAudioTrack } from "../../api";

export interface AudioClipTimingPatch {
  startFrame: number;
  trimStartFrame: number;
  clipDurationInFrames: number;
}

export const AUDIO_TIMELINE_PIXELS_PER_SECOND = 60;

export function sourceDurationInFrames(
  track: StudioAudioTrack,
  fps: number
): number {
  const safeFps = Math.max(1, Math.round(fps));
  if (!Number.isFinite(track.durationSeconds) || track.durationSeconds <= 0) {
    return 0;
  }
  return Math.max(0, Math.round(track.durationSeconds * safeFps));
}

export function audioClipDurationInFrames(
  track: StudioAudioTrack,
  fps: number
): number {
  const sourceFrames = sourceDurationInFrames(track, fps);
  const trimStart = Math.max(0, Math.round(track.trimStartFrame ?? 0));
  const availableFrames = Math.max(0, sourceFrames - trimStart);
  const savedDuration = track.clipDurationInFrames;
  if (
    typeof savedDuration !== "number" ||
    !Number.isFinite(savedDuration)
  ) {
    return availableFrames;
  }
  return Math.max(0, Math.min(availableFrames, Math.round(savedDuration)));
}

export function audioClipSourceRange(
  track: StudioAudioTrack,
  fps: number
): {
  offsetPercent: number;
  durationPercent: number;
  isEdited: boolean;
} {
  const sourceFrames = sourceDurationInFrames(track, fps);
  const offsetFrames = Math.min(
    sourceFrames,
    Math.max(0, Math.round(track.trimStartFrame ?? 0))
  );
  const availableFrames = Math.max(0, sourceFrames - offsetFrames);
  const durationFrames = audioClipDurationInFrames(track, fps);

  if (sourceFrames === 0) {
    return { offsetPercent: 0, durationPercent: 0, isEdited: false };
  }

  return {
    offsetPercent: (offsetFrames / sourceFrames) * 100,
    durationPercent: (durationFrames / sourceFrames) * 100,
    isEdited: offsetFrames > 0 || durationFrames < availableFrames,
  };
}

export function audioFrameFromPointer(
  pointerX: number,
  laneLeft: number,
  fps: number
): number {
  return Math.max(
    0,
    Math.round(
      ((pointerX - laneLeft) * Math.max(1, fps)) /
        AUDIO_TIMELINE_PIXELS_PER_SECOND
    )
  );
}

export function trimAudioClipStart(
  track: StudioAudioTrack,
  requestedStartFrame: number,
  fps: number
): AudioClipTimingPatch | null {
  const duration = audioClipDurationInFrames(track, fps);
  const sourceStart = Math.max(0, Math.round(track.trimStartFrame ?? 0));
  const sourceFrames = sourceDurationInFrames(track, fps);
  if (
    duration < 1 ||
    sourceStart + duration > sourceFrames ||
    !Number.isFinite(requestedStartFrame)
  ) {
    return null;
  }

  const timelineStart = Math.max(0, Math.round(track.startFrame));
  const timelineEnd = timelineStart + duration;
  const earliestStart = Math.max(0, timelineStart - sourceStart);
  const nextTimelineStart = Math.min(
    timelineEnd - 1,
    Math.max(earliestStart, Math.round(requestedStartFrame))
  );
  const frameDelta = nextTimelineStart - timelineStart;

  return {
    startFrame: nextTimelineStart,
    trimStartFrame: sourceStart + frameDelta,
    clipDurationInFrames: timelineEnd - nextTimelineStart,
  };
}

export function trimAudioClipEnd(
  track: StudioAudioTrack,
  requestedEndFrame: number,
  fps: number
): AudioClipTimingPatch | null {
  const sourceFrames = sourceDurationInFrames(track, fps);
  const sourceStart = Math.max(0, Math.round(track.trimStartFrame ?? 0));
  const availableFrames = sourceFrames - sourceStart;
  const timelineStart = Math.max(0, Math.round(track.startFrame));
  if (
    availableFrames < 1 ||
    !Number.isFinite(requestedEndFrame) ||
    sourceStart + audioClipDurationInFrames(track, fps) > sourceFrames
  ) {
    return null;
  }

  const duration = Math.max(
    1,
    Math.min(
      availableFrames,
      Math.round(requestedEndFrame) - timelineStart
    )
  );
  return {
    startFrame: timelineStart,
    trimStartFrame: sourceStart,
    clipDurationInFrames: duration,
  };
}

export function splitAudioClip(
  track: StudioAudioTrack,
  splitFrame: number,
  fps: number,
  existingIds: ReadonlySet<string>,
  createId: () => string = createAudioSegmentId
): [StudioAudioTrack, StudioAudioTrack] | null {
  const duration = audioClipDurationInFrames(track, fps);
  const sourceStart = Math.max(0, Math.round(track.trimStartFrame ?? 0));
  const sourceFrames = sourceDurationInFrames(track, fps);
  const timelineStart = Math.max(0, Math.round(track.startFrame));
  const timelineEnd = timelineStart + duration;
  const splitAt = Math.round(splitFrame);
  if (
    duration < 2 ||
    sourceStart + duration > sourceFrames ||
    !Number.isFinite(splitFrame) ||
    splitAt <= timelineStart ||
    splitAt >= timelineEnd
  ) {
    return null;
  }

  const firstDuration = splitAt - timelineStart;
  let newId = createId();
  while (existingIds.has(newId)) {
    newId = createId();
  }

  return [
    {
      ...track,
      trimStartFrame: sourceStart,
      clipDurationInFrames: firstDuration,
    },
    {
      ...track,
      id: newId,
      title: `${track.title} (2)`,
      startFrame: splitAt,
      trimStartFrame: sourceStart + firstDuration,
      clipDurationInFrames: duration - firstDuration,
    },
  ];
}

function createAudioSegmentId(): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `audio_${id}`;
}
