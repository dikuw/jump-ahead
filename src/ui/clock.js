/**
 * Active-play clock. Elapsed active time is accumulated closed segments
 * plus the open segment (now − segmentStart). It does not add interval ticks.
 */

/**
 * @typedef {Object} ClockState
 * @property {number} wallStart
 * @property {number} accumulated Closed active milliseconds, unscaled
 * @property {number | null} segmentStart Open segment, or null while frozen
 */

/**
 * @param {number} now
 * @returns {ClockState}
 */
export function createClock(now) {
  return { wallStart: now, accumulated: 0, segmentStart: now };
}

/**
 * Drop a stretch of wall time that was frozen without being a pause.
 * Active time is unchanged, so the gap does not become paused minutes.
 * @param {ClockState} clock
 * @param {number} gapMs
 * @returns {ClockState}
 */
export function omitWallGap(clock, gapMs) {
  const gap = Math.max(0, gapMs);
  if (gap === 0) return clock;
  return { ...clock, wallStart: clock.wallStart + gap };
}

/**
 * @param {ClockState} clock
 * @param {number} now
 * @param {boolean} running
 * @returns {ClockState}
 */
export function setClockRunning(clock, now, running) {
  if (running && clock.segmentStart == null) {
    return { ...clock, segmentStart: now };
  }
  if (!running && clock.segmentStart != null) {
    return {
      ...clock,
      accumulated: clock.accumulated + Math.max(0, now - clock.segmentStart),
      segmentStart: null,
    };
  }
  return clock;
}

/**
 * @param {ClockState} clock
 * @param {number} now
 * @param {number} scale Multiplies active time only
 */
export function readClock(clock, now, scale) {
  const open =
    clock.segmentStart == null ? 0 : Math.max(0, now - clock.segmentStart);
  const activeReal = clock.accumulated + open;
  const wall = Math.max(0, now - clock.wallStart);
  const factor = scale > 0 ? scale : 1;
  return {
    activeMinutes: (activeReal * factor) / 60000,
    wallMinutes: wall / 60000,
    pausedMinutes: Math.max(0, wall - activeReal) / 60000,
  };
}
