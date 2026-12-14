// @ts-check

/**
 * Dungeon maze. Rooms sit on an integer grid and the links are a tree.
 * The count is the rooms the director would plan for this budget, plus one
 * chest room when that plan has no chest, multiplied by DUNGEON_ROOM_SCALE
 * and capped at 20. The boss, the exit, and the maiden are a straight tail
 * after the antechamber. They are not maze cells.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { MAIDEN_BEAT, SLICE_BEATS, nextSliceBeat } from '../content/sliceBeats.js';
import { ROOMS, roomByName } from '../content/rooms.js';
import { recordBeat } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { TILES_PER_SECOND } from './sliceHero.js';

/** Door-to-door span inside a 12-wide room, from the west inside tile to the east one. */
export const WALK_TILES = 9;

/** Minutes to cross one room at the hero's walk speed. Returns pay it too. */
export const WALK_MINUTES = WALK_TILES / TILES_PER_SECOND / 60;

/** Multiplier on the director's maze-room count. Rounded, then capped. */
export const DUNGEON_ROOM_SCALE = 1.8;

/** Maze cells after the scale. The boss, exit, and maiden are not included. */
export const DUNGEON_ROOM_CAP = 20;

/**
 * The one door tile on each wall. The other border tiles, including the four
 * corners, stay walls. East matches the old exit door.
 * @type {Record<string, { col: number, row: number }>}
 */
export const DOOR_AT = {
  north: { col: 5, row: 0 },
  east: { col: 11, row: 5 },
  south: { col: 5, row: 11 },
  west: { col: 0, row: 5 },
};

/** One tile inside that door. A step further is only used when this cell is solid. */
const INSIDE = {
  north: { col: 5, row: 1, dc: 0, dr: 1 },
  east: { col: 10, row: 5, dc: -1, dr: 0 },
  south: { col: 5, row: 10, dc: 0, dr: -1 },
  west: { col: 1, row: 5, dc: 1, dr: 0 },
};

/** Facing into the room after arriving through that door. */
export const ARRIVE_FACING = {
  north: 'down',
  east: 'left',
  south: 'up',
  west: 'right',
};

/** @type {Record<string, string>} */
export const OPPOSITE = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

const DIRS = [
  ['north', 0, -1],
  ['east', 1, 0],
  ['south', 0, 1],
  ['west', -1, 0],
];

const COMBAT = [
  'combat_a',
  'combat_b',
  'combat_c',
  'combat_d',
  'combat_e',
  'combat_f',
  'combat_g',
  'combat_h',
  'combat_i',
];

const BEAT_ID = new Map([...SLICE_BEATS, MAIDEN_BEAT].map((beat) => [beat.room, beat.id]));

const STANDABLE = new Set(['floor', 'entry', 'door', 'monk', 'boss']);

/**
 * @typedef {'start' | 'combat' | 'chest' | 'campfire' | 'ante' | 'boss' | 'exit' | 'maiden'} MazeKind
 * @typedef {{
 *   id: string,
 *   x: number,
 *   y: number,
 *   kind: MazeKind,
 *   template: string,
 *   beatId: string,
 *   tier: 0 | 1 | 2 | 3,
 *   dist: number,
 *   deadEnd: boolean,
 *   offPath: boolean,
 *   links: Record<string, string>,
 *   decorIndex: number,
 * }} MazeRoom
 * @typedef {{
 *   seed: number,
 *   budgetMinutes: number,
 *   entryElapsed: number,
 *   entryPace: number,
 *   attempt: number,
 *   count: number,
 *   extraChest: boolean,
 *   added: number,
 *   rooms: Record<string, MazeRoom>,
 *   order: string[],
 *   startId: string,
 *   anteId: string,
 *   specialId: string,
 *   secondChestId: string | null,
 *   steelId: string | null,
 *   campfireId: string | null,
 *   bossId: string,
 *   exitId: string,
 *   maidenId: string,
 *   bossDir: string,
 *   pathIds: string[],
 *   heart: DungeonHeart | null,
 *   sword: { roomId: string, col: number, row: number, level: number } | null,
 *   exitDoor: { col: number, row: number } | null,
 *   small: boolean,
 * }} Maze
 * @typedef {{ roomId: string, col: number, row: number, fallback: boolean, relaxed: boolean }} DungeonHeart
 */

/**
 * Setup and rising beats the director would plan. The boss and the exit are
 * not included. forceFinale is ignored so a wrap still has a maze behind it.
 * @param {import('../engine/director.js').RunState} runState
 */
export function planMazeBeats(runState) {
  /** @type {import('../engine/director.js').RunState} */
  let state = {
    budgetMinutes: runState.budgetMinutes,
    seed: runState.seed,
    elapsedMinutes: runState.elapsedMinutes,
    completed: [],
    paceFactor: runState.paceFactor,
    forceFinale: false,
  };
  /** @type {import('../content/sliceBeats.js').SliceBeat[]} */
  const beats = [];
  for (let guard = 0; guard < 64; guard += 1) {
    const beat = nextSliceBeat(state);
    if (!beat) break;
    if (beat.phase.includes('climax') || beat.phase.includes('resolution')) break;
    beats.push(beat);
    state = recordBeat(state, beat, beat.typicalMinutes, 0);
  }
  return beats;
}

/**
 * Maze cells for that plan. A chest room is added when the plan has none.
 * That count is multiplied by DUNGEON_ROOM_SCALE, rounded, and capped at 20.
 * Two cells cannot hold an off-path dead end, so a plan that small is raised
 * to 3. `added` is how many cells the scale and that raise contributed.
 * @param {import('../content/sliceBeats.js').SliceBeat[]} beats
 */
export function mazeSize(beats) {
  const hasChest = beats.some((beat) => beat.room === 'chest');
  const planned = beats.length + (hasChest ? 0 : 1);
  const scaled = Math.round(planned * DUNGEON_ROOM_SCALE);
  const rooms = Math.min(DUNGEON_ROOM_CAP, Math.max(scaled, 3));
  return { planned, rooms, extraChest: !hasChest, added: rooms - planned };
}

/**
 * @param {import('../engine/director.js').RunState} runState
 * @returns {Maze}
 */
export function buildMaze(runState) {
  const beats = planMazeBeats(runState);
  const size = mazeSize(beats);
  let last = 'no attempt';
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const rng = mulberry32(mixSeed(runState.seed >>> 0, `maze:${attempt}`));
    const grown = grow(rng, size.rooms);
    if ('error' in grown) {
      last = grown.error;
      continue;
    }
    const built = {
      ...grown,
      seed: runState.seed >>> 0,
      budgetMinutes: runState.budgetMinutes,
      entryElapsed: runState.elapsedMinutes,
      entryPace: runState.paceFactor,
      attempt,
      extraChest: size.extraChest,
      added: size.added,
    };
    return {
      ...built,
      heart: null,
      sword: floorSwordSpot(/** @type {Maze} */ (built), 3),
      exitDoor: null,
      small: false,
    };
  }
  throw new Error(`Maze did not grow (${size.rooms} rooms, seed ${runState.seed}): ${last}`);
}

/**
 * A floor tile beside the key chest. Walking onto it raises the sword.
 * The chest tile and the doors are left alone.
 * @param {Maze} maze
 * @param {number} level
 * @returns {Maze['sword']}
 */
export function floorSwordSpot(maze, level) {
  const room = maze.rooms[maze.specialId];
  const chest = roomByName('chest').chests[0];
  if (!room || !chest) return null;
  const grid = paintedGrid('chest', Object.keys(room.links));
  /** @type {{ col: number, row: number }[]} */
  const beside = [
    { col: chest.col + 1, row: chest.row },
    { col: chest.col - 1, row: chest.row },
    { col: chest.col, row: chest.row + 1 },
    { col: chest.col, row: chest.row - 1 },
  ].filter((spot) => grid[spot.row]?.[spot.col] === 'floor');
  const rng = mulberry32(mixSeed(maze.seed >>> 0, `sword:${level}:${maze.attempt}`));
  const spot = beside[Math.floor(rng() * beside.length)] ?? { col: chest.col + 1, row: chest.row };
  return { roomId: room.id, col: spot.col, row: spot.row, level };
}

/**
 * @param {string[][]} grid
 * @param {number} col
 * @param {number} row
 */
function canStand(grid, col, row) {
  return STANDABLE.has(grid[row]?.[col] ?? '');
}

/**
 * Where the hero stands after coming through `dir`. The west cell is also the
 * cave entrance and the death respawn. Shift toward the center only when the
 * listed tile is solid.
 * @param {string} templateName
 * @param {string} dir
 * @returns {{ col: number, row: number, shifted: boolean }}
 */
export function standCell(templateName, dir) {
  const template = roomByName(templateName);
  const spot = INSIDE[/** @type {'north'} */ (dir)];
  if (!spot) throw new Error(`No inside tile for ${dir}`);
  let col = spot.col;
  let row = spot.row;
  if (canStand(template.grid, col, row)) return { col, row, shifted: false };
  for (let step = 0; step < 4; step += 1) {
    col += spot.dc;
    row += spot.dr;
    if (canStand(template.grid, col, row)) return { col, row, shifted: true };
  }
  return { col: spot.col, row: spot.row, shifted: true };
}

/**
 * Border becomes wall, then one door is cut on each linked side.
 * Interior tiles, including pillars and the chest, stay where the template put them.
 * @param {string} templateName
 * @param {string[]} dirs
 * @returns {string[][]}
 */
export function paintedGrid(templateName, dirs) {
  const template = roomByName(templateName);
  const grid = template.grid.map((row) => row.slice());
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  for (let col = 0; col < width; col += 1) {
    const top = grid[0];
    const bottom = grid[height - 1];
    if (top) top[col] = 'wall';
    if (bottom) bottom[col] = 'wall';
  }
  for (let row = 0; row < height; row += 1) {
    const line = grid[row];
    if (!line) continue;
    line[0] = 'wall';
    line[width - 1] = 'wall';
  }
  for (const dir of dirs) {
    const cell = DOOR_AT[dir];
    if (!cell) continue;
    const line = grid[cell.row];
    if (line) line[cell.col] = 'door';
  }
  return grid;
}

/**
 * Templates whose listed inside tiles are solid. Empty means every arrival
 * tile can be stood on without a shift.
 * @returns {string[]}
 */
export function arrivalShifts() {
  /** @type {string[]} */
  const shifts = [];
  for (const name of Object.keys(ROOMS)) {
    for (const dir of Object.keys(INSIDE)) {
      const spot = standCell(name, dir);
      if (spot.shifted) shifts.push(`${name} ${dir} -> ${spot.col},${spot.row}`);
    }
  }
  return shifts;
}

/**
 * @param {Maze | null | undefined} maze
 * @returns {string | null}
 */
export function layoutFault(maze) {
  if (!maze) return 'missing maze';
  const rooms = maze.rooms;
  const cells = maze.order.filter((id) => rooms[id]?.x != null && !tailKind(rooms[id]?.kind));
  if (cells.length !== maze.count) return `count ${cells.length} is not ${maze.count}`;
  /** @type {Set<string>} */
  const seen = new Set();
  for (const id of cells) {
    const room = rooms[id];
    if (!room) return `missing ${id}`;
    const key = `${room.x},${room.y}`;
    if (seen.has(key)) return `two rooms at ${key}`;
    seen.add(key);
    if (id !== key) return `id ${id} is not ${key}`;
  }
  /** @type {Set<string>} */
  const linked = new Set();
  for (const id of cells) {
    const room = rooms[id];
    if (!room) return `missing ${id}`;
    for (const [dir, otherId] of Object.entries(room.links)) {
      if (otherId === maze.bossId || otherId === maze.exitId || otherId === maze.maidenId) continue;
      const other = rooms[otherId];
      if (!other) return `${id} links to missing ${otherId}`;
      const back = OPPOSITE[dir];
      if (!back || other.links[back] !== id) return `${id} ${dir} is not matched by ${otherId}`;
      const cell = DOOR_AT[dir];
      const there = other ? DOOR_AT[back] : null;
      if (!cell || !there) return `bad dir ${dir}`;
      if (other.x !== room.x + (dir === 'east' ? 1 : dir === 'west' ? -1 : 0)) return `${id} ${dir} x`;
      if (other.y !== room.y + (dir === 'south' ? 1 : dir === 'north' ? -1 : 0)) return `${id} ${dir} y`;
      linked.add(edgeKey(id, otherId));
    }
  }
  if (linked.size !== cells.length - 1) return `links ${linked.size} for ${cells.length} rooms`;
  if (!connected(maze, cells)) return 'not connected';
  const ante = rooms[maze.anteId];
  const start = rooms[maze.startId];
  if (!ante || !start) return 'missing start or ante';
  if (start.kind !== 'start' || start.template !== 'start') return 'start room';
  const need = maze.count >= 5 ? 3 : 1;
  if (ante.dist < need) return `ante dist ${ante.dist} needs ${need}`;
  let farthest = -1;
  for (const id of cells) {
    const room = rooms[id];
    if (room && room.dist > farthest) farthest = room.dist;
  }
  if (ante.dist !== farthest) return 'ante is not farthest';
  const boss = rooms[maze.bossId];
  const exit = rooms[maze.exitId];
  const maiden = rooms[maze.maidenId];
  if (!boss || !exit || !maiden) return 'missing tail';
  if (boss.kind !== 'boss' || boss.tier !== 3) return 'boss tier';
  if (exit.kind !== 'exit' || exit.tier !== 0) return 'exit tier';
  if (maiden.kind !== 'maiden' || maiden.tier !== 0) return 'maiden tier';
  if (ante.links[maze.bossDir] !== maze.bossId) return 'boss is not on the ante';
  const back = OPPOSITE[maze.bossDir];
  if (!back || boss.links[back] !== maze.anteId) return 'boss does not face the ante';
  if (boss.links[maze.bossDir] !== maze.exitId) return 'exit is not beyond the boss';
  if (exit.links[back] !== maze.bossId || exit.links[maze.bossDir] !== maze.maidenId) return 'exit tail';
  if (maiden.links[back] !== maze.exitId || Object.keys(maiden.links).length !== 1) return 'maiden tail';
  const bossKey = `${boss.x},${boss.y}`;
  if (seen.has(bossKey)) return 'boss sits on a maze cell';
  const special = rooms[maze.specialId];
  if (!special || special.kind !== 'chest' || special.template !== 'chest') return 'special chest';
  if (!special.offPath || !special.deadEnd) return 'special is not an off-path dead end';
  for (const id of cells) {
    const room = rooms[id];
    if (!room || !room.offPath || !room.deadEnd) continue;
    if (room.dist > special.dist) return 'special is not the farthest dead end';
  }
  if (maze.campfireId) {
    const fire = rooms[maze.campfireId];
    if (!fire || fire.kind !== 'campfire' || fire.offPath) return 'campfire';
    if (maze.count < 6) return 'campfire in a small maze';
  } else if (maze.count >= 6) return 'missing campfire';
  if (maze.secondChestId) {
    const extra = rooms[maze.secondChestId];
    if (!extra || extra.kind !== 'chest' || extra.id === maze.specialId) return 'second chest';
    if (!extra.offPath || !extra.deadEnd) return 'second chest is not a dead end';
    if (maze.count < 9) return 'second chest in a small maze';
  }
  /** @type {string[]} */
  const sideEnds = [];
  for (const id of cells) {
    const room = rooms[id];
    if (room?.offPath && room.deadEnd) sideEnds.push(id);
  }
  if (maze.count >= 8) {
    if (sideEnds.length < 2) return 'fewer than two off-path dead ends';
    const steel = maze.steelId ? rooms[maze.steelId] : null;
    if (!steel || !steel.offPath || !steel.deadEnd) return 'steel chest';
    if (maze.steelId === maze.specialId || maze.steelId === maze.secondChestId) return 'steel chest shares a chest';
  } else if (maze.steelId) return 'steel chest in a small maze';
  const anteDist = ante.dist;
  for (const id of cells) {
    const room = rooms[id];
    if (!room) return `missing ${id}`;
    const tier = expectedTier(maze, room, anteDist);
    if (room.tier !== tier) return `${id} tier ${room.tier} wants ${tier}`;
  }
  return null;
}

/**
 * @param {Maze} maze
 * @param {MazeRoom} room
 * @param {number} anteDist
 * @returns {0 | 1 | 2 | 3}
 */
function expectedTier(maze, room, anteDist) {
  if (room.kind === 'boss') return 3;
  if (room.kind === 'exit' || room.kind === 'maiden') return 0;
  if (room.id === maze.anteId) return 2;
  let dist = room.dist;
  if (room.offPath && room.deadEnd) {
    const parentId = Object.values(room.links).find((id) => id.includes(','));
    const parent = parentId ? maze.rooms[parentId] : null;
    dist = parent ? parent.dist : room.dist;
  }
  const f = anteDist === 0 ? 0 : dist / anteDist;
  if (f < 0.35) return 0;
  if (f < 0.65) return 1;
  return 2;
}

/**
 * @param {MazeKind | undefined} kind
 */
function tailKind(kind) {
  return kind === 'boss' || kind === 'exit' || kind === 'maiden';
}

/**
 * @param {string} a
 * @param {string} b
 */
function edgeKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * @param {Maze} maze
 * @param {string[]} cells
 */
function connected(maze, cells) {
  /** @type {string[]} */
  const stack = [maze.startId];
  /** @type {Set<string>} */
  const seen = new Set(stack);
  while (stack.length > 0) {
    const id = stack.pop();
    const room = id ? maze.rooms[id] : null;
    if (!room) continue;
    for (const otherId of Object.values(room.links)) {
      if (!otherId.includes(',') || seen.has(otherId)) continue;
      seen.add(otherId);
      stack.push(otherId);
    }
  }
  return seen.size === cells.length;
}

/**
 * @param {() => number} rng
 * @param {number} n
 * @returns {Omit<Maze, 'seed' | 'budgetMinutes' | 'entryElapsed' | 'entryPace' | 'extraChest' | 'added' | 'heart' | 'sword' | 'exitDoor' | 'small'> | { error: string }}
 */
function grow(rng, n) {
  /** @type {{ x: number, y: number }[]} */
  const cells = [{ x: 0, y: 0 }];
  /** @type {Map<string, number>} */
  const index = new Map([['0,0', 0]]);
  /** @type {{ from: string, dir: string, id: string }[]} */
  const edges = [];
  while (cells.length < n) {
    /** @type {{ from: string, dir: string, id: string, x: number, y: number }[]} */
    const options = [];
    for (const cell of cells) {
      const from = `${cell.x},${cell.y}`;
      for (const [dir, dx, dy] of DIRS) {
        const x = cell.x + /** @type {number} */ (dx);
        const y = cell.y + /** @type {number} */ (dy);
        const id = `${x},${y}`;
        if (index.has(id)) continue;
        options.push({ from, dir: /** @type {string} */ (dir), id, x, y });
      }
    }
    if (options.length === 0) return { error: 'no free neighbor' };
    const pick = options[Math.floor(rng() * options.length)];
    if (!pick) return { error: 'empty pick' };
    index.set(pick.id, cells.length);
    cells.push({ x: pick.x, y: pick.y });
    edges.push(pick);
  }

  /** @type {Record<string, Record<string, string>>} */
  const links = {};
  for (const cell of cells) links[`${cell.x},${cell.y}`] = {};
  for (const edge of edges) {
    const forward = links[edge.from];
    const back = links[edge.id];
    if (!forward || !back) return { error: 'broken edge' };
    forward[edge.dir] = edge.id;
    const backDir = OPPOSITE[edge.dir];
    if (!backDir) return { error: 'bad dir' };
    back[backDir] = edge.from;
  }

  /** @type {Map<string, number>} */
  const dist = new Map([['0,0', 0]]);
  /** @type {Map<string, string | null>} */
  const parent = new Map([['0,0', null]]);
  /** @type {string[]} */
  const queue = ['0,0'];
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) break;
    const here = dist.get(id) ?? 0;
    for (const otherId of Object.values(links[id] ?? {})) {
      if (dist.has(otherId)) continue;
      dist.set(otherId, here + 1);
      parent.set(otherId, id);
      queue.push(otherId);
    }
  }

  let farthest = 0;
  for (const value of dist.values()) if (value > farthest) farthest = value;
  /** @type {string[]} */
  const farIds = [];
  for (const [id, value] of dist) if (value === farthest) farIds.push(id);
  const anteId = farIds[Math.floor(rng() * farIds.length)];
  if (!anteId) return { error: 'no ante' };
  const anteDist = dist.get(anteId) ?? 0;
  const need = n >= 5 ? 3 : 1;
  if (anteDist < need) return { error: `ante dist ${anteDist}` };

  /** @type {Set<string>} */
  const pathSet = new Set();
  /** @type {string[]} */
  const pathIds = [];
  let cursor = anteId;
  while (cursor) {
    pathIds.push(cursor);
    pathSet.add(cursor);
    const next = parent.get(cursor);
    if (next == null) break;
    cursor = next;
  }
  pathIds.reverse();

  /** @type {string[]} */
  const sideEnds = [];
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    const degree = Object.keys(links[id] ?? {}).length;
    if (degree === 1 && !pathSet.has(id)) sideEnds.push(id);
  }
  if (sideEnds.length === 0) return { error: 'no side dead end' };
  if (n >= 8 && sideEnds.length < 2) return { error: 'one dead end' };
  let bestDist = -1;
  for (const id of sideEnds) {
    const value = dist.get(id) ?? 0;
    if (value > bestDist) bestDist = value;
  }
  const farthestEnds = sideEnds.filter((id) => (dist.get(id) ?? 0) === bestDist);
  const specialId = farthestEnds[Math.floor(rng() * farthestEnds.length)];
  if (!specialId) return { error: 'no special' };

  /** @type {string[]} */
  const freeDirs = [];
  const anteLinks = links[anteId] ?? {};
  for (const [dir, dx, dy] of DIRS) {
    if (anteLinks[/** @type {string} */ (dir)]) continue;
    const x = /** @type {{ x: number }} */ (cells[index.get(anteId) ?? 0]).x + /** @type {number} */ (dx);
    const y = /** @type {{ y: number }} */ (cells[index.get(anteId) ?? 0]).y + /** @type {number} */ (dy);
    if (index.has(`${x},${y}`)) continue;
    freeDirs.push(/** @type {string} */ (dir));
  }
  if (freeDirs.length === 0) return { error: 'ante has no free side' };
  const bossDir = freeDirs[Math.floor(rng() * freeDirs.length)];
  if (!bossDir) return { error: 'no boss dir' };
  const anteCell = cells[index.get(anteId) ?? 0];
  if (!anteCell) return { error: 'ante cell' };
  const step = DIRS.find((item) => item[0] === bossDir);
  if (!step) return { error: 'boss step' };
  const bossPos = { x: anteCell.x + /** @type {number} */ (step[1]), y: anteCell.y + /** @type {number} */ (step[2]) };
  const exitPos = { x: bossPos.x + /** @type {number} */ (step[1]), y: bossPos.y + /** @type {number} */ (step[2]) };
  const maidenPos = { x: exitPos.x + /** @type {number} */ (step[1]), y: exitPos.y + /** @type {number} */ (step[2]) };

  /** @type {string | null} */
  let campfireId = null;
  if (n >= 6) {
    const target = anteDist / 2;
    /** @type {string[]} */
    const middles = pathIds.filter((id) => id !== '0,0' && id !== anteId);
    let delta = Infinity;
    /** @type {string[]} */
    const pool = [];
    for (const id of middles) {
      const gap = Math.abs((dist.get(id) ?? 0) - target);
      if (gap < delta - 1e-9) {
        delta = gap;
        pool.length = 0;
        pool.push(id);
      } else if (Math.abs(gap - delta) <= 1e-9) pool.push(id);
    }
    campfireId = pool[Math.floor(rng() * pool.length)] ?? null;
  }

  /** @type {string | null} */
  let secondChestId = null;
  if (n >= 9) {
    const rest = sideEnds.filter((id) => id !== specialId);
    if (rest.length > 0) {
      let top = -1;
      for (const id of rest) {
        const value = dist.get(id) ?? 0;
        if (value > top) top = value;
      }
      const pool = rest.filter((id) => (dist.get(id) ?? 0) === top);
      secondChestId = pool[Math.floor(rng() * pool.length)] ?? null;
    }
  }

  /** @type {string | null} */
  let steelId = null;
  if (n >= 8) {
    const steelPool = sideEnds.filter((id) => id !== specialId && id !== secondChestId);
    if (steelPool.length === 0) return { error: 'no steel room' };
    steelId = steelPool[Math.floor(rng() * steelPool.length)] ?? null;
    if (!steelId) return { error: 'no steel room' };
  }

  /** @type {Record<string, string>} */
  const kindById = {};
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    if (id === '0,0') kindById[id] = 'start';
    else if (id === specialId || id === secondChestId) kindById[id] = 'chest';
    else if (id === campfireId) kindById[id] = 'campfire';
    else if (id === anteId) kindById[id] = 'ante';
    else kindById[id] = 'combat';
  }

  const shuffled = shuffle(COMBAT, rng);
  /** @type {Record<string, string>} */
  const templateById = {};
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    const kind = kindById[id];
    if (kind === 'start') templateById[id] = 'start';
    else if (kind === 'chest') templateById[id] = 'chest';
    else if (kind === 'campfire') templateById[id] = 'campfire';
    else {
      const used = new Set();
      for (const otherId of Object.values(links[id] ?? {})) {
        const name = templateById[otherId];
        if (name) used.add(name);
      }
      const parentId = parent.get(id);
      if (parentId) {
        for (const siblingId of Object.values(links[parentId] ?? {})) {
          const name = templateById[siblingId];
          if (name && name.startsWith('combat_')) used.add(name);
        }
      }
      templateById[id] = shuffled.find((name) => !used.has(name)) ?? shuffled[0] ?? 'combat_a';
    }
  }

  /** @type {Record<string, MazeRoom>} */
  const rooms = {};
  /** @type {string[]} */
  const order = [];
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    const kind = /** @type {MazeKind} */ (kindById[id]);
    const template = templateById[id] ?? 'combat_a';
    const beatId = BEAT_ID.get(template);
    if (!beatId) return { error: `no beat for ${template}` };
    const degree = Object.keys(links[id] ?? {}).length;
    order.push(id);
    rooms[id] = {
      id,
      x: cell.x,
      y: cell.y,
      kind,
      template,
      beatId,
      tier: 0,
      dist: dist.get(id) ?? 0,
      deadEnd: degree === 1,
      offPath: !pathSet.has(id),
      links: { ...(links[id] ?? {}) },
      decorIndex: order.length - 1,
    };
  }

  const anteRoom = rooms[anteId];
  if (!anteRoom) return { error: 'ante room' };
  anteRoom.links[bossDir] = 'boss';
  const backDir = OPPOSITE[bossDir];
  if (!backDir) return { error: 'boss back' };
  const bossBeat = BEAT_ID.get('boss');
  const exitBeat = BEAT_ID.get('exit');
  const maidenBeat = BEAT_ID.get('maiden');
  if (!bossBeat || !exitBeat || !maidenBeat) return { error: 'tail beat' };
  rooms.boss = {
    id: 'boss',
    x: bossPos.x,
    y: bossPos.y,
    kind: 'boss',
    template: 'boss',
    beatId: bossBeat,
    tier: 3,
    dist: anteDist + 1,
    deadEnd: false,
    offPath: false,
    links: { [backDir]: anteId, [bossDir]: 'exit' },
    decorIndex: order.length,
  };
  order.push('boss');
  rooms.exit = {
    id: 'exit',
    x: exitPos.x,
    y: exitPos.y,
    kind: 'exit',
    template: 'exit',
    beatId: exitBeat,
    tier: 0,
    dist: anteDist + 2,
    deadEnd: false,
    offPath: false,
    links: { [backDir]: 'boss', [bossDir]: 'maiden' },
    decorIndex: order.length,
  };
  order.push('exit');
  rooms.maiden = {
    id: 'maiden',
    x: maidenPos.x,
    y: maidenPos.y,
    kind: 'maiden',
    template: 'maiden',
    beatId: maidenBeat,
    tier: 0,
    dist: anteDist + 3,
    deadEnd: false,
    offPath: false,
    links: { [backDir]: 'exit' },
    decorIndex: order.length,
  };
  order.push('maiden');

  for (const id of cells.map((cell) => `${cell.x},${cell.y}`)) {
    const room = rooms[id];
    if (!room) continue;
    room.tier = expectedTier(
      /** @type {Maze} */ ({ rooms, anteId, specialId }),
      room,
      anteDist,
    );
  }

  return {
    attempt: 0,
    count: n,
    rooms,
    order,
    startId: '0,0',
    anteId,
    specialId,
    secondChestId,
    steelId,
    campfireId,
    bossId: 'boss',
    exitId: 'exit',
    maidenId: 'maiden',
    bossDir,
    pathIds,
  };
}

/**
 * One heart container. A dead end that is not the start, the key, the boss,
 * or the room before the boss. If none exists, the farthest room from the
 * start that is not the key or the boss. The tile stays off the doors and
 * the template props. `fallback` is the farthest-room case. `relaxed` means
 * no tile was two steps clear of those, so a plain floor tile was used.
 * @param {Maze} maze
 * @returns {DungeonHeart}
 */
export function placeDungeonHeart(maze) {
  const rng = mulberry32(mixSeed(maze.seed >>> 0, `dungeon-heart:${maze.attempt}`));
  /** @type {string[]} */
  const dead = [];
  for (const id of maze.order) {
    const room = maze.rooms[id];
    if (!room?.deadEnd) continue;
    if (id === maze.startId || id === maze.specialId || id === maze.anteId || id === maze.bossId) continue;
    dead.push(id);
  }
  let roomId = dead[Math.floor(rng() * dead.length)];
  let fallback = false;
  if (!roomId) {
    fallback = true;
    /** @type {string[]} */
    let best = [];
    let bestDist = -1;
    for (const id of maze.order) {
      if (id === maze.specialId || id === maze.bossId) continue;
      const room = maze.rooms[id];
      if (!room) continue;
      if (room.dist > bestDist) {
        bestDist = room.dist;
        best = [id];
      } else if (room.dist === bestDist) best.push(id);
    }
    roomId = best[Math.floor(rng() * best.length)] ?? maze.startId;
  }
  const room = maze.rooms[roomId] ?? maze.rooms[maze.startId];
  const name = room && roomId === maze.steelId ? 'chest' : room?.template ?? 'start';
  const dirs = room ? Object.keys(room.links) : [];
  const grid = paintedGrid(name, dirs);
  /** @type {{ col: number, row: number }[]} */
  const clear = [];
  /** @type {{ col: number, row: number }[]} */
  const floors = [];
  for (let row = 0; row < grid.length; row += 1) {
    for (let col = 0; col < (grid[row]?.length ?? 0); col += 1) {
      if (grid[row]?.[col] !== 'floor') continue;
      floors.push({ col, row });
      if (!nearBlocked(grid, col, row, 2)) clear.push({ col, row });
    }
  }
  const spots = clear.length > 0 ? clear : floors;
  const spot = spots[Math.floor(rng() * spots.length)] ?? { col: 5, row: 5 };
  return {
    roomId: room?.id ?? roomId,
    col: spot.col,
    row: spot.row,
    fallback,
    relaxed: clear.length === 0,
  };
}

/**
 * @param {string[][]} grid
 * @param {number} col
 * @param {number} row
 * @param {number} gap
 */
function nearBlocked(grid, col, row, gap) {
  for (let y = 0; y < grid.length; y += 1) {
    const line = grid[y];
    if (!line) continue;
    for (let x = 0; x < line.length; x += 1) {
      const id = line[x];
      if (id === 'floor' || id === 'wall') continue;
      if (Math.max(Math.abs(x - col), Math.abs(y - row)) < gap) return true;
    }
  }
  return false;
}

/**
 * @param {string[]} list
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
