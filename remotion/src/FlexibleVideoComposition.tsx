import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export interface FlexibleSceneInput {
  id: string;
  title: string;
  narration: {
    text: string;
    audioUrl?: string | null;
  };
  timing: {
    durationSeconds: number;
  };
  creativeDirection: {
    visualStyle: string;
    description: string;
  };
  visual: {
    type: string;
    imageUrl?: string | null;
    bullets?: string[];
  };
  subtitles?: { start: number; end: number; text: string }[];
}

export interface FlexibleStudioProps {
  projectName: string;
  fps: number;
  scenes: FlexibleSceneInput[];
}

const FlexibleSceneRenderer: React.FC<{
  scene: FlexibleSceneInput;
  durationInFrames: number;
}> = ({ scene, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const fade = Math.min(10, Math.floor(durationInFrames / 4));
  const opacity =
    fade > 0
      ? interpolate(
          frame,
          [0, fade, durationInFrames - fade, durationInFrames],
          [0, 1, 1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        )
      : 1;

  const vType = scene.visual.type;
  const hasImage = Boolean(scene.visual.imageUrl);
  const currentSec = frame / fps;
  const activeSub = (scene.subtitles ?? []).find(
    (c) => currentSec >= c.start && currentSec <= c.end
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor:
          vType === "presentation" || vType === "chart" ? "#f8fafc" : "#020617",
        color:
          vType === "presentation" || vType === "chart" ? "#0f172a" : "#f8fafc",
        fontFamily: '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
        opacity,
      }}
    >
      {hasImage && vType !== "text_animation" ? (
        <AbsoluteFill>
          <Img
            src={scene.visual.imageUrl!}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${interpolate(frame, [0, durationInFrames], [1.0, 1.06])})`,
            }}
          />
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(to top, rgba(2,6,23,0.78) 0%, rgba(2,6,23,0.18) 50%, rgba(2,6,23,0.35) 100%)",
            }}
          />
        </AbsoluteFill>
      ) : null}

      <AbsoluteFill
        style={{
          padding: "48px 64px",
          justifyContent:
            vType === "text_animation" ? "center" : "space-between",
          alignItems: vType === "text_animation" ? "center" : "flex-start",
          textAlign: vType === "text_animation" ? "center" : "left",
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: "rgba(56, 189, 248, 0.18)",
            border: "1px solid rgba(56, 189, 248, 0.4)",
            color: vType === "presentation" ? "#0284c7" : "#7dd3fc",
            fontSize: 18,
            fontWeight: 700,
          }}
        >
          {scene.creativeDirection.visualStyle}
        </div>

        <div
          style={{
            maxWidth: "86%",
            transform: `translateY(${interpolate(enter, [0, 1], [22, 0])}px)`,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: vType === "text_animation" ? 54 : 42,
              fontWeight: 800,
              lineHeight: 1.22,
            }}
          >
            {scene.title}
          </h2>
          {(scene.visual.bullets ?? []).length > 0 && (
            <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              {(scene.visual.bullets ?? []).map((b, idx) => (
                <div key={idx} style={{ fontSize: 24, opacity: 0.92 }}>
                  • {b}
                </div>
              ))}
            </div>
          )}
        </div>

        {activeSub ? (
          <div
            style={{
              alignSelf: "center",
              backgroundColor: "rgba(2, 6, 23, 0.82)",
              color: "#f8fafc",
              padding: "10px 22px",
              borderRadius: 12,
              fontSize: 24,
              fontWeight: 600,
              maxWidth: "85%",
              textAlign: "center",
            }}
          >
            {activeSub.text}
          </div>
        ) : (
          <div />
        )}
      </AbsoluteFill>

      {scene.narration.audioUrl && <Audio src={scene.narration.audioUrl} />}
    </AbsoluteFill>
  );
};

export const FlexibleVideoComposition: React.FC<FlexibleStudioProps> = ({
  scenes,
}) => {
  const { fps } = useVideoConfig();
  let cursor = 0;
  const timeline = (scenes || []).map((scene) => {
    const durationInFrames = Math.max(
      15,
      Math.round((scene.timing?.durationSeconds || 5) * fps)
    );
    const from = cursor;
    cursor += durationInFrames;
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
          Chưa có scene nào trong Storyboard
        </AbsoluteFill>
      ) : (
        timeline.map(({ scene, from, durationInFrames }) => (
          <Sequence
            key={scene.id}
            from={from}
            durationInFrames={durationInFrames}
          >
            <FlexibleSceneRenderer
              scene={scene}
              durationInFrames={durationInFrames}
            />
          </Sequence>
        ))
      )}
    </AbsoluteFill>
  );
};
