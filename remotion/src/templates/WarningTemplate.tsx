import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const WarningTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const pulse = interpolate(frame % 40, [0, 20, 40], [1, 1.03, 1]);
  const bullets = scene.data.bullets ?? [];

  return (
    <SceneShell scene={{ ...scene, background: "alert" }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 20,
          backgroundColor: MEDICAL_THEME.colors.surface,
          borderRadius: MEDICAL_THEME.radii.card,
          padding: 40,
          borderLeft: `12px solid ${MEDICAL_THEME.colors.red}`,
          boxShadow: MEDICAL_THEME.shadow,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            alignSelf: "flex-start",
            backgroundColor: MEDICAL_THEME.colors.redSoft,
            color: MEDICAL_THEME.colors.red,
            padding: "8px 18px",
            borderRadius: MEDICAL_THEME.radii.pill,
            fontSize: 20,
            fontWeight: 800,
            transform: `scale(${pulse})`,
          }}
        >
          <span>⚠ {scene.data.badge || "LƯU Ý AN TOÀN Y KHOA"}</span>
        </div>

        <h2 style={{ margin: 0, fontSize: 38, fontWeight: 800, color: MEDICAL_THEME.colors.ink }}>
          {scene.title}
        </h2>

        {scene.data.body && (
          <p style={{ margin: 0, fontSize: 24, lineHeight: 1.5, color: MEDICAL_THEME.colors.muted }}>
            {scene.data.body}
          </p>
        )}

        {bullets.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 24, fontSize: 23, lineHeight: 1.6 }}>
            {bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        )}
      </div>
    </SceneShell>
  );
};
