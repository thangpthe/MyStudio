import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const SummaryTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const bullets = scene.data.bullets ?? [];

  return (
    <SceneShell scene={{ ...scene, background: "mint" }}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 24 }}>
        <div>
          <span
            style={{
              display: "inline-block",
              backgroundColor: MEDICAL_THEME.colors.greenSoft,
              color: MEDICAL_THEME.colors.green,
              padding: "6px 16px",
              borderRadius: MEDICAL_THEME.radii.pill,
              fontSize: 18,
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            {scene.data.badge || "TỔNG KẾT BÀI HỌC"}
          </span>
          <h2 style={{ margin: 0, fontSize: 40, fontWeight: 800 }}>{scene.title}</h2>
        </div>

        <div
          style={{
            flex: 1,
            backgroundColor: MEDICAL_THEME.colors.surface,
            borderRadius: MEDICAL_THEME.radii.card,
            padding: 32,
            boxShadow: MEDICAL_THEME.shadow,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 16,
          }}
        >
          {bullets.map((item, idx) => {
            const delay = idx * 8;
            const opacity = interpolate(frame, [delay, delay + 12], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontSize: 25,
                  fontWeight: 600,
                  opacity,
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 99,
                    backgroundColor: MEDICAL_THEME.colors.green,
                    color: "#ffffff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 16,
                    flexShrink: 0,
                  }}
                >
                  ✓
                </span>
                <span>{item}</span>
              </div>
            );
          })}
        </div>
      </div>
    </SceneShell>
  );
};
