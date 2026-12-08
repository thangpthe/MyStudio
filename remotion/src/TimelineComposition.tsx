import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, Video } from "remotion";
import type { Timeline, TimelineClip } from "./schema/timeline";

export interface TimelineCompositionProps {
  width?: number;
  height?: number;
  fps: number;
  timeline: Timeline;
}

const neutralStyle: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  objectFit: "contain",
};

const TimelineClipRenderer: React.FC<{ clip: TimelineClip }> = ({ clip }) => {
  if (clip.type === "image" && clip.sourceUrl) {
    return <Img src={clip.sourceUrl} style={neutralStyle} />;
  }
  if (clip.type === "video" && clip.sourceUrl) {
    return <Video src={clip.sourceUrl} style={neutralStyle} startFrom={clip.sourceOffsetInFrames} />;
  }
  if (clip.type === "audio" && clip.sourceUrl) {
    return <Audio src={clip.sourceUrl} volume={clip.volume} startFrom={clip.sourceOffsetInFrames} />;
  }
  if (clip.type === "text") {
    return (
      <div style={{ position: "absolute", inset: 0, whiteSpace: "pre-wrap", ...clip.style }}>
        {clip.text ?? ""}
      </div>
    );
  }
  return null;
};

export const TimelineComposition: React.FC<TimelineCompositionProps> = ({ timeline }) => {
  const clips = [...timeline.clips].sort((a, b) => a.layer - b.layer || a.startFrame - b.startFrame || a.id.localeCompare(b.id));
  return (
    <AbsoluteFill style={{ backgroundColor: "transparent" }}>
      {clips.map((clip) => (
        <Sequence key={clip.id} from={clip.startFrame} durationInFrames={clip.durationInFrames}>
          <TimelineClipRenderer clip={clip} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
