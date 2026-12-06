import React, { useState } from "react";
import { Img } from "remotion";
import { MEDICAL_THEME } from "../theme/medicalTheme";

interface SafeImageProps {
  src?: string;
  alt?: string;
  fit?: "cover" | "contain";
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt = "Minh họa y khoa",
  fit = "contain",
  fallbackLabel = "Chưa có hình minh họa",
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: MEDICAL_THEME.colors.blueSoft,
          color: MEDICAL_THEME.colors.blue,
          fontSize: 20,
          fontWeight: 600,
          textAlign: "center",
          padding: 16,
        }}
      >
        {fallbackLabel}
      </div>
    );
  }

  return (
    <Img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      style={{
        width: "100%",
        height: "100%",
        objectFit: fit,
        display: "block",
      }}
    />
  );
};
