// @ts-check

/**
 * Axis-separated slide against solid tiles.
 * Plain ESM: do not import React, React Native, or Expo.
 * The hitbox is three quarters of a tile, so it stays with the tile size.
 */

import { isSolid } from '../content/tiles.js';
import { TILE } from './constants.js';

export { TILE };

/** Three quarters of a tile. */
export const HITBOX = (TILE * 3) / 4;
const INSET = (TILE - HITBOX) / 2;

/**
 * @param {string[][]} tiles
 * @param {number} col
 * @param {number} row
 * @returns {boolean}
 */
export function solidAt(tiles, col, row) {
  const line = tiles[row];
  if (!line) return true;
  const id = line[col];
  if (id == null) return true;
  return isSolid(id);
}

/**
 * @param {number} x Sprite top-left, in room pixels
 * @param {number} y
 * @param {string[][]} tiles
 * @returns {boolean}
 */
export function overlapsSolid(x, y, tiles) {
  const left = x + INSET;
  const top = y + INSET;
  const right = x + INSET + HITBOX;
  const bottom = y + INSET + HITBOX;
  const x0 = Math.floor(left / TILE);
  const y0 = Math.floor(top / TILE);
  const x1 = Math.floor((right - 1e-9) / TILE);
  const y1 = Math.floor((bottom - 1e-9) / TILE);
  for (let row = y0; row <= y1; row += 1) {
    for (let col = x0; col <= x1; col += 1) {
      if (solidAt(tiles, col, row)) return true;
    }
  }
  return false;
}

/**
 * Apply X, then Y. A blocked axis is dropped so the other axis still slides.
 * @param {number} x
 * @param {number} y
 * @param {number} dx
 * @param {number} dy
 * @param {string[][]} tiles
 * @returns {{ x: number, y: number }}
 */
export function moveBody(x, y, dx, dy, tiles) {
  let nextX = x;
  if (dx !== 0 && !overlapsSolid(x + dx, y, tiles)) nextX = x + dx;
  let nextY = y;
  if (dy !== 0 && !overlapsSolid(nextX, y + dy, tiles)) nextY = y + dy;
  return { x: nextX, y: nextY };
}
