// @ts-check

/**
 * Room templates for the slice. Spec section 6.
 * One room is COLS by ROWS. S is the entry and seals behind the hero. > is the forward door.
 * Plain ESM: do not import React, React Native, or Expo.
 *
 * Legend from the spec:
 *   # wall   . floor   S entry   > forward door
 *   E monk   B warden  C chest   T sign   F campfire   ~ water
 * P is a one-tile column. It is not in the spec legend. The sprite is tile 65
 * in content/tiles.js. # stays the brick wall.
 */

import { COLS, ROWS } from '../game/constants.js';

export { COLS, ROWS };

/** @type {Record<string, string>} */
export const LEGEND = {
  '#': 'wall',
  '.': 'floor',
  S: 'entry',
  '>': 'door',
  E: 'monk',
  B: 'boss',
  C: 'chest',
  T: 'sign',
  F: 'campfire',
  '~': 'water',
  P: 'pillar',
};

/** Markers that stand on a floor tile. The flood must reach every one of them. */
const FLOOR_IDS = new Set(['floor', 'monk', 'boss']);

/** Cells the hero can walk through while the room is still open. */
const WALK_IDS = new Set(['floor', 'entry', 'door', 'monk', 'boss']);

/** Chest, sign, and campfire are solid. The hero has to stand next to them. */
const PROP_IDS = new Set(['chest', 'sign', 'campfire']);

/**
 * One line each, in the order the signs are placed:
 * start, combat_a, chest, campfire, boss, exit.
 */
export const SIGN_TEXTS = [
  'SILENCE OBSERVED. VIOLATIONS NOTED.',
  'RETURN THE LANTERN AFTER USE.',
  'THE BELL IS BROKEN. DO NOT RING THE BELL.',
  'REFECTORY CLOSED. FOR ALL TIME.',
  'THIS STAIR HAS BEEN SEALED. THANK YOU FOR YOUR PATIENCE.',
  'LOST: ONE KEY. REWARD: NOT THE KEY.',
];

/** @type {Record<string, string[]>} */
const SIGN_LINES = {
  start: [SIGN_TEXTS[0]],
  combat_a: [SIGN_TEXTS[1]],
  chest: [SIGN_TEXTS[2]],
  campfire: [SIGN_TEXTS[3]],
  boss: [SIGN_TEXTS[4]],
  exit: [SIGN_TEXTS[5]],
};

/**
 * @typedef {{ col: number, row: number }} Cell
 * @typedef {{
 *   name: string,
 *   lines: string[],
 *   grid: string[][],
 *   spawn: Cell,
 *   door: Cell,
 *   monks: Cell[],
 *   bosses: Cell[],
 *   chests: Cell[],
 *   signs: (Cell & { text: string })[],
 *   campfires: Cell[],
 * }} RoomTemplate
 * @typedef {{ errors: string[], reachable: number, floors: number }} RoomReport
 */

/**
 * @param {string} name
 * @param {string[]} lines
 * @returns {RoomTemplate}
 */
export function parseTemplate(name, lines) {
  if (lines.length !== ROWS) {
    throw new Error(`${name} has ${lines.length} rows, expected ${ROWS}`);
  }
  /** @type {string[][]} */
  const grid = [];
  /** @type {Cell[]} */
  const entries = [];
  /** @type {Cell[]} */
  const doors = [];
  /** @type {Cell[]} */
  const monks = [];
  /** @type {Cell[]} */
  const bosses = [];
  /** @type {Cell[]} */
  const chests = [];
  /** @type {Cell[]} */
  const signs = [];
  /** @type {Cell[]} */
  const campfires = [];
  for (let row = 0; row < lines.length; row += 1) {
    const line = lines[row];
    if (line.length !== COLS) {
      throw new Error(`${name} row ${row} is ${line.length} wide, expected ${COLS}`);
    }
    /** @type {string[]} */
    const cells = [];
    for (let col = 0; col < line.length; col += 1) {
      const symbol = line[col];
      const id = LEGEND[symbol];
      if (!id) throw new Error(`${name} has unknown '${symbol}' at ${col},${row}`);
      cells.push(id);
      if (id === 'entry') entries.push({ col, row });
      else if (id === 'door') doors.push({ col, row });
      else if (id === 'monk') monks.push({ col, row });
      else if (id === 'boss') bosses.push({ col, row });
      else if (id === 'chest') chests.push({ col, row });
      else if (id === 'sign') signs.push({ col, row });
      else if (id === 'campfire') campfires.push({ col, row });
    }
    grid.push(cells);
  }
  return {
    name,
    lines,
    grid,
    spawn: entries[0] ?? { col: -1, row: -1 },
    door: doors[0] ?? { col: -1, row: -1 },
    monks,
    bosses,
    chests,
    signs: signs.map((cell, index) => ({
      ...cell,
      text: SIGN_LINES[name]?.[index] ?? '',
    })),
    campfires,
  };
}

/**
 * Exactly one S and one >. Every floor tile is reachable from S, and so is >.
 * Every monk cell has to be on that same walk, so the monk can reach the hero.
 * @param {RoomTemplate} room
 * @returns {RoomReport}
 */
export function validateTemplate(room) {
  /** @type {string[]} */
  const errors = [];
  let entries = 0;
  let doors = 0;
  let floors = 0;
  for (const row of room.grid) {
    for (const id of row) {
      if (id === 'entry') entries += 1;
      else if (id === 'door') doors += 1;
      if (FLOOR_IDS.has(id)) floors += 1;
    }
  }
  if (entries !== 1) errors.push(`expected exactly one S, found ${entries}`);
  if (room.name === 'maiden') {
    if (doors !== 0) errors.push(`expected no door, found ${doors}`);
  } else if (doors !== 1) errors.push(`expected exactly one >, found ${doors}`);

  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {Cell[]} */
  const stack = room.grid[room.spawn.row]?.[room.spawn.col] === 'entry' ? [{ ...room.spawn }] : [];
  while (stack.length > 0) {
    const cell = stack.pop();
    if (!cell) break;
    const key = `${cell.col},${cell.row}`;
    if (seen.has(key)) continue;
    const id = room.grid[cell.row]?.[cell.col];
    if (!WALK_IDS.has(id)) continue;
    seen.add(key);
    stack.push(
      { col: cell.col + 1, row: cell.row },
      { col: cell.col - 1, row: cell.row },
      { col: cell.col, row: cell.row + 1 },
      { col: cell.col, row: cell.row - 1 },
    );
  }

  if (room.grid[room.door.row]?.[room.door.col] === 'door' && !seen.has(`${room.door.col},${room.door.row}`)) {
    errors.push(`> at ${room.door.col},${room.door.row} is not reachable from S`);
  }
  for (const monk of room.monks) {
    if (!seen.has(`${monk.col},${monk.row}`)) {
      errors.push(`monk at ${monk.col},${monk.row} has no walkable path to S`);
    }
  }
  for (let row = 0; row < room.grid.length; row += 1) {
    for (let col = 0; col < room.grid[row].length; col += 1) {
      const id = room.grid[row][col];
      if (FLOOR_IDS.has(id) && !seen.has(`${col},${row}`)) {
        errors.push(`floor ${col},${row} is not reachable from S`);
      }
      if (!PROP_IDS.has(id)) continue;
      const beside =
        seen.has(`${col + 1},${row}`) ||
        seen.has(`${col - 1},${row}`) ||
        seen.has(`${col},${row + 1}`) ||
        seen.has(`${col},${row - 1}`);
      if (!beside) errors.push(`prop ${col},${row} is not beside a reachable floor`);
    }
  }
  return { errors, reachable: seen.size, floors };
}

/**
 * Manhattan steps from the entry. Five or fewer is too close for a new combat room.
 * combat_a, combat_b, and combat_c already spawn monks that close, so this
 * check is for the later combat rooms only.
 * @param {RoomTemplate} room
 * @returns {string[]}
 */
export function monkClearanceErrors(room) {
  /** @type {string[]} */
  const errors = [];
  for (const monk of room.monks) {
    const steps = Math.abs(monk.col - room.spawn.col) + Math.abs(monk.row - room.spawn.row);
    if (steps <= 5) {
      errors.push(`monk at ${monk.col},${monk.row} is ${steps} tiles from S`);
    }
  }
  return errors;
}

/**
 * Collision and draw ids. The template itself stays unchanged.
 * A sealed entry is the wall brick. A locked door is solid. An open door is not.
 * @param {RoomTemplate} room
 * @param {{ sealed: boolean, doorOpen: boolean, chestOpen?: boolean }} state
 * @returns {string[][]}
 */
export function resolveTiles(room, state) {
  return room.grid.map((row) =>
    row.map((id) => {
      if (id === 'entry') return state.sealed ? 'wall' : 'floor';
      if (id === 'door') return state.doorOpen ? 'doorOpen' : 'doorLocked';
      if (id === 'monk' || id === 'boss') return 'floor';
      if (id === 'chest') return state.chestOpen ? 'chestOpen' : 'chest';
      return id;
    }),
  );
}

const START_LINES = [
  '############',
  '#..P....P..#',
  '#.T........#',
  '#..........#',
  '#..........#',
  'S..........>',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..P....P..#',
  '#..........#',
  '############',
];

// Three or four monks, each room a different route. The monks sit more than
// four tiles apart, so they are separate fights, and the pillars break the
// straight line from the entry to the door.
const COMBAT_A_LINES = [
  '############',
  '#E.......T.#',
  '#..PPP.....#',
  '#..........#',
  '#.....E....#',
  'S..........>',
  '#..........#',
  '#E.........#',
  '#.....PPP..#',
  '#..........#',
  '#.......E..#',
  '############',
];

const COMBAT_B_LINES = [
  '############',
  '#E.........#',
  '#.PP.......#',
  '#.PP.......#',
  '#..........#',
  'S.....E....>',
  '#..........#',
  '#.......PP.#',
  '#.......PP.#',
  '#.........E#',
  '#..........#',
  '############',
];

const COMBAT_C_LINES = [
  '############',
  '#E..P......#',
  '#......P..E#',
  '#..........#',
  '#..P.......#',
  'S..........>',
  '#.......P..#',
  '#E.........#',
  '#.....P....#',
  '#........E.#',
  '#..........#',
  '############',
];

// Center block. The middle 3x3 is pillars. The four monks sit in the corners.
const COMBAT_D_LINES = [
  '############',
  '#.E......E.#',
  '#..........#',
  '#..........#',
  '#...PPP....#',
  'S...PPP....>',
  '#...PPP....#',
  '#..........#',
  '#..........#',
  '#.E......E.#',
  '#..........#',
  '############',
];

// A pillar column splits the room into two lanes. The lanes meet at the top and bottom.
const COMBAT_E_LINES = [
  '############',
  '#.E....E...#',
  '#....P.....#',
  '#....P.....#',
  '#....P.....#',
  'S....P.....>',
  '#....P.....#',
  '#....P.....#',
  '#....P.....#',
  '#....P.....#',
  '#E.......E.#',
  '############',
];

// A pillar ring with one gap on the south side, so the inside still connects.
const COMBAT_F_LINES = [
  '############',
  '#.E......E.#',
  '#..PPPPPP..#',
  '#..P....P..#',
  '#..P....P..#',
  'S..P....P..>',
  '#..P....P..#',
  '#..P....P..#',
  '#..PP.PPP..#',
  '#.E......E.#',
  '#..........#',
  '############',
];

// Single pillars, none of them touching. The monks are spread across the open floor.
const COMBAT_G_LINES = [
  '############',
  '#....E.....#',
  '#.P.......P#',
  '#......E...#',
  '#...P......#',
  'S..........>',
  '#........P.#',
  '#..........#',
  '#..E...P...#',
  '#........E.#',
  '#.P........#',
  '############',
];

// One diagonal of pillars from the upper left to the lower right.
const COMBAT_H_LINES = [
  '############',
  '#........E.#',
  '#.P........#',
  '#..P.......#',
  '#...P......#',
  'S....P.....>',
  '#.....P....#',
  '#......P...#',
  '#.......P..#',
  '#........E.#',
  '#E.........#',
  '############',
];

// Almost empty. Two pillars, three monks, a long walk between them.
const COMBAT_I_LINES = [
  '############',
  '#.......E..#',
  '#..........#',
  '#..P.......#',
  '#..........#',
  'S..........>',
  '#..........#',
  '#.......P..#',
  '#..........#',
  '#..E.......#',
  '#........E.#',
  '############',
];

const CHEST_LINES = [
  '############',
  '#..........#',
  '#..C....T..#',
  '#..........#',
  '#......E...#',
  'S..........>',
  '#..........#',
  '#........P.#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];

const CAMPFIRE_LINES = [
  '############',
  '#..........#',
  '#....F..T..#',
  '#..........#',
  '#.P........#',
  'S..........>',
  '#..........#',
  '#.........P#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];

const BOSS_LINES = [
  '############',
  '#.P......P.#',
  '#..........#',
  '#.......T..#',
  '#....B.....#',
  'S..........>',
  '#..........#',
  '#..........#',
  '#..........#',
  '#.P......P.#',
  '#..........#',
  '############',
];

const EXIT_LINES = [
  '############',
  '#..........#',
  '#...P..T...#',
  '#..........#',
  '#..........#',
  'S..........>',
  '#..........#',
  '#..........#',
  '#......P...#',
  '#..........#',
  '#..........#',
  '############',
];

// Empty. The maiden stands on column 5, row 7. She is not a tile.
const MAIDEN_LINES = [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  'S..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];

/** @type {Record<string, RoomTemplate>} */
export const ROOMS = {
  start: parseTemplate('start', START_LINES),
  combat_a: parseTemplate('combat_a', COMBAT_A_LINES),
  combat_b: parseTemplate('combat_b', COMBAT_B_LINES),
  combat_c: parseTemplate('combat_c', COMBAT_C_LINES),
  combat_d: parseTemplate('combat_d', COMBAT_D_LINES),
  combat_e: parseTemplate('combat_e', COMBAT_E_LINES),
  combat_f: parseTemplate('combat_f', COMBAT_F_LINES),
  combat_g: parseTemplate('combat_g', COMBAT_G_LINES),
  combat_h: parseTemplate('combat_h', COMBAT_H_LINES),
  combat_i: parseTemplate('combat_i', COMBAT_I_LINES),
  chest: parseTemplate('chest', CHEST_LINES),
  campfire: parseTemplate('campfire', CAMPFIRE_LINES),
  boss: parseTemplate('boss', BOSS_LINES),
  exit: parseTemplate('exit', EXIT_LINES),
  maiden: parseTemplate('maiden', MAIDEN_LINES),
};

/** Later combat rooms keep every monk more than 5 tiles from the entry. */
const MONK_CLEARANCE = new Set([
  'combat_d',
  'combat_e',
  'combat_f',
  'combat_g',
  'combat_h',
  'combat_i',
]);

for (const room of Object.values(ROOMS)) {
  const report = validateTemplate(room);
  const clearance = MONK_CLEARANCE.has(room.name) ? monkClearanceErrors(room) : [];
  const errors = [...report.errors, ...clearance];
  if (errors.length > 0) {
    throw new Error(`${room.name}: ${errors.join('; ')}`);
  }
}

/** The first room, entry still open, door already open because it has no monks. */
export const START_TILES = resolveTiles(ROOMS.start, { sealed: false, doorOpen: true });

/**
 * @param {string} name
 * @returns {RoomTemplate}
 */
export function roomByName(name) {
  const room = ROOMS[name];
  if (!room) throw new Error(`Unknown room ${name}`);
  return room;
}
