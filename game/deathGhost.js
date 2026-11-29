// @ts-check

/**
 * Visual leftover of a killed enemy. The fight does not read this.
 * A monk, an archivist, a bear, a lizard, or a spider lasts 300 ms. The Warden lasts 600 ms.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { bearFrame } from './bear.js';
import { lizardFrame } from './lizard.js';
import { spiderFrame } from './spider.js';

/** @typedef {'monk' | 'archivist' | 'warden' | 'bear' | 'lizard' | 'spider'} GhostKind */
/** @typedef {{ kind: GhostKind, x: number, y: number, facing: string, frame: number, age: number }} DeathGhost */

export const GHOST_SECONDS = 0.3;
export const WARDEN_GHOST_SECONDS = 0.6;
const FLASH_SECONDS = 0.08;
const WARDEN_FLASH_SECONDS = 0.16;
const DISSOLVE_STEP_SECONDS = 0.055;
const WARDEN_DISSOLVE_STEP_SECONDS = 0.11;

/** Walk-strip rates. These match the frames drawn while the enemy was alive. */
const MONK_FRAME_SECONDS = 0.25;
const ARCHIVIST_FRAME_SECONDS = 0.25;
const WARDEN_FRAME_SECONDS = 1 / 3;

/**
 * Ordered 4x4 dither. Each step drops the next four ranks:
 * 4, 8, 12, then all 16 cells.
 */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * @param {GhostKind} kind
 */
export function ghostLimit(kind) {
  return kind === 'warden' ? WARDEN_GHOST_SECONDS : GHOST_SECONDS;
}

/**
 * @param {{
 *   x: number,
 *   y: number,
 *   facing?: string,
 *   walk?: number,
 *   phase?: string,
 *   breath?: number,
 * }} enemy
 * @param {GhostKind} kind
 * @returns {DeathGhost}
 */
export function makeGhost(enemy, kind) {
  return {
    kind,
    x: enemy.x,
    y: enemy.y,
    facing: enemy.facing ?? 'down',
    frame: frameAtDeath(enemy, kind),
    age: 0,
  };
}

/**
 * One ghost for each enemy that was alive and is now dead.
 * @param {{ alive: boolean, x: number, y: number, facing?: string, walk?: number, phase?: string, breath?: number }[]} before
 * @param {{ alive: boolean, x: number, y: number, facing?: string, walk?: number, phase?: string, breath?: number }[]} after
 * @param {GhostKind} kind
 * @returns {DeathGhost[]}
 */
export function ghostsFromDeaths(before, after, kind) {
  /** @type {DeathGhost[]} */
  const born = [];
  for (let index = 0; index < after.length; index += 1) {
    const next = after[index];
    if (before[index]?.alive && next && !next.alive) born.push(makeGhost(next, kind));
  }
  return born;
}

/**
 * Age ghosts on the fixed step. A new ghost is appended afterward so this
 * step's dt does not eat into its 300 ms. An empty list comes back unchanged.
 * @param {DeathGhost[]} ghosts
 * @param {number} dtSeconds
 * @returns {DeathGhost[]}
 */
export function stepGhosts(ghosts, dtSeconds) {
  if (ghosts.length === 0) return ghosts;
  /** @type {DeathGhost[]} */
  const next = [];
  let changed = false;
  for (let index = 0; index < ghosts.length; index += 1) {
    const ghost = ghosts[index];
    if (!ghost) continue;
    const age = ghost.age + dtSeconds;
    if (age >= ghostLimit(ghost.kind)) {
      changed = true;
      continue;
    }
    if (age === ghost.age) next.push(ghost);
    else {
      changed = true;
      next.push({ ...ghost, age });
    }
  }
  return changed ? next : ghosts;
}

/**
 * Flash, then four dissolve steps. Rise is in source pixels, upward.
 * @param {number} age
 * @param {GhostKind} kind
 * @returns {{ phase: 'flash', rise: number, step: number } | { phase: 'dissolve', rise: number, step: number }}
 */
export function ghostVisual(age, kind) {
  const flash = kind === 'warden' ? WARDEN_FLASH_SECONDS : FLASH_SECONDS;
  if (age < flash) return { phase: 'flash', rise: 0, step: -1 };
  const stepSeconds = kind === 'warden' ? WARDEN_DISSOLVE_STEP_SECONDS : DISSOLVE_STEP_SECONDS;
  const step = Math.min(3, Math.floor((age - flash) / stepSeconds));
  return { phase: 'dissolve', rise: step + 1, step };
}

/**
 * True when this source pixel is still drawn. Step 3 draws nothing.
 * @param {number} col
 * @param {number} row
 * @param {number} step
 */
export function ditherKeeps(col, row, step) {
  if (step >= 3) return false;
  return (BAYER[row % 4]?.[col % 4] ?? 0) >= (step + 1) * 4;
}

/**
 * The frame the sprite was on when the hit landed.
 * @param {{ walk?: number, phase?: string, breath?: number }} enemy
 * @param {GhostKind} kind
 */
export function frameAtDeath(enemy, kind) {
  if (kind === 'bear') return bearFrame(enemy);
  if (kind === 'lizard') return lizardFrame(enemy);
  if (kind === 'spider') return spiderFrame(enemy);
  if (kind === 'warden') {
    if (enemy.phase !== 'idle') return 0;
    return Math.floor((enemy.breath ?? 0) / WARDEN_FRAME_SECONDS) % 4;
  }
  const walk = enemy.walk ?? 0;
  if (kind === 'archivist') {
    if (enemy.phase === 'telegraph' || walk <= 0) return 0;
    return Math.floor(walk / ARCHIVIST_FRAME_SECONDS) % 4;
  }
  if (walk <= 0) return 0;
  return Math.floor(walk / MONK_FRAME_SECONDS) % 4;
}
