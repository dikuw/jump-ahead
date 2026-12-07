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

/** Shortest slice run, in whole minutes. */
export const SLICE_BUDGET_MIN = 10;

/** Longest slice run, in whole minutes. */
export const SLICE_BUDGET_MAX = 30;

/** The slider starts here. */
export const SLICE_BUDGET_DEFAULT = 15;

/**
 * Every whole minute the slider can choose.
 * @returns {number[]}
 */
export function sliceBudgetSteps() {
  /** @type {number[]} */
  const steps = [];
  for (let minutes = SLICE_BUDGET_MIN; minutes <= SLICE_BUDGET_MAX; minutes += 1) steps.push(minutes);
  return steps;
}

/**
 * Overworld screens across and down. A minute that is not listed uses the
 * largest listed budget that is at most that minute.
 * @type {Record<number, { width: number, height: number }>}
 */
export const OVERWORLD_GRIDS = {
  10: { width: 4, height: 3 },
  15: { width: 5, height: 3 },
  20: { width: 5, height: 4 },
  25: { width: 6, height: 4 },
  30: { width: 6, height: 5 },
};

/**
 * @param {number} minutes
 * @returns {{ width: number, height: number }}
 */
export function overworldGrid(minutes) {
  const listed = Object.keys(OVERWORLD_GRIDS)
    .map(Number)
    .filter((key) => Number.isFinite(key))
    .sort((a, b) => a - b);
  let chosen = listed[0];
  for (const key of listed) {
    if (minutes >= key) chosen = key;
  }
  const grid = chosen == null ? undefined : OVERWORLD_GRIDS[chosen];
  if (!grid) throw new Error(`No overworld grid for ${minutes} minutes`);
  return grid;
}

/**
 * The thumb stays this wide. The finger selects the minute under the thumb's center.
 * @param {number} x
 * @param {number} width
 * @param {number} thumb
 * @param {number[]} [steps]
 */
export function budgetFromTrack(x, width, thumb, steps = sliceBudgetSteps()) {
  if (!(width > thumb) || steps.length <= 1) return SLICE_BUDGET_DEFAULT;
  const travel = width - thumb;
  const along = Math.min(travel, Math.max(0, x - thumb / 2));
  const index = Math.round((along / travel) * (steps.length - 1));
  return steps[index] ?? steps[0] ?? SLICE_BUDGET_DEFAULT;
}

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
