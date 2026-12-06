import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { SubtitleCue, VideoCompositionProps, VideoScene } from "./types";

function SceneSlide({
  scene,
  durationInFrames,
}: {
  scene: VideoScene;
  durationInFrames: number;
}) {
  const frame = useCurrentFrame();

  const scale = interpolate(frame, [0, durationInFrames], [1.0, 1.08], {
    extrapolateRight: "clamp",
  });

  const fadeFrames = Math.min(12, Math.floor(durationInFrames / 4));
  const opacity =
    fadeFrames > 0
      ? interpolate(
          frame,
          [0, fadeFrames, durationInFrames - fadeFrames, durationInFrames],
          [0.2, 1, 1, 0.2],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        )
      : 1;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#020617",
        justifyContent: "center",
        alignItems: "center",
        opacity,
      }}
    >
      <Img
        src={scene.imageUrl}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
}

function SubtitleOverlay({
  subtitles,
  fps,
}: {
  subtitles: SubtitleCue[];
  fps: number;
}) {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;
  const activeCue = subtitles.find(
    (cue) => currentSec >= cue.start && currentSec <= cue.end
  );

  if (!activeCue) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: 44,
        paddingLeft: 64,
        paddingRight: 64,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(2, 6, 23, 0.78)",
          color: "#f8fafc",
          padding: "10px 22px",
          borderRadius: 12,
          fontSize: 30,
          fontWeight: 600,
          lineHeight: 1.35,
          textAlign: "center",
          maxWidth: "88%",
          boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
          border: "1px solid rgba(148, 163, 184, 0.25)",
        }}
      >
        {activeCue.text}
      </div>
    </AbsoluteFill>
  );
}

export const VideoComposition: React.FC<VideoCompositionProps> = ({
  title,
  scenes,
  audioUrl,
  subtitles,
}) => {
  const { fps } = useVideoConfig();

  let offset = 0;
  const timeline = scenes.map((scene) => {
    const durationInFrames = Math.max(1, Math.round(scene.durationSeconds * fps));
    const from = offset;
    offset += durationInFrames;
    return { scene, from, durationInFrames };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#020617" }}>
      {timeline.length === 0 ? (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            color: "#94a3b8",
            fontSize: 28,
            fontFamily: "sans-serif",
          }}
        >
          Chưa có ảnh nào trong Timeline
        </AbsoluteFill>
      ) : (
        timeline.map(({ scene, from, durationInFrames }, index) => (
          <Sequence
            key={`${scene.imageUrl}-${index}`}
            from={from}
            durationInFrames={durationInFrames}
          >
            <SceneSlide scene={scene} durationInFrames={durationInFrames} />
          </Sequence>
        ))
      )}

      {title && title.trim() && (
        <Sequence
          from={0}
          durationInFrames={Math.min(fps * 3, Math.max(offset, fps * 3))}
        >
          <AbsoluteFill
            style={{
              justifyContent: "flex-start",
              alignItems: "flex-start",
              padding: 28,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                backgroundColor: "rgba(15, 23, 42, 0.72)",
                color: "#e2e8f0",
                padding: "8px 16px",
                borderRadius: 10,
                fontSize: 20,
                fontWeight: 600,
                border: "1px solid rgba(56, 189, 248, 0.35)",
              }}
            >
              {title}
            </div>
          </AbsoluteFill>
        </Sequence>
      )}

      {subtitles.length > 0 && (
        <SubtitleOverlay subtitles={subtitles} fps={fps} />
      )}

      {audioUrl && <Audio src={audioUrl} />}
    </AbsoluteFill>
  );
};
