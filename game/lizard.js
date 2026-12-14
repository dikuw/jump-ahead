// @ts-check

/**
 * The overworld lizard. One on some screens, never on the bear's tile.
 * Its roll uses its own sub-seed, so bear tiles stay where they were.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { isSolid } from '../content/tiles.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { biomeSpawnChance } from './biomes.js';
import { TILE, moveBody } from './collision.js';
import { COLS, ROWS } from './constants.js';
import { facingFromVector } from './input.js';
import { bearScreenKey, bearSpawns } from './bear.js';

/** One sword hit. The sword itself still takes one heart per swing. */
export const LIZARD_HP = 1;
/** Contact box, centered on the 16px sprite. */
export const LIZARD_HIT_W = 12;
export const LIZARD_HIT_H = 10;
/** Tiles per second while creeping. */
export const LIZARD_CREEP_TILES_PER_SECOND = 1.2;
/** Idle until the hero is this close. Exactly 6 counts as close. */
export const LIZARD_AGGRO_TILES = 6;
/** Creep ends when the hero is farther than this. Exactly 8 still creeps. */
export const LIZARD_LEASH_TILES = 8;
/** Creep becomes a tongue attack at this range. Exactly 4 counts. */
export const LIZARD_TONGUE_RANGE_TILES = 4;
/** Two flicks. Each grows for 0.1s and shrinks for 0.1s. */
export const LIZARD_FLICK_SECONDS = 0.4;
export const LIZARD_FLICK_GROW_SECONDS = 0.1;
export const LIZARD_FLICK_SHRINK_SECONDS = 0.1;
export const LIZARD_FLICK_TILES = 1;
/** The long tongue. Grow, hold, then retract. */
export const LIZARD_TONGUE_SECONDS = 0.5;
export const LIZARD_TONGUE_GROW_SECONDS = 0.15;
export const LIZARD_TONGUE_HOLD_SECONDS = 0.15;
export const LIZARD_TONGUE_RETRACT_SECONDS = 0.2;
export const LIZARD_TONGUE_TILES = 4;
/** Hit thickness, in source pixels. The picture can be taller. */
export const LIZARD_TONGUE_THICKNESS = 3;
/** Standing still after the tongue, then creep or idle by distance. */
export const LIZARD_RECOVER_SECONDS = 1;
/** Grass rolls a lizard on a tenth of its screens. Desert is higher. Mountain is none. */
/** Euclidean tiles from a gap tile, the entrance tile, and a close entry. */
export const LIZARD_CLEAR_TILES = 4;
/** Walk strip. Six frames a second, four frames, and only while moving. */
export const LIZARD_FRAME_SECONDS = 1 / 6;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {'idle' | 'creep' | 'flick' | 'tongue' | 'recover'} LizardPhase
 * @typedef {{
 *   id: string,
 *   alive: boolean,
 *   hp: number,
 *   x: number,
 *   y: number,
 *   facing: Facing,
 *   walk: number,
 *   flash: number,
 *   phase: LizardPhase,
 *   phaseTime: number,
 * }} Lizard
 * @typedef {{ col: number, row: number } | null} SpawnTile
 * @typedef {{
 *   col: number,
 *   row: number,
 *   biome?: 'grass' | 'desert' | 'mountain' | 'snow',
 *   tiles: string[][],
 *   gaps: { north: number | null, south: number | null, west: number | null, east: number | null },
 *   entrance: { col: number, row: number } | null,
 * }} LizardScreen
 * @typedef {{
 *   start: { col: number, row: number },
 *   screens: LizardScreen[][],
 * }} LizardWorld
 */

const HIT_X = (TILE - LIZARD_HIT_W) / 2;
const HIT_Y = (TILE - LIZARD_HIT_H) / 2;

/**
 * 12 by 10, centered. The hero's box stays the shared 12 by 12.
 * @param {number} x
 * @param {number} y
 */
export function lizardBodyRect(x, y) {
  return { x: x + HIT_X, y: y + HIT_Y, w: LIZARD_HIT_W, h: LIZARD_HIT_H };
}

/**
 * Still is -1. Walk frames are 0..3, and only while the creep is moving.
 * @param {{ phase?: string, walk?: number }} lizard
 */
export function lizardFrame(lizard) {
  if (lizard.phase !== 'creep') return -1;
  const walk = lizard.walk ?? 0;
  if (walk <= 0) return -1;
  return Math.floor(walk / LIZARD_FRAME_SECONDS) % 4;
}

/**
 * One authored tile per screen, or null. The start screen is always null.
 * A bear's tile is skipped. Tiles are not changed, and bear spawns are not changed.
 * @param {LizardWorld} world
 * @param {number} seed
 * @returns {Record<string, SpawnTile>}
 */
export function lizardSpawns(world, seed) {
  const bears = bearSpawns(world, seed);
  /** @type {Record<string, SpawnTile>} */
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
      out[key] = authoredSpawn(seed, screen, bears[key] ?? null);
    }
  }
  return out;
}

/**
 * The lizard that appears as the hero enters, or null when this screen has
 * none or the lizard was already killed. A spawn within 4 tiles of this
 * entry, or on the bear that is actually standing here, is replaced for
 * this visit by another legal tile.
 * @param {LizardWorld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number }} entry
 * @param {readonly string[]} killed
 * @param {{ col: number, row: number } | null} bearTile
 * @returns {Lizard | null}
 */
export function lizardForEntry(world, seed, screenCol, screenRow, entry, killed, bearTile) {
  const key = bearScreenKey(screenCol, screenRow);
  if (killed.includes(key)) return null;
  const screen = world.screens[screenRow]?.[screenCol];
  if (!screen) return null;
  const home = lizardSpawns(world, seed)[key];
  if (!home) return null;
  const spot = appearTile(screen, seed, home, entry, bearTile);
  if (!spot) return null;
  return makeLizard(key, spot);
}

/**
 * Idle, creep, flick, tongue, recover. A sword hit is applied by the caller
 * and does not cancel the phase. Facing locks when the flick starts.
 * @param {Lizard} lizard
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Lizard}
 */
export function stepLizard(lizard, hero, dtSeconds, tiles) {
  const flash = Math.max(0, lizard.flash - dtSeconds);
  let next = flash === lizard.flash ? lizard : { ...lizard, flash };
  let left = dtSeconds;
  while (left > 1e-9) {
    const dist = distance(hero.x, hero.y, next.x, next.y);
    if (next.phase === 'idle') {
      if (dist > LIZARD_AGGRO_TILES) return next.flash === lizard.flash && next.walk === lizard.walk ? lizard : next;
      next = { ...next, phase: 'creep', phaseTime: 0 };
      continue;
    }
    if (next.phase === 'creep') {
      if (dist > LIZARD_LEASH_TILES) return { ...next, phase: 'idle', phaseTime: 0, walk: 0 };
      if (dist <= LIZARD_TONGUE_RANGE_TILES) {
        next = {
          ...next,
          phase: 'flick',
          phaseTime: 0,
          walk: 0,
          facing: facingFromVector(hero.x - next.x, hero.y - next.y, next.facing),
        };
        continue;
      }
      return creep(next, hero, left, tiles);
    }
    if (next.phase === 'flick') {
      const need = LIZARD_FLICK_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = { ...next, phase: 'tongue', phaseTime: 0, walk: 0 };
      continue;
    }
    if (next.phase === 'tongue') {
      const need = LIZARD_TONGUE_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = { ...next, phase: 'recover', phaseTime: 0, walk: 0 };
      continue;
    }
    const need = LIZARD_RECOVER_SECONDS - next.phaseTime;
    if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
    left -= need;
    next = { ...next, phase: 'creep', phaseTime: 0, walk: 0 };
  }
  return next;
}

/**
 * @param {number} seed
 * @param {LizardScreen} screen
 * @param {SpawnTile} bearTile
 * @returns {SpawnTile}
 */
function authoredSpawn(seed, screen, bearTile) {
  const chance = biomeSpawnChance(screen.biome, 'lizard');
  if (!(chance > 0)) return null;
  const rng = mulberry32(mixSeed(seed, `lizard:${screen.col},${screen.row}`));
  if (rng() >= chance) return null;
  const legal = legalTiles(screen, bearTile);
  if (legal.length === 0) return null;
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {LizardScreen} screen
 * @param {number} seed
 * @param {{ col: number, row: number }} home
 * @param {{ x: number, y: number }} entry
 * @param {{ col: number, row: number } | null} bearTile
 * @returns {SpawnTile}
 */
function appearTile(screen, seed, home, entry, bearTile) {
  const clearOfBear = !bearTile || bearTile.col !== home.col || bearTile.row !== home.row;
  if (pointTiles(home, entry.x, entry.y) >= LIZARD_CLEAR_TILES && clearOfBear) return home;
  const legal = legalTiles(screen, bearTile).filter((tile) => pointTiles(tile, entry.x, entry.y) >= LIZARD_CLEAR_TILES);
  if (legal.length === 0) return null;
  const rng = mulberry32(
    mixSeed(seed, `lizard-shift:${screen.col},${screen.row}:${Math.round(entry.x)}:${Math.round(entry.y)}`),
  );
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {LizardScreen} screen
 * @param {SpawnTile} bearTile
 * @returns {{ col: number, row: number }[]}
 */
function legalTiles(screen, bearTile) {
  const gaps = gapCells(screen.gaps);
  /** @type {{ col: number, row: number }[]} */
  const out = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (bearTile && bearTile.col === col && bearTile.row === row) continue;
      if (isSolid(screen.tiles[row]?.[col])) continue;
      const here = { col, row };
      let clear = true;
      for (let index = 0; index < gaps.length; index += 1) {
        const gap = gaps[index];
        if (gap && tileTiles(here, gap) < LIZARD_CLEAR_TILES) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      if (screen.entrance && tileTiles(here, screen.entrance) < LIZARD_CLEAR_TILES) continue;
      out.push(here);
    }
  }
  return out;
}

/**
 * @param {LizardScreen['gaps']} gaps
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
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 */
function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by) / TILE;
}

/**
 * @param {string} id
 * @param {{ col: number, row: number }} tile
 * @returns {Lizard}
 */
function makeLizard(id, tile) {
  return {
    id,
    alive: true,
    hp: LIZARD_HP,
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
 * so a gap does not let the lizard leave the screen.
 * @param {Lizard} lizard
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Lizard}
 */
function creep(lizard, hero, dtSeconds, tiles) {
  const dx = hero.x - lizard.x;
  const dy = hero.y - lizard.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = LIZARD_CREEP_TILES_PER_SECOND * TILE * dtSeconds;
  const moved = moveBody(lizard.x, lizard.y, (dx / len) * step, (dy / len) * step, tiles);
  const moving = moved.x !== lizard.x || moved.y !== lizard.y;
  const facing = facingFromVector(dx, dy, lizard.facing);
  return {
    ...lizard,
    x: moved.x,
    y: moved.y,
    facing,
    walk: moving ? lizard.walk + dtSeconds : 0,
  };
}

/**
 * The middle of the sprite edge the tongue leaves from.
 * @param {number} x
 * @param {number} y
 * @param {Facing} facing
 */
export function lizardMouth(x, y, facing) {
  if (facing === 'right') return { x: x + TILE, y: y + TILE / 2 };
  if (facing === 'left') return { x, y: y + TILE / 2 };
  if (facing === 'down') return { x: x + TILE / 2, y: y + TILE };
  return { x: x + TILE / 2, y };
}

/**
 * Unblocked length in tiles. Flicks are visual. The attack tongue is the hit.
 * @param {Pick<Lizard, 'phase' | 'phaseTime'>} lizard
 */
export function lizardTongueTiles(lizard) {
  const t = lizard.phaseTime ?? 0;
  if (lizard.phase === 'flick') {
    const cycle = LIZARD_FLICK_GROW_SECONDS + LIZARD_FLICK_SHRINK_SECONDS;
    const local = t % cycle;
    if (local <= LIZARD_FLICK_GROW_SECONDS) {
      return (local / LIZARD_FLICK_GROW_SECONDS) * LIZARD_FLICK_TILES;
    }
    const shrink = (local - LIZARD_FLICK_GROW_SECONDS) / LIZARD_FLICK_SHRINK_SECONDS;
    return Math.max(0, (1 - shrink) * LIZARD_FLICK_TILES);
  }
  if (lizard.phase !== 'tongue') return 0;
  if (t <= LIZARD_TONGUE_GROW_SECONDS) return (t / LIZARD_TONGUE_GROW_SECONDS) * LIZARD_TONGUE_TILES;
  const holdEnd = LIZARD_TONGUE_GROW_SECONDS + LIZARD_TONGUE_HOLD_SECONDS;
  if (t <= holdEnd) return LIZARD_TONGUE_TILES;
  const retract = (t - holdEnd) / LIZARD_TONGUE_RETRACT_SECONDS;
  return Math.max(0, (1 - retract) * LIZARD_TONGUE_TILES);
}

/**
 * Source pixels of tongue after a tree, rock, bush, water, or wall cuts it.
 * The screen edge counts as a wall. The lizard's own tile does not.
 * @param {Pick<Lizard, 'phase' | 'phaseTime' | 'x' | 'y' | 'facing'>} lizard
 * @param {string[][]} tiles
 */
export function lizardTonguePixels(lizard, tiles) {
  const wanted = lizardTongueTiles(lizard) * TILE;
  if (wanted <= 0) return 0;
  return tongueClearance(lizard.x, lizard.y, lizard.facing, wanted, tiles);
}

/**
 * 3px thick, as long as the attack tongue. Null during a flick and at length 0.
 * @param {Pick<Lizard, 'phase' | 'phaseTime' | 'x' | 'y' | 'facing'>} lizard
 * @param {string[][]} tiles
 * @returns {{ x: number, y: number, w: number, h: number } | null}
 */
export function lizardTongueRect(lizard, tiles) {
  if (lizard.phase !== 'tongue') return null;
  const length = lizardTonguePixels(lizard, tiles);
  if (length <= 0) return null;
  const mouth = lizardMouth(lizard.x, lizard.y, lizard.facing);
  const thick = LIZARD_TONGUE_THICKNESS;
  if (lizard.facing === 'right') return { x: mouth.x, y: mouth.y - thick / 2, w: length, h: thick };
  if (lizard.facing === 'left') return { x: mouth.x - length, y: mouth.y - thick / 2, w: length, h: thick };
  if (lizard.facing === 'down') return { x: mouth.x - thick / 2, y: mouth.y, w: thick, h: length };
  return { x: mouth.x - thick / 2, y: mouth.y - length, w: thick, h: length };
}

/**
 * Distance to the near edge of the first blocking tile, or `wanted`.
 * @param {number} x
 * @param {number} y
 * @param {Facing} facing
 * @param {number} wanted
 * @param {string[][]} tiles
 */
function tongueClearance(x, y, facing, wanted, tiles) {
  const mouth = lizardMouth(x, y, facing);
  const dir = facing === 'left' ? { x: -1, y: 0 } : facing === 'right' ? { x: 1, y: 0 } : facing === 'up' ? { x: 0, y: -1 } : { x: 0, y: 1 };
  const steps = Math.ceil(wanted);
  for (let i = 1; i <= steps; i += 1) {
    const d = Math.min(wanted, i);
    const cell = enteredTile(mouth.x + dir.x * d, mouth.y + dir.y * d, facing, tiles);
    if (!cell.blocked) continue;
    const edge =
      facing === 'right'
        ? cell.col * TILE - mouth.x
        : facing === 'left'
          ? mouth.x - (cell.col + 1) * TILE
          : facing === 'down'
            ? cell.row * TILE - mouth.y
            : mouth.y - (cell.row + 1) * TILE;
    return Math.max(0, Math.min(wanted, edge));
  }
  return wanted;
}

/**
 * A point on a tile boundary belongs to the tile the tongue is entering.
 * Off the screen is a wall.
 * @param {number} px
 * @param {number} py
 * @param {Facing} facing
 * @param {string[][]} tiles
 */
function enteredTile(px, py, facing, tiles) {
  let col = Math.floor(px / TILE);
  let row = Math.floor(py / TILE);
  if (facing === 'left' && px % TILE === 0) col -= 1;
  if (facing === 'up' && py % TILE === 0) row -= 1;
  const cols = tiles[0]?.length ?? 0;
  const rows = tiles.length;
  if (col < 0 || row < 0 || col >= cols || row >= rows) return { blocked: true, col, row };
  return { blocked: isSolid(tiles[row]?.[col]), col, row };
}
