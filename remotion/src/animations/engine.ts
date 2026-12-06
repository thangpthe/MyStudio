import { interpolate, spring } from "remotion";
import type { AnimationConfig } from "../schema/project";

export interface TransformState {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  clipPath?: string;
}

/** Pure frame-based easing helper (0..1) safe for unit testing and Remotion render. */
export function computeNormalizedProgress(
  frame: number,
  startFrame: number,
  durationFrames: number
): number {
  const safeDuration = Math.max(1, durationFrames);
  return interpolate(frame, [startFrame, startFrame + safeDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

export function computeStaggerDelay(
  index: number,
  stepFrames = 8,
  baseDelay = 0
): number {
  return Math.max(0, baseDelay + Math.max(0, index) * Math.max(0, stepFrames));
}

export function computeDrawLineProgress(
  frame: number,
  delayFrames = 0,
  durationFrames = 20
): number {
  return computeNormalizedProgress(frame, delayFrames, durationFrames);
}

export function computeFloatingOffset(
  frame: number,
  amplitudePx = 6,
  periodFrames = 90,
  reducedMotion = false
): number {
  if (reducedMotion || periodFrames <= 0) return 0;
  return Math.sin((frame / periodFrames) * Math.PI * 2) * amplitudePx;
}

export function computeAnimationState(
  frame: number,
  totalFrames: number,
  fps: number,
  config: AnimationConfig,
  reducedMotion = false
): TransformState {
  if (reducedMotion || config.enter === "none") {
    return { opacity: 1, translateX: 0, translateY: 0, scale: 1 };
  }

  const localFrame = Math.max(0, frame - config.delayFrames);
  const dur = Math.max(1, config.durationFrames);

  const rawProgress =
    config.easing === "spring"
      ? spring({
          frame: localFrame,
          fps,
          config: { damping: 15, stiffness: 120 },
        })
      : computeNormalizedProgress(frame, config.delayFrames, dur);

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;
  let scale = 1;
  let clipPath: string | undefined;

  switch (config.enter) {
    case "fadeIn":
      opacity = rawProgress;
      break;
    case "slideIn":
      opacity = rawProgress;
      translateY = interpolate(rawProgress, [0, 1], [32, 0]);
      break;
    case "scaleIn":
      opacity = rawProgress;
      scale = interpolate(rawProgress, [0, 1], [0.9, 1]);
      break;
    case "popIn":
      opacity = rawProgress;
      scale = interpolate(rawProgress, [0, 1], [0.72, 1]);
      break;
    case "wipe": {
      const pct = Math.round((1 - rawProgress) * 100);
      clipPath = `inset(0 ${pct}% 0 0)`;
      break;
    }
  }

  if (config.exit !== "none" && totalFrames > dur * 2) {
    const exitStart = totalFrames - dur;
    if (frame >= exitStart) {
      const exitP = computeNormalizedProgress(frame, exitStart, dur);
      opacity *= 1 - exitP;
    }
  }

  return { opacity, translateX, translateY, scale, clipPath };
}
