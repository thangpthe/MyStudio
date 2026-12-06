import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const TitleTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const translateY = interpolate(enter, [0, 1], [28, 0]);
  const subtitleOpacity = interpolate(frame, [10, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <SceneShell scene={scene}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 20,
        }}
      >
        {scene.data.badge && (
          <div
            style={{
              backgroundColor: MEDICAL_THEME.colors.blueSoft,
              color: MEDICAL_THEME.colors.blue,
              padding: "8px 22px",
              borderRadius: MEDICAL_THEME.radii.pill,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 0.4,
            }}
          >
            {scene.data.badge}
          </div>
        )}

        <h1
          style={{
            margin: 0,
            fontSize: 58,
            fontWeight: 800,
            lineHeight: 1.2,
            maxWidth: "88%",
            transform: `translateY(${translateY}px)`,
            color: MEDICAL_THEME.colors.ink,
          }}
        >
          {scene.title}
        </h1>

        {scene.data.subtitle && (
          <p
            style={{
              margin: 0,
              fontSize: 28,
              color: MEDICAL_THEME.colors.muted,
              maxWidth: "74%",
              lineHeight: 1.45,
              opacity: subtitleOpacity,
            }}
          >
            {scene.data.subtitle}
          </p>
        )}

        <div
          style={{
            width: interpolate(enter, [0, 1], [0, 180]),
            height: 6,
            borderRadius: 99,
            backgroundColor: MEDICAL_THEME.colors.green,
            marginTop: 8,
          }}
        />
      </div>
    </SceneShell>
  );
};
