import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME, resolveAccentColor } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const InfographicTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const stats = scene.data.stats ?? [];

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

        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 24 }}>
          {stats.map((stat, idx) => {
            const scale = spring({
              frame: Math.max(0, frame - idx * 8),
              fps,
              config: { damping: 14, stiffness: 140 },
            });
            const accent = resolveAccentColor(stat.accent);
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  backgroundColor: MEDICAL_THEME.colors.surface,
                  borderRadius: MEDICAL_THEME.radii.card,
                  padding: 28,
                  boxShadow: MEDICAL_THEME.shadow,
                  border: `1px solid ${MEDICAL_THEME.colors.border}`,
                  transform: `scale(${scale})`,
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    display: "inline-block",
                    padding: "10px 20px",
                    borderRadius: MEDICAL_THEME.radii.pill,
                    backgroundColor: accent.bg,
                    color: accent.fg,
                    fontSize: 42,
                    fontWeight: 800,
                    marginBottom: 14,
                  }}
                >
                  {stat.value}
                </div>
                <div style={{ fontSize: 22, fontWeight: 600, color: MEDICAL_THEME.colors.ink }}>
                  {stat.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </SceneShell>
  );
};
