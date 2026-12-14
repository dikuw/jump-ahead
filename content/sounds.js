// @ts-check

/**
 * Sound ids for the slice. The UI owns the files and the players.
 * Plain ESM: do not import React, React Native, or Expo.
 */

/** Every effect is scaled by this. There is no other volume. */
export const SFX_VOLUME = 0.8;

/** Id to file name under /assets/sounds/. */
export const SOUND_FILES = {
  sword_swing: 'sword_swing.wav',
  monk_death: 'monk_death.wav',
  archivist_death: 'archivist_death.wav',
  warden_death: 'warden_death.wav',
  bear_death: 'bear_death.wav',
  lizard_death: 'lizard_death.wav',
  spider_death: 'spider_death.wav',
  hero_hurt: 'hero_hurt.wav',
  hero_death: 'hero_death.wav',
  heart_pickup: 'heart_pickup.wav',
  heart_container: 'heart_container.wav',
  door_open: 'door_open.wav',
  potion_pickup: 'potion_pickup.wav',
  potion_drink: 'potion_drink.wav',
};

/** A second hero-hurt sound inside this window is dropped. Damage is unchanged. */
export const HERO_HURT_GAP_MS = 150;

/**
 * @param {number} nowMs
 * @param {number} lastMs
 * @returns {boolean}
 */
export function heroHurtAllowed(nowMs, lastMs) {
  return nowMs - lastMs >= HERO_HURT_GAP_MS;
}

/**
 * Which file a game event plays. Strings such as "hurt" play nothing.
 * @param {{ type?: string, kind?: string } | string | null | undefined} event
 * @returns {keyof typeof SOUND_FILES | null}
 */
export function soundIdFor(event) {
  if (!event || typeof event !== 'object') return null;
  if (event.type === 'sword_swing') return 'sword_swing';
  if (event.type === 'enemy_died' && event.kind === 'monk') return 'monk_death';
  if (event.type === 'enemy_died' && event.kind === 'archivist') return 'archivist_death';
  if (event.type === 'enemy_died' && event.kind === 'warden') return 'warden_death';
  if (event.type === 'enemy_died' && event.kind === 'bear') return 'bear_death';
  if (event.type === 'enemy_died' && event.kind === 'lizard') return 'lizard_death';
  if (event.type === 'enemy_died' && event.kind === 'spider') return 'spider_death';
  if (event.type === 'hero_hurt') return 'hero_hurt';
  if (event.type === 'hero_died') return 'hero_death';
  if (event.type === 'heart_pickup') return 'heart_pickup';
  if (event.type === 'heart_container') return 'heart_container';
  if (event.type === 'door_open') return 'door_open';
  if (event.type === 'potion_pickup') return 'potion_pickup';
  if (event.type === 'potion_drink') return 'potion_drink';
  return null;
}
