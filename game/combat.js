// @ts-check

/**
 * Sword, hearts, and knockback.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { HITBOX, TILE, moveBody } from './collision.js';

const INSET = (TILE - HITBOX) / 2;

/** Hitbox is live for this long. The next swing waits this long from the press. */
export const SWORD_ACTIVE = 0.15;
export const SWORD_COOLDOWN = 0.35;
export const HURT_INVULN = 1;
export const KNOCK_PX = TILE;
export const FLASH_SECONDS = 0.12;

/** Cross-swing, as fractions of a tile, sitting just ahead of the sprite. */
const SWORD_BREADTH = (TILE * 7) / 8;
const SWORD_DEPTH = TILE / 2;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {{ x: number, y: number, w: number, h: number }} Rect
 */

/**
 * @param {number} x Sprite top-left
 * @param {number} y
 * @returns {Rect}
 */
export function bodyRect(x, y) {
  return { x: x + INSET, y: y + INSET, w: HITBOX, h: HITBOX };
}

/** Ink drawing is 8x8 inside the tile. The hitbox is 6x6, centered on that drawing. */
export const INK_SIZE = 6;

/**
 * @param {number} x Sprite top-left of the ink tile
 * @param {number} y
 * @returns {Rect}
 */
export function inkRect(x, y) {
  const inset = (TILE - INK_SIZE) / 2;
  return { x: x + inset, y: y + inset, w: INK_SIZE, h: INK_SIZE };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Facing} facing
 * @returns {Rect}
 */
export function swordRect(x, y, facing) {
  const cross = (TILE - SWORD_BREADTH) / 2;
  if (facing === 'right') return { x: x + TILE, y: y + cross, w: SWORD_DEPTH, h: SWORD_BREADTH };
  if (facing === 'left') return { x: x - SWORD_DEPTH, y: y + cross, w: SWORD_DEPTH, h: SWORD_BREADTH };
  if (facing === 'down') return { x: x + cross, y: y + TILE, w: SWORD_BREADTH, h: SWORD_DEPTH };
  return { x: x + cross, y: y - SWORD_DEPTH, w: SWORD_BREADTH, h: SWORD_DEPTH };
}

/**
 * @param {Rect} a
 * @param {Rect} b
 * @returns {boolean}
 */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Push one tile along facing, one pixel at a time, stopping at a wall.
 * @param {number} x
 * @param {number} y
 * @param {Facing} facing
 * @param {string[][]} tiles
 * @param {number} [distance] Pixels. One tile for a monk, half a tile for the warden.
 * @returns {{ x: number, y: number }}
 */
export function knockback(x, y, facing, tiles, distance = KNOCK_PX) {
  let dx = 0;
  let dy = 0;
  if (facing === 'left') dx = -1;
  else if (facing === 'right') dx = 1;
  else if (facing === 'up') dy = -1;
  else dy = 1;
  let cx = x;
  let cy = y;
  const steps = Math.max(0, Math.round(distance));
  for (let step = 0; step < steps; step += 1) {
    const next = moveBody(cx, cy, dx, dy, tiles);
    if (next.x === cx && next.y === cy) break;
    cx = next.x;
    cy = next.y;
  }
  return { x: cx, y: cy };
}

/**
 * Direction from the monk's center toward the hero, snapped to one axis.
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} hero
 * @returns {Facing}
 */
export function awayFacing(from, hero) {
  const dx = hero.x - from.x;
  const dy = hero.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'down' : 'up';
}
