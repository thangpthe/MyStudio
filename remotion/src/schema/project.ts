import { z } from "zod";

export const SCENE_TYPES = [
  "title",
  "section",
  "text_image",
  "process",
  "step_by_step",
  "comparison",
  "infographic",
  "timeline",
  "warning",
  "medical_illustration",
  "diagram",
  "summary",
] as const;

export const SceneTypeSchema = z.enum(SCENE_TYPES);
export type SceneType = z.infer<typeof SceneTypeSchema>;

export const TEMPLATE_IDS = [
  "Title",
  "Section",
  "TextImage",
  "Process",
  "Comparison",
  "Infographic",
  "Warning",
  "Summary",
] as const;

export const TemplateIdSchema = z.enum(TEMPLATE_IDS);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const AnimationConfigSchema = z.object({
  enter: z
    .enum(["fadeIn", "slideIn", "scaleIn", "popIn", "wipe", "none"])
    .default("fadeIn"),
  exit: z.enum(["fadeOut", "slideOut", "scaleOut", "none"]).default("fadeOut"),
  durationFrames: z.number().int().min(1).max(180).default(15),
  delayFrames: z.number().int().min(0).max(300).default(0),
  easing: z.enum(["smooth", "spring", "linear"]).default("smooth"),
});
export type AnimationConfig = z.infer<typeof AnimationConfigSchema>;

export const SceneElementSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["text", "image", "icon", "badge", "stat", "step", "shape"]),
  content: z.string().default(""),
  assetId: z.string().optional(),
  position: z
    .object({
      x: z.number().default(0),
      y: z.number().default(0),
    })
    .default({ x: 0, y: 0 }),
  size: z
    .object({
      width: z.number().positive().default(200),
      height: z.number().positive().default(100),
    })
    .default({ width: 200, height: 100 }),
  style: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  animation: AnimationConfigSchema.default({
    enter: "fadeIn",
    exit: "fadeOut",
    durationFrames: 15,
    delayFrames: 0,
    easing: "smooth",
  }),
  zIndex: z.number().int().default(1),
});
export type SceneElement = z.infer<typeof SceneElementSchema>;

export const SceneDataSchema = z
  .object({
    subtitle: z.string().optional(),
    badge: z.string().optional(),
    body: z.string().optional(),
    bullets: z.array(z.string()).default([]),
    imageUrl: z.string().optional(),
    steps: z
      .array(
        z.object({
          label: z.string(),
          description: z.string().optional(),
        })
      )
      .default([]),
    leftColumn: z
      .object({
        heading: z.string(),
        points: z.array(z.string()),
      })
      .optional(),
    rightColumn: z
      .object({
        heading: z.string(),
        points: z.array(z.string()),
      })
      .optional(),
    stats: z
      .array(
        z.object({
          value: z.string(),
          label: z.string(),
          accent: z.enum(["blue", "green", "orange", "red"]).optional(),
        })
      )
      .default([]),
  })
  .default({ bullets: [], steps: [], stats: [] });
export type SceneData = z.infer<typeof SceneDataSchema>;

export const SceneSchema = z.object({
  id: z.string().min(1),
  type: SceneTypeSchema,
  title: z.string().min(1),
  narration: z.string().default(""),
  startFrame: z.number().int().min(0).default(0),
  durationInFrames: z.number().int().min(15).default(150),
  templateId: TemplateIdSchema.default("TextImage"),
  background: z
    .enum(["white", "mint", "sky", "warm", "alert"])
    .default("white"),
  elements: z.array(SceneElementSchema).default([]),
  animation: AnimationConfigSchema.default({
    enter: "fadeIn",
    exit: "fadeOut",
    durationFrames: 15,
    delayFrames: 0,
    easing: "smooth",
  }),
  assets: z.array(z.string()).default([]),
  notes: z.string().default(""),
  data: SceneDataSchema,
});
export type Scene = z.infer<typeof SceneSchema>;

export const AudioTrackSchema = z.object({
  id: z.string().min(1),
  assetId: z.string().optional(),
  url: z.string().min(1),
  title: z.string().default("Narration"),
  durationSeconds: z.number().nonnegative().default(0),
  startFrame: z.number().int().min(0).default(0),
  volume: z.number().min(0).max(2).default(1),
  trimStartFrame: z.number().int().min(0).nullable().optional(),
  clipDurationInFrames: z.number().int().min(1).nullable().optional(),
});
export type AudioTrack = z.infer<typeof AudioTrackSchema>;

export const AssetSchema = z.object({
  id: z.string().min(1),
  filePath: z.string().min(1),
  fileType: z.enum(["image", "svg", "audio", "video", "font"]),
  dimensions: z
    .object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .optional(),
  durationSeconds: z.number().nonnegative().optional(),
  tags: z.array(z.string()).default([]),
  description: z.string().default(""),
  projectId: z.string().optional(),
});
export type Asset = z.infer<typeof AssetSchema>;

export const SubtitleCueSchema = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  text: z.string().min(1),
});
export type LectureSubtitleCue = z.infer<typeof SubtitleCueSchema>;

export const LessonSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  fps: z.number().int().min(24).max(60).default(30),
  width: z.number().int().min(640).max(3840).default(1280),
  height: z.number().int().min(360).max(2160).default(720),
  scenes: z.array(SceneSchema).default([]),
  audioTracks: z.array(AudioTrackSchema).default([]),
  subtitles: z.array(SubtitleCueSchema).default([]),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const ProjectVersionSchema = z.object({
  version: z.number().int().min(1),
  savedAt: z.string(),
  note: z.string().default(""),
});
export type ProjectVersion = z.infer<typeof ProjectVersionSchema>;

export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(""),
  themeId: z.string().default("medical-clean"),
  currentVersion: z.number().int().min(1).default(1),
  versions: z.array(ProjectVersionSchema).default([]),
  lessons: z.array(LessonSchema).min(1),
  assets: z.array(AssetSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const MedicalLecturePropsSchema = z.object({
  projectName: z.string().default("Medical Motion Graphics"),
  lesson: LessonSchema,
});
export type MedicalLectureProps = z.infer<typeof MedicalLecturePropsSchema>;

/** Recalculate sequential startFrame values for all scenes in a lesson. */
export function normalizeSceneStartFrames(scenes: Scene[]): Scene[] {
  let cursor = 0;
  return scenes.map((scene) => {
    const normalized = { ...scene, startFrame: cursor };
    cursor += Math.max(1, scene.durationInFrames);
    return normalized;
  });
}

/** Compute total lesson duration across visual, audio, and subtitle content. */
export function calculateLessonDurationInFrames(
  scenes: Scene[],
  audioTracks: AudioTrack[] = [],
  subtitles: LectureSubtitleCue[] = [],
  fps = 30
): number {
  const safeFps = Math.max(1, Math.round(fps));
  const visualEnd = scenes.reduce(
    (end, scene) => Math.max(
      end,
      Math.max(0, scene.startFrame) + Math.max(1, scene.durationInFrames)
    ),
    0
  );
  const audioEnd = audioTracks.reduce((end, track) => {
    const sourceFrames = Math.max(0, Math.round(track.durationSeconds * safeFps));
    const trimStart = Math.max(0, Math.round(track.trimStartFrame ?? 0));
    const availableFrames = Math.max(0, sourceFrames - trimStart);
    const clipFrames = Math.max(
      0,
      Math.min(
        availableFrames,
        track.clipDurationInFrames ?? availableFrames
      )
    );
    return Math.max(end, Math.max(0, track.startFrame) + clipFrames);
  }, 0);
  const subtitleEnd = subtitles.reduce(
    (end, subtitle) => Math.max(end, Math.ceil(Math.max(0, subtitle.end) * safeFps)),
    0
  );
  return Math.max(scenes.length === 0 ? 150 : 30, visualEnd, audioEnd, subtitleEnd);
}
