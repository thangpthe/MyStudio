import React from "react";
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import {
  MedicalLectureProps,
  normalizeSceneStartFrames,
  type LectureSubtitleCue,
} from "./schema/project";
import { renderSceneWithTemplate } from "./templates";
import { MEDICAL_THEME } from "./theme/medicalTheme";

const LectureSubtitleBar: React.FC<{
  subtitles: LectureSubtitleCue[];
  fps: number;
}> = ({ subtitles, fps }) => {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;
  const active = subtitles.find(
    (cue) => currentSec >= cue.start && currentSec <= cue.end
  );
  if (!active) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: 26,
        paddingLeft: 64,
        paddingRight: 64,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(15, 23, 42, 0.84)",
          color: "#f8fafc",
          padding: "8px 20px",
          borderRadius: 12,
          fontSize: 24,
          fontWeight: 600,
          fontFamily: MEDICAL_THEME.fonts.body,
          textAlign: "center",
          maxWidth: "85%",
        }}
      >
        {active.text}
      </div>
    </AbsoluteFill>
  );
};

export const MedicalLectureComposition: React.FC<MedicalLectureProps> = ({
  lesson,
}) => {
  const { fps } = useVideoConfig();
  const orderedScenes = normalizeSceneStartFrames(lesson.scenes);

  return (
    <AbsoluteFill style={{ backgroundColor: MEDICAL_THEME.backgrounds.white }}>
      {orderedScenes.length === 0 ? (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            fontFamily: MEDICAL_THEME.fonts.body,
            color: MEDICAL_THEME.colors.muted,
            fontSize: 28,
          }}
        >
          Chưa có cảnh nào trong bài giảng
        </AbsoluteFill>
      ) : (
        orderedScenes.map((scene) => (
          <Sequence
            key={scene.id}
            from={scene.startFrame}
            durationInFrames={Math.max(1, scene.durationInFrames)}
          >
            {renderSceneWithTemplate(scene)}
          </Sequence>
        ))
      )}

      {lesson.audioTracks.map((track) => (
        <Sequence
          key={track.id}
          from={track.startFrame}
          durationInFrames={track.clipDurationInFrames ?? undefined}
        >
          <Audio
            src={track.url}
            volume={track.volume}
            trimBefore={track.trimStartFrame ?? undefined}
            durationInFrames={track.clipDurationInFrames ?? undefined}
            useWebAudioApi
          />
        </Sequence>
      ))}

      {lesson.subtitles.length > 0 && (
        <LectureSubtitleBar subtitles={lesson.subtitles} fps={fps} />
      )}
    </AbsoluteFill>
  );
};
