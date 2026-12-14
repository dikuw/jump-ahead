// @ts-check

/**
 * The overworld heart container. One per run, off the shortest route to the
 * cave when such a screen exists. The tile is not written into the screen,
 * so paths and solid caps stay on the original tiles.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { isSolid } from '../content/tiles.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { bearSpawns } from './bear.js';
import { COLS, ROWS } from './constants.js';
import { lizardSpawns } from './lizard.js';
import { spiderSpawns } from './spider.js';

/** Inset from each edge. Column 2 is two tiles in from column 0. */
const EDGE = 2;

/**
 * @param {import('./overworld.js').Overworld} world
 * @returns {Set<string> | null}
 */
export function entranceRoute(world) {
  const start = `${world.start.col},${world.start.row}`;
  const goal = `${world.entrance.screenCol},${world.entrance.screenRow}`;
  /** @type {Map<string, string | null>} */
  const prev = new Map([[start, null]]);
  /** @type {string[]} */
  const queue = [start];
  while (queue.length > 0) {
    const key = queue.shift();
    if (!key || key === goal) break;
    const [col, row] = key.split(',').map((part) => Number(part));
    const screen = world.screens[row]?.[col];
    if (!screen) continue;
    /** @type {[number, number][]} */
    const next = [];
    if (screen.gaps.north != null) next.push([col, row - 1]);
    if (screen.gaps.south != null) next.push([col, row + 1]);
    if (screen.gaps.west != null) next.push([col - 1, row]);
    if (screen.gaps.east != null) next.push([col + 1, row]);
    for (const [nc, nr] of next) {
      const step = `${nc},${nr}`;
      if (prev.has(step) || !world.screens[nr]?.[nc]) continue;
      prev.set(step, key);
      queue.push(step);
    }
  }
  if (!prev.has(goal)) return null;
  /** @type {Set<string>} */
  const on = new Set();
  let cursor = /** @type {string | null} */ (goal);
  while (cursor) {
    on.add(cursor);
    cursor = prev.get(cursor) ?? null;
  }
  return on;
}

/**
 * @param {import('./overworld.js').Overworld} world
 * @param {number} seed
 * @returns {{ screenCol: number, screenRow: number, col: number, row: number } | null}
 */
export function placeOverworldHeart(world, seed) {
  const rng = mulberry32(mixSeed(seed >>> 0, 'heart-container'));
  const bears = bearSpawns(world, seed);
  const lizards = lizardSpawns(world, seed);
  const spiders = spiderSpawns(world, seed);
  const route = entranceRoute(world);
  /** @type {{ col: number, row: number }[]} */
  const off = [];
  /** @type {{ col: number, row: number }[]} */
  const other = [];
  for (let row = 0; row < world.height; row += 1) {
    for (let col = 0; col < world.width; col += 1) {
      if (col === world.start.col && row === world.start.row) continue;
      if (col === world.entrance.screenCol && row === world.entrance.screenRow) continue;
      const screen = { col, row };
      other.push(screen);
      if (route && !route.has(`${col},${row}`)) off.push(screen);
    }
  }
  const pool = off.length > 0 ? off : other;
  const order = shuffle(pool, rng);
  for (const screen of order) {
    const spots = openTiles(world, screen.col, screen.row, bears, lizards, spiders);
    if (spots.length === 0) continue;
    const spot = spots[Math.floor(rng() * spots.length)];
    if (!spot) continue;
    return { screenCol: screen.col, screenRow: screen.row, col: spot.col, row: spot.row };
  }
  return null;
}

/**
 * @param {import('./overworld.js').Overworld} world
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {Record<string, { col: number, row: number } | null>} bears
 * @param {Record<string, { col: number, row: number } | null>} lizards
 * @param {Record<string, { col: number, row: number } | null>} spiders
 */
function openTiles(world, screenCol, screenRow, bears, lizards, spiders) {
  const screen = world.screens[screenRow]?.[screenCol];
  /** @type {{ col: number, row: number }[]} */
  const spots = [];
  if (!screen) return spots;
  const key = `${screenCol},${screenRow}`;
  /** @type {Set<string>} */
  const taken = new Set();
  for (const spawn of [bears[key], lizards[key], spiders[key]]) {
    if (spawn) taken.add(`${spawn.col},${spawn.row}`);
  }
  const chest = world.ironChest;
  if (chest && chest.screenCol === screenCol && chest.screenRow === screenRow) {
    taken.add(`${chest.col},${chest.row}`);
  }
  for (let row = EDGE; row <= ROWS - 1 - EDGE; row += 1) {
    for (let col = EDGE; col <= COLS - 1 - EDGE; col += 1) {
      if (taken.has(`${col},${row}`)) continue;
      const tile = screen.tiles[row]?.[col];
      if (!tile || isSolid(tile) || tile === 'ow_entrance') continue;
      spots.push({ col, row });
    }
  }
  return spots;
}

/**
 * @template T
 * @param {T[]} list
 * @param {() => number} rng
 */
function shuffle(list, rng) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = copy[i];
    copy[i] = copy[j] ?? copy[i];
    copy[j] = swap;
  }
  return copy;
}
