// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createRunState } from '../engine/director.js';
import { playfieldScale } from './constants.js';
import { buildMaze } from './maze.js';
import {
  MAP_CELL,
  MAP_GOLD,
  MAP_VISITED,
  MAP_WIDTH_FRACTION,
  buildMinimap,
  spritePointFor,
} from './minimap.js';
import { createWorld } from './sliceWorld.js';

const SCREEN = 393;
const PIXEL_RATIO = 3;
const SPRITE = spritePointFor(SCREEN, PIXEL_RATIO);

test('the map follows the visited set, and north is up', () => {
  const maze = buildMaze(createRunState(10, 4));
  const start = maze.rooms[maze.startId];
  const nextId = Object.values(start.links)[0];
  const visited = [maze.startId];
  const model = buildMinimap(maze, maze.startId, visited, SCREEN, SPRITE);
  assert.equal(model.hidden, false);
  const drawn = new Map(model.rooms.map((room) => [room.id, room]));
  assert.equal(drawn.get(maze.startId).fill, MAP_GOLD);
  assert.equal(drawn.get(nextId).fill, null);
  assert.equal(drawn.get(nextId).outline, true);
  for (const room of model.rooms) {
    if (room.id === maze.bossId) {
      assert.equal(visited.includes(maze.anteId), false);
      assert.fail('boss cell before the antechamber');
    }
    if (room.fill == null && room.id !== maze.bossId) {
      const source = maze.rooms[room.id];
      assert.ok(Object.values(source.links).some((otherId) => visited.includes(otherId)));
    }
    if (room.fill === MAP_VISITED || room.fill === MAP_GOLD) {
      assert.ok(visited.includes(room.id) || room.id === maze.startId);
    }
  }
  for (const id of Object.keys(maze.rooms)) {
    const room = maze.rooms[id];
    if (room.kind === 'exit' || room.kind === 'maiden') {
      assert.equal(drawn.has(id), false);
      continue;
    }
    const seen = visited.includes(id);
    const known = Object.values(room.links).some((otherId) => visited.includes(otherId));
    if (room.kind === 'boss') assert.equal(drawn.has(id), visited.includes(maze.anteId));
    else assert.equal(drawn.has(id), seen || known);
  }
  const northId = start.links.north;
  if (northId && drawn.has(northId)) {
    assert.ok(drawn.get(northId).y < drawn.get(maze.startId).y);
  }
  for (const link of model.links) {
    assert.ok(visited.includes(link.from) || visited.includes(link.to));
    assert.ok(drawn.has(link.from));
    assert.ok(drawn.has(link.to));
    assert.equal(maze.rooms[link.to].kind === 'exit' || maze.rooms[link.to].kind === 'maiden', false);
  }
});

test('the antechamber shows a dark boss cell, and the tail rooms hide the map', () => {
  const maze = buildMaze(createRunState(10, 6));
  const hiddenBoss = buildMinimap(maze, maze.bossId, [maze.anteId, maze.bossId], SCREEN, SPRITE);
  const hiddenExit = buildMinimap(maze, maze.exitId, [maze.anteId], SCREEN, SPRITE);
  const hiddenMaiden = buildMinimap(maze, maze.maidenId, [maze.anteId], SCREEN, SPRITE);
  const hiddenOverworld = buildMinimap(null, null, [], SCREEN, SPRITE);
  assert.equal(hiddenBoss.hidden, true);
  assert.equal(hiddenExit.hidden, true);
  assert.equal(hiddenMaiden.hidden, true);
  assert.equal(hiddenOverworld.hidden, true);

  const ante = buildMinimap(maze, maze.anteId, [maze.startId, maze.anteId], SCREEN, SPRITE);
  const boss = ante.rooms.find((room) => room.id === maze.bossId);
  assert.ok(boss);
  assert.equal(boss.fill, null);
  assert.equal(boss.outline, true);
  assert.equal(ante.rooms.find((room) => room.id === maze.anteId).fill, MAP_GOLD);
  const link = ante.links.find(
    (item) =>
      (item.from === maze.anteId && item.to === maze.bossId) ||
      (item.from === maze.bossId && item.to === maze.anteId),
  );
  assert.ok(link);
  const anteRoom = maze.rooms[maze.anteId];
  const bossRoom = maze.rooms[maze.bossId];
  if (maze.bossDir === 'north') assert.ok(boss.y < ante.rooms.find((room) => room.id === maze.anteId).y);
  if (maze.bossDir === 'south') assert.ok(boss.y > ante.rooms.find((room) => room.id === maze.anteId).y);
  assert.equal(bossRoom.x - anteRoom.x, maze.bossDir === 'east' ? 1 : maze.bossDir === 'west' ? -1 : 0);
});

test('resume restores the map from the visited set, and the largest map fits', () => {
  const maze = buildMaze(createRunState(10, 8));
  const start = maze.rooms[maze.startId];
  const nextId = Object.values(start.links)[0];
  const visited = [maze.startId, nextId];
  const before = buildMinimap(maze, nextId, visited, SCREEN, SPRITE);
  const world = createWorld({ maze, mazeId: nextId, visited, hp: 5 });
  const after = buildMinimap(maze, world.mazeId, world.visited, SCREEN, SPRITE);
  assert.equal(world.visited.includes(maze.startId), true);
  assert.equal(world.visited.includes(nextId), true);
  assert.deepEqual(after.rooms, before.rooms);
  assert.deepEqual(after.links, before.links);
  assert.equal(after.rooms.find((room) => room.id === nextId).fill, MAP_GOLD);

  const limit = SCREEN * MAP_WIDTH_FRACTION;
  assert.equal(playfieldScale(Math.round(SCREEN * PIXEL_RATIO)), 6);
  assert.equal(SPRITE, 2);
  for (const budget of [5, 10, 15, 20, 25, 30]) {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const run = createRunState(budget, seed);
      const grown = buildMaze(run);
      const map = buildMinimap(grown, grown.startId, [grown.startId], SCREEN, SPRITE);
      assert.equal(map.hidden, false);
      assert.ok(map.width * SPRITE <= limit);
      assert.equal(map.cell, MAP_CELL);
      const spent = createRunState(budget, seed);
      spent.elapsedMinutes = budget * 0.25;
      const cave = buildMaze(spent);
      const caveMap = buildMinimap(cave, cave.startId, [cave.startId], SCREEN, SPRITE);
      assert.ok(caveMap.width * SPRITE <= limit);
    }
  }
});
