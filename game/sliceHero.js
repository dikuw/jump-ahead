// @ts-check

/**
 * Walking hero for the slice.
 * game/hero.js stays the text game's hearts and loot. Do not fold this into it.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { ROOMS, START_TILES } from '../content/rooms.js';
import { TILE } from './constants.js';
import { moveBody } from './collision.js';
import { facingFromVector } from './input.js';

/** About four tiles a second, in every direction. The stick length scales it. */
export const TILES_PER_SECOND = 4;

export const MAX_HP = 5;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {{
 *   x: number,
 *   y: number,
 *   facing: Facing,
 *   hp: number,
 *   invuln: number,
 *   swordLeft: number,
 *   swordWait: number,
 *   swordFacing: Facing,
 *   swordHit: boolean,
 * }} SliceHero
 */

/**
 * @param {{ col: number, row: number }} [spawn]
 * @param {number} [hp]
 * @returns {SliceHero}
 */
export function createSliceHero(spawn = ROOMS.start.spawn, hp = MAX_HP) {
  return {
    x: spawn.col * TILE,
    y: spawn.row * TILE,
    facing: 'down',
    hp,
    invuln: 0,
    swordLeft: 0,
    swordWait: 0,
    swordFacing: 'down',
    swordHit: false,
  };
}

/**
 * `move` is a stick vector of length 0..1. Zero keeps the last facing.
 * Diagonals are already normalized, so the speed stays four tiles a second.
 * @param {SliceHero} hero
 * @param {{ x: number, y: number } | null} move
 * @param {number} dtSeconds
 * @param {string[][]} [tiles]
 * @returns {SliceHero}
 */
export function stepSliceHero(hero, move, dtSeconds, tiles = START_TILES) {
  const x = move?.x ?? 0;
  const y = move?.y ?? 0;
  const facing = facingFromVector(x, y, hero.facing);
  if (x === 0 && y === 0) {
    if (facing === hero.facing) return hero;
    return { ...hero, facing };
  }
  const dist = TILES_PER_SECOND * TILE * dtSeconds;
  const moved = moveBody(hero.x, hero.y, x * dist, y * dist, tiles);
  if (moved.x === hero.x && moved.y === hero.y && facing === hero.facing) return hero;
  return { ...hero, x: moved.x, y: moved.y, facing };
}
