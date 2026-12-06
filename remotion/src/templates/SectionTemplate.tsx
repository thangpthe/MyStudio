import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const SectionTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const slideX = interpolate(frame, [0, 18], [-40, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const barHeight = interpolate(frame, [0, 20], [0, 140], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <SceneShell scene={scene}>
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 32,
          paddingLeft: 24,
        }}
      >
        <div
          style={{
            width: 10,
            height: barHeight,
            borderRadius: 99,
            backgroundColor: MEDICAL_THEME.colors.blue,
            flexShrink: 0,
          }}
        />
        <div style={{ transform: `translateX(${slideX}px)` }}>
          {scene.data.badge && (
            <div
              style={{
                color: MEDICAL_THEME.colors.green,
                fontSize: 22,
                fontWeight: 700,
                textTransform: "uppercase",
                marginBottom: 10,
              }}
            >
              {scene.data.badge}
            </div>
          )}
          <h2
            style={{
              margin: 0,
              fontSize: 50,
              fontWeight: 800,
              lineHeight: 1.25,
            }}
          >
            {scene.title}
          </h2>
          {scene.data.subtitle && (
            <p
              style={{
                margin: "14px 0 0",
                fontSize: 26,
                color: MEDICAL_THEME.colors.muted,
                maxWidth: 820,
              }}
            >
              {scene.data.subtitle}
            </p>
          )}
        </div>
      </div>
    </SceneShell>
  );
};
