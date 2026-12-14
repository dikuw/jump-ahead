// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { dustColors } from '../content/deathColors.js';
import { isSolid } from '../content/tiles.js';
import { soundIdFor } from '../content/sounds.js';
import {
  BEAR_AGGRO_TILES,
  BEAR_CLEAR_TILES,
  BEAR_FRAME_SECONDS,
  BEAR_HP,
  BEAR_LEASH_TILES,
  BEAR_REAR_PX,
  BEAR_RECOVER_SECONDS,
  BEAR_SWIPE_FRAME_SECONDS,
  BEAR_SWIPE_RANGE_TILES,
  BEAR_SWIPE_SECONDS,
  BEAR_SWIPE_SIZE,
  BEAR_TILES_PER_SECOND,
  BEAR_WINDUP_SECONDS,
  bearDistance,
  bearForEntry,
  bearRearOffset,
  bearScreenKey,
  bearSpawns,
  bearSwipeFrame,
  bearSwipeRect,
  stepBear,
} from './bear.js';
import { BIOME_SPAWN } from './biomes.js';
import { bodyRect } from './combat.js';
import { OVERWORLD_GRIDS, TILE } from './constants.js';
import { frameAtDeath } from './deathGhost.js';
import { makeDust } from './dust.js';
import { beginOverworld, generateOverworld, stepOverworld } from './overworld.js';
import { HEART_DROP_CHANCE, HEART_DROP_SECONDS, RESPAWN_HP } from './sliceWorld.js';

const IDLE = { move: null, attack: false, usePotion: false };

test('bear HP, speed, and swipe timing are the tuned constants', () => {
  assert.equal(BEAR_HP, 2);
  assert.equal(BEAR_TILES_PER_SECOND, 0.8);
  assert.equal(BEAR_SWIPE_RANGE_TILES, 1.7);
  assert.equal(BEAR_WINDUP_SECONDS, 0.5);
  assert.equal(BEAR_SWIPE_SECONDS, 0.3);
  assert.equal(BEAR_SWIPE_FRAME_SECONDS, 0.1);
  assert.equal(BEAR_RECOVER_SECONDS, 1);
  assert.equal(BEAR_REAR_PX, 1);
  assert.equal(BEAR_SWIPE_SIZE, 24);
  assert.equal(BEAR_AGGRO_TILES, 6);
  assert.equal(BEAR_LEASH_TILES, 9);
  assert.equal(HEART_DROP_CHANCE, 0.15);
  assert.equal(HEART_DROP_SECONDS, 8);
});

test('bear spawns are deterministic, skip the start, and stay clear of gaps and the entrance', () => {
  for (const budget of Object.keys(OVERWORLD_GRIDS).map(Number)) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const world = generateOverworld(seed, budget);
      const first = bearSpawns(world, seed);
      const second = bearSpawns(world, seed);
      assert.deepEqual(second, first);
      const before = JSON.stringify(world.screens);
      bearSpawns(world, seed);
      assert.equal(JSON.stringify(world.screens), before);
      const startKey = bearScreenKey(world.start.col, world.start.row);
      assert.equal(first[startKey], null);
      for (const [key, tile] of Object.entries(first)) {
        if (!tile) continue;
        const [col, row] = key.split(',').map(Number);
        const screen = world.screens[row][col];
        assert.ok(BIOME_SPAWN[screen.biome].bear > 0, `${screen.biome} placed a bear`);
        assert.equal(isSolid(screen.tiles[tile.row][tile.col]), false);
        for (const gap of gapCells(screen.gaps)) {
          assert.ok(Math.hypot(tile.col - gap.col, tile.row - gap.row) >= BEAR_CLEAR_TILES);
        }
        if (screen.entrance) {
          assert.ok(Math.hypot(tile.col - screen.entrance.col, tile.row - screen.entrance.row) >= BEAR_CLEAR_TILES);
        }
      }
    }
  }
  const tally = { grass: [0, 0], mountain: [0, 0], snow: [0, 0] };
  for (let seed = 1; seed <= 200; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = bearSpawns(world, seed);
    for (const [key, tile] of Object.entries(spawns)) {
      const [col, row] = key.split(',').map(Number);
      if (col === world.start.col && row === world.start.row) continue;
      const biome = world.screens[row][col].biome;
      if (BIOME_SPAWN[biome].bear === 0) {
        assert.equal(tile, null);
        continue;
      }
      const bucket = tally[biome];
      if (!bucket) continue;
      bucket[1] += 1;
      if (tile) bucket[0] += 1;
    }
  }
  for (const biome of ['grass', 'mountain', 'snow']) {
    const rate = tally[biome][0] / tally[biome][1];
    assert.ok(Math.abs(rate - BIOME_SPAWN[biome].bear) < 0.12, `${biome} bear rate ${rate}`);
  }
});

test('seeds 1 to 50 have a bear on every grid besides the start screen', () => {
  for (const budget of Object.keys(OVERWORLD_GRIDS).map(Number)) {
    for (let seed = 1; seed <= 50; seed += 1) {
      const world = generateOverworld(seed, budget);
      const spawns = bearSpawns(world, seed);
      const bears = Object.entries(spawns).filter(([, tile]) => tile);
      assert.ok(bears.length > 0, `budget ${budget} seed ${seed} has no bear`);
      const startKey = bearScreenKey(world.start.col, world.start.row);
      assert.equal(spawns[startKey], null);
    }
  }
});

test('a bear ignores the hero past 6 tiles and walks at 0.8', () => {
  const tiles = openGrass();
  const home = { x: 48, y: 80, ...idleBear() };
  const far = stepBear(home, { x: home.x + (BEAR_AGGRO_TILES + 0.25) * TILE, y: home.y }, 1, tiles);
  assert.equal(far, home);

  const hero = { x: home.x + 5 * TILE, y: home.y };
  const chased = stepBear(home, hero, 1, tiles);
  assert.equal(chased.phase, 'chase');
  assert.ok(Math.abs(chased.x - home.x - BEAR_TILES_PER_SECOND * TILE) < 0.05);

  const leashed = stepBear({ ...home, phase: 'chase' }, { x: home.x + (BEAR_LEASH_TILES + 0.25) * TILE, y: home.y }, 0.1, tiles);
  assert.equal(leashed.phase, 'idle');
});

test('a bear swipe winds up, locks facing, hits a 24px box, then recovers', () => {
  const tiles = openGrass();
  const home = { x: 48, y: 80, ...idleBear() };
  const closeHero = { x: home.x + BEAR_SWIPE_RANGE_TILES * TILE, y: home.y };
  const winding = stepBear(home, closeHero, 0.2, tiles);
  assert.equal(winding.phase, 'windup');
  assert.equal(winding.x, home.x);
  assert.equal(winding.facing, 'right');
  assert.deepEqual(bearRearOffset(winding), { x: -BEAR_REAR_PX, y: 0 });
  const held = stepBear(winding, { x: home.x - TILE * 3, y: home.y }, 0.2, tiles);
  assert.equal(held.phase, 'windup');
  assert.equal(held.facing, 'right');
  assert.equal(held.x, home.x);

  const swiping = stepBear({ ...winding, phaseTime: 0 }, closeHero, BEAR_WINDUP_SECONDS, tiles);
  assert.equal(swiping.phase, 'swipe');
  assert.equal(swiping.phaseTime, 0);
  assert.equal(swiping.facing, 'right');
  assert.equal(bearSwipeFrame(swiping), 0);
  assert.equal(bearSwipeFrame({ ...swiping, phaseTime: BEAR_SWIPE_FRAME_SECONDS }), 1);
  assert.equal(bearSwipeFrame({ ...swiping, phaseTime: BEAR_SWIPE_FRAME_SECONDS * 2 }), 2);
  const box = bearSwipeRect(swiping);
  const body = bodyRect(swiping.x, swiping.y);
  assert.deepEqual(box, {
    x: body.x + body.w,
    y: body.y + body.h / 2 - BEAR_SWIPE_SIZE / 2,
    w: BEAR_SWIPE_SIZE,
    h: BEAR_SWIPE_SIZE,
  });
  assert.equal(bearSwipeRect(winding), null);

  const recovering = stepBear(swiping, closeHero, BEAR_SWIPE_SECONDS, tiles);
  assert.equal(recovering.phase, 'recover');
  assert.equal(recovering.x, home.x);
  assert.deepEqual(bearRearOffset(recovering), { x: 0, y: 0 });
  const chasing = stepBear(recovering, closeHero, BEAR_RECOVER_SECONDS, tiles);
  assert.equal(chasing.phase, 'chase');
  assert.equal(chasing.x, home.x);
});

test('a bear stops at the screen edge instead of leaving through it', () => {
  const tiles = openGrass();
  const home = { x: 0, y: 80, ...idleBear(), phase: 'chase' };
  const next = stepBear(home, { x: -TILE * 4, y: 80 }, 2, tiles);
  assert.ok(next.x > -TILE);
  assert.ok(next.x + 2 >= 0);
});

test('a sword hit during the windup does not cancel it, and two hits kill', () => {
  const world = generateOverworld(1, 10);
  const found = bearScreen(world, 1);
  assert.ok(found);
  let state = beginOverworld(world, {
    seed: 1,
    screenCol: found.col,
    screenRow: found.row,
    x: found.tile.col * TILE,
    y: found.tile.row * TILE,
    facing: 'right',
  });
  const bear = state.bears[0];
  assert.equal(bear.hp, BEAR_HP);
  state = {
    ...state,
    bears: [{ ...bear, x: state.hero.x + TILE, y: state.hero.y, phase: 'windup', phaseTime: 0.05, facing: 'left' }],
  };
  const hit = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(hit.state.bears[0].phase, 'windup');
  assert.equal(hit.state.bears[0].hp, BEAR_HP - 1);
  assert.ok(hit.state.bears[0].phaseTime > 0.05);

  let fighting = beginOverworld(world, {
    seed: 1,
    screenCol: found.col,
    screenRow: found.row,
    x: 2 * TILE,
    y: 2 * TILE,
    facing: 'right',
  });
  for (let swing = 0; swing < BEAR_HP; swing += 1) {
    const live = fighting.bears[0];
    assert.ok(live);
    fighting = {
      ...fighting,
      hero: { ...fighting.hero, x: live.x - TILE, y: live.y, facing: 'right', swordFacing: 'right', swordWait: 0, swordLeft: 0, swordHit: false },
    };
    const swung = stepOverworld(world, fighting, { move: null, attack: true, usePotion: false }, 1 / 60);
    fighting = swung.state;
  }
  assert.equal(fighting.bears.length, 0);
  assert.ok(fighting.killed.includes(bearScreenKey(found.col, found.row)));
  assert.ok(fighting.ghosts.length === 1);
  assert.equal(fighting.ghosts[0].kind, 'bear');
  assert.equal(fighting.dust.length, 1);
  assert.equal(fighting.dust[0].motes.length, 6);
  assert.equal(soundIdFor({ type: 'enemy_died', kind: 'bear' }), 'bear_death');
});

test('killed bears stay dead across a screen change and a resume', () => {
  const found = bearWithWestGap();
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
  assert.equal(state.bears.length, 1);
  const spawnX = state.bears[0].x;
  const spawnY = state.bears[0].y;
  state = {
    ...state,
    bears: [{ ...state.bears[0], hp: 1, x: state.hero.x + TILE, y: state.hero.y }],
    hero: { ...state.hero, facing: 'right', swordFacing: 'right' },
  };
  const killed = stepOverworld(world, state, { move: null, attack: true, usePotion: false }, 1 / 60);
  assert.equal(killed.state.bears.length, 0);
  assert.ok(killed.state.killed.includes(key));

  const leaving = {
    ...killed.state,
    hero: { ...killed.state.hero, x: 0, y: found.gap * TILE, facing: 'left', swordLeft: 0, swordWait: 0 },
  };
  const left = stepOverworld(world, leaving, { move: { x: -1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(left.state.screenCol, found.col - 1);
  const back = stepOverworld(world, left.state, { move: { x: 1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(back.state.screenCol, found.col);
  assert.equal(back.state.screenRow, found.row);
  assert.equal(back.state.bears.length, 0);
  assert.ok(back.state.killed.includes(key));

  const resumed = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: 0,
    y: found.gap * TILE,
    killed: [key],
  });
  assert.equal(resumed.bears.length, 0);

  let living = beginOverworld(world, {
    seed: found.seed,
    screenCol: found.col,
    screenRow: found.row,
    x: 0,
    y: found.gap * TILE,
    facing: 'left',
  });
  const away = stepOverworld(world, living, { move: { x: -1, y: 0 }, attack: false, usePotion: false }, 0.25);
  const returned = stepOverworld(world, away.state, { move: { x: 1, y: 0 }, attack: false, usePotion: false }, 0.25);
  assert.equal(returned.state.bears.length, 1);
  assert.equal(returned.state.bears[0].x, spawnX);
  assert.equal(returned.state.bears[0].y, spawnY);
  assert.equal(returned.state.bears[0].hp, BEAR_HP);
});

test('a heart uses the monk drop, and a full hero does not take it', () => {
  let dropping = null;
  for (let seed = 1; seed <= 80 && !dropping; seed += 1) {
    const map = generateOverworld(seed, 10);
    const spot = bearScreen(map, seed);
    if (!spot) continue;
    let state = beginOverworld(map, {
      seed,
      screenCol: spot.col,
      screenRow: spot.row,
      x: 2 * TILE,
      y: 2 * TILE,
      facing: 'right',
    });
    const live = state.bears[0];
    state = {
      ...state,
      bears: [{ ...live, hp: 1, x: state.hero.x + TILE, y: state.hero.y }],
      hero: { ...state.hero, facing: 'right', swordFacing: 'right', hp: 5 },
    };
    const killed = stepOverworld(map, state, { move: null, attack: true, usePotion: false }, 1 / 60);
    if (killed.state.pickups.length === 1) dropping = killed;
  }
  assert.ok(dropping);
  const map = generateOverworld(dropping.state.seed, 10);
  const full = stepOverworld(
    map,
    {
      ...dropping.state,
      maxHearts: 5,
      hero: { ...dropping.state.hero, x: dropping.state.pickups[0].x, y: dropping.state.pickups[0].y, hp: 5, invuln: 0 },
    },
    IDLE,
    1 / 60,
  );
  assert.equal(full.state.hero.hp, 5);
  assert.equal(full.state.pickups.length, 1);

  const taking = stepOverworld(
    map,
    {
      ...dropping.state,
      maxHearts: 5,
      hero: { ...dropping.state.hero, x: dropping.state.pickups[0].x, y: dropping.state.pickups[0].y, hp: 4, invuln: 0 },
    },
    IDLE,
    1 / 60,
  );
  assert.equal(taking.state.hero.hp, 5);
  assert.equal(taking.state.pickups.length, 0);
  assert.ok(taking.events.some((event) => event && event.type === 'heart_pickup'));

  const aged = stepOverworld(map, dropping.state, IDLE, HEART_DROP_SECONDS);
  assert.equal(aged.state.pickups.length, 0);
});

test('the last heart plays the death pictures, then the hero returns with 3 hearts', () => {
  const world = generateOverworld(1, 10);
  const found = bearScreen(world, 1);
  const state = beginOverworld(world, {
    seed: 1,
    screenCol: found.col,
    screenRow: found.row,
    x: 3 * TILE,
    y: 3 * TILE,
  });
  const bear = state.bears[0];
  const overlapping = {
    ...state,
    hero: { ...state.hero, x: bear.x, y: bear.y, hp: 1 },
  };
  const hit = stepOverworld(world, overlapping, IDLE, 1 / 60);
  assert.equal(hit.state.phase, 'dying');
  assert.equal(hit.state.deathTime, 0);
  assert.ok(hit.events.includes('hurt'));
  assert.ok(hit.events.some((event) => event && event.type === 'hero_died'));
  assert.equal(hit.events.some((event) => event && event.type === 'hero_hurt'), false);
  const back = stepOverworld(world, hit.state, IDLE, 1.5);
  assert.equal(back.state.phase, 'play');
  assert.equal(back.state.hero.hp, RESPAWN_HP);
  assert.equal(back.state.hero.x, state.entry.x);
  assert.equal(back.state.hero.y, state.entry.y);
  assert.equal(back.state.bears.length, 1);
  assert.equal(back.state.bears[0].x, bear.x);
  assert.equal(back.state.bears[0].hp, BEAR_HP);
  assert.equal(back.state.dust.length, 0);
  assert.equal(back.state.ghosts.length, 0);
  assert.equal(back.state.bones, null);
});

test('an idle bear uses the still, and a walking bear uses the 3 fps strip', () => {
  assert.equal(frameAtDeath({ walk: 0, phase: 'idle' }, 'bear'), -1);
  assert.equal(frameAtDeath({ walk: BEAR_FRAME_SECONDS, phase: 'chase' }, 'bear'), 1);
  assert.equal(frameAtDeath({ walk: 1, phase: 'recover' }, 'bear'), -1);
  assert.equal(frameAtDeath({ walk: 0.25, phase: 'chase' }, 'monk'), 1);
  const dust = makeDust({ x: 0, y: 0, id: 'bear', facing: 'down', walk: 0, phase: 'idle' }, 'bear');
  assert.deepEqual(dust.motes.map((mote) => mote.color).slice(0, 2), dustColors('bear', 'down', -1));
  assert.deepEqual(dustColors('bear', 'down', -1), ['#885010', '#503000']);
  assert.deepEqual(dustColors('monk', 'down', 0), ['#008888', '#00fcfc']);
});

test('an idle overworld step keeps the same state', () => {
  const world = generateOverworld(1, 10);
  const state = beginOverworld(world, { seed: 1 });
  const next = stepOverworld(world, state, IDLE, 1 / 60);
  assert.equal(next.state, state);
});

test('a spawn too close to the entry is moved at least 4 tiles away', () => {
  const world = generateOverworld(1, 10);
  const found = bearScreen(world, 1);
  const entry = { x: found.tile.col * TILE, y: found.tile.row * TILE };
  const bear = bearForEntry(world, 1, found.col, found.row, entry, []);
  assert.ok(bear);
  assert.ok(bearDistance(bear.x, bear.y, entry.x, entry.y) >= BEAR_CLEAR_TILES);
});

/**
 * @param {import('./overworld.js').Overworld} world
 * @param {number} seed
 */
function bearScreen(world, seed) {
  const spawns = bearSpawns(world, seed);
  for (const [key, tile] of Object.entries(spawns)) {
    if (!tile) continue;
    const [col, row] = key.split(',').map(Number);
    return { col, row, tile, gap: world.screens[row][col].gaps.west };
  }
  return null;
}

function bearWithWestGap() {
  for (let seed = 1; seed <= 40; seed += 1) {
    const world = generateOverworld(seed, 10);
    const spawns = bearSpawns(world, seed);
    for (const [key, tile] of Object.entries(spawns)) {
      if (!tile) continue;
      const [col, row] = key.split(',').map(Number);
      const screen = world.screens[row][col];
      if (screen.gaps.west != null && col > 0) return { world, seed, col, row, tile, gap: screen.gaps.west };
    }
  }
  return null;
}

/**
 * @param {{ north: number | null, south: number | null, west: number | null, east: number | null }} gaps
 */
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

function idleBear() {
  return {
    id: 't',
    alive: true,
    hp: BEAR_HP,
    facing: 'down',
    walk: 0,
    flash: 0,
    phase: 'idle',
    phaseTime: 0,
  };
}
