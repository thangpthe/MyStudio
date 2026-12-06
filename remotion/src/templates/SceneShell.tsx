import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";

interface SceneShellProps {
  scene: Scene;
  children: React.ReactNode;
}

export const SceneShell: React.FC<SceneShellProps> = ({ scene, children }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const fadeDur = Math.min(12, Math.floor(durationInFrames / 4));
  const opacity =
    fadeDur > 0
      ? interpolate(
          frame,
          [0, fadeDur, durationInFrames - fadeDur, durationInFrames],
          [0, 1, 1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        )
      : 1;

  const bgColor = MEDICAL_THEME.backgrounds[scene.background] ?? MEDICAL_THEME.backgrounds.white;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bgColor,
        fontFamily: MEDICAL_THEME.fonts.body,
        color: MEDICAL_THEME.colors.ink,
        padding: "48px 64px",
        opacity,
        boxSizing: "border-box",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
