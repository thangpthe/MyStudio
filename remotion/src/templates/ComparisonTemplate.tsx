import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../schema/project";
import { MEDICAL_THEME } from "../theme/medicalTheme";
import { SceneShell } from "./SceneShell";

export const ComparisonTemplate: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const leftOpacity = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rightOpacity = interpolate(frame, [10, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const left = scene.data.leftColumn ?? { heading: "Nhóm A", points: [] };
  const right = scene.data.rightColumn ?? { heading: "Nhóm B", points: [] };

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 24 }}>
        <h2 style={{ margin: 0, fontSize: 38, fontWeight: 800 }}>{scene.title}</h2>
        <div style={{ flex: 1, display: "flex", gap: 28 }}>
          <div
            style={{
              flex: 1,
              backgroundColor: MEDICAL_THEME.colors.surface,
              borderRadius: MEDICAL_THEME.radii.card,
              padding: 28,
              borderTop: `8px solid ${MEDICAL_THEME.colors.blue}`,
              boxShadow: MEDICAL_THEME.shadow,
              opacity: leftOpacity,
            }}
          >
            <h3 style={{ margin: "0 0 18px", fontSize: 28, color: MEDICAL_THEME.colors.blue }}>
              {left.heading}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 22, fontSize: 22, lineHeight: 1.6 }}>
              {left.points.map((pt, i) => (
                <li key={i}>{pt}</li>
              ))}
            </ul>
          </div>

          <div
            style={{
              flex: 1,
              backgroundColor: MEDICAL_THEME.colors.surface,
              borderRadius: MEDICAL_THEME.radii.card,
              padding: 28,
              borderTop: `8px solid ${MEDICAL_THEME.colors.green}`,
              boxShadow: MEDICAL_THEME.shadow,
              opacity: rightOpacity,
            }}
          >
            <h3 style={{ margin: "0 0 18px", fontSize: 28, color: MEDICAL_THEME.colors.green }}>
              {right.heading}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 22, fontSize: 22, lineHeight: 1.6 }}>
              {right.points.map((pt, i) => (
                <li key={i}>{pt}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </SceneShell>
  );
};
