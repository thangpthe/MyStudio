import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { SafeImage } from "../components/SafeImage";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const TextImageTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const imgScale = interpolate(frame, [0, 20], [0.95, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const bullets = scene.data.bullets ?? [];

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 28 }}>
        <div>
          {scene.data.badge && (
            <span
              style={{
                display: "inline-block",
                backgroundColor: MEDICAL_THEME.colors.greenSoft,
                color: MEDICAL_THEME.colors.green,
                padding: "4px 14px",
                borderRadius: MEDICAL_THEME.radii.pill,
                fontSize: 18,
                fontWeight: 700,
                marginBottom: 8,
              }}
            >
              {scene.data.badge}
            </span>
          )}
          <h2 style={{ margin: 0, fontSize: 38, fontWeight: 800 }}>{scene.title}</h2>
        </div>

        <div style={{ flex: 1, display: "flex", gap: 36, alignItems: "center" }}>
          <div
            style={{
              flex: 1,
              backgroundColor: MEDICAL_THEME.colors.surface,
              borderRadius: MEDICAL_THEME.radii.card,
              padding: 28,
              boxShadow: MEDICAL_THEME.shadow,
              border: `1px solid ${MEDICAL_THEME.colors.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {scene.data.body && (
              <p style={{ margin: 0, fontSize: 24, lineHeight: 1.5, color: MEDICAL_THEME.colors.ink }}>
                {scene.data.body}
              </p>
            )}
            {bullets.map((bullet, idx) => {
              const start = 6 + idx * 8;
              const itemOpacity = interpolate(frame, [start, start + 10], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    opacity: itemOpacity,
                    fontSize: 23,
                    lineHeight: 1.45,
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 99,
                      backgroundColor: MEDICAL_THEME.colors.blue,
                      marginTop: 11,
                      flexShrink: 0,
                    }}
                  />
                  <span>{bullet}</span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              width: "44%",
              height: "100%",
              maxHeight: 440,
              borderRadius: MEDICAL_THEME.radii.card,
              overflow: "hidden",
              backgroundColor: MEDICAL_THEME.colors.blueSoft,
              boxShadow: MEDICAL_THEME.shadow,
              border: `1px solid ${MEDICAL_THEME.colors.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${imgScale})`,
            }}
          >
            <SafeImage
              src={scene.data.imageUrl}
              alt={scene.title}
              fit="contain"
              fallbackLabel="Minh họa y khoa"
            />
          </div>
        </div>
      </div>
    </SceneShell>
  );
};
