// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { isSolid } from '../content/tiles.js';
import { soundIdFor } from '../content/sounds.js';
import { bearScreenKey, bearSpawns } from './bear.js';
import { OVERWORLD_GRIDS, TILE } from './constants.js';
import { frameAtDeath } from './deathGhost.js';
import { makeDust } from './dust.js';
import { BIOME_SPAWN } from './biomes.js';
import { lizardSpawns } from './lizard.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';
import { HEART_DROP_CHANCE } from './sliceWorld.js';
import {
  SPIDER_AGGRO_TILES,
  SPIDER_CLEAR_TILES,
  SPIDER_CROUCH_PX,
  SPIDER_CROUCH_SECONDS,
  SPIDER_FRAME_SECONDS,
  SPIDER_HEART_DROP_CHANCE,
  SPIDER_HIT_H,
  SPIDER_HIT_W,
  SPIDER_HP,
  SPIDER_LEAP_SECONDS,
  SPIDER_LEAP_TILES,
  SPIDER_LIFT_PX,
  SPIDER_RECOVER_SECONDS,
  spiderBodyRect,
  spiderCrouchPx,
  spiderForEntry,
  spiderLift,
  spiderSpawns,
  stepSpider,
} from './spider.js';

const IDLE = { move: null, attack: false, usePotion: false };

test('spider HP, leap, crouch, recovery, and heart chance match the constants', () => {
  assert.equal(SPIDER_HP, 1);
  assert.equal(SPIDER_HIT_W, 12);
  assert.equal(SPIDER_HIT_H, 12);
  assert.equal(SPIDER_LEAP_TILES, 3);
  assert.equal(SPIDER_LEAP_SECONDS, 0.4);
  assert.equal(SPIDER_CROUCH_SECONDS, 0.4);
  assert.equal(SPIDER_CROUCH_PX, 1);
  assert.equal(SPIDER_RECOVER_SECONDS, 1);
  assert.equal(SPIDER_AGGRO_TILES, 5);
  assert.equal(SPIDER_LIFT_PX, 6);
  assert.equal(BIOME_SPAWN.mountain.spider, 0.25);
  assert.equal(BIOME_SPAWN.desert.spider, 0.1);
  assert.equal(BIOME_SPAWN.grass.spider, 0);
  assert.equal(BIOME_SPAWN.snow.spider, 0.25);
  assert.equal(BIOME_SPAWN.snow.bear, 0.15);
  assert.equal(BIOME_SPAWN.snow.lizard, 0);
  assert.equal(SPIDER_CLEAR_TILES, 4);
  assert.equal(SPIDER_FRAME_SECONDS, 1 / 6);
  assert.equal(SPIDER_HEART_DROP_CHANCE, 0.2);
  assert.equal(Math.round((SPIDER_HEART_DROP_CHANCE - HEART_DROP_CHANCE) * 100), 5);
  assert.deepEqual(spiderBodyRect(16, 32), { x: 18, y: 34, w: 12, h: 12 });
});

test('the leap lift is 0 at the ends, 6 px in the middle, and the hitbox stays on the ground', () => {
  const ground = { x: 48, y: 80 };
  const box = spiderBodyRect(ground.x, ground.y);
  assert.equal(spiderLift({ phase: 'leap', phaseTime: 0 }), 0);
  assert.equal(spiderLift({ phase: 'leap', phaseTime: SPIDER_LEAP_SECONDS / 2 }), SPIDER_LIFT_PX);
  assert.equal(spiderLift({ phase: 'leap', phaseTime: SPIDER_LEAP_SECONDS }), 0);
  assert.equal(spiderLift({ phase: 'recover', phaseTime: 0 }), 0);
  assert.equal(spiderLift({ phase: 'crouch', phaseTime: SPIDER_LEAP_SECONDS / 2 }), 0);
  assert.equal(spiderCrouchPx({ phase: 'crouch' }), SPIDER_CROUCH_PX);
  assert.equal(spiderCrouchPx({ phase: 'leap' }), 0);
  assert.equal(spiderCrouchPx({ phase: 'recover' }), 0);
  assert.deepEqual(spiderBodyRect(ground.x, ground.y), box);
});

test('spider spawns are deterministic and leave bear and lizard tiles alone', () => {
  for (const budget of Object.keys(OVERWORLD_GRIDS).map(Number)) {
    for (let seed = 1; seed <= 50; seed += 1) {
      const world = generateOverworld(seed, budget);
      const bears = bearSpawns(world, seed);
      const lizards = lizardSpawns(world, seed);
      const first = spiderSpawns(world, seed);
      const second = spiderSpawns(world, seed);
      assert.deepEqual(second, first);
      assert.deepEqual(bearSpawns(world, seed), bears);
      assert.deepEqual(lizardSpawns(world, seed), lizards);
      const before = JSON.stringify(world.screens);
      spiderSpawns(world, seed);
      assert.equal(JSON.stringify(world.screens), before);
      const startKey = bearScreenKey(world.start.col, world.start.row);
      assert.equal(first[startKey], null);
      for (const [key, tile] of Object.entries(first)) {
        const bear = bears[key];
        const lizard = lizards[key];
        const enemies = (bear ? 1 : 0) + (lizard ? 1 : 0) + (tile ? 1 : 0);
        assert.ok(enemies <= 2, `${key} has ${enemies}`);
        if (!tile) continue;
        if (bear) assert.ok(bear.col !== tile.col || bear.row !== tile.row);
        if (lizard) assert.ok(lizard.col !== tile.col || lizard.row !== tile.row);
        const [col, row] = key.split(',').map(Number);
        const screen = world.screens[row][col];
        assert.ok(BIOME_SPAWN[screen.biome].spider > 0, `${screen.biome} placed a spider`);
        assert.equal(isSolid(screen.tiles[tile.row][tile.col]), false);
        for (const gap of gapCells(screen.gaps)) {
          assert.ok(Math.hypot(tile.col - gap.col, tile.row - gap.row) >= SPIDER_CLEAR_TILES);
        }
        if (screen.entrance) {
          assert.ok(Math.hypot(tile.col - screen.entrance.col, tile.row - screen.entrance.row) >= SPIDER_CLEAR_TILES);
        }
      }
    }
  }
  const tally = { desert: [0, 0], mountain: [0, 0], snow: [0, 0] };
  for (let seed = 1; seed <= 200; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = spiderSpawns(world, seed);
    for (const [key, tile] of Object.entries(spawns)) {
      const [col, row] = key.split(',').map(Number);
      if (col === world.start.col && row === world.start.row) continue;
      const biome = world.screens[row][col].biome;
      if (BIOME_SPAWN[biome].spider === 0) {
        assert.equal(tile, null);
        continue;
      }
      const bucket = tally[biome];
      if (!bucket) continue;
      bucket[1] += 1;
      if (tile) bucket[0] += 1;
    }
  }
  for (const biome of ['desert', 'mountain', 'snow']) {
    const rate = tally[biome][0] / tally[biome][1];
    assert.ok(Math.abs(rate - BIOME_SPAWN[biome].spider) < 0.12, `${biome} spider rate ${rate}`);
  }
});

test('a spider ignores the hero past 5 tiles, then leaps 3 tiles or to the aimed spot', () => {
  const tiles = openGrass();
  const home = { x: 48, y: 80, ...idleSpider() };
  const far = stepSpider(home, { x: home.x + (SPIDER_AGGRO_TILES + 0.25) * TILE, y: home.y }, 1, tiles);
  assert.equal(far, home);

  const close = { x: home.x + 4 * TILE, y: home.y };
  const crouching = stepSpider(home, close, 0.2, tiles);
  assert.equal(crouching.phase, 'crouch');
  assert.equal(crouching.x, home.x);
  assert.equal(crouching.aimX, close.x);
  assert.equal(spiderLift(crouching), 0);
  assert.equal(spiderCrouchPx(crouching), SPIDER_CROUCH_PX);

  const leaping = stepSpider(crouching, { x: home.x + 10 * TILE, y: home.y }, 0.2, tiles);
  assert.equal(leaping.phase, 'leap');
  assert.equal(leaping.x, home.x);
  assert.equal(spiderLift(leaping), 0);
  const mid = stepSpider(leaping, { x: home.x + 10 * TILE, y: home.y }, SPIDER_LEAP_SECONDS / 2, tiles);
  assert.equal(mid.phase, 'leap');
  assert.ok(Math.abs(spiderLift(mid) - SPIDER_LIFT_PX) < 1e-9);
  assert.deepEqual(spiderBodyRect(mid.x, mid.y), { x: mid.x + 2, y: mid.y + 2, w: 12, h: 12 });
  assert.ok(Math.abs(mid.x - home.x - (SPIDER_LEAP_TILES * TILE) / 2) < 0.05);
  const landed = stepSpider(mid, { x: home.x + 10 * TILE, y: home.y }, SPIDER_LEAP_SECONDS / 2, tiles);
  assert.equal(landed.phase, 'recover');
  assert.equal(spiderLift(landed), 0);
  assert.ok(Math.abs(landed.x - home.x - SPIDER_LEAP_TILES * TILE) < 0.05);

  const aimed = { ...home, phase: 'crouch', phaseTime: 0, aimX: home.x + TILE, aimY: home.y };
  const shortStart = stepSpider(aimed, { x: home.x + TILE, y: home.y }, SPIDER_CROUCH_SECONDS, tiles);
  const shortLand = stepSpider(shortStart, { x: home.x + TILE, y: home.y }, SPIDER_LEAP_SECONDS, tiles);
  assert.equal(shortLand.phase, 'recover');
  assert.ok(Math.abs(shortLand.x - home.x - TILE) < 0.05);

  const again = stepSpider(landed, { x: landed.x + 2 * TILE, y: landed.y }, SPIDER_RECOVER_SECONDS, tiles);
  assert.equal(again.phase, 'crouch');
  const waiting = stepSpider(
    { ...landed, phaseTime: 0 },
    { x: landed.x + (SPIDER_AGGRO_TILES + 1) * TILE, y: landed.y },
    SPIDER_RECOVER_SECONDS,
    tiles,
  );
  assert.equal(waiting.phase, 'idle');
});

test('a spider stops at the screen edge instead of leaving through it', () => {
  const tiles = openGrass();
  const edge = { x: 0, y: 80, ...idleSpider(), phase: 'crouch', phaseTime: 0, aimX: -TILE * 8, aimY: 80 };
  const started = stepSpider(edge, { x: -TILE * 8, y: 80 }, SPIDER_CROUCH_SECONDS, tiles);
  const stopped = stepSpider(started, { x: -TILE * 8, y: 80 }, SPIDER_LEAP_SECONDS, tiles);
  assert.ok(stopped.x > -TILE);
  assert.ok(stopped.x + 2 >= 0);
});

test('a sword hit during recovery kills the spider', () => {
  const found = spiderWithWestGap();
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
  const spider = state.spiders[0];
  assert.equal(spider.hp, SPIDER_HP);
  state = {
    ...state,
    bears: [],
    lizards: [],
    spiders: [{ ...spider, x: state.hero.x + TILE, y: state.hero.y, phase: 'recover', phaseTime: 0.2 }],
  };
  const hit = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(hit.state.spiders.length, 0);
  assert.ok(hit.state.spidersKilled.includes(bearScreenKey(found.col, found.row)));
  assert.equal(hit.state.ghosts.length, 1);
  assert.equal(hit.state.ghosts[0].kind, 'spider');
  assert.equal(hit.state.ghosts[0].frame, -1);
  assert.equal(hit.state.dust.length, 1);
  assert.equal(hit.state.dust[0].motes.length, 6);
  assert.equal(soundIdFor({ type: 'enemy_died', kind: 'spider' }), 'spider_death');
  assert.equal(frameAtDeath({ walk: 0, phase: 'idle' }, 'spider'), -1);
  assert.equal(frameAtDeath({ walk: SPIDER_FRAME_SECONDS, phase: 'leap' }, 'spider'), 1);
  const dust = makeDust({ x: 0, y: 0, id: 'spider', facing: 'down', walk: 0, phase: 'idle' }, 'spider');
  assert.deepEqual(dust.motes.map((mote) => mote.color).slice(0, 2), ['#343448', '#646484']);
  const lizardDust = makeDust({ x: 0, y: 0, id: '2,0' }, 'lizard');
  const spiderDust = makeDust({ x: 16, y: 0, id: '2,0' }, 'spider');
  assert.notEqual(lizardDust.id, spiderDust.id);
  const keys = new Set();
  for (const cloud of [lizardDust, spiderDust]) {
    for (const mote of cloud.motes) {
      const key = `dust-0-${cloud.kind}-${cloud.id}-${mote.index}`;
      assert.equal(keys.has(key), false, key);
      keys.add(key);
    }
  }
});

test('killed spiders stay dead across a screen change and a resume', () => {
  const found = spiderWithWestGap();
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
  assert.equal(state.spiders.length, 1);
  state = {
    ...state,
    bears: [],
    lizards: [],
    spiders: [{ ...state.spiders[0], x: state.hero.x + TILE, y: state.hero.y }],
    hero: { ...state.hero, facing: 'right', swordFacing: 'right' },
  };
  const killed = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(killed.state.spiders.length, 0);
  assert.ok(killed.state.spidersKilled.includes(key));

  const leaving = {
    ...killed.state,
    hero: { ...killed.state.hero, x: 0, y: found.gap * TILE, facing: 'left', swordLeft: 0, swordWait: 0 },
  };
  const left = stepOverworld(world, leaving, { move: { x: -1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(left.state.screenCol, found.col - 1);
  const back = stepOverworld(world, left.state, { move: { x: 1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(back.state.screenCol, found.col);
  assert.equal(back.state.spiders.length, 0);
  assert.ok(back.state.spidersKilled.includes(key));

  const resumed = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: 0,
    y: found.gap * TILE,
    spidersKilled: [key],
  });
  assert.equal(resumed.spiders.length, 0);
  const shifted = spiderForEntry(
    world,
    found.seed,
    found.col,
    found.row,
    { x: found.tile.col * TILE, y: found.tile.row * TILE },
    [],
    [],
  );
  assert.ok(shifted);
  assert.ok(Math.hypot(shifted.x - found.tile.col * TILE, shifted.y - found.tile.row * TILE) / TILE >= SPIDER_CLEAR_TILES);
});

test('an idle overworld step keeps the same state', () => {
  const world = generateOverworld(1, 10);
  const state = beginOverworld(world, { seed: 1 });
  const next = stepOverworld(world, state, IDLE, 1 / 60);
  assert.equal(next.state, state);
});

function spiderWithWestGap() {
  for (let seed = 1; seed <= 80; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = spiderSpawns(world, seed);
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

function idleSpider() {
  return {
    id: 't',
    alive: true,
    hp: SPIDER_HP,
    facing: 'down',
    walk: 0,
    flash: 0,
    phase: 'idle',
    phaseTime: 0,
    aimX: 0,
    aimY: 0,
    leapUx: 0,
    leapUy: 0,
    leapLeft: 0,
    leapSpeed: 0,
  };
}
