import { Composition } from "remotion";
import {
  FlexibleStudioProps,
  FlexibleVideoComposition,
} from "./FlexibleVideoComposition";
import { MedicalLectureComposition } from "./MedicalLectureComposition";
import {
  calculateLessonDurationInFrames,
  MedicalLectureProps,
} from "./schema/project";
import { VideoComposition } from "./VideoComposition";
import { VideoCompositionProps } from "./types";
import { TimelineComposition } from "./TimelineComposition";
import { TimelineSchema, calculateTimelineDurationInFrames } from "./schema/timeline";

const DEFAULT_PROPS: VideoCompositionProps = {
  title: "VideoCreator Studio",
  scenes: [],
  audioUrl: undefined,
  subtitles: [],
  fps: 30,
};

const DEFAULT_LECTURE_PROPS: MedicalLectureProps = {
  projectName: "Medical Motion Graphics Studio",
  lesson: {
    id: "demo-lesson",
    title: "Bài giảng mẫu",
    fps: 30,
    width: 1280,
    height: 720,
    scenes: [
      {
        id: "scene-1",
        type: "title",
        title: "Phòng Chống Lây Nhiễm Y Khoa",
        narration: "Chào mừng bạn đến với bài giảng minh họa y khoa.",
        startFrame: 0,
        durationInFrames: 90,
        templateId: "Title",
        background: "sky",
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
        data: {
          badge: "BÀI GIẢNG Y KHOA",
          subtitle: "Medical Educational Motion Graphics Studio",
          bullets: [],
          steps: [],
          stats: [],
        },
      },
    ],
    audioTracks: [],
    subtitles: [],
  },
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="VideoCreatorComposition"
        component={VideoComposition as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={150}
        fps={30}
        width={1280}
        height={720}
        defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const typed = props as unknown as VideoCompositionProps;
          const fps = typed.fps || 30;
          const totalSeconds = (typed.scenes || []).reduce(
            (sum, s) => sum + Math.max(0.5, s.durationSeconds || 3),
            0
          );
          return {
            durationInFrames: Math.max(30, Math.round(totalSeconds * fps)),
            fps,
          };
        }}
      />

      <Composition
        id="TimelineComposition"
        component={TimelineComposition as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={150}
        fps={30}
        width={1280}
        height={720}
        defaultProps={{ fps: 30, timeline: { clips: [] } }}
        calculateMetadata={({ props }) => {
          const timeline = TimelineSchema.parse((props as { timeline?: unknown }).timeline ?? { clips: [] });
          const fps = Number((props as { fps?: number }).fps) || 30;
          return {
            durationInFrames: calculateTimelineDurationInFrames(timeline, fps),
            fps,
            width: Number((props as { width?: number }).width) || 1280,
            height: Number((props as { height?: number }).height) || 720,
          };
        }}
      />

      <Composition
        id="MedicalLectureComposition"
        component={
          MedicalLectureComposition as unknown as React.FC<Record<string, unknown>>
        }
        durationInFrames={90}
        fps={30}
        width={1280}
        height={720}
        defaultProps={DEFAULT_LECTURE_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const typed = props as unknown as MedicalLectureProps;
          const lesson = typed.lesson;
          return {
            durationInFrames: calculateLessonDurationInFrames(
              lesson?.scenes ?? [],
              lesson?.audioTracks ?? [],
              lesson?.subtitles ?? [],
              lesson?.fps ?? 30
            ),
            fps: lesson?.fps || 30,
            width: lesson?.width || 1280,
            height: lesson?.height || 720,
          };
        }}
      />

      <Composition
        id="FlexibleStudioComposition"
        component={
          FlexibleVideoComposition as unknown as React.FC<Record<string, unknown>>
        }
        durationInFrames={150}
        fps={30}
        width={1280}
        height={720}
        defaultProps={
          {
            projectName: "MyStudio",
            fps: 30,
            scenes: [],
          } satisfies FlexibleStudioProps as unknown as Record<string, unknown>
        }
        calculateMetadata={({ props }) => {
          const typed = props as unknown as FlexibleStudioProps;
          const fps = typed.fps || 30;
          const totalSec = (typed.scenes || []).reduce(
            (sum, s) => sum + Math.max(1, s.timing?.durationSeconds || 5),
            0
          );
          return {
            durationInFrames: Math.max(30, Math.round(totalSec * fps)),
            fps,
          };
        }}
      />
    </>
  );
};
