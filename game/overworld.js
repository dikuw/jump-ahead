// @ts-check

/**
 * Overworld screens. One seed builds one world. The fight does not read it
 * until the hero walks onto the cave, and then the dungeon starts as itself.
 * Plain ESM: do not import React, React Native, or Expo.
 *
 * Tune the grid in OVERWORLD_GRIDS. The numbers below shape one screen.
 */

import { isSolid } from '../content/tiles.js';
import { nextSliceBeat } from '../content/sliceBeats.js';
import { createRunState, recordBeat } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { SWORD_ACTIVE, SWORD_COOLDOWN } from './combat.js';
import { COLS, OVERWORLD_GRIDS, ROWS, TILE } from './constants.js';
import { HITBOX } from './collision.js';
import { facingFromVector } from './input.js';
import { MAX_HP, createSliceHero, TILES_PER_SECOND } from './sliceHero.js';
import { POTION_CAP, POTION_HEAL } from './sliceWorld.js';

const INSET = (TILE - HITBOX) / 2;

/** Share of the budget the overworld beat estimates. */
export const OVERWORLD_SHARE = 0.25;

/** Mostly grass_a. The rest is split between grass_b and grass_c. */
const GRASS_A = 0.74;

/** A pond on about half the screens. */
const POND_CHANCE = 0.5;

/** Some screens get one or two short path strips. */
const PATH_CHANCE = 0.5;

/** Interior blockers, pond included, stay at or under this share. */
const BLOCK_SHARE = 0.12;

const RETRIES = 20;

/** Two-tile gap. The origin sits in the middle of the edge: 4, 5, 6, or 7. */
const GAP_MIN = 4;
const GAP_SPAN = 4;

/** Bottom interior, left of the two center columns. The 3x3 around it is cleared. */
export const SPAWN_COL = 5;
export const SPAWN_ROW = 10;

const BLOCKERS = ['ow_tree', 'ow_bush', 'ow_rock'];

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {{ north: number | null, south: number | null, west: number | null, east: number | null }} Gaps
 * @typedef {{
 *   col: number,
 *   row: number,
 *   tiles: string[][],
 *   gaps: Gaps,
 *   entrance: { col: number, row: number } | null,
 * }} OverworldScreen
 * @typedef {{
 *   width: number,
 *   height: number,
 *   screens: OverworldScreen[][],
 *   start: { col: number, row: number },
 *   spawn: { col: number, row: number },
 *   entrance: { screenCol: number, screenRow: number, col: number, row: number },
 * }} Overworld
 * @typedef {{
 *   hero: import('./sliceHero.js').SliceHero,
 *   screenCol: number,
 *   screenRow: number,
 *   potions: number,
 *   potionsUsed: number,
 *   entry: { x: number, y: number, facing: Facing },
 *   enteredDungeon: boolean,
 * }} OverworldState
 */

/**
 * Bottom row. Middle column, or the left of the two middle columns when the width is even.
 * @param {number} width
 * @param {number} height
 */
export function startScreen(width, height) {
  const col = width % 2 === 0 ? width / 2 - 1 : Math.floor(width / 2);
  return { col, row: height - 1 };
}

/**
 * @param {number} seed
 * @param {number} budgetMinutes
 * @returns {Overworld}
 */
export function generateOverworld(seed, budgetMinutes) {
  const grid = OVERWORLD_GRIDS[budgetMinutes];
  if (!grid) throw new Error(`No overworld grid for ${budgetMinutes} minutes`);
  const start = startScreen(grid.width, grid.height);
  const entranceAt = pickEntranceScreen(seed, grid.width, grid.height, start);
  /** @type {OverworldScreen[][]} */
  const screens = [];
  for (let row = 0; row < grid.height; row += 1) {
    /** @type {OverworldScreen[]} */
    const line = [];
    for (let col = 0; col < grid.width; col += 1) {
      const cave = col === entranceAt.col && row === entranceAt.row;
      line.push(makeScreen(seed, col, row, grid.width, grid.height, cave));
    }
    screens.push(line);
  }
  const home = screens[start.row]?.[start.col];
  if (!home) throw new Error('The start screen is missing');
  clearSpawn(home.tiles);
  const cave = findEntrance(screens);
  if (!cave) throw new Error('The overworld has no entrance');
  return {
    width: grid.width,
    height: grid.height,
    screens,
    start,
    spawn: { col: SPAWN_COL, row: SPAWN_ROW },
    entrance: cave,
  };
}

/**
 * @param {Overworld} world
 * @param {{
 *   hp?: number,
 *   potions?: number,
 *   potionsUsed?: number,
 *   screenCol?: number,
 *   screenRow?: number,
 *   x?: number,
 *   y?: number,
 *   facing?: Facing,
 * }} [options]
 * @returns {OverworldState}
 */
export function beginOverworld(world, options = {}) {
  const screenCol = options.screenCol ?? world.start.col;
  const screenRow = options.screenRow ?? world.start.row;
  const hero = createSliceHero({ col: world.spawn.col, row: world.spawn.row }, options.hp ?? MAX_HP);
  if (options.x != null && options.y != null) {
    hero.x = options.x;
    hero.y = options.y;
  }
  if (options.facing) hero.facing = options.facing;
  hero.swordFacing = hero.facing;
  return {
    hero,
    screenCol,
    screenRow,
    potions: options.potions ?? 0,
    potionsUsed: options.potionsUsed ?? 0,
    entry: { x: hero.x, y: hero.y, facing: hero.facing },
    enteredDungeon: false,
  };
}

/**
 * Walk, swing, and drink. A gap cuts to the neighbor. The cave ends the walk.
 * Trees, bushes, rocks, and water stop the body the way a wall does.
 * The swing does not change them.
 * @param {Overworld} world
 * @param {OverworldState} state
 * @param {{ move: { x: number, y: number } | null, attack: boolean, usePotion: boolean }} input
 * @param {number} dtSeconds
 * @returns {{ state: OverworldState, events: import('./sliceWorld.js').WorldEvent[] }}
 */
export function stepOverworld(world, state, input, dtSeconds) {
  if (state.enteredDungeon) return { state, events: [] };
  const screen = world.screens[state.screenRow]?.[state.screenCol];
  if (!screen) return { state, events: [] };
  /** @type {import('./sliceWorld.js').WorldEvent[]} */
  const events = [];
  let hero = state.hero;
  let potions = state.potions;
  let potionsUsed = state.potionsUsed;
  if (input.usePotion && potions > 0 && hero.hp > 0 && hero.hp < MAX_HP && potions <= POTION_CAP) {
    potions -= 1;
    potionsUsed += 1;
    hero = { ...hero, hp: Math.min(MAX_HP, hero.hp + POTION_HEAL) };
    events.push('potion');
    events.push({ type: 'potion_drink' });
  }
  if (input.attack && hero.swordWait <= 0 && hero.hp > 0) {
    hero = {
      ...hero,
      swordLeft: SWORD_ACTIVE,
      swordWait: SWORD_COOLDOWN,
      swordFacing: hero.facing,
      swordHit: true,
    };
    events.push('swing');
    events.push({ type: 'sword_swing' });
  }
  const moved = slide(hero, input.move, dtSeconds, screen.tiles, screen.gaps);
  hero = moved.hero;
  let screenCol = state.screenCol;
  let screenRow = state.screenRow;
  let entry = state.entry;
  const left = moved.depart;
  if (left) {
    if (left.dir === 'west') screenCol -= 1;
    else if (left.dir === 'east') screenCol += 1;
    else if (left.dir === 'north') screenRow -= 1;
    else screenRow += 1;
    hero = { ...hero, x: left.x, y: left.y };
    entry = { x: hero.x, y: hero.y, facing: hero.facing };
  }
  const standing = world.screens[screenRow]?.[screenCol] ?? screen;
  const under = groundTile(standing.tiles, hero.x, hero.y);
  const enteredDungeon = under === 'ow_entrance';
  hero = tickTimers(hero, dtSeconds);
  if (
    hero === state.hero &&
    potions === state.potions &&
    potionsUsed === state.potionsUsed &&
    screenCol === state.screenCol &&
    screenRow === state.screenRow &&
    !enteredDungeon
  ) {
    return { state, events };
  }
  return {
    state: { hero, screenCol, screenRow, potions, potionsUsed, entry, enteredDungeon },
    events,
  };
}

/**
 * The overworld beat is 25% of this run's budget. It is not in the dungeon
 * library, so the director never picks it as a room.
 * Recording it updates pace and elapsed. The completed list is then cleared
 * so the first dungeon room is still the start room. Wrap-up leaves
 * forceFinale set, and the director opens on the boss.
 * @param {number} budgetMinutes
 * @param {number} seed
 * @param {number} actualMinutes
 * @param {number} pausedMinutes
 * @param {boolean} forceFinale
 */
export function handoffDirector(budgetMinutes, seed, actualMinutes, pausedMinutes, forceFinale) {
  const beat = overworldBeat(budgetMinutes);
  const recorded = recordBeat(createRunState(budgetMinutes, seed), beat, actualMinutes, pausedMinutes);
  const director = {
    budgetMinutes: recorded.budgetMinutes,
    seed: recorded.seed,
    elapsedMinutes: recorded.elapsedMinutes,
    completed: /** @type {import('../engine/director.js').CompletedBeat[]} */ ([]),
    paceFactor: recorded.paceFactor,
    forceFinale,
  };
  const opening = nextSliceBeat(director);
  if (!opening) throw new Error('No dungeon room after the overworld');
  return { beat, director, opening };
}

/**
 * @param {number} budgetMinutes
 */
export function overworldBeat(budgetMinutes) {
  const typical = budgetMinutes * OVERWORLD_SHARE;
  return {
    id: 'slice_overworld',
    type: /** @type {import('../engine/beats.js').BeatType} */ ('explore'),
    phase: /** @type {import('../engine/beats.js').Phase[]} */ (['setup']),
    minMinutes: typical * 0.5,
    typicalMinutes: typical,
    maxMinutes: typical * 2,
    intensity: 1,
    tags: /** @type {string[]} */ ([]),
    optional: false,
    repeatable: false,
    requires: /** @type {string[]} */ ([]),
    grants: /** @type {string[]} */ ([]),
    room: 'overworld',
  };
}

/**
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {{ col: number, row: number }} start
 */
function pickEntranceScreen(seed, width, height, start) {
  const rng = mulberry32(mixSeed(seed, 'entrance-screen'));
  /** @type {{ col: number, row: number, dist: number }[]} */
  const cells = [];
  let farthest = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (col === start.col && row === start.row) continue;
      const dist = Math.abs(col - start.col) + Math.abs(row - start.row);
      if (dist > farthest) farthest = dist;
      cells.push({ col, row, dist });
    }
  }
  const far = cells.filter((cell) => cell.dist >= 2);
  const pool = far.length > 0 ? far : cells.filter((cell) => cell.dist === farthest);
  const picked = pool[Math.floor(rng() * pool.length)];
  if (!picked) throw new Error('The grid has no screen for the entrance');
  return picked;
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @returns {OverworldScreen}
 */
function makeScreen(seed, col, row, width, height, cave) {
  for (let attempt = 0; attempt < RETRIES; attempt += 1) {
    const built = tryScreen(seed, col, row, width, height, cave, attempt);
    if (built) return built;
  }
  return fallbackScreen(seed, col, row, width, height, cave);
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @param {number} attempt
 * @returns {OverworldScreen | null}
 */
function tryScreen(seed, col, row, width, height, cave, attempt) {
  const rng = mulberry32(mixSeed(seed, `ow:${col},${row}:${attempt}`));
  const tiles = paintFloor(rng);
  const gaps = paintBorder(tiles, seed, col, row, width, height);
  const reserve = cave ? 3 : 0;
  paintPond(tiles, rng, reserve);
  paintScatter(tiles, rng, reserve);
  paintPaths(tiles, rng);
  /** @type {{ col: number, row: number } | null} */
  let entrance = null;
  if (cave) {
    entrance = placeEntrance(tiles, rng);
    if (!entrance) return null;
  }
  if (!gapsConnected(tiles, gaps, entrance)) return null;
  return { col, row, tiles, gaps, entrance };
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @returns {OverworldScreen}
 */
function fallbackScreen(seed, col, row, width, height, cave) {
  const rng = mulberry32(mixSeed(seed, `ow:${col},${row}:clear`));
  const tiles = paintFloor(rng);
  const gaps = paintBorder(tiles, seed, col, row, width, height);
  for (let y = 1; y < ROWS - 1; y += 1) {
    const line = tiles[y];
    if (!line) continue;
    for (let x = 1; x < COLS - 1; x += 1) {
      if (isSolid(line[x])) line[x] = 'ow_grass_a';
    }
  }
  const entrance = cave ? placeEntrance(tiles, rng) : null;
  if (cave && !entrance) throw new Error(`No cave tile on screen ${col},${row}`);
  return { col, row, tiles, gaps, entrance };
}

/**
 * @param {() => number} rng
 * @returns {string[][]}
 */
function paintFloor(rng) {
  /** @type {string[][]} */
  const tiles = [];
  for (let row = 0; row < ROWS; row += 1) {
    /** @type {string[]} */
    const line = [];
    for (let col = 0; col < COLS; col += 1) {
      const roll = rng();
      if (roll < GRASS_A) line.push('ow_grass_a');
      else if (roll < GRASS_A + (1 - GRASS_A) / 2) line.push('ow_grass_b');
      else line.push('ow_grass_c');
    }
    tiles.push(line);
  }
  return tiles;
}

/**
 * Trees on the rim. A shared two-tile gap where a neighbor exists.
 * @param {string[][]} tiles
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @returns {Gaps}
 */
function paintBorder(tiles, seed, col, row, width, height) {
  for (let i = 0; i < COLS; i += 1) {
    const top = tiles[0];
    const bottom = tiles[ROWS - 1];
    if (top) top[i] = 'ow_tree';
    if (bottom) bottom[i] = 'ow_tree';
  }
  for (let i = 0; i < ROWS; i += 1) {
    const line = tiles[i];
    if (!line) continue;
    line[0] = 'ow_tree';
    line[COLS - 1] = 'ow_tree';
  }
  /** @type {Gaps} */
  const gaps = { north: null, south: null, west: null, east: null };
  if (row > 0) gaps.north = openGap(tiles, seed, col, row - 1, col, row, 'north');
  if (row < height - 1) gaps.south = openGap(tiles, seed, col, row, col, row + 1, 'south');
  if (col > 0) gaps.west = openGap(tiles, seed, col - 1, row, col, row, 'west');
  if (col < width - 1) gaps.east = openGap(tiles, seed, col, row, col + 1, row, 'east');
  return gaps;
}

/**
 * @param {string[][]} tiles
 * @param {number} seed
 * @param {number} aCol
 * @param {number} aRow
 * @param {number} bCol
 * @param {number} bRow
 * @param {'north' | 'south' | 'west' | 'east'} edge
 */
function openGap(tiles, seed, aCol, aRow, bCol, bRow, edge) {
  const origin = gapOrigin(seed, aCol, aRow, bCol, bRow);
  if (edge === 'north' || edge === 'south') {
    const line = tiles[edge === 'north' ? 0 : ROWS - 1];
    if (line) {
      line[origin] = 'ow_grass_a';
      line[origin + 1] = 'ow_grass_a';
    }
  } else {
    const x = edge === 'west' ? 0 : COLS - 1;
    for (let step = 0; step < 2; step += 1) {
      const line = tiles[origin + step];
      if (line) line[x] = 'ow_grass_a';
    }
  }
  return origin;
}

/**
 * @param {number} seed
 * @param {number} aCol
 * @param {number} aRow
 * @param {number} bCol
 * @param {number} bRow
 */
function gapOrigin(seed, aCol, aRow, bCol, bRow) {
  const rng = mulberry32(mixSeed(seed, `gap:${aCol},${aRow}:${bCol},${bRow}`));
  return GAP_MIN + Math.floor(rng() * GAP_SPAN);
}

/**
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {number} reserve
 */
function paintPond(tiles, rng, reserve) {
  if (rng() >= POND_CHANCE) return;
  const size = rng() < 0.5 ? 2 : 3;
  const span = 10 - size + 1;
  const c0 = 1 + Math.floor(rng() * span);
  const r0 = 1 + Math.floor(rng() * span);
  if (countBlocking(tiles) + size * size > blockCap(reserve)) return;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const line = tiles[r0 + y];
      if (line) line[c0 + x] = 'ow_water';
    }
  }
}

/**
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {number} reserve
 */
function paintScatter(tiles, rng, reserve) {
  const cap = blockCap(reserve);
  const extras = 4 + Math.floor(rng() * 5);
  for (let placed = 0; placed < extras; placed += 1) {
    if (countBlocking(tiles) >= cap) return;
    const col = 1 + Math.floor(rng() * 10);
    const row = 1 + Math.floor(rng() * 10);
    const kind = BLOCKERS[Math.floor(rng() * BLOCKERS.length)] ?? 'ow_tree';
    const line = tiles[row];
    if (!line || isSolid(line[col])) continue;
    line[col] = kind;
    if (rng() < 0.45 && countBlocking(tiles) < cap) {
      const dc = rng() < 0.5 ? (rng() < 0.5 ? -1 : 1) : 0;
      const dr = dc === 0 ? (rng() < 0.5 ? -1 : 1) : 0;
      const nr = row + dr;
      const nc = col + dc;
      const next = tiles[nr];
      if (next && nr >= 1 && nr <= 10 && nc >= 1 && nc <= 10 && !isSolid(next[nc])) {
        next[nc] = kind;
      }
    }
  }
}

/**
 * @param {string[][]} tiles
 * @param {() => number} rng
 */
function paintPaths(tiles, rng) {
  if (rng() >= PATH_CHANCE) return;
  const strips = rng() < 0.5 ? 2 : 1;
  for (let strip = 0; strip < strips; strip += 1) {
    const horizontal = rng() < 0.5;
    const length = 3 + Math.floor(rng() * 2);
    let col = 1 + Math.floor(rng() * 10);
    let row = 1 + Math.floor(rng() * 10);
    for (let step = 0; step < length; step += 1) {
      if (col < 1 || col > 10 || row < 1 || row > 10) break;
      const line = tiles[row];
      if (!line || isSolid(line[col]) || line[col] === 'ow_entrance') break;
      line[col] = 'ow_path';
      if (horizontal) col += 1;
      else row += 1;
    }
  }
}

/**
 * Cave mouth. Rocks on the left, right, and top. The tile below stays walkable.
 * Columns 2–9 and rows 2–8, counting from 0.
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @returns {{ col: number, row: number } | null}
 */
function placeEntrance(tiles, rng) {
  /** @type {{ col: number, row: number }[]} */
  const spots = [];
  for (let row = 2; row <= 8; row += 1) {
    for (let col = 2; col <= 9; col += 1) spots.push({ col, row });
  }
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = spots[i];
    spots[i] = spots[j] ?? spots[i];
    spots[j] = swap ?? spots[j];
  }
  for (const spot of spots) {
    if (!spot) continue;
    const below = tiles[spot.row + 1];
    const line = tiles[spot.row];
    const above = tiles[spot.row - 1];
    if (!line || !below || !above) continue;
    if (isSolid(below[spot.col])) continue;
    line[spot.col] = 'ow_entrance';
    line[spot.col - 1] = 'ow_rock';
    line[spot.col + 1] = 'ow_rock';
    above[spot.col] = 'ow_rock';
    return spot;
  }
  return null;
}

/**
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 * @param {{ col: number, row: number } | null} entrance
 */
function gapsConnected(tiles, gaps, entrance) {
  /** @type {{ c: number, r: number }[]} */
  const goals = [];
  if (gaps.north != null) {
    goals.push({ c: gaps.north, r: 0 }, { c: gaps.north + 1, r: 0 });
  }
  if (gaps.south != null) {
    goals.push({ c: gaps.south, r: ROWS - 1 }, { c: gaps.south + 1, r: ROWS - 1 });
  }
  if (gaps.west != null) {
    goals.push({ c: 0, r: gaps.west }, { c: 0, r: gaps.west + 1 });
  }
  if (gaps.east != null) {
    goals.push({ c: COLS - 1, r: gaps.east }, { c: COLS - 1, r: gaps.east + 1 });
  }
  if (entrance) {
    goals.push({ c: entrance.col, r: entrance.row });
    goals.push({ c: entrance.col, r: entrance.row + 1 });
  }
  if (goals.length === 0) return true;
  const origin = goals[0];
  if (!origin) return false;
  const seen = flood(tiles, origin.c, origin.r);
  return goals.every((cell) => seen.has(`${cell.c},${cell.r}`));
}

/**
 * @param {string[][]} tiles
 * @param {number} col
 * @param {number} row
 */
function flood(tiles, col, row) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {{ c: number, r: number }[]} */
  const queue = [{ c: col, r: row }];
  while (queue.length > 0) {
    const cell = queue.pop();
    if (!cell) continue;
    if (cell.c < 0 || cell.r < 0 || cell.c >= COLS || cell.r >= ROWS) continue;
    const key = `${cell.c},${cell.r}`;
    if (seen.has(key)) continue;
    const line = tiles[cell.r];
    if (!line || isSolid(line[cell.c])) continue;
    seen.add(key);
    queue.push(
      { c: cell.c + 1, r: cell.r },
      { c: cell.c - 1, r: cell.r },
      { c: cell.c, r: cell.r + 1 },
      { c: cell.c, r: cell.r - 1 },
    );
  }
  return seen;
}

/**
 * @param {string[][]} tiles
 */
function clearSpawn(tiles) {
  for (let row = SPAWN_ROW - 1; row <= SPAWN_ROW + 1; row += 1) {
    for (let col = SPAWN_COL - 1; col <= SPAWN_COL + 1; col += 1) {
      const line = tiles[row];
      if (!line || col < 0 || col >= COLS) continue;
      if (isSolid(line[col])) line[col] = 'ow_grass_a';
    }
  }
}

/**
 * @param {OverworldScreen[][]} screens
 */
function findEntrance(screens) {
  for (const line of screens) {
    for (const screen of line) {
      if (!screen.entrance) continue;
      return {
        screenCol: screen.col,
        screenRow: screen.row,
        col: screen.entrance.col,
        row: screen.entrance.row,
      };
    }
  }
  return null;
}

/**
 * @param {string[][]} tiles
 */
function countBlocking(tiles) {
  let count = 0;
  for (let row = 1; row < ROWS - 1; row += 1) {
    const line = tiles[row];
    if (!line) continue;
    for (let col = 1; col < COLS - 1; col += 1) {
      if (isSolid(line[col])) count += 1;
    }
  }
  return count;
}

/**
 * @param {number} [reserve] Tiles held for the cave rocks.
 */
function blockCap(reserve = 0) {
  return Math.max(0, Math.floor((COLS - 2) * (ROWS - 2) * BLOCK_SHARE) - reserve);
}

/**
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {{ x: number, y: number } | null} move
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 */
function slide(hero, move, dtSeconds, tiles, gaps) {
  const x = move?.x ?? 0;
  const y = move?.y ?? 0;
  const facing = facingFromVector(x, y, hero.facing);
  if (x === 0 && y === 0) {
    const next = facing === hero.facing ? hero : { ...hero, facing };
    return { hero: next, depart: /** @type {null} */ (null) };
  }
  const dist = TILES_PER_SECOND * TILE * dtSeconds;
  let nextX = hero.x;
  if (!bodyHits(hero.x + x * dist, hero.y, tiles, gaps)) nextX = hero.x + x * dist;
  let nextY = hero.y;
  if (!bodyHits(nextX, hero.y + y * dist, tiles, gaps)) nextY = hero.y + y * dist;
  const depart = departure(nextX, nextY, gaps);
  if (nextX === hero.x && nextY === hero.y && facing === hero.facing) {
    return { hero, depart: null };
  }
  return { hero: { ...hero, x: nextX, y: nextY, facing }, depart };
}

/**
 * One tile past a gap is open. Every other outside cell is solid.
 * @param {number} x
 * @param {number} y
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 */
function bodyHits(x, y, tiles, gaps) {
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
      if (cellSolid(tiles, gaps, col, row)) return true;
    }
  }
  return false;
}

/**
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 * @param {number} col
 * @param {number} row
 */
function cellSolid(tiles, gaps, col, row) {
  if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
    return isSolid(tiles[row]?.[col]);
  }
  if (row === -1 && gaps.north != null && col >= gaps.north && col <= gaps.north + 1) return false;
  if (row === ROWS && gaps.south != null && col >= gaps.south && col <= gaps.south + 1) return false;
  if (col === -1 && gaps.west != null && row >= gaps.west && row <= gaps.west + 1) return false;
  if (col === COLS && gaps.east != null && row >= gaps.east && row <= gaps.east + 1) return false;
  return true;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Gaps} gaps
 * @returns {{ dir: 'north' | 'south' | 'west' | 'east', x: number, y: number } | null}
 */
function departure(x, y, gaps) {
  const cx = x + TILE / 2;
  const cy = y + TILE / 2;
  if (cx < 0 && gaps.west != null) return { dir: 'west', x: x + COLS * TILE, y };
  if (cx >= COLS * TILE && gaps.east != null) return { dir: 'east', x: x - COLS * TILE, y };
  if (cy < 0 && gaps.north != null) return { dir: 'north', x, y: y + ROWS * TILE };
  if (cy >= ROWS * TILE && gaps.south != null) return { dir: 'south', x, y: y - ROWS * TILE };
  return null;
}

/**
 * @param {string[][]} tiles
 * @param {number} x
 * @param {number} y
 */
function groundTile(tiles, x, y) {
  const col = Math.floor((x + TILE / 2) / TILE);
  const row = Math.floor((y + TILE / 2) / TILE);
  return tiles[row]?.[col];
}

/**
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {number} dtSeconds
 */
function tickTimers(hero, dtSeconds) {
  if (hero.swordLeft <= 0 && hero.swordWait <= 0 && hero.invuln <= 0) return hero;
  const swordLeft = Math.max(0, hero.swordLeft - dtSeconds);
  const swordWait = Math.max(0, hero.swordWait - dtSeconds);
  const invuln = Math.max(0, hero.invuln - dtSeconds);
  if (swordLeft === hero.swordLeft && swordWait === hero.swordWait && invuln === hero.invuln) return hero;
  return { ...hero, swordLeft, swordWait, invuln };
}
