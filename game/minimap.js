// @ts-check

/**
 * Dungeon minimap geometry. Display only: it does not change the world.
 * North is up, and a north link is a step toward smaller y.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { playfieldScale } from './constants.js';

export const MAP_CELL = 4;
export const MAP_CELL_SMALL = 3;
export const MAP_GAP = 1;
export const MAP_WIDTH_FRACTION = 0.3;

export const MAP_GOLD = 'rgb(248,184,0)';
export const MAP_VISITED = 'rgb(104,94,132)';
export const MAP_KNOWN = 'rgb(78,70,104)';
export const MAP_LINK = 'rgb(104,94,132)';

/**
 * @typedef {{
 *   id: string,
 *   x: number,
 *   y: number,
 *   fill: string | null,
 *   outline: boolean,
 * }} MapRoom
 * @typedef {{
 *   from: string,
 *   to: string,
 *   x: number,
 *   y: number,
 *   w: number,
 *   h: number,
 * }} MapLink
 * @typedef {{ hidden: true } | {
 *   hidden: false,
 *   cell: number,
 *   gap: number,
 *   width: number,
 *   height: number,
 *   rooms: MapRoom[],
 *   links: MapLink[],
 * }} MinimapModel
 */

/**
 * Points per sprite pixel for this screen. Same scale as the playfield.
 * @param {number} screenWidthPoints
 * @param {number} pixelRatio
 */
export function spritePointFor(screenWidthPoints, pixelRatio) {
  const scale = playfieldScale(Math.round(screenWidthPoints * pixelRatio));
  return scale / pixelRatio;
}

/**
 * @param {import('./maze.js').Maze} maze
 */
function bounds(maze) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const room of Object.values(maze.rooms)) {
    if (room.kind === 'exit' || room.kind === 'maiden') continue;
    if (room.x < minX) minX = room.x;
    if (room.x > maxX) maxX = room.x;
    if (room.y < minY) minY = room.y;
    if (room.y > maxY) maxY = room.y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * @param {number} span
 * @param {number} cell
 */
function spanSize(span, cell) {
  return span * (cell + MAP_GAP) + cell;
}

/**
 * @param {import('./maze.js').MazeRoom} a
 * @param {import('./maze.js').MazeRoom} b
 * @param {{ minX: number, minY: number }} origin
 * @param {number} cell
 * @returns {Pick<MapLink, 'x' | 'y' | 'w' | 'h'>}
 */
function linkRect(a, b, origin, cell) {
  const stride = cell + MAP_GAP;
  const along = Math.floor((cell - 1) / 2);
  if (a.y !== b.y) {
    const top = a.y < b.y ? a : b;
    return {
      x: (a.x - origin.minX) * stride + along,
      y: (top.y - origin.minY) * stride + cell,
      w: 1,
      h: MAP_GAP,
    };
  }
  const left = a.x < b.x ? a : b;
  return {
    x: (left.x - origin.minX) * stride + cell,
    y: (a.y - origin.minY) * stride + along,
    w: MAP_GAP,
    h: 1,
  };
}

/**
 * Rooms and links for the visited set. Hidden outside a maze room.
 * Width and height are sprite pixels. Cell is 4, or 3 when 4 would pass 30% of the screen width.
 * @param {import('./maze.js').Maze | null | undefined} maze
 * @param {string | null | undefined} mazeId
 * @param {readonly string[] | null | undefined} visitedIds
 * @param {number} screenWidthPoints
 * @param {number} spritePoint
 * @returns {MinimapModel}
 */
export function buildMinimap(maze, mazeId, visitedIds, screenWidthPoints, spritePoint) {
  if (!maze || !mazeId) return { hidden: true };
  const here = maze.rooms[mazeId];
  if (!here || here.kind === 'boss' || here.kind === 'exit' || here.kind === 'maiden') return { hidden: true };
  const visited = new Set(visitedIds ?? []);
  const box = bounds(maze);
  const spanX = box.maxX - box.minX;
  const spanY = box.maxY - box.minY;
  const fullWidth = spanSize(spanX, MAP_CELL) * spritePoint;
  const cell = fullWidth > screenWidthPoints * MAP_WIDTH_FRACTION ? MAP_CELL_SMALL : MAP_CELL;
  /** @type {MapRoom[]} */
  const rooms = [];
  for (const room of Object.values(maze.rooms)) {
    if (room.kind === 'exit' || room.kind === 'maiden') continue;
    const seen = visited.has(room.id);
    const bossCell = room.kind === 'boss';
    const known = !seen && Object.values(room.links).some((otherId) => visited.has(otherId));
    if (bossCell) {
      if (!visited.has(maze.anteId)) continue;
    } else if (!seen && !known) {
      continue;
    }
    const stride = cell + MAP_GAP;
    rooms.push({
      id: room.id,
      x: (room.x - box.minX) * stride,
      y: (room.y - box.minY) * stride,
      fill: bossCell || !seen ? null : room.id === mazeId ? MAP_GOLD : MAP_VISITED,
      outline: bossCell || !seen,
    });
  }
  const drawn = new Set(rooms.map((room) => room.id));
  /** @type {MapLink[]} */
  const links = [];
  /** @type {Set<string>} */
  const edges = new Set();
  for (const id of visited) {
    const room = maze.rooms[id];
    if (!room || room.kind === 'boss' || room.kind === 'exit' || room.kind === 'maiden') continue;
    if (!drawn.has(id)) continue;
    for (const otherId of Object.values(room.links)) {
      if (!drawn.has(otherId)) continue;
      const key = id < otherId ? `${id}|${otherId}` : `${otherId}|${id}`;
      if (edges.has(key)) continue;
      edges.add(key);
      const other = maze.rooms[otherId];
      if (!other) continue;
      links.push({ from: id, to: otherId, ...linkRect(room, other, box, cell) });
    }
  }
  return {
    hidden: false,
    cell,
    gap: MAP_GAP,
    width: spanSize(spanX, cell),
    height: spanSize(spanY, cell),
    rooms,
    links,
  };
}
