// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { dustColors } from '../content/deathColors.js';
import { isSolid } from '../content/tiles.js';
import { soundIdFor } from '../content/sounds.js';
import { bearScreenKey, bearSpawns } from './bear.js';
import { BIOME_SPAWN } from './biomes.js';
import { OVERWORLD_GRIDS, TILE } from './constants.js';
import { frameAtDeath } from './deathGhost.js';
import { makeDust } from './dust.js';
import {
  LIZARD_AGGRO_TILES,
  LIZARD_CLEAR_TILES,
  LIZARD_CREEP_TILES_PER_SECOND,
  LIZARD_FLICK_GROW_SECONDS,
  LIZARD_FLICK_SECONDS,
  LIZARD_FLICK_SHRINK_SECONDS,
  LIZARD_FLICK_TILES,
  LIZARD_FRAME_SECONDS,
  LIZARD_HIT_H,
  LIZARD_HIT_W,
  LIZARD_HP,
  LIZARD_LEASH_TILES,
  LIZARD_RECOVER_SECONDS,
  LIZARD_TONGUE_GROW_SECONDS,
  LIZARD_TONGUE_HOLD_SECONDS,
  LIZARD_TONGUE_RANGE_TILES,
  LIZARD_TONGUE_RETRACT_SECONDS,
  LIZARD_TONGUE_SECONDS,
  LIZARD_TONGUE_THICKNESS,
  LIZARD_TONGUE_TILES,
  lizardBodyRect,
  lizardForEntry,
  lizardFrame,
  lizardSpawns,
  lizardTonguePixels,
  lizardTongueRect,
  lizardTongueTiles,
  stepLizard,
} from './lizard.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';
import { HEART_DROP_CHANCE, HEART_DROP_SECONDS } from './sliceWorld.js';

const IDLE = { move: null, attack: false, usePotion: false };

test('lizard HP, creep speed, and tongue timing are the tuned constants', () => {
  assert.equal(LIZARD_HP, 1);
  assert.equal(LIZARD_HIT_W, 12);
  assert.equal(LIZARD_HIT_H, 10);
  assert.equal(LIZARD_CREEP_TILES_PER_SECOND, 1.2);
  assert.equal(LIZARD_FLICK_SECONDS, 0.4);
  assert.equal(LIZARD_FLICK_GROW_SECONDS, 0.1);
  assert.equal(LIZARD_FLICK_SHRINK_SECONDS, 0.1);
  assert.equal(LIZARD_FLICK_TILES, 1);
  assert.equal(LIZARD_TONGUE_SECONDS, 0.5);
  assert.equal(LIZARD_TONGUE_GROW_SECONDS, 0.15);
  assert.equal(LIZARD_TONGUE_HOLD_SECONDS, 0.15);
  assert.equal(LIZARD_TONGUE_RETRACT_SECONDS, 0.2);
  assert.equal(LIZARD_TONGUE_TILES, 4);
  assert.equal(LIZARD_TONGUE_THICKNESS, 3);
  assert.equal(LIZARD_RECOVER_SECONDS, 1);
  assert.equal(LIZARD_AGGRO_TILES, 6);
  assert.equal(LIZARD_LEASH_TILES, 8);
  assert.equal(LIZARD_TONGUE_RANGE_TILES, 4);
  assert.equal(BIOME_SPAWN.grass.lizard, 0.1);
  assert.equal(BIOME_SPAWN.desert.lizard, 0.3);
  assert.equal(BIOME_SPAWN.mountain.lizard, 0);
  assert.equal(BIOME_SPAWN.snow.lizard, 0);
  assert.equal(LIZARD_CLEAR_TILES, 4);
  assert.equal(LIZARD_FRAME_SECONDS, 1 / 6);
  assert.equal(HEART_DROP_CHANCE, 0.15);
  assert.equal(HEART_DROP_SECONDS, 8);
  const box = lizardBodyRect(16, 32);
  assert.deepEqual(box, { x: 18, y: 35, w: 12, h: 10 });
});

test('lizard spawns are deterministic, leave bear tiles alone, and stay clear of gaps', () => {
  for (const budget of Object.keys(OVERWORLD_GRIDS).map(Number)) {
    for (let seed = 1; seed <= 50; seed += 1) {
      const world = generateOverworld(seed, budget);
      const bears = bearSpawns(world, seed);
      const first = lizardSpawns(world, seed);
      const second = lizardSpawns(world, seed);
      assert.deepEqual(second, first);
      assert.deepEqual(bearSpawns(world, seed), bears);
      const before = JSON.stringify(world.screens);
      lizardSpawns(world, seed);
      assert.equal(JSON.stringify(world.screens), before);
      const startKey = bearScreenKey(world.start.col, world.start.row);
      assert.equal(first[startKey], null);
      assert.equal(bears[startKey], null);
      for (const [key, tile] of Object.entries(first)) {
        const bear = bears[key];
        const enemies = (bear ? 1 : 0) + (tile ? 1 : 0);
        assert.ok(enemies <= 2);
        if (!tile) continue;
        if (bear) assert.ok(bear.col !== tile.col || bear.row !== tile.row);
        const [col, row] = key.split(',').map(Number);
        const screen = world.screens[row][col];
        assert.ok(BIOME_SPAWN[screen.biome].lizard > 0, `${screen.biome} placed a lizard`);
        assert.equal(isSolid(screen.tiles[tile.row][tile.col]), false);
        for (const gap of gapCells(screen.gaps)) {
          assert.ok(Math.hypot(tile.col - gap.col, tile.row - gap.row) >= LIZARD_CLEAR_TILES);
        }
        if (screen.entrance) {
          assert.ok(Math.hypot(tile.col - screen.entrance.col, tile.row - screen.entrance.row) >= LIZARD_CLEAR_TILES);
        }
      }
    }
  }
  const tally = { grass: [0, 0], desert: [0, 0] };
  for (let seed = 1; seed <= 200; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = lizardSpawns(world, seed);
    for (const [key, tile] of Object.entries(spawns)) {
      const [col, row] = key.split(',').map(Number);
      if (col === world.start.col && row === world.start.row) continue;
      const biome = world.screens[row][col].biome;
      if (BIOME_SPAWN[biome].lizard === 0) {
        assert.equal(tile, null);
        continue;
      }
      const bucket = tally[biome];
      bucket[1] += 1;
      if (tile) bucket[0] += 1;
    }
  }
  for (const biome of ['grass', 'desert']) {
    const rate = tally[biome][0] / tally[biome][1];
    assert.ok(Math.abs(rate - BIOME_SPAWN[biome].lizard) < 0.12, `${biome} lizard rate ${rate}`);
  }
});

test('a lizard ignores the hero past 6 tiles and creeps at 1.2', () => {
  const tiles = openGrass();
  const home = { x: 48, y: 80, ...idleLizard() };
  const far = stepLizard(home, { x: home.x + (LIZARD_AGGRO_TILES + 0.25) * TILE, y: home.y }, 1, tiles);
  assert.equal(far, home);

  const hero = { x: home.x + 5 * TILE, y: home.y };
  const crept = stepLizard(home, hero, 1, tiles);
  assert.equal(crept.phase, 'creep');
  assert.ok(Math.abs(crept.x - home.x - LIZARD_CREEP_TILES_PER_SECOND * TILE) < 0.05);
  assert.equal(lizardFrame(crept), Math.floor(1 / LIZARD_FRAME_SECONDS) % 4);

  const leashed = stepLizard(
    { ...home, phase: 'creep' },
    { x: home.x + (LIZARD_LEASH_TILES + 0.25) * TILE, y: home.y },
    0.1,
    tiles,
  );
  assert.equal(leashed.phase, 'idle');
  const held = stepLizard({ ...home, phase: 'creep' }, { x: home.x + LIZARD_LEASH_TILES * TILE, y: home.y }, 0.1, tiles);
  assert.equal(held.phase, 'creep');
});

test('a lizard stops at the screen edge instead of leaving through it', () => {
  const tiles = openGrass();
  const home = { x: 0, y: 80, ...idleLizard(), phase: 'creep' };
  const next = stepLizard(home, { x: -TILE * 4, y: 80 }, 2, tiles);
  assert.ok(next.x > -TILE);
  assert.ok(next.x + 2 >= 0);
});

test('a lizard flicks, then a tongue grows, holds, retracts, and stops on a rock', () => {
  const tiles = openGrass();
  const home = { x: 48, y: 80, ...idleLizard() };
  const closeHero = { x: home.x + 3 * TILE, y: home.y };
  const flicking = stepLizard(home, closeHero, 0.05, tiles);
  assert.equal(flicking.phase, 'flick');
  assert.equal(flicking.x, home.x);
  assert.equal(flicking.facing, 'right');
  assert.equal(lizardFrame(flicking), -1);
  assert.ok(Math.abs(lizardTongueTiles(flicking) - 0.5) < 1e-9);
  const fullFlick = { ...flicking, phaseTime: LIZARD_FLICK_GROW_SECONDS };
  assert.ok(Math.abs(lizardTongueTiles(fullFlick) - LIZARD_FLICK_TILES) < 1e-9);
  const shrunk = { ...flicking, phaseTime: LIZARD_FLICK_GROW_SECONDS + LIZARD_FLICK_SHRINK_SECONDS };
  assert.equal(lizardTongueTiles(shrunk), 0);
  const second = { ...flicking, phaseTime: LIZARD_FLICK_GROW_SECONDS * 2 + LIZARD_FLICK_SHRINK_SECONDS };
  assert.ok(Math.abs(lizardTongueTiles(second) - LIZARD_FLICK_TILES) < 1e-9);
  assert.equal(lizardTongueRect(flicking, tiles), null);
  const held = stepLizard(flicking, { x: home.x, y: home.y - TILE * 4 }, 0.1, tiles);
  assert.equal(held.facing, 'right');
  assert.equal(held.x, home.x);

  const tongue = stepLizard({ ...flicking, phaseTime: 0 }, closeHero, LIZARD_FLICK_SECONDS, tiles);
  assert.equal(tongue.phase, 'tongue');
  assert.equal(tongue.phaseTime, 0);
  assert.equal(lizardTongueTiles(tongue), 0);
  const grown = { ...tongue, phaseTime: LIZARD_TONGUE_GROW_SECONDS };
  assert.ok(Math.abs(lizardTongueTiles(grown) - LIZARD_TONGUE_TILES) < 1e-9);
  const holding = { ...tongue, phaseTime: LIZARD_TONGUE_GROW_SECONDS + LIZARD_TONGUE_HOLD_SECONDS };
  assert.equal(lizardTongueTiles(holding), LIZARD_TONGUE_TILES);
  const halfBack = {
    ...tongue,
    phaseTime: LIZARD_TONGUE_GROW_SECONDS + LIZARD_TONGUE_HOLD_SECONDS + LIZARD_TONGUE_RETRACT_SECONDS / 2,
  };
  assert.ok(Math.abs(lizardTongueTiles(halfBack) - LIZARD_TONGUE_TILES / 2) < 1e-9);
  assert.equal(lizardTonguePixels(holding, tiles), LIZARD_TONGUE_TILES * TILE);
  const hit = lizardTongueRect(holding, tiles);
  assert.equal(hit.w, LIZARD_TONGUE_TILES * TILE);
  assert.equal(hit.h, LIZARD_TONGUE_THICKNESS);

  const blocked = openGrass();
  blocked[5][6] = 'ow_rock';
  const cut = lizardTonguePixels({ ...holding, y: 5 * TILE }, blocked);
  assert.equal(cut, 2 * TILE);
  assert.equal(lizardTongueRect({ ...holding, y: 5 * TILE }, blocked).w, 2 * TILE);

  const recovering = stepLizard(tongue, closeHero, LIZARD_TONGUE_SECONDS, tiles);
  assert.equal(recovering.phase, 'recover');
  assert.equal(recovering.x, home.x);
  const creeping = stepLizard(recovering, { x: home.x + 5 * TILE, y: home.y }, LIZARD_RECOVER_SECONDS, tiles);
  assert.equal(creeping.phase, 'creep');
});

test('a sword hit during the flick kills the lizard', () => {
  const found = lizardWithWestGap();
  assert.ok(found);
  const world = found.world;
  let state = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: found.tile.col * TILE,
    y: found.tile.row * TILE,
    facing: 'right',
  });
  const lizard = state.lizards[0];
  assert.equal(lizard.hp, LIZARD_HP);
  state = {
    ...state,
    bears: [],
    lizards: [{ ...lizard, x: state.hero.x + TILE, y: state.hero.y, phase: 'flick', phaseTime: 0.05, facing: 'left' }],
  };
  const hit = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(hit.state.lizards.length, 0);
  assert.ok(hit.state.lizardsKilled.includes(bearScreenKey(found.col, found.row)));
  assert.equal(hit.state.ghosts.length, 1);
  assert.equal(hit.state.ghosts[0].kind, 'lizard');
  assert.equal(hit.state.ghosts[0].frame, -1);
  assert.equal(hit.state.dust.length, 1);
  assert.equal(hit.state.dust[0].motes.length, 6);
  assert.equal(soundIdFor({ type: 'enemy_died', kind: 'lizard' }), 'lizard_death');
  assert.equal(frameAtDeath({ walk: 0, phase: 'idle' }, 'lizard'), -1);
  assert.equal(frameAtDeath({ walk: LIZARD_FRAME_SECONDS, phase: 'creep' }, 'lizard'), 1);
  const dust = makeDust({ x: 0, y: 0, id: 'lizard', facing: 'down', walk: 0, phase: 'idle' }, 'lizard');
  assert.deepEqual(dust.motes.map((mote) => mote.color).slice(0, 2), ['#187854', '#004838']);
});

test('killed lizards stay dead across a screen change and a resume', () => {
  const found = lizardWithWestGap();
  assert.ok(found);
  const world = found.world;
  const key = bearScreenKey(found.col, found.row);
  let state = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: 0,
    y: found.gap * TILE,
    facing: 'left',
  });
  assert.equal(state.lizards.length, 1);
  state = {
    ...state,
    bears: [],
    lizards: [{ ...state.lizards[0], x: state.hero.x + TILE, y: state.hero.y }],
    hero: { ...state.hero, facing: 'right', swordFacing: 'right' },
  };
  const killed = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(killed.state.lizards.length, 0);
  assert.ok(killed.state.lizardsKilled.includes(key));

  const leaving = {
    ...killed.state,
    hero: { ...killed.state.hero, x: 0, y: found.gap * TILE, facing: 'left', swordLeft: 0, swordWait: 0 },
  };
  const left = stepOverworld(world, leaving, { move: { x: -1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(left.state.screenCol, found.col - 1);
  const back = stepOverworld(world, left.state, { move: { x: 1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(back.state.screenCol, found.col);
  assert.equal(back.state.lizards.length, 0);
  assert.ok(back.state.lizardsKilled.includes(key));

  const resumed = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: 0,
    y: found.gap * TILE,
    lizardsKilled: [key],
  });
  assert.equal(resumed.lizards.length, 0);
  const shifted = lizardForEntry(world, found.seed, found.col, found.row, { x: found.tile.col * TILE, y: found.tile.row * TILE }, [], null);
  assert.ok(shifted);
  assert.ok(Math.hypot(shifted.x - found.tile.col * TILE, shifted.y - found.tile.row * TILE) / TILE >= LIZARD_CLEAR_TILES);
});

test('an idle overworld step keeps the same state', () => {
  const world = generateOverworld(1, 10);
  const state = beginOverworld(world, { seed: 1 });
  const next = stepOverworld(world, state, IDLE, 1 / 60);
  assert.equal(next.state, state);
});

function lizardWithWestGap() {
  for (let seed = 1; seed <= 80; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = lizardSpawns(world, seed);
    for (const [key, tile] of Object.entries(spawns)) {
      if (!tile) continue;
      const [col, row] = key.split(',').map(Number);
      const screen = world.screens[row][col];
      if (screen.gaps.west != null && col > 0) return { world, seed, col, row, tile, gap: screen.gaps.west };
    }
  }
  return null;
}

function gapCells(gaps) {
  const cells = [];
  if (gaps.north != null) cells.push({ col: gaps.north, row: 0 }, { col: gaps.north + 1, row: 0 });
  if (gaps.south != null) cells.push({ col: gaps.south, row: 11 }, { col: gaps.south + 1, row: 11 });
  if (gaps.west != null) cells.push({ col: 0, row: gaps.west }, { col: 0, row: gaps.west + 1 });
  if (gaps.east != null) cells.push({ col: 11, row: gaps.east }, { col: 11, row: gaps.east + 1 });
  return cells;
}

function openGrass() {
  return Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => 'ow_grass_a'));
}

function idleLizard() {
  return {
    id: 't',
    alive: true,
    hp: LIZARD_HP,
    facing: 'down',
    walk: 0,
    flash: 0,
    phase: 'idle',
    phaseTime: 0,
  };
}
