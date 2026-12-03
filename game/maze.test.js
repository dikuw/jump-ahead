// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { ROOMS } from '../content/rooms.js';
import { createRunState } from '../engine/director.js';
import { TILE } from './constants.js';
import { DOOR_AT, OPPOSITE, WALK_MINUTES, arrivalShifts, buildMaze, layoutFault, standCell } from './maze.js';
import { RESPAWN_HP, createWorld, stepWorld } from './sliceWorld.js';

const idle = { move: null, attack: false };

test('inside tiles are open and the same seed rebuilds the same maze', () => {
  assert.deepEqual(arrivalShifts(), []);
  assert.equal(WALK_MINUTES, 0.0375);
  for (const budget of [5, 10, 30]) {
    for (const seed of [1, 2, 100]) {
      const run = createRunState(budget, seed);
      const maze = buildMaze(run);
      assert.equal(layoutFault(maze), null);
      const again = buildMaze(run);
      assert.equal(again.anteId, maze.anteId);
      assert.equal(again.specialId, maze.specialId);
      assert.equal(again.bossDir, maze.bossDir);
      assert.deepEqual(again.pathIds, maze.pathIds);
    }
    const spent = createRunState(budget, 1);
    spent.elapsedMinutes = budget * 0.25;
    assert.equal(layoutFault(buildMaze(spent)), null);
  }
});

test('a door arrives one tile inside, and a cleared room stays cleared', () => {
  const maze = buildMaze(createRunState(5, 4));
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
  assert.equal(opened.world.potions, 1);
  assert.ok(opened.world.openedChests.includes(maze.specialId));
  assert.equal(opened.world.tiles[spot.row][spot.col], 'chestOpen');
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
});

test('death resets only the current room, and the warden keeps his HP', () => {
  const maze = buildMaze(createRunState(5, 6));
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
  const maze = buildMaze(createRunState(5, 9));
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
});
