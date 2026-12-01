// @ts-check

/**
 * Slice playfield size. Plain ESM: do not import React, React Native, or Expo.
 * Room code reads these. Do not copy the numbers into other files.
 */

/** Tiles across a room. */
export const COLS = 12;

/** Tiles down a room. */
export const ROWS = 12;

/**
 * Source pixels on a side of one tile. Kenney tiles are this size.
 * On screen, a tile is TILE * k / PixelRatio points.
 */
export const TILE = 16;

/** Default slice budget. Acceptance is judged on this one. */
export const BUDGET_MIN = 5;

/** Slice start buttons. 5 is first and is the default. */
export const SLICE_BUDGETS = [5, 10];

/**
 * Overworld screens across and down for each budget in minutes.
 * Tune these. Five minutes is grass and mountain. Longer budgets add desert.
 * @type {Record<number, { width: number, height: number }>}
 */
export const OVERWORLD_GRIDS = {
  5: { width: 3, height: 3 },
  10: { width: 4, height: 3 },
  15: { width: 5, height: 3 },
  20: { width: 5, height: 4 },
  25: { width: 6, height: 4 },
  30: { width: 6, height: 5 },
};

/**
 * k = floor(screenWidthPx / (COLS * TILE)). At least 1.
 * An iPhone 14 Pro (393pt at 3x) is k = 6.
 * @param {number} screenWidthPx
 * @returns {number}
 */
export function playfieldScale(screenWidthPx) {
  if (!Number.isFinite(screenWidthPx) || screenWidthPx <= 0) return 1;
  return Math.max(1, Math.floor(screenWidthPx / (COLS * TILE)));
}
