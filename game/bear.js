// @ts-check

/**
 * The overworld bear. One per some screens. It never changes the tiles.
 * Sword damage is the existing one heart per hit, so 2 HP is two hits.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { isSolid } from '../content/tiles.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { TILE, moveBody, overlapsSolid } from './collision.js';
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
/** Chase becomes a lunge at this range. Exactly 2 counts. */
export const BEAR_LUNGE_RANGE_TILES = 2;
/** Straight-line lunge length, in tiles. */
export const BEAR_LUNGE_TILES = 1.5;
/** Tiles per second during the lunge. */
export const BEAR_LUNGE_TILES_PER_SECOND = 4;
/** Standing flash before the lunge. */
export const BEAR_FLASH_SECONDS = 0.4;
/** White, then normal, each this long, twice. */
export const BEAR_FLASH_BLINK = 0.1;
/** Standing still after the lunge, then back to chase. */
export const BEAR_RECOVER_SECONDS = 1;
/** About a quarter of the screens that are not the start. */
export const BEAR_SCREEN_CHANCE = 0.25;
/** Euclidean tiles from a gap tile, the entrance tile, and a close entry. */
export const BEAR_CLEAR_TILES = 4;
/** Walk strip. Three frames a second, four frames. */
export const BEAR_FRAME_SECONDS = 1 / 3;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {'idle' | 'chase' | 'flash' | 'lunge' | 'recover'} BearPhase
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
 *   aimX: number,
 *   aimY: number,
 *   lungeUx: number,
 *   lungeUy: number,
 *   lungeLeft: number,
 * }} Bear
 * @typedef {{ north: number | null, south: number | null, west: number | null, east: number | null }} BearGaps
 * @typedef {{
 *   col: number,
 *   row: number,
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
 * Still is -1. Walk frames are 0..3, and only while the chase or the lunge is moving.
 * @param {{ phase?: string, walk?: number }} bear
 */
export function bearFrame(bear) {
  if (bear.phase !== 'chase' && bear.phase !== 'lunge') return -1;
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
 * A 25% roll can miss every screen. One legal tile is then placed so the
 * walk is not empty. The 4-tile clearance is unchanged.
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
 * Idle, chase, flash, lunge, recover. A sword hit is applied by the caller
 * and does not cancel the phase.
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
      if (dist <= BEAR_LUNGE_RANGE_TILES) {
        next = {
          ...next,
          phase: 'flash',
          phaseTime: 0,
          walk: 0,
          aimX: hero.x,
          aimY: hero.y,
        };
        continue;
      }
      return chase(next, hero, left, tiles);
    }
    if (next.phase === 'flash') {
      const need = BEAR_FLASH_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = beginLunge(next);
      continue;
    }
    if (next.phase === 'lunge') {
      const moved = advanceLunge(next, left, tiles);
      return moved;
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
  const rng = mulberry32(mixSeed(seed, `bear:${screen.col},${screen.row}`));
  if (rng() >= BEAR_SCREEN_CHANCE) return null;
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
    aimX: 0,
    aimY: 0,
    lungeUx: 0,
    lungeUy: 0,
    lungeLeft: 0,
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
 * Aim at the hero's position from when the flash began.
 * @param {Bear} bear
 * @returns {Bear}
 */
function beginLunge(bear) {
  const dx = bear.aimX - bear.x;
  const dy = bear.aimY - bear.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return { ...bear, phase: 'recover', phaseTime: 0, walk: 0, lungeLeft: 0, lungeUx: 0, lungeUy: 0 };
  }
  return {
    ...bear,
    phase: 'lunge',
    phaseTime: 0,
    walk: 0,
    lungeUx: dx / len,
    lungeUy: dy / len,
    lungeLeft: BEAR_LUNGE_TILES * TILE,
    facing: facingFromVector(dx, dy, bear.facing),
  };
}

/**
 * Straight line. A blocking tile, including the screen edge, stops it.
 * Leftover time after the stop starts the recovery.
 * @param {Bear} bear
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Bear}
 */
function advanceLunge(bear, dtSeconds, tiles) {
  const speed = BEAR_LUNGE_TILES_PER_SECOND * TILE;
  let x = bear.x;
  let y = bear.y;
  let leftDist = bear.lungeLeft;
  let time = dtSeconds;
  let blocked = false;
  const ux = bear.lungeUx;
  const uy = bear.lungeUy;
  while (leftDist >= 1 && time * speed >= 1) {
    if (overlapsSolid(x + ux, y + uy, tiles)) {
      blocked = true;
      break;
    }
    x += ux;
    y += uy;
    leftDist -= 1;
    time -= 1 / speed;
  }
  if (!blocked && leftDist > 1e-4 && time > 1e-9) {
    const frac = Math.min(leftDist, time * speed);
    const nx = x + ux * frac;
    const ny = y + uy * frac;
    if (overlapsSolid(nx, ny, tiles)) blocked = true;
    else {
      x = nx;
      y = ny;
      leftDist -= frac;
      time -= frac / speed;
    }
  }
  const facing = facingFromVector(ux, uy, bear.facing);
  if (blocked || leftDist <= 1e-3) {
    const recover = Math.max(0, time);
    if (recover >= BEAR_RECOVER_SECONDS) {
      return { ...bear, x, y, facing, walk: 0, phase: 'chase', phaseTime: 0, lungeLeft: 0 };
    }
    return { ...bear, x, y, facing, walk: 0, phase: 'recover', phaseTime: recover, lungeLeft: 0 };
  }
  return {
    ...bear,
    x,
    y,
    facing,
    walk: bear.walk + (dtSeconds - time),
    phase: 'lunge',
    lungeLeft: leftDist,
  };
}
