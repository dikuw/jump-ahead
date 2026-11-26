// @ts-check

/**
 * Longest budget the current library is built to land.
 * 60 and 120 minute runs stay informational until the library has
 * 40 or more distinct beats. The app should clamp the player's
 * time choice to this value.
 */
export const MAX_SUPPORTED_BUDGET_MINUTES = 30;
