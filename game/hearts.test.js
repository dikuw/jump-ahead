// @ts-nocheck
import assert from 'node:assert/strict';
import test from 'node:test';

import { SOUND_FILES, soundIdFor } from '../content/sounds.js';
import { isSolid } from '../content/tiles.js';
import { createRunState } from '../engine/director.js';
import { bearSpawns } from './bear.js';
import { COLS, ROWS, TILE } from './constants.js';
import { entranceRoute, placeOverworldHeart } from './hearts.js';
import { lizardSpawns } from './lizard.js';
import { buildSmallMaze, dungeon1RoomCount } from './dungeon1.js';
import { paintedGrid, placeDungeonHeart } from './maze.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';
import { MAX_HP, START_HEARTS } from './sliceHero.js';
import { parseSliceResume } from './sliceSave.js';
import { createWorld, stepWorld } from './sliceWorld.js';
import { spiderSpawns } from './spider.js';

const idle = { move: { x: 0, y: 0 }, attack: false, usePotion: false };

test('a new run starts at 3 hearts and can reach 5', () => {
  const world = createWorld();
  assert.equal(world.hero.hp, START_HEARTS);
  assert.equal(world.maxHearts, START_HEARTS);
  assert.equal(world.heartDungeon, false);
  assert.equal(MAX_HP, START_HEARTS + 2);
  const outside = beginOverworld(generateOverworld(1, 15), { seed: 1 });
  assert.equal(outside.hero.hp, START_HEARTS);
  assert.equal(outside.maxHearts, START_HEARTS);
  assert.equal(soundIdFor({ type: 'heart_container' }), 'heart_container');
  assert.equal(SOUND_FILES.heart_container, 'heart_container.wav');
  assert.equal(soundIdFor({ type: 'heart_pickup' }), 'heart_pickup');
});

test('the dungeon container is collected once, fills the new heart, and stays gone', () => {
  const maze = buildSmallMaze(1, dungeon1RoomCount(15 * 0.75));
  const spot = maze.heart;
  assert.equal(spot.fallback, false);
  const room = createWorld({ maze, mazeId: spot.roomId, hp: 1 });
  const stepped = stepWorld(standOn(room, spot), idle, 1 / 60);
  assert.equal(stepped.world.maxHearts, START_HEARTS + 1);
  assert.equal(stepped.world.hero.hp, START_HEARTS + 1);
  assert.equal(stepped.world.heartDungeon, true);
  assert.equal(count(stepped.events, 'heart_container'), 1);
  assert.equal(count(stepped.events, 'heart_pickup'), 0);
  const again = stepWorld(stepped.world, idle, 1 / 60);
  assert.equal(again.world.maxHearts, START_HEARTS + 1);
  assert.equal(count(again.events, 'heart_container'), 0);
  const dead = stepWorld(
    { ...stepped.world, phase: 'fadeOut', fade: 0, hero: { ...stepped.world.hero, hp: 0 } },
    idle,
    0.35,
  );
  assert.equal(dead.world.hero.hp, 3);
  assert.equal(dead.world.maxHearts, START_HEARTS + 1);
  assert.equal(dead.world.heartDungeon, true);
  const returned = createWorld({
    maze,
    mazeId: spot.roomId,
    hp: 2,
    maxHearts: dead.world.maxHearts,
    heartDungeon: true,
    heartOverworld: false,
  });
  const still = stepWorld(standOn(returned, spot), idle, 1 / 60);
  assert.equal(still.world.maxHearts, START_HEARTS + 1);
  assert.equal(count(still.events, 'heart_container'), 0);
});

test('the overworld container is off the cave route and is collected once', () => {
  const world = generateOverworld(1, 15);
  const spot = world.heart;
  assert.ok(spot);
  assert.notEqual(key(spot.screenCol, spot.screenRow), key(world.start.col, world.start.row));
  assert.notEqual(key(spot.screenCol, spot.screenRow), key(world.entrance.screenCol, world.entrance.screenRow));
  const route = entranceRoute(world);
  assert.ok(route);
  assert.equal(route.has(key(spot.screenCol, spot.screenRow)), false);
  assert.deepEqual(placeOverworldHeart(world, 1), spot);
  const state = beginOverworld(world, {
    seed: 1,
    hp: 1,
    screenCol: spot.screenCol,
    screenRow: spot.screenRow,
    x: spot.col * TILE,
    y: spot.row * TILE,
  });
  const stepped = stepOverworld(world, state, idle, 1 / 60);
  assert.equal(stepped.state.maxHearts, START_HEARTS + 1);
  assert.equal(stepped.state.hero.hp, START_HEARTS + 1);
  assert.equal(stepped.state.heartOverworld, true);
  assert.equal(count(stepped.events, 'heart_container'), 1);
  assert.equal(count(stepped.events, 'heart_pickup'), 0);
  const twice = stepOverworld(world, stepped.state, idle, 1 / 60);
  assert.equal(twice.state.maxHearts, START_HEARTS + 1);
  assert.equal(count(twice.events, 'heart_container'), 0);
});

test('both containers raise the maximum to 5 and a save keeps that', () => {
  const over = generateOverworld(2, 15);
  const spot = over.heart;
  const found = stepOverworld(
    over,
    beginOverworld(over, {
      seed: 2,
      hp: 2,
      screenCol: spot.screenCol,
      screenRow: spot.screenRow,
      x: spot.col * TILE,
      y: spot.row * TILE,
    }),
    idle,
    1 / 60,
  );
  assert.equal(found.state.maxHearts, 4);
  const maze = buildSmallMaze(2, dungeon1RoomCount(15 * 0.75));
  const room = createWorld({
    maze,
    mazeId: maze.heart.roomId,
    hp: 2,
    maxHearts: found.state.maxHearts,
    heartOverworld: true,
  });
  const both = stepWorld(standOn(room, maze.heart), idle, 1 / 60);
  assert.equal(both.world.maxHearts, MAX_HP);
  assert.equal(both.world.hero.hp, MAX_HP);
  assert.equal(both.world.heartDungeon, true);
  const saved = parseSliceResume({
    version: 10,
    maxHearts: 5,
    heartOverworld: true,
    heartDungeon: true,
    hearts: 4,
    mode: 'overworld',
    budget: 15,
    seed: 2,
    startedAt: '2026-12-14T00:00:00.000Z',
    gridWidth: 5,
    gridHeight: 3,
    screenCol: 0,
    screenRow: 0,
    entryX: 16,
    entryY: 16,
    facing: 'down',
    potions: 0,
    potionsUsed: 0,
    activeMinutes: 1,
    pausedMinutes: 0,
    wrapUp: false,
    screensVisited: ['0,0'],
    bearsKilled: [],
    swordLevel: 1,
    ironChestOpened: false,
    ironFoundMinutes: null,
    steelFoundMinutes: null,
  });
  assert.equal(saved, null);
  const dungeon = parseSliceResume({
    version: 10,
    maxHearts: 5,
    heartOverworld: true,
    heartDungeon: true,
    hearts: 4,
    seed: 2,
    budget: 15,
    startedAt: '2026-12-14T00:00:00.000Z',
    beatId: 'slice_start',
    roomName: 'start',
    tier: 0,
    potions: 0,
    potionsFound: 0,
    potionsUsed: 0,
    heartsPickedUp: 0,
    archivistsKilled: 0,
    inkHitsTaken: 0,
    deaths: 0,
    damageTaken: 0,
    bossDeaths: 0,
    lootTaken: false,
    wrapUp: false,
    activeMinutes: 1,
    pausedMinutes: 0,
    markActive: 1,
    markPaused: 0,
    roomIndex: 0,
    entries: [],
    bossHp: null,
    bossHpAtEachDeath: [],
    mazeElapsed: 0,
    mazePace: 1,
    mazeId: '0,0',
    visited: ['0,0'],
    cleared: [],
    openedChests: [],
    wrapPending: false,
    wardenHp: null,
    hasKey: false,
    keyChestOpened: false,
    bossDoorUnlocked: false,
    doorUnlock: null,
    keyFoundMinutes: null,
    swordLevel: 1,
    ironChestOpened: false,
    ironFoundMinutes: null,
    steelFoundMinutes: null,
    director: {
      budgetMinutes: 15,
      seed: 2,
      elapsedMinutes: 0,
      paceFactor: 1,
      forceFinale: false,
      completed: [],
    },
  });
  assert.equal(dungeon && dungeon.maxHearts, 5);
  assert.equal(dungeon && dungeon.hearts, 4);
  assert.equal(parseSliceResume({ ...dungeon, maxHearts: 4, heartDungeon: true, heartOverworld: true }), null);
  assert.equal(parseSliceResume({ ...dungeon, hearts: 6 }), null);
});

test('container tiles follow the placement rules', () => {
  for (const budget of [10, 15, 30]) {
    for (let seed = 1; seed <= 30; seed += 1) {
      const world = generateOverworld(seed, budget);
      const spot = world.heart;
      assert.ok(spot, `${budget} ${seed} overworld`);
      assert.ok(spot.col >= 2 && spot.col <= COLS - 3 && spot.row >= 2 && spot.row <= ROWS - 3);
      const screen = world.screens[spot.screenRow][spot.screenCol];
      const tile = screen.tiles[spot.row][spot.col];
      assert.equal(isSolid(tile), false);
      assert.notEqual(tile, 'ow_entrance');
      const id = key(spot.screenCol, spot.screenRow);
      for (const spawn of [bearSpawns(world, seed)[id], lizardSpawns(world, seed)[id], spiderSpawns(world, seed)[id]]) {
        if (spawn) assert.notEqual(key(spawn.col, spawn.row), key(spot.col, spot.row));
      }
      if (world.ironChest) {
        const chest = world.ironChest;
        const same =
          chest.screenCol === spot.screenCol &&
          chest.screenRow === spot.screenRow &&
          chest.col === spot.col &&
          chest.row === spot.row;
        assert.equal(same, false);
      }
      const route = entranceRoute(world);
      if (route) {
        let off = false;
        for (let row = 0; row < world.height; row += 1) {
          for (let col = 0; col < world.width; col += 1) {
            if (col === world.start.col && row === world.start.row) continue;
            if (col === world.entrance.screenCol && row === world.entrance.screenRow) continue;
            if (!route.has(key(col, row))) off = true;
          }
        }
        if (off) assert.equal(route.has(id), false);
      }
      assert.deepEqual(placeOverworldHeart(world, seed), spot);

      const maze = buildSmallMaze(seed, dungeon1RoomCount(budget * 0.75));
      const heart = maze.heart;
      const room = maze.rooms[heart.roomId];
      assert.ok(room);
      if (heart.fallback) {
        assert.notEqual(heart.roomId, maze.specialId);
        assert.notEqual(heart.roomId, maze.bossId);
      } else {
        assert.equal(room.deadEnd, true);
        assert.notEqual(heart.roomId, maze.startId);
        assert.notEqual(heart.roomId, maze.specialId);
        assert.notEqual(heart.roomId, maze.anteId);
        assert.notEqual(heart.roomId, maze.bossId);
      }
      const name = heart.roomId === maze.steelId ? 'chest' : room.template;
      const grid = paintedGrid(name, Object.keys(room.links));
      assert.equal(grid[heart.row][heart.col], 'floor');
      if (!heart.relaxed) {
        for (let y = 0; y < grid.length; y += 1) {
          for (let x = 0; x < grid[y].length; x += 1) {
            const cell = grid[y][x];
            if (cell === 'floor' || cell === 'wall') continue;
            assert.ok(Math.max(Math.abs(x - heart.col), Math.abs(y - heart.row)) >= 2);
          }
        }
      }
      const repeat = placeDungeonHeart(maze);
      assert.equal(repeat.roomId, heart.roomId);
      assert.equal(repeat.col, heart.col);
      assert.equal(repeat.row, heart.row);
    }
  }
});

/**
 * @param {import('./sliceWorld.js').SliceWorld} world
 * @param {{ col: number, row: number }} spot
 */
function standOn(world, spot) {
  return {
    ...world,
    hero: { ...world.hero, x: spot.col * TILE, y: spot.row * TILE, invuln: 1 },
  };
}

/**
 * @param {number} col
 * @param {number} row
 */
function key(col, row) {
  return `${col},${row}`;
}

/**
 * @param {unknown[]} events
 * @param {string} type
 */
function count(events, type) {
  return events.filter((event) => event && event.type === type).length;
}
