// @ts-nocheck
import assert from 'node:assert/strict';
import test from 'node:test';

import { createRunState } from '../engine/director.js';
import { TILE } from './constants.js';
import { buildSmallMaze, dungeon1Fault, dungeon1RoomCount } from './dungeon1.js';
import { DOOR_OPENS_LINE, LOCKED_DOOR_LINE, createWorld, stepWorld } from './sliceWorld.js';
import { buildMaze } from './maze.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';

const idle = { move: null, attack: false, usePotion: false, interact: false };

test('the two keys open only their own door', () => {
  const world = generateOverworld(4, 15);
  const gate = world.gate;
  let beside = beginOverworld(world, {
    seed: 4,
    screenCol: gate.screenCol,
    screenRow: gate.screenRow,
    x: gate.col * TILE,
    y: (gate.row + 1) * TILE,
    facing: 'up',
  });
  const locked = stepOverworld(world, beside, { ...idle, interact: true }, 1 / 60);
  assert.equal(locked.state.note, LOCKED_DOOR_LINE);
  assert.equal(locked.state.enteredDungeon, false);
  assert.equal(locked.state.dungeonEntered, 0);
  beside = { ...locked.state, note: null, gateKey: true };
  const opened = stepOverworld(world, beside, { ...idle, interact: true }, 1 / 60);
  assert.equal(opened.state.note, DOOR_OPENS_LINE);
  assert.equal(opened.state.gateKey, false);
  assert.equal(opened.state.gateUnlocked, true);
  assert.equal(opened.events.some((event) => event && event.type === 'door_open'), true);
  const standing = {
    ...opened.state,
    note: null,
    hero: { ...opened.state.hero, x: gate.col * TILE, y: gate.row * TILE },
  };
  const entered = stepOverworld(world, standing, idle, 1 / 60);
  assert.equal(entered.state.dungeonEntered, 2);

  const bossKeyOnly = beginOverworld(world, {
    seed: 4,
    screenCol: gate.screenCol,
    screenRow: gate.screenRow,
    x: gate.col * TILE,
    y: (gate.row + 1) * TILE,
    facing: 'up',
  });
  const wrong = stepOverworld(world, { ...bossKeyOnly, note: null }, { ...idle, interact: true }, 1 / 60);
  assert.equal(wrong.state.gateUnlocked, false);

  const maze = buildMaze(createRunState(15, 4));
  const ante = createWorld({ maze, mazeId: maze.anteId, hp: 5, gateKey: true, hasKey: false });
  const cell = { north: { col: 5, row: 0 }, east: { col: 11, row: 5 }, south: { col: 5, row: 11 }, west: { col: 0, row: 5 } }[
    maze.bossDir
  ];
  const atDoor = stepWorld(
    {
      ...ante,
      hero: { ...ante.hero, x: cell.col * TILE, y: cell.row * TILE, facing: 'up' },
    },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(atDoor.world.bossDoorUnlocked, false);
  assert.equal(atDoor.world.note, LOCKED_DOOR_LINE);
  const withBoss = stepWorld(
    { ...atDoor.world, note: null, hasKey: true, gateKey: false },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(withBoss.world.bossDoorUnlocked, true);
  assert.equal(withBoss.world.hasKey, false);
});

test('wrap in dungeon 1 goes to the key room and leaves the boss door alone', () => {
  for (const budget of [10, 15, 20, 30]) {
    const count = dungeon1RoomCount(budget * 0.75);
    assert.ok(count >= 4 && count <= 10);
    const small = buildSmallMaze(budget, count);
    assert.equal(dungeon1Fault(small), null);
    const wrapped = createWorld({ maze: small, wrapUp: true, hp: 3 });
    assert.equal(wrapped.mazeId, small.specialId);
    assert.equal(wrapped.bossDoorUnlocked, false);
    const big = buildMaze(createRunState(budget, 3));
    assert.equal(big.heart, null);
    assert.equal(big.sword.roomId, big.specialId);
    assert.equal(big.sword.level, 3);
  }
});
