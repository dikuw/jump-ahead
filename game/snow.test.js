// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { INTERACT_MESSAGES } from '../content/interactMessages.js';
import { isSolid } from '../content/tiles.js';
import { snowBand } from './biomes.js';
import { TILE } from './constants.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';

test('the old man blocks his tile, speaks within one tile, and a swing does nothing', () => {
  const world = generateOverworld(1, 15);
  const again = generateOverworld(1, 15);
  const man = world.oldMan;
  assert.ok(man);
  assert.deepEqual(again.oldMan, man);
  const home = world.screens[world.start.row][world.start.col];
  assert.equal(home.biome, 'grass');
  assert.equal(isSolid(home.tiles[man.row][man.col]), false);
  const beside = beginOverworld(world, { seed: 1 });
  beside.hero = { ...beside.hero, x: man.col * TILE, y: (man.row + 1) * TILE, facing: 'up', swordFacing: 'up' };
  const spoke = stepOverworld(world, beside, { move: null, attack: false, usePotion: false, interact: true }, 1 / 60);
  assert.equal(spoke.state.note, INTERACT_MESSAGES.old_man);
  const closed = stepOverworld(world, spoke.state, { move: null, attack: false, usePotion: false, interact: true }, 1 / 60);
  assert.equal(closed.state.note, null);
  const bumped = stepOverworld(world, beside, { move: { x: 0, y: -1 }, attack: false, usePotion: false }, 1);
  assert.equal(bumped.state.hero.y, beside.hero.y);
  const swung = stepOverworld(world, beside, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(swung.state.note, null);
  assert.deepEqual(world.oldMan, man);
  assert.equal(world.screens[world.entrance.screenRow][world.entrance.screenCol].biome, 'snow');
  assert.equal(snowBand(world.height), 1);
});
