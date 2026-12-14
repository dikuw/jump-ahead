// @ts-check

/**
 * The first dungeon. It uses the snow cave. It is a smaller copy of the
 * maze tree: no boss, no boss door, no antechamber. The gate key, the
 * second sword, and the way out share its farthest dead end.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { SLICE_BEATS } from '../content/sliceBeats.js';
import { createRunState } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import {
  DOOR_AT,
  OPPOSITE,
  floorSwordSpot,
  mazeSize,
  placeDungeonHeart,
  planMazeBeats,
} from './maze.js';

/** Share of the time left that sizes this dungeon. */
export const DUNGEON1_SHARE = 0.25;

/** Fewest rooms. */
export const DUNGEON1_MIN_ROOMS = 4;

/** Most rooms. */
export const DUNGEON1_MAX_ROOMS = 10;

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

const BEAT_ID = new Map(SLICE_BEATS.map((beat) => [beat.room, beat.id]));

const DIRS = [
  ['north', 0, -1],
  ['east', 1, 0],
  ['south', 0, 1],
  ['west', -1, 0],
];

/**
 * The minutes-to-rooms conversion, applied to a quarter of the time left,
 * then held between 4 and 10.
 * @param {number} timeLeftMinutes
 */
export function dungeon1RoomCount(timeLeftMinutes) {
  const minutes = Math.max(0, timeLeftMinutes) * DUNGEON1_SHARE;
  const beats = planMazeBeats(createRunState(minutes, 1));
  const size = mazeSize(beats);
  return Math.max(DUNGEON1_MIN_ROOMS, Math.min(DUNGEON1_MAX_ROOMS, size.rooms));
}

/**
 * @param {number} seed
 * @param {number} roomCount
 * @returns {import('./maze.js').Maze}
 */
export function buildSmallMaze(seed, roomCount) {
  const roomsN = Math.max(DUNGEON1_MIN_ROOMS, Math.min(DUNGEON1_MAX_ROOMS, roomCount));
  let last = 'no attempt';
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const rng = mulberry32(mixSeed(seed >>> 0, `dungeon1:${attempt}`));
    const grown = growSmall(rng, roomsN);
    if ('error' in grown) {
      last = grown.error;
      continue;
    }
    /** @type {import('./maze.js').Maze} */
    const maze = {
      ...grown,
      seed: seed >>> 0,
      budgetMinutes: 0,
      entryElapsed: 0,
      entryPace: 1,
      attempt,
      extraChest: false,
      added: 0,
      heart: null,
      sword: null,
      exitDoor: grown.exitDoor,
      small: true,
    };
    maze.sword = floorSwordSpot(maze, 2);
    maze.heart = placeDungeonHeart(maze);
    return maze;
  }
  throw new Error(`Dungeon 1 did not grow (${roomsN} rooms, seed ${seed}): ${last}`);
}

/**
 * @param {import('./maze.js').Maze} maze
 * @returns {string | null}
 */
export function dungeon1Fault(maze) {
  if (!maze.small) return 'not the first dungeon';
  if (maze.count < DUNGEON1_MIN_ROOMS || maze.count > DUNGEON1_MAX_ROOMS) {
    return `room count ${maze.count}`;
  }
  if (maze.bossId !== '' || maze.exitId !== '' || maze.maidenId !== '' || maze.anteId !== '') {
    return 'tail room';
  }
  const ids = maze.order;
  if (ids.length !== maze.count) return 'order';
  /** @type {Set<string>} */
  const seen = new Set();
  let chests = 0;
  for (const id of ids) {
    const room = maze.rooms[id];
    if (!room) return `missing ${id}`;
    if (room.kind === 'boss' || room.kind === 'exit' || room.kind === 'maiden' || room.kind === 'ante') {
      return `tail kind ${room.kind}`;
    }
    if (room.kind === 'chest') chests += 1;
    seen.add(id);
  }
  if (chests !== 1) return `chests ${chests}`;
  const key = maze.rooms[maze.specialId];
  if (!key || key.kind !== 'chest') return 'key room';
  let best = -1;
  /** @type {string[]} */
  const dead = [];
  for (const id of ids) {
    const room = maze.rooms[id];
    if (!room || id === maze.startId || Object.keys(room.links).length !== 1) continue;
    dead.push(id);
    if (room.dist > best) best = room.dist;
  }
  if (key.dist !== best || !dead.includes(maze.specialId)) return 'key room is not the farthest dead end';
  if (!maze.sword || maze.sword.level !== 2 || maze.sword.roomId !== maze.specialId) return 'level 2 sword';
  if (!maze.exitDoor) return 'exit door';
  const used = new Set(Object.keys(key.links).map((dir) => DOOR_AT[dir]));
  const exitTaken = [...used].some((cell) => cell && cell.col === maze.exitDoor?.col && cell.row === maze.exitDoor?.row);
  if (exitTaken) return 'exit door sits on a link';
  if (!maze.heart) return 'heart';
  if (maze.heart.roomId === maze.specialId) return 'heart is in the key room';
  if (!seen.has(maze.heart.roomId) || !seen.has(maze.sword.roomId)) return 'pickup is off the maze';
  return null;
}

/**
 * @param {() => number} rng
 * @param {number} n
 * @returns {Omit<import('./maze.js').Maze, 'seed' | 'budgetMinutes' | 'entryElapsed' | 'entryPace' | 'extraChest' | 'added' | 'heart' | 'sword'> | { error: string }}
 */
function growSmall(rng, n) {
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

  /** @type {string[]} */
  const dead = [];
  let farthest = -1;
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    if (id === '0,0') continue;
    if (Object.keys(links[id] ?? {}).length !== 1) continue;
    dead.push(id);
    const value = dist.get(id) ?? 0;
    if (value > farthest) farthest = value;
  }
  const pool = dead.filter((id) => (dist.get(id) ?? 0) === farthest);
  if (pool.length === 0) return { error: 'no dead end' };
  const specialId = pool[Math.floor(rng() * pool.length)];
  if (!specialId) return { error: 'no key room' };

  /** @type {Set<string>} */
  const pathSet = new Set();
  /** @type {string[]} */
  const pathIds = [];
  let cursor = /** @type {string | null} */ (specialId);
  while (cursor) {
    pathSet.add(cursor);
    pathIds.push(cursor);
    cursor = parent.get(cursor) ?? null;
  }
  pathIds.reverse();

  const freeWalls = ['north', 'east', 'south', 'west'].filter((dir) => !(links[specialId] ?? {})[dir]);
  const wall = freeWalls[Math.floor(rng() * freeWalls.length)];
  const exitDoor = wall ? DOOR_AT[wall] : null;
  if (!exitDoor) return { error: 'no exit door' };

  const shuffled = shuffle(COMBAT, rng);
  /** @type {Record<string, string>} */
  const templateById = {};
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    if (id === '0,0') templateById[id] = 'start';
    else if (id === specialId) templateById[id] = 'chest';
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

  /** @type {Record<string, import('./maze.js').MazeRoom>} */
  const rooms = {};
  /** @type {string[]} */
  const order = [];
  for (const cell of cells) {
    const id = `${cell.x},${cell.y}`;
    const template = templateById[id] ?? 'combat_a';
    const beatId = BEAT_ID.get(template);
    if (!beatId) return { error: `no beat for ${template}` };
    const degree = Object.keys(links[id] ?? {}).length;
    const kind = id === '0,0' ? 'start' : id === specialId ? 'chest' : 'combat';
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

  return {
    attempt: 0,
    count: n,
    rooms,
    order,
    startId: '0,0',
    anteId: '',
    specialId,
    secondChestId: null,
    steelId: null,
    campfireId: null,
    bossId: '',
    exitId: '',
    maidenId: '',
    bossDir: '',
    pathIds,
    exitDoor,
    small: true,
  };
}

/**
 * @param {string[]} list
 * @param {() => number} rng
 */
function shuffle(list, rng) {
  const next = list.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = next[i];
    next[i] = next[j] ?? swap;
    next[j] = swap ?? next[j];
  }
  return next;
}
