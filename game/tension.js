// @ts-check

/**
 * How ominous a room is. Decor and the light circle read this.
 * It does not change enemies, collision, or which room comes next.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { mixSeed, mulberry32 } from '../engine/rng.js';

/**
 * @typedef {0 | 1 | 2 | 3} TensionTier
 * @typedef {{ phase: readonly string[] }} TensionBeat
 * @typedef {{ budgetMinutes: number, elapsedMinutes: number }} TensionRun
 * @typedef {{ grid: string[][] }} TensionRoom
 * @typedef {{ col: number, row: number, id: string }} DecorItem
 */

/** How many decor items a tier places. Tier 0 is bare. */
export const DECOR_COUNT = [0, 3, 6, 10];

/** Floor clutter from tier 1. Skulls join at tier 2. */
const FLOOR_KINDS = ['decor_rubble', 'decor_bones_a', 'decor_bones_b', 'decor_slime_a', 'decor_slime_b'];

const SKULL = 'decor_skull';

/** Cobwebs only on these interior corners, and only from tier 2. They count toward the total. */
/** @type {Record<string, string>} */
const COBWEB_AT = {
  '1,1': 'decor_cobweb_tl',
  '10,1': 'decor_cobweb_tr',
  '1,10': 'decor_cobweb_bl',
  '10,10': 'decor_cobweb_br',
};

/** Cells that decor must not touch, including the four side neighbors. */
const BLOCKS_DECOR = new Set(['entry', 'door', 'monk', 'boss', 'chest', 'sign', 'campfire', 'pillar']);

const SIDE = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Stepped light, in tiles from the hero, brightest first.
 * Brightness is the fraction of the room color that stays.
 * The last band covers everything farther out, and it is never under 35%.
 * @type {Record<number, { within: number, brightness: number }[]>}
 */
export const LIGHT_BANDS = {
  2: [
    { within: 4, brightness: 1 },
    { within: 5.5, brightness: 0.75 },
    { within: Infinity, brightness: 0.55 },
  ],
  3: [
    { within: 3, brightness: 1 },
    { within: 4.5, brightness: 0.7 },
    { within: 6, brightness: 0.5 },
    { within: Infinity, brightness: 0.35 },
  ],
};

/** Half-width of the pre-rendered light image, in tiles. Farther than a corner of the room. */
export const LIGHT_RADIUS_TILES = 18;

/**
 * Tier for the room that is about to be played.
 * Setup and the exit are 0. The boss is always 3. Rising rooms follow how
 * much of the active-time budget is already used. Wrap-up is not an input.
 * @param {TensionBeat} beat
 * @param {TensionRun} runState
 * @returns {TensionTier}
 */
export function tierFor(beat, runState) {
  if (beat.phase.includes('climax')) return 3;
  if (beat.phase.includes('resolution') || beat.phase.includes('setup')) return 0;
  if (!beat.phase.includes('rising')) return 0;
  const budget = runState.budgetMinutes;
  const used = budget > 0 ? runState.elapsedMinutes / budget : 0;
  if (used < 0.35) return 0;
  if (used < 0.65) return 1;
  return 2;
}

/**
 * Visual clutter for one room. Same seed and room index, same list,
 * so a death puts the same pieces back.
 * Room index is how many rooms were already completed when this one started.
 * @param {TensionRoom} room
 * @param {number} seed
 * @param {number} roomIndex
 * @param {number} tier
 * @returns {DecorItem[]}
 */
export function placeDecor(room, seed, roomIndex, tier) {
  const want = DECOR_COUNT[tier] ?? 0;
  if (want <= 0) return [];
  const blocked = blockedCells(room);
  /** @type {{ col: number, row: number }[]} */
  const floors = [];
  /** @type {{ col: number, row: number, id: string }[]} */
  const corners = [];
  for (let row = 0; row < room.grid.length; row += 1) {
    for (let col = 0; col < room.grid[row].length; col += 1) {
      if (room.grid[row][col] !== 'floor') continue;
      if (blocked.has(`${col},${row}`)) continue;
      floors.push({ col, row });
      const web = COBWEB_AT[`${col},${row}`];
      if (tier >= 2 && web) corners.push({ col, row, id: web });
    }
  }
  const rng = mulberry32(mixSeed(seed, `decor:${roomIndex}`));
  const cells = shuffle(floors, rng);
  const webs = shuffle(corners, rng);
  /** @type {string[]} */
  const kinds = tier >= 2 ? [...FLOOR_KINDS, SKULL, 'cobweb'] : [...FLOOR_KINDS];
  /** @type {Set<string>} */
  const used = new Set();
  /** @type {DecorItem[]} */
  const placed = [];
  let guard = 0;
  while (placed.length < want && guard < want * 8) {
    guard += 1;
    const kind = kinds[Math.floor(rng() * kinds.length)];
    if (kind === 'cobweb') {
      const corner = webs.find((item) => !used.has(`${item.col},${item.row}`));
      if (!corner) continue;
      used.add(`${corner.col},${corner.row}`);
      placed.push({ col: corner.col, row: corner.row, id: corner.id });
      continue;
    }
    const cell = cells.find((item) => !used.has(`${item.col},${item.row}`));
    if (!cell || !kind) break;
    used.add(`${cell.col},${cell.row}`);
    placed.push({ col: cell.col, row: cell.row, id: kind });
  }
  placed.sort((a, b) => a.row - b.row || a.col - b.col);
  return placed;
}

/**
 * @param {TensionRoom} room
 * @returns {Set<string>}
 */
function blockedCells(room) {
  /** @type {Set<string>} */
  const blocked = new Set();
  for (let row = 0; row < room.grid.length; row += 1) {
    for (let col = 0; col < room.grid[row].length; col += 1) {
      if (!BLOCKS_DECOR.has(room.grid[row][col])) continue;
      blocked.add(`${col},${row}`);
      for (const [dx, dy] of SIDE) blocked.add(`${col + dx},${row + dy}`);
    }
  }
  return blocked;
}

/**
 * @template T
 * @param {T[]} items
 * @param {() => number} rng
 * @returns {T[]}
 */
function shuffle(items, rng) {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const item = copy[index];
    copy[index] = copy[swap];
    copy[swap] = item;
  }
  return copy;
}
