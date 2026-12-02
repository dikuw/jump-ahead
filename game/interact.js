// @ts-check

/**
 * B reads one line from a decor piece or a pillar in a dungeon room.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { INTERACT_MESSAGES } from '../content/interactMessages.js';
import { roomByName } from '../content/rooms.js';
import { TILE } from './collision.js';
import { MAIDEN_COL, MAIDEN_ROW } from './maiden.js';

/**
 * @typedef {{ col: number, row: number, id: string }} Readable
 * @typedef {{ x: number, y: number, facing: string }} Reader
 */

/**
 * @param {string} id
 * @returns {string | null}
 */
export function messageFor(id) {
  const key = id.startsWith('decor_cobweb') ? 'cobweb' : id.startsWith('decor_') ? id.slice(6) : id;
  return INTERACT_MESSAGES[key] ?? null;
}

/**
 * Pillars in grid order, then the decor list, sorted by row and column.
 * That order is the room's list for a distance tie.
 * @param {import('../content/rooms.js').RoomTemplate} room
 * @param {readonly { col: number, row: number, id: string }[]} decor
 * @returns {Readable[]}
 */
export function readableList(room, decor) {
  /** @type {Readable[]} */
  const items = [];
  for (let row = 0; row < room.grid.length; row += 1) {
    const line = room.grid[row];
    if (!line) continue;
    for (let col = 0; col < line.length; col += 1) {
      if (line[col] === 'pillar') items.push({ col, row, id: 'pillar' });
    }
  }
  for (const item of decor) items.push({ col: item.col, row: item.row, id: item.id });
  items.sort((a, b) => a.row - b.row || a.col - b.col);
  return items;
}

/**
 * The line for this press, or null when nothing in range should speak.
 * A chest, sign, campfire, or the maiden, on the faced tile, wins.
 * @param {{ roomName: string }} world
 * @param {Reader} hero
 * @param {readonly { col: number, row: number, id: string }[]} decor
 * @returns {string | null}
 */
export function decorLine(world, hero, decor) {
  if (existingAction(world, hero)) return null;
  const picked = nearestReadable(hero, readableList(roomByName(world.roomName), decor));
  if (!picked) return null;
  return messageFor(picked.id);
}

/**
 * @param {{ roomName: string }} world
 * @param {Reader} hero
 * @returns {boolean}
 */
function existingAction(world, hero) {
  const room = roomByName(world.roomName);
  const cell = facedTile(hero);
  const id = room.grid[cell.row]?.[cell.col];
  if (id === 'chest' || id === 'sign' || id === 'campfire') return true;
  return world.roomName === 'maiden' && cell.col === MAIDEN_COL && cell.row === MAIDEN_ROW;
}

/**
 * Within one tile, closest center wins. A tie prefers the faced tile,
 * then the earlier entry in the room list.
 * @param {Reader} hero
 * @param {readonly Readable[]} items
 * @returns {Readable | null}
 */
export function nearestReadable(hero, items) {
  const heroCol = Math.floor((hero.x + TILE / 2) / TILE);
  const heroRow = Math.floor((hero.y + TILE / 2) / TILE);
  const hx = hero.x + TILE / 2;
  const hy = hero.y + TILE / 2;
  const faced = facedTile(hero);
  /** @type {Readable | null} */
  let best = null;
  let bestDist = Infinity;
  let bestIndex = Infinity;
  let bestFaced = false;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item) continue;
    if (Math.abs(item.col - heroCol) > 1 || Math.abs(item.row - heroRow) > 1) continue;
    const dx = (item.col + 0.5) * TILE - hx;
    const dy = (item.row + 0.5) * TILE - hy;
    const dist = dx * dx + dy * dy;
    const facing = item.col === faced.col && item.row === faced.row;
    const closer = dist < bestDist - 1e-9;
    const tie = Math.abs(dist - bestDist) <= 1e-9;
    if (best == null || closer || (tie && facing && !bestFaced) || (tie && facing === bestFaced && index < bestIndex)) {
      best = item;
      bestDist = dist;
      bestIndex = index;
      bestFaced = facing;
    }
  }
  return best;
}

/**
 * The tile directly ahead of the hero's center. Same rule as the chest and the sign.
 * @param {Reader} hero
 * @returns {{ col: number, row: number }}
 */
function facedTile(hero) {
  const col = Math.floor((hero.x + TILE / 2) / TILE);
  const row = Math.floor((hero.y + TILE / 2) / TILE);
  if (hero.facing === 'left') return { col: col - 1, row };
  if (hero.facing === 'right') return { col: col + 1, row };
  if (hero.facing === 'up') return { col, row: row - 1 };
  return { col, row: row + 1 };
}
