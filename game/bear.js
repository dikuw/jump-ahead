// @ts-check

/**
 * The overworld bear. One per some screens. It never changes the tiles.
 * Sword damage is the existing one heart per hit, so 2 HP is two hits.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { isSolid } from '../content/tiles.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { biomeSpawnChance } from './biomes.js';
import { bodyRect } from './combat.js';
import { TILE, moveBody } from './collision.js';
import { COLS, ROWS } from './constants.js';
import { facingFromVector } from './input.js';

/** Two sword hits. The sword itself still takes one heart per swing. */
export const BEAR_HP = 2;
/** Tiles per second while chasing. */
export const BEAR_TILES_PER_SECOND = 0.8;
/** Idle until the hero is this close. Exactly 6 counts as close. */
export const BEAR_AGGRO_TILES = 6;
/** Chase ends when the hero is farther than this. Exactly 9 still chases. */
export const BEAR_LEASH_TILES = 9;
/** Chase becomes a swipe at this range. Exactly 1.7 counts. */
export const BEAR_SWIPE_RANGE_TILES = 1.7;
/** Standing rear-back before the swipe. The sprite shifts; the hitbox does not. */
export const BEAR_WINDUP_SECONDS = 0.5;
/** One source pixel, opposite the locked facing. */
export const BEAR_REAR_PX = 1;
/** The claw is in front of the bear for this long. Three frames, one each tenth. */
export const BEAR_SWIPE_SECONDS = 0.3;
export const BEAR_SWIPE_FRAME_SECONDS = 0.1;
/** The swipe picture and its hit box. */
export const BEAR_SWIPE_SIZE = 24;
/** Standing still after the swipe, then back to chase. */
export const BEAR_RECOVER_SECONDS = 1;
/** Grass still rolls a bear on a quarter of its screens. Other biomes use BIOME_SPAWN. */
/** Euclidean tiles from a gap tile, the entrance tile, and a close entry. */
export const BEAR_CLEAR_TILES = 4;
/** Walk strip. Three frames a second, four frames. */
export const BEAR_FRAME_SECONDS = 1 / 3;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {'idle' | 'chase' | 'windup' | 'swipe' | 'recover'} BearPhase
 * @typedef {{
 *   id: string,
 *   alive: boolean,
 *   hp: number,
 *   x: number,
 *   y: number,
 *   facing: Facing,
 *   walk: number,
 *   flash: number,
 *   phase: BearPhase,
 *   phaseTime: number,
 * }} Bear
 * @typedef {{ north: number | null, south: number | null, west: number | null, east: number | null }} BearGaps
 * @typedef {{
 *   col: number,
 *   row: number,
 *   biome?: 'grass' | 'desert' | 'mountain',
 *   tiles: string[][],
 *   gaps: BearGaps,
 *   entrance: { col: number, row: number } | null,
 * }} BearScreen
 * @typedef {{
 *   start: { col: number, row: number },
 *   screens: BearScreen[][],
 * }} BearWorld
 */

/**
 * Sprite top-left to sprite top-left, in tiles. Same measurement as a monk.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 */
export function bearDistance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by) / TILE;
}

/**
 * Still is -1. Walk frames are 0..3, and only while the chase is moving.
 * @param {{ phase?: string, walk?: number }} bear
 */
export function bearFrame(bear) {
  if (bear.phase !== 'chase') return -1;
  const walk = bear.walk ?? 0;
  if (walk <= 0) return -1;
  return Math.floor(walk / BEAR_FRAME_SECONDS) % 4;
}

/**
 * @param {number} col
 * @param {number} row
 */
export function bearScreenKey(col, row) {
  return `${col},${row}`;
}

/**
 * One authored tile per screen, or null. The start screen is always null.
 * The same seed returns the same tiles. Tiles are not changed.
 * @param {BearWorld} world
 * @param {number} seed
 * @returns {Record<string, { col: number, row: number } | null>}
 */
export function bearSpawns(world, seed) {
  /** @type {Record<string, { col: number, row: number } | null>} */
  const out = {};
  for (let row = 0; row < world.screens.length; row += 1) {
    const line = world.screens[row] ?? [];
    for (let col = 0; col < line.length; col += 1) {
      const screen = line[col];
      const key = bearScreenKey(col, row);
      if (!screen || (col === world.start.col && row === world.start.row)) {
        out[key] = null;
        continue;
      }
      out[key] = authoredSpawn(seed, screen);
    }
  }
  ensureOneBear(world, seed, out);
  return out;
}

/**
 * A roll can miss every screen that allows a bear. One legal tile is then
 * placed on grass or mountain, never where the bear chance is 0.
 * @param {BearWorld} world
 * @param {number} seed
 * @param {Record<string, { col: number, row: number } | null>} out
 */
function ensureOneBear(world, seed, out) {
  for (const tile of Object.values(out)) {
    if (tile) return;
  }
  const rng = mulberry32(mixSeed(seed, 'bear-one'));
  /** @type {{ col: number, row: number, legal: { col: number, row: number }[] }[]} */
  const choices = [];
  for (let row = 0; row < world.screens.length; row += 1) {
    const line = world.screens[row] ?? [];
    for (let col = 0; col < line.length; col += 1) {
      const screen = line[col];
      if (!screen || (col === world.start.col && row === world.start.row)) continue;
      if (!(biomeSpawnChance(screen.biome, 'bear') > 0)) continue;
      const legal = legalTiles(screen);
      if (legal.length > 0) choices.push({ col, row, legal });
    }
  }
  if (choices.length === 0) return;
  const picked = choices[Math.floor(rng() * choices.length)];
  if (!picked) return;
  const tile = picked.legal[Math.floor(rng() * picked.legal.length)];
  if (!tile) return;
  out[bearScreenKey(picked.col, picked.row)] = tile;
}

/**
 * The bear that appears as the hero enters, or null when this screen has
 * none or the bear was already killed. A spawn within 4 tiles of this
 * entry is replaced for this visit by another legal tile.
 * @param {BearWorld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number }} entry
 * @param {readonly string[]} killed
 * @returns {Bear | null}
 */
export function bearForEntry(world, seed, screenCol, screenRow, entry, killed) {
  const key = bearScreenKey(screenCol, screenRow);
  if (killed.includes(key)) return null;
  const screen = world.screens[screenRow]?.[screenCol];
  if (!screen) return null;
  const home = bearSpawns(world, seed)[key];
  if (!home) return null;
  const spot = appearTile(screen, seed, home, entry);
  if (!spot) return null;
  return makeBear(key, spot);
}

/**
 * Idle, chase, windup, swipe, recover. A sword hit is applied by the caller
 * and does not cancel the phase. Facing locks when the windup starts.
 * @param {Bear} bear
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Bear}
 */
export function stepBear(bear, hero, dtSeconds, tiles) {
  const flash = Math.max(0, bear.flash - dtSeconds);
  let next = flash === bear.flash ? bear : { ...bear, flash };
  let left = dtSeconds;
  while (left > 1e-9) {
    const dist = bearDistance(hero.x, hero.y, next.x, next.y);
    if (next.phase === 'idle') {
      if (dist > BEAR_AGGRO_TILES) return next.flash === bear.flash && next.walk === bear.walk ? bear : next;
      next = { ...next, phase: 'chase', phaseTime: 0 };
      continue;
    }
    if (next.phase === 'chase') {
      if (dist > BEAR_LEASH_TILES) return { ...next, phase: 'idle', phaseTime: 0, walk: 0 };
      if (dist <= BEAR_SWIPE_RANGE_TILES + 1e-9) {
        next = {
          ...next,
          phase: 'windup',
          phaseTime: 0,
          walk: 0,
          facing: facingFromVector(hero.x - next.x, hero.y - next.y, next.facing),
        };
        continue;
      }
      return chase(next, hero, left, tiles);
    }
    if (next.phase === 'windup') {
      const need = BEAR_WINDUP_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = { ...next, phase: 'swipe', phaseTime: 0, walk: 0 };
      continue;
    }
    if (next.phase === 'swipe') {
      const need = BEAR_SWIPE_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = { ...next, phase: 'recover', phaseTime: 0, walk: 0 };
      continue;
    }
    const need = BEAR_RECOVER_SECONDS - next.phaseTime;
    if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
    left -= need;
    next = { ...next, phase: 'chase', phaseTime: 0, walk: 0 };
  }
  return next;
}

/**
 * @param {number} seed
 * @param {BearScreen} screen
 * @returns {{ col: number, row: number } | null}
 */
function authoredSpawn(seed, screen) {
  const chance = biomeSpawnChance(screen.biome, 'bear');
  if (!(chance > 0)) return null;
  const rng = mulberry32(mixSeed(seed, `bear:${screen.col},${screen.row}`));
  if (rng() >= chance) return null;
  const legal = legalTiles(screen);
  if (legal.length === 0) return null;
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {BearScreen} screen
 * @param {number} seed
 * @param {{ col: number, row: number }} home
 * @param {{ x: number, y: number }} entry
 * @returns {{ col: number, row: number } | null}
 */
function appearTile(screen, seed, home, entry) {
  if (pointTiles(home, entry.x, entry.y) >= BEAR_CLEAR_TILES) return home;
  const legal = legalTiles(screen).filter((tile) => pointTiles(tile, entry.x, entry.y) >= BEAR_CLEAR_TILES);
  if (legal.length === 0) return null;
  const rng = mulberry32(
    mixSeed(seed, `bear-shift:${screen.col},${screen.row}:${Math.round(entry.x)}:${Math.round(entry.y)}`),
  );
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {BearScreen} screen
 * @returns {{ col: number, row: number }[]}
 */
function legalTiles(screen) {
  const gaps = gapCells(screen.gaps);
  /** @type {{ col: number, row: number }[]} */
  const out = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (isSolid(screen.tiles[row]?.[col])) continue;
      const here = { col, row };
      let clear = true;
      for (let index = 0; index < gaps.length; index += 1) {
        const gap = gaps[index];
        if (gap && tileTiles(here, gap) < BEAR_CLEAR_TILES) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      if (screen.entrance && tileTiles(here, screen.entrance) < BEAR_CLEAR_TILES) continue;
      out.push(here);
    }
  }
  return out;
}

/**
 * @param {BearGaps} gaps
 * @returns {{ col: number, row: number }[]}
 */
function gapCells(gaps) {
  /** @type {{ col: number, row: number }[]} */
  const cells = [];
  if (gaps.north != null) {
    cells.push({ col: gaps.north, row: 0 }, { col: gaps.north + 1, row: 0 });
  }
  if (gaps.south != null) {
    cells.push({ col: gaps.south, row: ROWS - 1 }, { col: gaps.south + 1, row: ROWS - 1 });
  }
  if (gaps.west != null) {
    cells.push({ col: 0, row: gaps.west }, { col: 0, row: gaps.west + 1 });
  }
  if (gaps.east != null) {
    cells.push({ col: COLS - 1, row: gaps.east }, { col: COLS - 1, row: gaps.east + 1 });
  }
  return cells;
}

/**
 * @param {{ col: number, row: number }} a
 * @param {{ col: number, row: number }} b
 */
function tileTiles(a, b) {
  return Math.hypot(a.col - b.col, a.row - b.row);
}

/**
 * Tile top-left against a sprite top-left.
 * @param {{ col: number, row: number }} tile
 * @param {number} x
 * @param {number} y
 */
function pointTiles(tile, x, y) {
  return Math.hypot(tile.col * TILE - x, tile.row * TILE - y) / TILE;
}

/**
 * @param {string} id
 * @param {{ col: number, row: number }} tile
 * @returns {Bear}
 */
function makeBear(id, tile) {
  return {
    id,
    alive: true,
    hp: BEAR_HP,
    x: tile.col * TILE,
    y: tile.row * TILE,
    facing: 'down',
    walk: 0,
    flash: 0,
    phase: 'idle',
    phaseTime: 0,
  };
}

/**
 * Free direction, then the hero's axis slide. Out of bounds stays solid,
 * so a gap does not let the bear leave the screen.
 * @param {Bear} bear
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Bear}
 */
function chase(bear, hero, dtSeconds, tiles) {
  const dx = hero.x - bear.x;
  const dy = hero.y - bear.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = BEAR_TILES_PER_SECOND * TILE * dtSeconds;
  const moved = moveBody(bear.x, bear.y, (dx / len) * step, (dy / len) * step, tiles);
  const moving = moved.x !== bear.x || moved.y !== bear.y;
  const facing = facingFromVector(dx, dy, bear.facing);
  return {
    ...bear,
    x: moved.x,
    y: moved.y,
    facing,
    walk: moving ? bear.walk + dtSeconds : 0,
  };
}

/**
 * One source pixel opposite the locked facing, and only during the windup.
 * @param {Pick<Bear, 'phase' | 'facing'>} bear
 * @returns {{ x: number, y: number }}
 */
export function bearRearOffset(bear) {
  if (bear.phase !== 'windup') return { x: 0, y: 0 };
  if (bear.facing === 'left') return { x: BEAR_REAR_PX, y: 0 };
  if (bear.facing === 'right') return { x: -BEAR_REAR_PX, y: 0 };
  if (bear.facing === 'up') return { x: 0, y: BEAR_REAR_PX };
  return { x: 0, y: -BEAR_REAR_PX };
}

/**
 * Claw frame 0, 1, or 2 while the swipe is active. Otherwise -1.
 * @param {Pick<Bear, 'phase' | 'phaseTime'>} bear
 */
export function bearSwipeFrame(bear) {
  if (bear.phase !== 'swipe') return -1;
  const index = Math.floor((bear.phaseTime ?? 0) / BEAR_SWIPE_FRAME_SECONDS);
  return Math.min(2, Math.max(0, index));
}

/**
 * 24×24 in front of the bear's 12×12 box. Its near edge touches that box.
 * Null outside the swipe. The box itself does not move.
 * @param {Pick<Bear, 'phase' | 'facing' | 'x' | 'y'>} bear
 * @returns {{ x: number, y: number, w: number, h: number } | null}
 */
export function bearSwipeRect(bear) {
  if (bear.phase !== 'swipe') return null;
  const box = bodyRect(bear.x, bear.y);
  const size = BEAR_SWIPE_SIZE;
  const midX = box.x + box.w / 2;
  const midY = box.y + box.h / 2;
  if (bear.facing === 'right') return { x: box.x + box.w, y: midY - size / 2, w: size, h: size };
  if (bear.facing === 'left') return { x: box.x - size, y: midY - size / 2, w: size, h: size };
  if (bear.facing === 'down') return { x: midX - size / 2, y: box.y + box.h, w: size, h: size };
  return { x: midX - size / 2, y: box.y - size, w: size, h: size };
}
