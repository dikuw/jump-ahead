// @ts-check

/**
 * Sword levels. The swing, the reach, and the knockback stay as they are.
 * Plain ESM: do not import React, React Native, or Expo.
 */

/** Damage for levels 1, 2, and 3. */
export const SWORD_DAMAGE = [1, 2, 3];

/** The Warden loses at most this much HP from one hit. */
export const BOSS_DAMAGE_CAP = 2;

export const SWORD_NAMES = ['Training Sword', 'Iron Sword', 'Steel Sword'];

export const IRON_SWORD_LINE = 'You found the Iron Sword! It hits harder.';
export const STEEL_SWORD_LINE = 'You found the Steel Sword! It hits harder still.';

/** Swing pictures. Each file is a 16×16 tile that points up. */
export const SWORD_SWING_FILES = ['sword_swing_1.png', 'sword_swing_2.png', 'sword_swing_3.png'];

/**
 * The swing picture for this level. The hit rectangle does not change with it.
 * @param {number | null | undefined} level
 */
export function swordSwingFile(level) {
  return SWORD_SWING_FILES[clampSwordLevel(level) - 1] ?? SWORD_SWING_FILES[0];
}

/**
 * @param {number | null | undefined} level
 */
export function clampSwordLevel(level) {
  const n = typeof level === 'number' && Number.isInteger(level) ? level : 1;
  if (n < 1) return 1;
  if (n > SWORD_DAMAGE.length) return SWORD_DAMAGE.length;
  return n;
}

/**
 * Hearts removed by one connecting swing.
 * The Warden is capped. Every other enemy takes the full amount.
 * @param {number | null | undefined} level
 * @param {boolean} boss
 */
export function swordHitDamage(level, boss) {
  const raw = SWORD_DAMAGE[clampSwordLevel(level) - 1] ?? 1;
  return boss ? Math.min(BOSS_DAMAGE_CAP, raw) : raw;
}

/**
 * A found sword never lowers the level the hero already has.
 * @param {number | null | undefined} level
 * @param {number} next
 */
export function raiseSword(level, next) {
  return Math.max(clampSwordLevel(level), clampSwordLevel(next));
}
