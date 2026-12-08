import { z } from "zod";

export const TimelineClipSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["image", "video", "audio", "text"]),
  startFrame: z.number().int().min(0).default(0),
  durationInFrames: z.number().int().min(1).default(1),
  layer: z.number().int().default(0),
  sourceUrl: z.string().optional().nullable(),
  sourceOffsetInFrames: z.number().int().min(0).default(0),
  volume: z.number().min(0).max(2).default(1),
  text: z.string().optional().nullable(),
  style: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
});

export type TimelineClip = z.infer<typeof TimelineClipSchema>;

export const TimelineSchema = z.object({
  clips: z.array(TimelineClipSchema).default([]),
});

export type Timeline = z.infer<typeof TimelineSchema>;

export function calculateTimelineDurationInFrames(
  timeline: Timeline,
  fps: number
): number {
  const safeFps = Math.max(1, Math.round(fps));
  const duration = timeline.clips.reduce((end, clip) => {
    return Math.max(end, clip.startFrame + Math.max(1, clip.durationInFrames));
  }, 0);
  return Math.max(1, duration || safeFps * 5);
}
