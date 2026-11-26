// @ts-check

/**
 * Budgets the current library can land.
 * A 5-minute button exists only in dev builds and is not listed here.
 */
export const SUPPORTED_BUDGETS = [15, 30];

/** Steps derived from a beat's typical length. About 20–30 seconds of reading each. */
export const STEPS_PER_MINUTE = 2.5;

/**
 * Multiplies active time so a run can be exercised quickly.
 * Real playtests keep this at 1. Any other value marks the log invalid.
 */
export const DEV_TIME_SCALE = 1;
