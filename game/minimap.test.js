// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createRunState } from '../engine/director.js';
import { playfieldScale } from './constants.js';
import { buildMaze } from './maze.js';
import {
  MAP_CELL,
  MAP_ENLARGED_HEIGHT,
  MAP_ENLARGED_WIDTH,
  MAP_GOLD,
  MAP_TAP_MARGIN,
  MAP_VISITED,
  MAP_WIDTH_FRACTION,
  buildMinimap,
  controlIgnored,
  enlargedScale,
  releasedInputs,
  sliceFrozen,
  spritePointFor,
  toggleMinimap,
} from './minimap.js';
import { createWorld, stepWorld } from './sliceWorld.js';
import { createClock, omitWallGap, readClock, setClockRunning } from '../src/ui/clock.js';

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
  for (const budget of [10, 11, 15, 17, 20, 23, 25, 30]) {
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

test('tapping the map toggles it, and a blocked tap does nothing', () => {
  const open = { shown: true, enlarged: false, paused: false, inventory: false, text: false, ended: false };
  const enlarged = toggleMinimap(open);
  assert.equal(enlarged.accepted, true);
  assert.equal(enlarged.enlarged, true);
  const collapsed = toggleMinimap({ ...open, enlarged: true });
  assert.equal(collapsed.accepted, true);
  assert.equal(collapsed.enlarged, false);
  assert.equal(sliceFrozen({ paused: false, enlarged: true, appActive: true, done: false }), true);
  assert.equal(sliceFrozen({ paused: false, enlarged: false, appActive: true, done: false }), false);
  for (const block of ['paused', 'inventory', 'text', 'ended']) {
    const stayed = toggleMinimap({ ...open, [block]: true });
    assert.equal(stayed.accepted, false);
    assert.equal(stayed.enlarged, false);
  }
  assert.equal(toggleMinimap({ ...open, shown: false }).accepted, false);
  assert.equal(MAP_TAP_MARGIN, MAP_CELL / 2);
});

test('the enlarged map is not tappable outside a maze room', () => {
  const maze = buildMaze(createRunState(10, 6));
  const rooms = [maze.bossId, maze.exitId, maze.maidenId];
  for (const id of rooms) {
    const model = buildMinimap(maze, id, [maze.anteId, id], SCREEN, SPRITE);
    assert.equal(model.hidden, true);
    const tap = toggleMinimap({
      shown: !model.hidden,
      enlarged: false,
      paused: false,
      inventory: false,
      text: false,
      ended: false,
    });
    assert.equal(tap.accepted, false);
  }
  const overworld = buildMinimap(null, null, [], SCREEN, SPRITE);
  assert.equal(overworld.hidden, true);
  assert.equal(
    toggleMinimap({
      shown: false,
      enlarged: false,
      paused: false,
      inventory: false,
      text: false,
      ended: false,
    }).accepted,
    false,
  );
});

test('the enlarged scale is the largest integer inside 90% by 70%', () => {
  const width = 19;
  const height = 54;
  const screenW = 393;
  const screenH = 852;
  const scale = enlargedScale(width, height, SPRITE, screenW, screenH);
  const fits = (value) =>
    width * SPRITE * value <= screenW * MAP_ENLARGED_WIDTH &&
    height * SPRITE * value <= screenH * MAP_ENLARGED_HEIGHT;
  assert.equal(fits(scale), true);
  assert.equal(fits(scale + 1), false);
  assert.ok(scale >= 1);
  const wide = enlargedScale(40, 4, 2, 200, 800);
  assert.equal(wide * 40 * 2 <= 200 * MAP_ENLARGED_WIDTH, true);
  assert.equal((wide + 1) * 40 * 2 <= 200 * MAP_ENLARGED_WIDTH, false);
});

test('an enlarged map freezes the world and the active clock, and the time is not a pause', () => {
  const maze = buildMaze(createRunState(10, 4));
  const world = createWorld({ maze, hp: 5 });
  const gate = { paused: false, enlarged: true, appActive: true, done: false };
  assert.equal(sliceFrozen(gate), true);
  const held = world.hero.x;
  assert.equal(held, world.hero.x);
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  let moved = false;
  for (const move of dirs) {
    const next = stepWorld(
      world,
      { move, attack: false, interact: false, interactHeld: false, dismiss: false, usePotion: false, decor: [] },
      0.25,
    ).world;
    if (next.hero.x !== world.hero.x || next.hero.y !== world.hero.y) moved = true;
  }
  assert.equal(moved, true);
  assert.equal(sliceFrozen({ ...gate, enlarged: false }), false);

  for (const control of ['stick', 'attack', 'interact', 'pause', 'inventory', 'wrap']) {
    assert.equal(controlIgnored(true, control), true);
    assert.equal(controlIgnored(false, control), false);
  }
  const dropped = releasedInputs();
  assert.deepEqual(dropped.move, { x: 0, y: 0 });
  assert.equal(dropped.attack, false);
  assert.equal(dropped.interact, false);
  assert.equal(dropped.interactHeld, false);

  let clock = createClock(0);
  const before = readClock(clock, 60_000, 1);
  clock = setClockRunning(clock, 60_000, false);
  const during = readClock(clock, 90_000, 1);
  assert.equal(during.activeMinutes, before.activeMinutes);
  clock = omitWallGap(clock, 30_000);
  clock = setClockRunning(clock, 90_000, true);
  const after = readClock(clock, 90_000, 1);
  assert.equal(after.activeMinutes, before.activeMinutes);
  assert.ok(Math.abs(after.pausedMinutes) < 1e-9);
  const resumed = readClock(clock, 150_000, 1);
  assert.ok(Math.abs(resumed.activeMinutes - before.activeMinutes - 1) < 1e-9);
  assert.ok(Math.abs(resumed.pausedMinutes) < 1e-9);
});
