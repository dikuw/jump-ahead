// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { ROOMS } from '../content/rooms.js';
import { createRunState } from '../engine/director.js';
import { TILE, overworldGrid, sliceBudgetSteps } from './constants.js';
import { DOOR_AT, DUNGEON_ROOM_CAP, DUNGEON_ROOM_SCALE, OPPOSITE, WALK_MINUTES, arrivalShifts, buildMaze, layoutFault, standCell } from './maze.js';
import { RESPAWN_HP, createWorld, stepWorld } from './sliceWorld.js';

const idle = { move: null, attack: false };

test('inside tiles are open and the same seed rebuilds the same maze', () => {
  assert.deepEqual(arrivalShifts(), []);
  assert.equal(WALK_MINUTES, 0.0375);
  assert.equal(DUNGEON_ROOM_SCALE, 1.8);
  assert.equal(DUNGEON_ROOM_CAP, 20);
  let previous = 0;
  for (const budget of sliceBudgetSteps()) {
    for (const seed of [1, 2, 100]) {
      const run = createRunState(budget, seed);
      const maze = buildMaze(run);
      assert.equal(layoutFault(maze), null);
      assert.equal(maze.count, 20);
      if (seed === 1 && previous > 0) assert.ok(Math.abs(maze.count - previous) <= 1);
      if (seed === 1) previous = maze.count;
      const again = buildMaze(run);
      assert.equal(again.anteId, maze.anteId);
      assert.equal(again.specialId, maze.specialId);
      assert.equal(again.bossDir, maze.bossDir);
      assert.deepEqual(again.pathIds, maze.pathIds);
    }
    const spent = createRunState(budget, 1);
    spent.elapsedMinutes = budget * 0.25;
    const cave = buildMaze(spent);
    assert.equal(layoutFault(cave), null);
    assert.equal(cave.count, 20);
    const grid = overworldGrid(budget);
    const listed = budget % 5 === 0;
    if (listed) assert.ok(grid.width * grid.height >= 12);
    if (budget === 12) assert.deepEqual(grid, { width: 4, height: 3 });
    if (budget === 17) assert.deepEqual(grid, { width: 5, height: 3 });
    if (budget === 23) assert.deepEqual(grid, { width: 5, height: 4 });
    if (budget === 27) assert.deepEqual(grid, { width: 6, height: 4 });
    if (budget === 30) assert.deepEqual(grid, { width: 6, height: 5 });
  }
});

test('a door arrives one tile inside, and a cleared room stays cleared', () => {
  const maze = buildMaze(createRunState(10, 4));
  const world = createWorld({ maze, hp: 5 });
  const start = maze.rooms[maze.startId];
  const dir = Object.keys(start.links).find((item) => start.links[item] !== 'boss');
  const cell = DOOR_AT[dir];
  assert.equal(world.monks.length, 0);
  assert.equal(world.tiles[cell.row][cell.col], 'doorOpen');
  const left = stepWorld(
    {
      ...world,
      pickups: [{ x: 8, y: 8, age: 0 }],
      hero: { ...world.hero, x: cell.col * TILE, y: cell.row * TILE },
    },
    idle,
    1 / 60,
  );
  assert.equal(left.world.phase, 'roomOut');
  assert.equal(left.world.nextMazeId, start.links[dir]);
  assert.ok(left.world.cleared.includes(maze.startId));
  const arrived = stepWorld(left.world, idle, 0.2);
  const spot = standCell(maze.rooms[start.links[dir]].template, OPPOSITE[dir]);
  assert.equal(arrived.world.mazeId, start.links[dir]);
  assert.equal(arrived.world.hero.x, spot.col * TILE);
  assert.equal(arrived.world.hero.y, spot.row * TILE);
  assert.equal(arrived.world.pickups.length, 0);
  assert.ok(arrived.world.visited.includes(maze.startId));
  assert.ok(arrived.world.visited.includes(start.links[dir]));

  const combatId = maze.order.find((id) => maze.rooms[id].kind === 'combat' || maze.rooms[id].kind === 'ante');
  const combat = createWorld({ maze, mazeId: combatId, hp: 5 });
  assert.ok(combat.monks.length + combat.archivists.length > 0);
  const quiet = {
    ...combat,
    monks: combat.monks.map((monk) => ({ ...monk, hp: 0, alive: false })),
    archivists: combat.archivists.map((archivist) => ({ ...archivist, hp: 0, alive: false })),
  };
  const opened = stepWorld(quiet, idle, 1 / 60);
  assert.equal(opened.events.filter((event) => event.type === 'door_open').length, 1);
  const doorDir = Object.keys(maze.rooms[combatId].links)[0];
  const door = DOOR_AT[doorDir];
  assert.equal(opened.world.tiles[door.row][door.col], 'doorOpen');
  const exiting = stepWorld(
    { ...opened.world, hero: { ...opened.world.hero, x: door.col * TILE, y: door.row * TILE } },
    idle,
    1 / 60,
  );
  let gone = stepWorld(exiting.world, idle, 0.2);
  if (gone.world.phase !== 'play') gone = stepWorld(gone.world, idle, 0.2);
  const neighborBusy =
    gone.world.monks.some((monk) => monk.alive) ||
    gone.world.archivists.some((archivist) => archivist.alive) ||
    (gone.world.boss != null && gone.world.boss.alive);
  if (neighborBusy) {
    gone = stepWorld(
      {
        ...gone.world,
        monks: gone.world.monks.map((monk) => ({ ...monk, hp: 0, alive: false })),
        archivists: gone.world.archivists.map((archivist) => ({ ...archivist, hp: 0, alive: false })),
        boss: gone.world.boss ? { ...gone.world.boss, hp: 0, alive: false } : null,
      },
      idle,
      1 / 60,
    );
  }
  const backDir = OPPOSITE[doorDir];
  const backDoor = DOOR_AT[backDir];
  const returning = stepWorld(
    { ...gone.world, hero: { ...gone.world.hero, x: backDoor.col * TILE, y: backDoor.row * TILE } },
    idle,
    1 / 60,
  );
  assert.equal(returning.world.nextMazeId, combatId);
  const home = stepWorld(returning.world, idle, 0.2);
  assert.equal(home.world.mazeId, combatId);
  assert.equal(home.world.monks.length, 0);
  assert.equal(home.world.archivists.length, 0);
});

test('the special chest has no enemies, and a second chest is its own', () => {
  const maze = buildMaze(createRunState(10, 8));
  const chest = createWorld({ maze, mazeId: maze.specialId, hp: 5 });
  assert.equal(chest.roomName, 'chest');
  assert.equal(chest.monks.length, 0);
  const spot = ROOMS.chest.chests[0];
  const opened = stepWorld(
    {
      ...chest,
      hero: { ...chest.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { ...idle, interact: true },
    1 / 60,
  );
  assert.equal(opened.world.potions, 0);
  assert.equal(opened.world.hasKey, true);
  assert.equal(opened.world.keyChestOpened, true);
  assert.equal(opened.world.note, 'You found an iron key.');
  assert.ok(opened.world.openedChests.includes(maze.specialId));
  assert.equal(opened.world.tiles[spot.row][spot.col], 'chestOpen');
  const closed = stepWorld(opened.world, { ...idle, interact: true }, 1 / 60);
  assert.equal(closed.world.note, null);
  const died = stepWorld(
    { ...closed.world, phase: 'fadeOut', fade: 1, hero: { ...closed.world.hero, hp: 0 } },
    idle,
    0.4,
  );
  assert.equal(died.world.hasKey, true);
  assert.ok(died.world.openedChests.includes(maze.specialId));
  assert.equal(died.world.tiles[spot.row][spot.col], 'chestOpen');
  assert.ok(maze.secondChestId);
  const second = createWorld({
    maze,
    mazeId: maze.secondChestId,
    hp: 5,
    lootTaken: true,
    openedChests: [maze.specialId],
  });
  assert.equal(second.tiles[spot.row][spot.col], 'chest');
  assert.equal(second.monks.length, 0);
  assert.equal(second.hasKey, false);
  const potion = stepWorld(
    {
      ...second,
      hero: { ...second.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { ...idle, interact: true },
    1 / 60,
  );
  assert.equal(potion.world.potions, 1);
  assert.equal(potion.world.hasKey, false);
  assert.equal(potion.world.note, null);
});

test('death resets only the current room, and the warden keeps his HP', () => {
  const maze = buildMaze(createRunState(10, 6));
  const combatId = maze.order.find((id) => maze.rooms[id].kind === 'combat');
  const other = maze.order.find((id) => id !== combatId && id.includes(','));
  const combat = createWorld({ maze, mazeId: combatId, hp: 1 });
  const respawned = stepWorld(
    {
      ...combat,
      phase: 'fadeOut',
      fade: 1,
      cleared: [other, combatId],
      hero: { ...combat.hero, hp: 0 },
    },
    idle,
    0.4,
  );
  assert.equal(respawned.world.mazeId, combatId);
  assert.equal(respawned.world.hero.hp, RESPAWN_HP);
  assert.ok(respawned.world.cleared.includes(other));
  assert.equal(respawned.world.cleared.includes(combatId), false);
  assert.ok(respawned.world.monks.length + respawned.world.archivists.length > 0);

  const boss = createWorld({ maze, mazeId: 'boss', hp: 5 });
  const back = stepWorld(
    {
      ...boss,
      phase: 'fadeOut',
      fade: 1,
      boss: { ...boss.boss, hp: 4 },
      hero: { ...boss.hero, hp: 0 },
    },
    idle,
    0.4,
  );
  assert.equal(back.world.roomName, 'boss');
  assert.equal(back.world.boss.hp, 4);
  assert.equal(back.world.boss.alive, true);
  assert.equal(back.world.hero.hp, RESPAWN_HP);
});

test('wrap it up enters an empty antechamber', () => {
  const maze = buildMaze(createRunState(10, 9));
  const started = createWorld({ maze, wrapUp: true, hp: 5 });
  assert.equal(started.mazeId, maze.anteId);
  assert.equal(started.monks.length, 0);
  assert.equal(started.archivists.length, 0);
  assert.ok(started.cleared.includes(maze.anteId));

  const world = createWorld({ maze, hp: 5 });
  const start = maze.rooms[maze.startId];
  const dir = Object.keys(start.links)[0];
  const cell = DOOR_AT[dir];
  const left = stepWorld(
    {
      ...world,
      wrapUp: true,
      wrapPending: true,
      hero: { ...world.hero, x: cell.col * TILE, y: cell.row * TILE },
    },
    idle,
    1 / 60,
  );
  assert.equal(left.world.nextMazeId, maze.anteId);
  assert.equal(left.world.wrapPending, false);
  const ante = stepWorld(left.world, idle, 0.2);
  assert.equal(ante.world.mazeId, maze.anteId);
  assert.equal(ante.world.monks.length, 0);
  assert.equal(ante.world.bossDoorUnlocked, true);
  assert.equal(ante.world.doorUnlock, 'wrap_it_up');
  assert.equal(ante.world.hasKey, false);
  const bossDoor = DOOR_AT[maze.bossDir];
  assert.equal(ante.world.tiles[bossDoor.row][bossDoor.col], 'doorOpen');
  assert.equal(started.tiles[bossDoor.row][bossDoor.col], 'doorOpen');
  assert.equal(started.doorUnlock, 'wrap_it_up');
});

test('the boss door stays locked until the key, and a save keeps it', () => {
  const maze = buildMaze(createRunState(10, 4));
  const ante = createWorld({ maze, mazeId: maze.anteId, hp: 5, cleared: [maze.anteId] });
  const door = DOOR_AT[maze.bossDir];
  assert.equal(ante.tiles[door.row][door.col], 'doorLocked');
  const inside = standCell(ante.roomName, maze.bossDir);
  const push = { north: { x: 0, y: -1 }, south: { x: 0, y: 1 }, east: { x: 1, y: 0 }, west: { x: -1, y: 0 } }[
    maze.bossDir
  ];
  let blocked = {
    ...ante,
    hero: { ...ante.hero, x: inside.col * TILE, y: inside.row * TILE },
  };
  for (let frame = 0; frame < 60; frame += 1) {
    blocked = stepWorld(blocked, { move: push, attack: false }, 1 / 60).world;
  }
  const col = Math.floor((blocked.hero.x + TILE / 2) / TILE);
  const row = Math.floor((blocked.hero.y + TILE / 2) / TILE);
  assert.equal(blocked.phase, 'play');
  assert.equal(blocked.nextMazeId, null);
  assert.notEqual(`${col},${row}`, `${door.col},${door.row}`);
  assert.equal(blocked.tiles[door.row][door.col], 'doorLocked');

  const locked = stepWorld(
    blocked,
    { move: null, attack: false, interact: true, decor: [{ col: inside.col, row: inside.row, id: 'decor_skull' }] },
    1 / 60,
  );
  assert.equal(locked.world.note, 'The door is locked.');
  assert.equal(locked.world.hasKey, false);
  assert.equal(locked.events.some((event) => event && event.type === 'door_open'), false);

  const keyed = stepWorld(
    {
      ...ante,
      hasKey: true,
      keyChestOpened: true,
      hero: { ...ante.hero, x: inside.col * TILE, y: inside.row * TILE },
    },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(keyed.world.note, 'The key turns. The door swings open.');
  assert.equal(keyed.world.hasKey, false);
  assert.equal(keyed.world.keyChestOpened, true);
  assert.equal(keyed.world.bossDoorUnlocked, true);
  assert.equal(keyed.world.doorUnlock, 'key');
  assert.equal(keyed.world.tiles[door.row][door.col], 'doorOpen');
  assert.equal(keyed.events.filter((event) => event && event.type === 'door_open').length, 1);

  const resumed = createWorld({
    maze,
    mazeId: maze.anteId,
    hp: 5,
    cleared: [maze.anteId],
    openedChests: [maze.specialId],
    hasKey: false,
    keyChestOpened: true,
    bossDoorUnlocked: true,
    doorUnlock: 'key',
  });
  assert.equal(resumed.hasKey, false);
  assert.equal(resumed.keyChestOpened, true);
  assert.equal(resumed.bossDoorUnlocked, true);
  assert.equal(resumed.tiles[door.row][door.col], 'doorOpen');
  assert.ok(resumed.openedChests.includes(maze.specialId));

  const boss = createWorld({ maze, mazeId: 'boss', hp: 5 });
  const back = DOOR_AT[OPPOSITE[maze.bossDir]];
  assert.equal(boss.tiles[back.row][back.col], 'doorLocked');
  const clear = stepWorld({ ...boss, boss: { ...boss.boss, hp: 0, alive: false } }, idle, 1 / 60);
  assert.equal(clear.world.tiles[back.row][back.col], 'doorOpen');
  assert.equal(clear.world.bossDoorUnlocked, false);
});
