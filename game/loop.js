// @ts-check

/**
 * Fixed 60Hz step. The slice screen skips advance while paused, backgrounded, or finished.
 * Plain ESM: do not import React, React Native, or Expo.
 */

export const STEP_HZ = 60;
export const STEP_MS = 1000 / STEP_HZ;
const MAX_FRAME_MS = 250;
const MAX_STEPS = 5;

/**
 * @typedef {{ acc: number, last: number | null, frames: number, slowFrames: number }} Clock
 */

/** @returns {Clock} */
export function createClock() {
  return { acc: 0, last: null, frames: 0, slowFrames: 0 };
}

/**
 * @param {Clock} clock
 * @param {number} now
 * @param {(dtSeconds: number) => void} step
 * @returns {number} Logic steps run this frame
 */
export function advance(clock, now, step) {
  if (clock.last == null) {
    clock.last = now;
    return 0;
  }
  let frame = now - clock.last;
  clock.last = now;
  if (!(frame > 0)) return 0;
  clock.frames += 1;
  if (frame > 20) clock.slowFrames += 1;
  if (frame > MAX_FRAME_MS) frame = MAX_FRAME_MS;
  clock.acc += frame;
  let steps = 0;
  // 1e-4 ms covers the float gap when a frame is an exact multiple of 1/60.
  while (clock.acc + 1e-4 >= STEP_MS && steps < MAX_STEPS) {
    step(STEP_MS / 1000);
    clock.acc -= STEP_MS;
    steps += 1;
  }
  if (clock.acc < 1e-4) clock.acc = 0;
  if (clock.acc >= STEP_MS) clock.acc = 0;
  return steps;
}
