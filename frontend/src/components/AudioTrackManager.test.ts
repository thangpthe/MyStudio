import { describe, expect, it, vi } from "vitest";
import { getAssetUrl, getHistoryAudioUrl } from "../api";
import {
  getAudioUploadError,
  resolveStudioAudioUrl,
} from "./AudioTrackManager";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getAssetUrl: vi.fn((path: string) => `asset-api:${path}`),
    getHistoryAudioUrl: vi.fn((path: string) => `history-api:${path}`),
  };
});

describe("resolveStudioAudioUrl", () => {
  it("resolves asset-relative paths through the Asset API", () => {
    expect(resolveStudioAudioUrl("/assets/files/narration.mp3")).toBe(
      "asset-api:/assets/files/narration.mp3"
    );
    expect(getAssetUrl).toHaveBeenCalledWith(
      "/assets/files/narration.mp3"
    );
  });

  it("resolves legacy history paths through the audio history API", () => {
    expect(resolveStudioAudioUrl("/history/record-1/audio")).toBe(
      "history-api:/history/record-1/audio"
    );
    expect(getHistoryAudioUrl).toHaveBeenCalledWith(
      "/history/record-1/audio"
    );
  });

  it("preserves absolute URLs", () => {
    expect(resolveStudioAudioUrl("https://cdn.example.test/audio.mp3")).toBe(
      "https://cdn.example.test/audio.mp3"
    );
  });
});

describe("getAudioUploadError", () => {
  it.each(["mp3", "wav", "ogg", "flac"])(
    "accepts supported .%s files within the size limit",
    (extension) => {
      expect(getAudioUploadError(`voice.${extension}`, 1024)).toBeNull();
    }
  );

  it.each(["m4a", "aac", "txt"])("rejects unsupported .%s files", (extension) => {
    expect(getAudioUploadError(`voice.${extension}`, 1024)).toContain(
      "Supported audio formats"
    );
  });

  it("rejects empty files", () => {
    expect(getAudioUploadError("empty.wav", 0)).toBe(
      "Audio files must not be empty."
    );
  });

  it("rejects files larger than 500 MiB", () => {
    expect(getAudioUploadError("voice.wav", 500 * 1024 * 1024 + 1)).toContain(
      "500 MiB"
    );
  });
});
