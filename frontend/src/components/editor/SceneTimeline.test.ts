import { describe, expect, it } from "vitest";
import { audioStartFrameFromPointer, sceneClipGeometry } from "./SceneTimeline";
import {
  audioClipSourceRange,
  audioClipDurationInFrames,
  audioFrameFromPointer,
  splitAudioClip,
  trimAudioClipEnd,
  trimAudioClipStart,
} from "./audioClipEditing";
import { AudioTrackSchema } from "../../../../remotion/src/schema/project";
import type { StudioAudioTrack } from "../../api";

const sourceTrack: StudioAudioTrack = {
  id: "track-1",
  assetId: "asset-1",
  url: "/assets/files/tone.wav",
  title: "Test tone",
  durationSeconds: 4,
  startFrame: 60,
  volume: 0.65,
};

describe("audioStartFrameFromPointer", () => {
  it("converts the clip's horizontal position to the nearest frame", () => {
    expect(audioStartFrameFromPointer(250, 100, 10, 30)).toBe(70);
  });

  it("snaps fractional positions to a whole frame", () => {
    expect(audioStartFrameFromPointer(1, 0, 0, 30)).toBe(1);
  });

  it("prevents positions before the timeline origin", () => {
    expect(audioStartFrameFromPointer(90, 100, 14, 30)).toBe(0);
  });
});

describe("sceneClipGeometry", () => {
  it("makes contiguous scene boundaries touch exactly", () => {
    const first = sceneClipGeometry(0, 90, 30);
    const second = sceneClipGeometry(90, 60, 30);
    expect(first.left).toBe(0);
    expect(first.left + first.width).toBe(second.left);
    expect(second.width).toBe(120);
  });

  it("preserves an intentional frame gap", () => {
    const first = sceneClipGeometry(0, 90, 30);
    const second = sceneClipGeometry(120, 60, 30);
    expect(second.left - (first.left + first.width)).toBe(60);
  });
});

describe("audio clip editing", () => {
  it("trims the beginning and advances the source offset by the same frame delta", () => {
    expect(trimAudioClipStart(sourceTrack, 90, 30)).toEqual({
      startFrame: 90,
      trimStartFrame: 30,
      clipDurationInFrames: 90,
    });
  });

  it("can extend a previously trimmed beginning without going before source frame zero", () => {
    const trimmed = {
      ...sourceTrack,
      startFrame: 90,
      trimStartFrame: 30,
      clipDurationInFrames: 90,
    };
    expect(trimAudioClipStart(trimmed, 30, 30)).toEqual({
      startFrame: 60,
      trimStartFrame: 0,
      clipDurationInFrames: 120,
    });
  });

  it("trims and extends the end within the remaining source duration", () => {
    expect(trimAudioClipEnd(sourceTrack, 105, 30)).toEqual({
      startFrame: 60,
      trimStartFrame: 0,
      clipDurationInFrames: 45,
    });
    expect(trimAudioClipEnd(sourceTrack, 300, 30)?.clipDurationInFrames).toBe(
      120
    );
  });

  it("shows legacy clips as the complete untrimmed source range", () => {
    expect(audioClipSourceRange(sourceTrack, 30)).toEqual({
      offsetPercent: 0,
      durationPercent: 100,
      isEdited: false,
    });
  });

  it("maps a trimmed split segment to its original source range", () => {
    expect(
      audioClipSourceRange(
        {
          ...sourceTrack,
          trimStartFrame: 60,
          clipDurationInFrames: 30,
        },
        30
      )
    ).toEqual({
      offsetPercent: 50,
      durationPercent: 25,
      isEdited: true,
    });
  });

  it("keeps a one-frame minimum and prevents negative timeline positions", () => {
    expect(trimAudioClipStart(sourceTrack, 500, 30)).toEqual({
      startFrame: 179,
      trimStartFrame: 119,
      clipDurationInFrames: 1,
    });
    expect(
      trimAudioClipStart(
        {
          ...sourceTrack,
          startFrame: 20,
          trimStartFrame: 20,
          clipDurationInFrames: 100,
        },
        -20,
        30
      )?.startFrame
    ).toBe(0);
    expect(trimAudioClipEnd(sourceTrack, -20, 30)?.clipDurationInFrames).toBe(
      1
    );
  });

  it("snaps pointer positions to whole frames and zero", () => {
    expect(audioFrameFromPointer(31, 0, 30)).toBe(16);
    expect(audioFrameFromPointer(-20, 0, 30)).toBe(0);
  });

  it("splits at an interior frame with contiguous timeline and source ranges", () => {
    const ids = new Set(["track-1", "segment-2"]);
    let attempts = 0;
    const split = splitAudioClip(
      sourceTrack,
      120,
      30,
      ids,
      () => (attempts++ === 0 ? "track-1" : "segment-3")
    );

    expect(split).not.toBeNull();
    expect(split?.[0]).toMatchObject({
      id: "track-1",
      startFrame: 60,
      trimStartFrame: 0,
      clipDurationInFrames: 60,
      volume: 0.65,
      url: sourceTrack.url,
    });
    expect(split?.[1]).toMatchObject({
      id: "segment-3",
      startFrame: 120,
      trimStartFrame: 60,
      clipDurationInFrames: 60,
      volume: 0.65,
      url: sourceTrack.url,
    });
  });

  it.each([60, 180])("rejects a split at clip boundary frame %s", (frame) => {
    expect(splitAudioClip(sourceTrack, frame, 30, new Set(["track-1"]))).toBe(
      null
    );
  });

  it("rejects non-finite split positions", () => {
    expect(
      splitAudioClip(sourceTrack, Number.NaN, 30, new Set(["track-1"]))
    ).toBeNull();
  });

  it("preserves legacy track timing and accepts legacy project data", () => {
    const legacy = AudioTrackSchema.parse(sourceTrack);
    expect(audioClipDurationInFrames(legacy, 30)).toBe(120);
    expect(legacy.trimStartFrame).toBeUndefined();
    expect(legacy.clipDurationInFrames).toBeUndefined();
  });
});
