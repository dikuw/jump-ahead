// @ts-check

/**
 * The maiden stands in the last room. She is not an enemy.
 * Plain ESM: do not import React, React Native, or Expo.
 */

/** Center column of the 12-wide room. */
export const MAIDEN_COL = 5;

/** Four tiles up from the bottom wall. */
export const MAIDEN_ROW = 7;

/** Idle strip. One frame each half second. */
export const MAIDEN_FRAME_SECONDS = 0.5;

export const MAIDEN_LINES = ['You came for me.', 'Thank you, brave one.'];

/**
 * @param {{ rescued?: boolean } | null | undefined} log
 * @returns {string}
 */
export function finishTitle(log) {
  return log && log.rescued === true ? 'You rescued her!' : 'Run finished';
}
