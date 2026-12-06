import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const ProcessTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const steps = scene.data.steps ?? [];

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 28 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 38, fontWeight: 800 }}>{scene.title}</h2>
          {scene.data.subtitle && (
            <p style={{ margin: "6px 0 0", fontSize: 22, color: MEDICAL_THEME.colors.muted }}>
              {scene.data.subtitle}
            </p>
          )}
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 20,
          }}
        >
          {steps.map((step, idx) => {
            const delay = idx * 10;
            const opacity = interpolate(frame, [delay, delay + 14], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const y = interpolate(frame, [delay, delay + 14], [24, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });

            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  backgroundColor: MEDICAL_THEME.colors.surface,
                  borderRadius: MEDICAL_THEME.radii.card,
                  padding: 24,
                  boxShadow: MEDICAL_THEME.shadow,
                  border: `1px solid ${MEDICAL_THEME.colors.border}`,
                  opacity,
                  transform: `translateY(${y}px)`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  minHeight: 260,
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 99,
                    backgroundColor: MEDICAL_THEME.colors.blue,
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 22,
                    fontWeight: 800,
                  }}
                >
                  {idx + 1}
                </div>
                <h3 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{step.label}</h3>
                {step.description && (
                  <p style={{ margin: 0, fontSize: 19, color: MEDICAL_THEME.colors.muted, lineHeight: 1.45 }}>
                    {step.description}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </SceneShell>
  );
};
