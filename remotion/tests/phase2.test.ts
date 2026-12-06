import assert from "node:assert/strict";
import test from "node:test";
import {
  computeAnimationState,
  computeDrawLineProgress,
  computeFloatingOffset,
  computeNormalizedProgress,
  computeStaggerDelay,
} from "../src/animations/engine.ts";

test("computeNormalizedProgress clamps cleanly between 0 and 1", () => {
  assert.equal(computeNormalizedProgress(-10, 0, 20), 0);
  assert.equal(computeNormalizedProgress(10, 0, 20), 0.5);
  assert.equal(computeNormalizedProgress(40, 0, 20), 1);
});

test("computeStaggerDelay and computeDrawLineProgress stay non-negative", () => {
  assert.equal(computeStaggerDelay(0, 8, 5), 5);
  assert.equal(computeStaggerDelay(3, 8, 5), 29);
  assert.equal(computeDrawLineProgress(10, 10, 20), 0);
  assert.equal(computeDrawLineProgress(30, 10, 20), 1);
});

test("reducedMotion disables floating and entrance transforms", () => {
  assert.equal(computeFloatingOffset(15, 6, 90, true), 0);
  const state = computeAnimationState(
    0,
    120,
    30,
    {
      enter: "slideIn",
      exit: "fadeOut",
      durationFrames: 15,
      delayFrames: 0,
      easing: "smooth",
    },
    true
  );
  assert.equal(state.opacity, 1);
  assert.equal(state.translateY, 0);
  assert.equal(state.scale, 1);
});
