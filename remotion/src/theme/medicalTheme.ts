import type { Scene } from "../schema/project";

export const MEDICAL_THEME = {
  fonts: {
    heading: '"Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif',
    body: '"Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif',
  },
  backgrounds: {
    white: "#f8fafc",
    mint: "#ecfdf5",
    sky: "#eff6ff",
    warm: "#fff7ed",
    alert: "#fef2f2",
  } satisfies Record<Scene["background"], string>,
  colors: {
    ink: "#0f172a",
    muted: "#475569",
    border: "#cbd5e1",
    surface: "#ffffff",
    blue: "#0284c7",
    blueSoft: "#e0f2fe",
    green: "#059669",
    greenSoft: "#d1fae5",
    orange: "#d97706",
    orangeSoft: "#fef3c7",
    red: "#dc2626",
    redSoft: "#fee2e2",
  },
  radii: {
    card: 20,
    pill: 999,
  },
  shadow: "0 14px 36px rgba(15, 23, 42, 0.08)",
} as const;

export function resolveAccentColor(
  accent?: "blue" | "green" | "orange" | "red"
): { fg: string; bg: string } {
  switch (accent) {
    case "green":
      return { fg: MEDICAL_THEME.colors.green, bg: MEDICAL_THEME.colors.greenSoft };
    case "orange":
      return { fg: MEDICAL_THEME.colors.orange, bg: MEDICAL_THEME.colors.orangeSoft };
    case "red":
      return { fg: MEDICAL_THEME.colors.red, bg: MEDICAL_THEME.colors.redSoft };
    case "blue":
    default:
      return { fg: MEDICAL_THEME.colors.blue, bg: MEDICAL_THEME.colors.blueSoft };
  }
}
