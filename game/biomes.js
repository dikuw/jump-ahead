// @ts-check

/**
 * Overworld biomes. The run seed places the regions. Enemy stats stay
 * in their own files. Plain ESM: do not import React, React Native, or Expo.
 */

import { mixSeed, mulberry32 } from '../engine/rng.js';

/** @typedef {'grass' | 'desert' | 'mountain' | 'snow'} Biome */
/** @typedef {'bear' | 'lizard' | 'spider'} EnemyKind */

/** Mostly the first floor tile. The other two split what is left. */
export const FLOOR_MAIN = 0.74;

/** The cave is at least this share of the farthest screen. Round up. */
export const ENTRANCE_DISTANCE_SHARE = 0.7;

/**
 * Per-screen chance of one enemy of that kind. A zero never places that kind.
 * Each kind still rolls its own sub-seed.
 * @type {Record<Biome, Record<EnemyKind, number>>}
 */
export const BIOME_SPAWN = {
  grass: { bear: 0.25, lizard: 0.1, spider: 0 },
  desert: { bear: 0, lizard: 0.3, spider: 0.1 },
  mountain: { bear: 0.15, lizard: 0, spider: 0.25 },
  snow: { bear: 0.15, lizard: 0, spider: 0.25 },
};

/**
 * @typedef {{
 *   floors: [string, string, string],
 *   border: string,
 *   blockers: string[],
 *   blockShare: number,
 *   waterChance: number,
 *   waterMin: number,
 *   waterMax: number,
 *   paths: boolean,
 *   cliffs: boolean,
 *   entranceRock: string,
 *   scatterMin: number,
 *   scatterSpan: number,
 * }} BiomeLook
 */

/** @type {Record<Biome, BiomeLook>} */
export const BIOME_LOOK = {
  grass: {
    floors: ['ow_grass_a', 'ow_grass_b', 'ow_grass_c'],
    border: 'ow_tree',
    blockers: ['ow_tree', 'ow_bush', 'ow_rock'],
    blockShare: 0.12,
    waterChance: 0.5,
    waterMin: 2,
    waterMax: 3,
    paths: true,
    cliffs: false,
    entranceRock: 'ow_rock',
    scatterMin: 4,
    scatterSpan: 5,
  },
  desert: {
    floors: ['des_sand_a', 'des_sand_b', 'des_sand_c'],
    border: 'des_rock',
    blockers: ['des_cactus', 'des_rock'],
    blockShare: 0.08,
    waterChance: 0.2,
    waterMin: 2,
    waterMax: 2,
    paths: false,
    cliffs: false,
    entranceRock: 'des_rock',
    scatterMin: 2,
    scatterSpan: 3,
  },
  mountain: {
    floors: ['mtn_ground_a', 'mtn_ground_b', 'mtn_ground_c'],
    border: 'mtn_cliff',
    blockers: ['mtn_pine', 'mtn_boulder'],
    blockShare: 0.18,
    waterChance: 0.2,
    waterMin: 2,
    waterMax: 2,
    paths: false,
    cliffs: true,
    entranceRock: 'mtn_boulder',
    scatterMin: 4,
    scatterSpan: 5,
  },
  snow: {
    floors: ['snw_ground_a', 'snw_ground_b', 'snw_ground_c'],
    border: 'snw_cliff',
    blockers: ['snw_pine', 'snw_boulder'],
    blockShare: 0.18,
    waterChance: 0,
    waterMin: 2,
    waterMax: 2,
    paths: false,
    cliffs: true,
    entranceRock: 'snw_boulder',
    scatterMin: 4,
    scatterSpan: 5,
  },
};

/**
 * @param {Biome | undefined} biome
 * @param {EnemyKind} kind
 */
export function biomeSpawnChance(biome, kind) {
  if (biome !== 'grass' && biome !== 'desert' && biome !== 'mountain' && biome !== 'snow') return 0;
  return BIOME_SPAWN[biome][kind];
}

/**
 * Northern rows that are snow. One row on a 3- or 4-row grid, two on a 5-row grid.
 * @param {number} height
 */
export function snowBand(height) {
  if (height >= 5) return 2;
  if (height >= 3) return 1;
  return 0;
}

/**
 * Grass on the start and its up, left, and right neighbors. Mountain on a
 * farthest screen. Desert is at least 2 from both. Every run uses all three.
 * Every other non-snow screen takes the nearest seed. Ties use the run seed.
 * From 10 minutes up, the northern rows are snow and are left out of that pass.
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {{ col: number, row: number }} start
 * @param {number} budgetMinutes
 * @returns {Record<string, Biome>}
 */
export function assignBiomes(seed, width, height, start, budgetMinutes) {
  return layoutBiomes(seed, width, height, start, budgetMinutes).biomes;
}

/**
 * Same map as assignBiomes, plus whether desert had to use the far fallback.
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {{ col: number, row: number }} start
 * @param {number} budgetMinutes
 * @returns {{ biomes: Record<string, Biome>, desertFallback: boolean }}
 */
export function layoutBiomes(seed, width, height, start, budgetMinutes) {
  const snowRows = budgetMinutes >= 10 ? snowBand(height) : 0;
  /** @type {{ col: number, row: number }[]} */
  const cells = [];
  let farthest = 0;
  for (let row = snowRows; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      cells.push({ col, row });
      const dist = manhattan({ col, row }, start);
      if (dist > farthest) farthest = dist;
    }
  }
  const mountainPool = cells.filter((cell) => manhattan(cell, start) === farthest);
  const mountain = pick(seed, 'biome-mountain', mountainPool);
  /** @type {{ biome: Biome, at: { col: number, row: number } }[]} */
  const origins = [
    { biome: 'grass', at: start },
    { biome: 'mountain', at: mountain },
  ];
  const away = cells.filter(
    (cell) =>
      manhattan(cell, start) >= 2 &&
      manhattan(cell, mountain) >= 2 &&
      !(cell.col === start.col && cell.row === start.row) &&
      !(cell.col === mountain.col && cell.row === mountain.row),
  );
  const desertFallback = away.length === 0;
  const desertPool = desertFallback
    ? farthestFromBoth(
        cells.filter(
          (cell) =>
            !(cell.col === start.col && cell.row === start.row) &&
            !(cell.col === mountain.col && cell.row === mountain.row),
        ),
        start,
        mountain,
      )
    : away;
  origins.push({ biome: 'desert', at: pick(seed, 'biome-desert', desertPool) });
  /** @type {Record<string, Biome>} */
  const out = {};
  for (let row = 0; row < snowRows; row += 1) {
    for (let col = 0; col < width; col += 1) out[`${col},${row}`] = 'snow';
  }
  for (const cell of cells) {
    let best = Infinity;
    /** @type {{ biome: Biome, at: { col: number, row: number } }[]} */
    const tied = [];
    for (const origin of origins) {
      const dist = manhattan(cell, origin.at);
      if (dist < best) {
        best = dist;
        tied.length = 0;
        tied.push(origin);
      } else if (dist === best) {
        tied.push(origin);
      }
    }
    const chosen = tied.length === 1 ? tied[0] : pick(seed, `biome:${cell.col},${cell.row}`, tied);
    if (!chosen) throw new Error(`No biome for ${cell.col},${cell.row}`);
    out[`${cell.col},${cell.row}`] = chosen.biome;
  }
  const forced = [
    start,
    { col: start.col, row: start.row - 1 },
    { col: start.col - 1, row: start.row },
    { col: start.col + 1, row: start.row },
  ];
  for (const cell of forced) {
    if (cell.col < 0 || cell.row < 0 || cell.col >= width || cell.row >= height) continue;
    if (cell.row < snowRows) continue;
    out[`${cell.col},${cell.row}`] = 'grass';
  }
  return { biomes: out, desertFallback };
}

/**
 * @param {{ col: number, row: number }} a
 * @param {{ col: number, row: number }} b
 */
function manhattan(a, b) {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

/**
 * @param {{ col: number, row: number }[]} cells
 * @param {{ col: number, row: number }} start
 * @param {{ col: number, row: number }} mountain
 */
function farthestFromBoth(cells, start, mountain) {
  let best = -1;
  for (const cell of cells) {
    const score = manhattan(cell, start) + manhattan(cell, mountain);
    if (score > best) best = score;
  }
  return cells.filter((cell) => manhattan(cell, start) + manhattan(cell, mountain) === best);
}

/**
 * @template T
 * @param {number} seed
 * @param {string} tag
 * @param {T[]} pool
 * @returns {T}
 */
function pick(seed, tag, pool) {
  if (pool.length === 0) throw new Error(`No screen for ${tag}`);
  const rng = mulberry32(mixSeed(seed, tag));
  const picked = pool[Math.floor(rng() * pool.length)];
  if (picked === undefined) throw new Error(`No screen for ${tag}`);
  return picked;
}
