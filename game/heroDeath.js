// @ts-check

/**
 * The hero's death pictures. Motion is fixed. The fight reads none of it.
 * At 1.5 seconds the existing respawn fade starts.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { COLS, ROWS, TILE } from './constants.js';

export const HERO_FLASH_SECONDS = 0.1;
export const HERO_DEATH_SECONDS = 1.5;
const GRAVITY = 120;

/**
 * @typedef {{
 *   id: string,
 *   w: number,
 *   h: number,
 *   vx: number,
 *   vy: number,
 *   hop: number,
 *   x0: number,
 *   y0: number,
 *   x: number,
 *   y: number,
 *   height: number,
 * }} Bone
 */

/** Ground velocity is sprite-pixels per second. Hop is the starting upward speed. */
const PIECES = [
  { id: 'death_skull', w: 8, h: 8, vx: 0, vy: -20, hop: 90 },
  { id: 'death_long_h', w: 9, h: 5, vx: 60, vy: 0, hop: 70 },
  { id: 'death_long_v', w: 5, h: 9, vx: -60, vy: 0, hop: 70 },
  { id: 'death_short_h', w: 7, h: 5, vx: 42, vy: 42, hop: 80 },
  { id: 'death_short_v', w: 5, h: 7, vx: -42, vy: 42, hop: 80 },
  { id: 'death_rib_a', w: 6, h: 5, vx: 42, vy: -42, hop: 60 },
  { id: 'death_rib_b', w: 6, h: 5, vx: -42, vy: -42, hop: 60 },
];

/**
 * Seven pieces, centered on the hero, still on the ground.
 * @param {{ x: number, y: number }} hero
 * @returns {Bone[]}
 */
export function spawnBones(hero) {
  const centerX = hero.x + TILE / 2;
  const centerY = hero.y + TILE / 2;
  return PIECES.map((piece) => {
    const x0 = centerX - piece.w / 2;
    const y0 = centerY - piece.h / 2;
    const parked = clampInner(x0, y0, piece.w, piece.h);
    return {
      ...piece,
      x0,
      y0,
      x: parked.x,
      y: parked.y,
      height: 0,
    };
  });
}

/**
 * Place every piece at t seconds after the burst.
 * One bounce at 40% hop speed. Ground speed halves on that bounce, then stops.
 * @param {Bone[]} bones
 * @param {number} tBurst
 * @returns {Bone[]}
 */
export function poseBones(bones, tBurst) {
  return bones.map((bone) => poseBone(bone, tBurst));
}

/**
 * @param {Bone} bone
 * @param {number} tBurst
 * @returns {Bone}
 */
function poseBone(bone, tBurst) {
  const t = tBurst > 0 ? tBurst : 0;
  const first = bone.hop / GRAVITY;
  const second = first + (bone.hop * 0.4) / GRAVITY;
  let x = bone.x0;
  let y = bone.y0;
  let height = 0;
  if (t <= first) {
    x = bone.x0 + bone.vx * t;
    y = bone.y0 + bone.vy * t;
    height = bone.hop * t - GRAVITY * t * t;
  } else if (t <= second) {
    const u = t - first;
    x = bone.x0 + bone.vx * first + (bone.vx / 2) * u;
    y = bone.y0 + bone.vy * first + (bone.vy / 2) * u;
    const hop = bone.hop * 0.4;
    height = hop * u - GRAVITY * u * u;
  } else {
    const hopSpan = second - first;
    x = bone.x0 + bone.vx * first + (bone.vx / 2) * hopSpan;
    y = bone.y0 + bone.vy * first + (bone.vy / 2) * hopSpan;
    height = 0;
  }
  if (height < 0) height = 0;
  const parked = clampInner(x, y, bone.w, bone.h);
  return { ...bone, x: parked.x, y: parked.y, height };
}

/**
 * The inner floor of a 12x12 room. Pieces stop at that rectangle.
 * Pillars are not checked.
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 */
function clampInner(x, y, w, h) {
  const min = TILE;
  const maxX = (COLS - 1) * TILE - w;
  const maxY = (ROWS - 1) * TILE - h;
  return {
    x: Math.min(maxX, Math.max(min, x)),
    y: Math.min(maxY, Math.max(min, y)),
  };
}
