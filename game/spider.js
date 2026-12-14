// @ts-check

/**
 * The overworld spider. It waits, flashes, and leaps. It does not creep.
 * Its roll uses its own sub-seed, so bear and lizard tiles stay where they were.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { isSolid } from '../content/tiles.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { biomeSpawnChance } from './biomes.js';
import { TILE, overlapsSolid } from './collision.js';
import { bearScreenKey, bearSpawns } from './bear.js';
import { COLS, ROWS } from './constants.js';
import { facingFromVector } from './input.js';
import { lizardSpawns } from './lizard.js';

/** One sword hit. */
export const SPIDER_HP = 1;
/** Contact box, centered on the 16px sprite. The leap lift does not move it. */
export const SPIDER_HIT_W = 12;
export const SPIDER_HIT_H = 12;
/** Idle until the hero is this close. Exactly 5 counts as close. */
export const SPIDER_AGGRO_TILES = 5;
/** Crouch before the leap. The sprite drops one source pixel. The hitbox does not. */
export const SPIDER_CROUCH_SECONDS = 0.4;
export const SPIDER_CROUCH_PX = 1;
/** Straight leap, at most this many tiles, and never past the aimed spot. */
export const SPIDER_LEAP_TILES = 3;
/** The whole leap, short or long, takes this long unless a wall stops it. */
export const SPIDER_LEAP_SECONDS = 0.4;
/** Source pixels of lift at the middle of the leap. Takeoff and landing are 0. */
export const SPIDER_LIFT_PX = 6;
/** Standing still after the leap. */
export const SPIDER_RECOVER_SECONDS = 1;
/** Mountains roll a spider on a quarter of their screens. Desert is lower. Grass is none. */
/** Euclidean tiles from a gap tile, the entrance tile, and a close entry. */
export const SPIDER_CLEAR_TILES = 4;
/** Walk strip. Six frames a second, and only while the leap is moving. */
export const SPIDER_FRAME_SECONDS = 1 / 6;
/** The monk's 15% plus 5 percentage points: 0.20. */
export const SPIDER_HEART_DROP_CHANCE = 0.2;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {'idle' | 'crouch' | 'leap' | 'recover'} SpiderPhase
 * @typedef {{
 *   id: string,
 *   alive: boolean,
 *   hp: number,
 *   x: number,
 *   y: number,
 *   facing: Facing,
 *   walk: number,
 *   flash: number,
 *   phase: SpiderPhase,
 *   phaseTime: number,
 *   aimX: number,
 *   aimY: number,
 *   leapUx: number,
 *   leapUy: number,
 *   leapLeft: number,
 *   leapSpeed: number,
 * }} Spider
 * @typedef {{ col: number, row: number }} Tile
 * @typedef {{
 *   col: number,
 *   row: number,
 *   biome?: 'grass' | 'desert' | 'mountain' | 'snow',
 *   tiles: string[][],
 *   gaps: { north: number | null, south: number | null, west: number | null, east: number | null },
 *   entrance: { col: number, row: number } | null,
 * }} SpiderScreen
 * @typedef {{
 *   start: { col: number, row: number },
 *   screens: SpiderScreen[][],
 * }} SpiderWorld
 */

const HIT_X = (TILE - SPIDER_HIT_W) / 2;
const HIT_Y = (TILE - SPIDER_HIT_H) / 2;

/**
 * 12 by 12, centered on the ground position. The drawn lift is not part of it.
 * @param {number} x
 * @param {number} y
 */
export function spiderBodyRect(x, y) {
  return { x: x + HIT_X, y: y + HIT_Y, w: SPIDER_HIT_W, h: SPIDER_HIT_H };
}

/**
 * Source pixels above the ground sprite. A parabola: 0, then 6, then 0.
 * Recovery stays on the ground. The crouch is a separate one-pixel drop.
 * @param {{ phase?: string, phaseTime?: number }} spider
 */
export function spiderLift(spider) {
  if (spider.phase !== 'leap') return 0;
  const t = Math.min(1, Math.max(0, (spider.phaseTime ?? 0) / SPIDER_LEAP_SECONDS));
  return 4 * SPIDER_LIFT_PX * t * (1 - t);
}

/**
 * Source pixels added to the drawn Y during the crouch. The leap lift is separate.
 * @param {{ phase?: string }} spider
 */
export function spiderCrouchPx(spider) {
  return spider.phase === 'crouch' ? SPIDER_CROUCH_PX : 0;
}

/**
 * Still is -1. Walk frames are 0..3, and only while the leap is moving.
 * @param {{ phase?: string, walk?: number }} spider
 */
export function spiderFrame(spider) {
  if (spider.phase !== 'leap') return -1;
  const walk = spider.walk ?? 0;
  if (walk <= 0) return -1;
  return Math.floor(walk / SPIDER_FRAME_SECONDS) % 4;
}

/**
 * One authored tile per screen, or null. The start screen is always null.
 * A screen that already has two enemies stays without a spider.
 * Tiles already used by a bear or a lizard are skipped.
 * @param {SpiderWorld} world
 * @param {number} seed
 * @returns {Record<string, Tile | null>}
 */
export function spiderSpawns(world, seed) {
  const bears = bearSpawns(world, seed);
  const lizards = lizardSpawns(world, seed);
  /** @type {Record<string, Tile | null>} */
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
      out[key] = authoredSpawn(seed, screen, takenTiles(bears[key], lizards[key]));
    }
  }
  return out;
}

/**
 * The spider that appears as the hero enters, or null when this screen has
 * none or the spider was already killed. A spawn within 4 tiles of this
 * entry, or on an enemy that is actually standing here, is replaced for
 * this visit by another legal tile.
 * @param {SpiderWorld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number }} entry
 * @param {readonly string[]} killed
 * @param {readonly Tile[]} standing
 * @returns {Spider | null}
 */
export function spiderForEntry(world, seed, screenCol, screenRow, entry, killed, standing) {
  const key = bearScreenKey(screenCol, screenRow);
  if (killed.includes(key)) return null;
  const screen = world.screens[screenRow]?.[screenCol];
  if (!screen) return null;
  const home = spiderSpawns(world, seed)[key];
  if (!home) return null;
  const bears = bearSpawns(world, seed)[key];
  const lizards = lizardSpawns(world, seed)[key];
  const blocked = takenTiles(bears, lizards, ...standing);
  const spot = appearTile(screen, seed, home, entry, blocked);
  if (!spot) return null;
  return makeSpider(key, spot);
}

/**
 * Idle, crouch, leap, recover. A sword hit is applied by the caller
 * and does not cancel the phase.
 * @param {Spider} spider
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Spider}
 */
export function stepSpider(spider, hero, dtSeconds, tiles) {
  const flash = Math.max(0, spider.flash - dtSeconds);
  let next = flash === spider.flash ? spider : { ...spider, flash };
  let left = dtSeconds;
  while (left > 1e-9) {
    const dist = distance(hero.x, hero.y, next.x, next.y);
    if (next.phase === 'idle') {
      if (dist > SPIDER_AGGRO_TILES) return next.flash === spider.flash && next.walk === spider.walk ? spider : next;
      next = crouch(next, hero);
      continue;
    }
    if (next.phase === 'crouch') {
      const need = SPIDER_CROUCH_SECONDS - next.phaseTime;
      if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
      left -= need;
      next = beginLeap(next);
      continue;
    }
    if (next.phase === 'leap') return advanceLeap(next, hero, left, tiles);
    const need = SPIDER_RECOVER_SECONDS - next.phaseTime;
    if (left < need) return { ...next, phaseTime: next.phaseTime + left, walk: 0 };
    left -= need;
    next = dist <= SPIDER_AGGRO_TILES ? crouch(next, hero) : { ...next, phase: 'idle', phaseTime: 0, walk: 0 };
  }
  return next;
}

/**
 * @param {Tile | null | undefined} a
 * @param {Tile | null | undefined} b
 * @param {...Tile} rest
 * @returns {Tile[]}
 */
function takenTiles(a, b, ...rest) {
  /** @type {Tile[]} */
  const out = [];
  const pile = a && b ? [a, b, ...rest] : a ? [a, ...rest] : b ? [b, ...rest] : rest;
  for (const tile of pile) {
    if (!out.some((held) => held.col === tile.col && held.row === tile.row)) out.push(tile);
  }
  return out;
}

/**
 * @param {Spider} spider
 * @param {{ x: number, y: number }} hero
 */
function crouch(spider, hero) {
  return {
    ...spider,
    phase: /** @type {const} */ ('crouch'),
    phaseTime: 0,
    walk: 0,
    aimX: hero.x,
    aimY: hero.y,
  };
}

/**
 * @param {number} seed
 * @param {SpiderScreen} screen
 * @param {Tile[]} taken
 * @returns {Tile | null}
 */
function authoredSpawn(seed, screen, taken) {
  const chance = biomeSpawnChance(screen.biome, 'spider');
  if (!(chance > 0)) return null;
  const rng = mulberry32(mixSeed(seed, `spider:${screen.col},${screen.row}`));
  if (rng() >= chance) return null;
  if (taken.length >= 2) return null;
  const legal = legalTiles(screen, taken);
  if (legal.length === 0) return null;
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {SpiderScreen} screen
 * @param {number} seed
 * @param {Tile} home
 * @param {{ x: number, y: number }} entry
 * @param {Tile[]} blocked
 * @returns {Tile | null}
 */
function appearTile(screen, seed, home, entry, blocked) {
  const free = !blocked.some((tile) => tile.col === home.col && tile.row === home.row);
  if (pointTiles(home, entry.x, entry.y) >= SPIDER_CLEAR_TILES && free) return home;
  const legal = legalTiles(screen, blocked).filter((tile) => pointTiles(tile, entry.x, entry.y) >= SPIDER_CLEAR_TILES);
  if (legal.length === 0) return null;
  const rng = mulberry32(
    mixSeed(seed, `spider-shift:${screen.col},${screen.row}:${Math.round(entry.x)}:${Math.round(entry.y)}`),
  );
  return legal[Math.floor(rng() * legal.length)] ?? null;
}

/**
 * @param {SpiderScreen} screen
 * @param {Tile[]} blocked
 * @returns {Tile[]}
 */
function legalTiles(screen, blocked) {
  const gaps = gapCells(screen.gaps);
  /** @type {Tile[]} */
  const out = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (blocked.some((tile) => tile.col === col && tile.row === row)) continue;
      if (isSolid(screen.tiles[row]?.[col])) continue;
      const here = { col, row };
      let clear = true;
      for (let index = 0; index < gaps.length; index += 1) {
        const gap = gaps[index];
        if (gap && tileTiles(here, gap) < SPIDER_CLEAR_TILES) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      if (screen.entrance && tileTiles(here, screen.entrance) < SPIDER_CLEAR_TILES) continue;
      out.push(here);
    }
  }
  return out;
}

/**
 * @param {SpiderScreen['gaps']} gaps
 * @returns {Tile[]}
 */
function gapCells(gaps) {
  /** @type {Tile[]} */
  const cells = [];
  if (gaps.north != null) cells.push({ col: gaps.north, row: 0 }, { col: gaps.north + 1, row: 0 });
  if (gaps.south != null) cells.push({ col: gaps.south, row: ROWS - 1 }, { col: gaps.south + 1, row: ROWS - 1 });
  if (gaps.west != null) cells.push({ col: 0, row: gaps.west }, { col: 0, row: gaps.west + 1 });
  if (gaps.east != null) cells.push({ col: COLS - 1, row: gaps.east }, { col: COLS - 1, row: gaps.east + 1 });
  return cells;
}

/**
 * @param {Tile} a
 * @param {Tile} b
 */
function tileTiles(a, b) {
  return Math.hypot(a.col - b.col, a.row - b.row);
}

/**
 * @param {Tile} tile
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
 * @param {Tile} tile
 * @returns {Spider}
 */
function makeSpider(id, tile) {
  return {
    id,
    alive: true,
    hp: SPIDER_HP,
    x: tile.col * TILE,
    y: tile.row * TILE,
    facing: 'down',
    walk: 0,
    flash: 0,
    phase: 'idle',
    phaseTime: 0,
    aimX: 0,
    aimY: 0,
    leapUx: 0,
    leapUy: 0,
    leapLeft: 0,
    leapSpeed: 0,
  };
}

/**
 * Toward the hero's position from when the crouch began.
 * A short aim stops on that spot. A long aim stops at 3 tiles.
 * @param {Spider} spider
 * @returns {Spider}
 */
function beginLeap(spider) {
  const dx = spider.aimX - spider.x;
  const dy = spider.aimY - spider.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return { ...spider, phase: 'recover', phaseTime: 0, walk: 0, leapLeft: 0, leapSpeed: 0, leapUx: 0, leapUy: 0 };
  }
  const travel = Math.min(SPIDER_LEAP_TILES * TILE, len);
  return {
    ...spider,
    phase: 'leap',
    phaseTime: 0,
    walk: 0,
    leapUx: dx / len,
    leapUy: dy / len,
    leapLeft: travel,
    leapSpeed: travel / SPIDER_LEAP_SECONDS,
    facing: facingFromVector(dx, dy, spider.facing),
  };
}

/**
 * Straight line over the planned time. A blocking tile, including the
 * screen edge, stops it short and the landing starts the recovery.
 * @param {Spider} spider
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Spider}
 */
function advanceLeap(spider, hero, dtSeconds, tiles) {
  const speed = spider.leapSpeed;
  let x = spider.x;
  let y = spider.y;
  let leftDist = spider.leapLeft;
  let time = dtSeconds;
  let movedFor = 0;
  let blocked = false;
  const ux = spider.leapUx;
  const uy = spider.leapUy;
  if (speed < 1e-6) {
    return { ...spider, phase: 'recover', phaseTime: 0, walk: 0, leapLeft: 0 };
  }
  while (leftDist >= 1 && time * speed >= 1) {
    if (overlapsSolid(x + ux, y + uy, tiles)) {
      blocked = true;
      break;
    }
    x += ux;
    y += uy;
    leftDist -= 1;
    time -= 1 / speed;
    movedFor += 1 / speed;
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
      movedFor += frac / speed;
    }
  }
  const facing = facingFromVector(ux, uy, spider.facing);
  const walk = spider.walk + movedFor;
  if (blocked || leftDist <= 1e-3) {
    const recover = Math.max(0, time);
    const landed = { ...spider, x, y, facing, walk: 0, leapLeft: 0 };
    if (recover >= SPIDER_RECOVER_SECONDS) {
      const away = distance(hero.x, hero.y, x, y);
      return away <= SPIDER_AGGRO_TILES ? crouch(landed, hero) : { ...landed, phase: 'idle', phaseTime: 0 };
    }
    return { ...landed, phase: 'recover', phaseTime: recover };
  }
  return {
    ...spider,
    x,
    y,
    facing,
    walk,
    phase: 'leap',
    phaseTime: spider.phaseTime + movedFor,
    leapLeft: leftDist,
  };
}
