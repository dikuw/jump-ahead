// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { ROOMS, START_TILES } from '../content/rooms.js';
import { SOUND_FILES, heroHurtAllowed, soundIdFor } from '../content/sounds.js';
import { ART_SCALES, isSolid, nearestArtScale } from '../content/tiles.js';
import { COLS, ROWS, TILE, playfieldScale } from './constants.js';
import { bodyRect, knockback, rectsOverlap } from './combat.js';
import { HITBOX, moveBody, overlapsSolid } from './collision.js';
import { ARCHIVIST_HP, INK_TILES_PER_SECOND, MONK_AGGRO_TILES, assignEnemyRoles, createMonk } from './enemies.js';
import { facingFromVector, stickVector } from './input.js';
import { advance, createClock, STEP_MS } from './loop.js';
import { MAX_HP, START_HEARTS, createSliceHero, stepSliceHero, TILES_PER_SECOND } from './sliceHero.js';
import { DUST_CAP, capDust, makeDust } from './dust.js';
import { MAIDEN_COL, MAIDEN_LINES, MAIDEN_ROW, finishTitle } from './maiden.js';
import { parseSliceResume } from './sliceSave.js';
import { createWorld, stepWorld } from './sliceWorld.js';
import { SLICE_BEATS, nextSliceBeat, sliceBeatById } from '../content/sliceBeats.js';
import { createRunState, nextBeat, recordBeat } from '../engine/director.js';

const OPEN = [
  ['wall', 'wall', 'wall', 'wall', 'wall'],
  ['wall', 'floor', 'floor', 'floor', 'wall'],
  ['wall', 'floor', 'floor', 'floor', 'wall'],
  ['wall', 'floor', 'floor', 'floor', 'wall'],
  ['wall', 'wall', 'wall', 'wall', 'wall'],
];

test('playfield scale is floor(screenWidthPx / (COLS * TILE))', () => {
  assert.equal(COLS, 12);
  assert.equal(ROWS, 12);
  assert.deepEqual(ART_SCALES, [5, 6]);
  const unit = COLS * TILE;
  assert.equal(playfieldScale(393 * 3), 6);
  assert.equal(playfieldScale(unit * 6), 6);
  assert.equal(playfieldScale(unit * 6 + 10), 6);
  assert.equal(playfieldScale(unit * 5), 5);
  assert.equal(playfieldScale(375 * 2), 3);
  assert.equal(nearestArtScale(6), 6);
  assert.equal(nearestArtScale(5), 5);
  assert.equal(nearestArtScale(3), 5);
  assert.equal(nearestArtScale(4), 5);
  assert.equal(nearestArtScale(7), 6);
});

test('water and sealed doors are solid', () => {
  assert.equal(isSolid('wall'), true);
  assert.equal(isSolid('pillar'), true);
  assert.equal(isSolid('water'), true);
  assert.equal(isSolid('doorLocked'), true);
  assert.equal(isSolid('doorSealed'), true);
  assert.equal(isSolid('doorOpen'), false);
  assert.equal(isSolid('floor'), false);
  assert.equal(isSolid('chest'), true);
  assert.equal(isSolid('chestOpen'), true);
  assert.equal(isSolid('sign'), true);
  assert.equal(isSolid('campfire'), true);
});

test('the hitbox is three quarters of a tile and may overlap a wall by the margin', () => {
  const inset = (TILE - HITBOX) / 2;
  assert.equal(overlapsSolid(TILE, TILE, OPEN), false);
  assert.equal(overlapsSolid(TILE - inset, TILE, OPEN), false);
  assert.equal(overlapsSolid(TILE - inset - 1, TILE, OPEN), true);
});

test('a blocked axis is dropped and the other axis slides', () => {
  const startX = TILE;
  const startY = TILE;
  const intoWall = moveBody(startX, startY, -8, 10, OPEN);
  assert.equal(intoWall.x, startX);
  assert.equal(intoWall.y, startY + 10);
  assert.equal(overlapsSolid(intoWall.x, intoWall.y, OPEN), false);
});

test('one second of walking covers four tiles and stops on a wall', () => {
  const spawn = ROOMS.start.spawn;
  let hero = createSliceHero(spawn);
  const dt = 1 / 60;
  for (let i = 0; i < 60; i += 1) hero = stepSliceHero(hero, { x: 1, y: 0 }, dt);
  const moved = hero.x - spawn.col * TILE;
  assert.ok(Math.abs(moved - TILES_PER_SECOND * TILE) < 0.01);
  assert.equal(hero.facing, 'right');

  for (let i = 0; i < 180; i += 1) hero = stepSliceHero(hero, { x: 0, y: 1 }, dt);
  assert.equal(overlapsSolid(hero.x, hero.y, START_TILES), false);
  assert.ok(hero.y > spawn.row * TILE);
  assert.ok(hero.y < (ROWS - 1) * TILE);
  const released = stepSliceHero(hero, { x: 0, y: 0 }, dt);
  assert.equal(released.facing, 'down');
  assert.equal(released, hero);
});

test('a diagonal covers the same distance and slides along a wall', () => {
  const start = createSliceHero({ col: 1, row: 1 });
  const dt = 1 / 60;
  const cardinal = stepSliceHero(start, { x: 1, y: 0 }, dt, OPEN);
  const diagonal = stepSliceHero(
    start,
    { x: Math.SQRT1_2, y: Math.SQRT1_2 },
    dt,
    OPEN,
  );
  const cardinalDist = cardinal.x - start.x;
  const diagonalDist = Math.hypot(diagonal.x - start.x, diagonal.y - start.y);
  assert.ok(Math.abs(cardinalDist - TILES_PER_SECOND * TILE * dt) < 1e-9);
  assert.ok(Math.abs(cardinalDist - diagonalDist) < 1e-9);
  assert.equal(diagonal.facing, 'right');

  const along = stepSliceHero(start, { x: Math.SQRT1_2, y: -1 }, 0.2, OPEN);
  assert.equal(along.y, start.y);
  assert.ok(along.x > start.x);
  assert.equal(overlapsSolid(along.x, along.y, OPEN), false);
});

test('the fixed step runs at 60Hz and drops a long hitch', () => {
  const clock = createClock();
  let steps = 0;
  advance(clock, 0, () => {
    steps += 1;
  });
  assert.equal(steps, 0);
  const ran = advance(clock, 50, () => {
    steps += 1;
  });
  assert.equal(ran, 3);
  assert.ok(Math.abs(clock.acc) < 1e-6);
  const hitch = advance(clock, 50 + 500, () => {
    steps += 1;
  });
  assert.equal(hitch, 5);
  assert.ok(clock.acc < STEP_MS);
});

test('the stick maps an offset to a 0..1 vector and a cardinal facing', () => {
  const radius = 100;
  const dead = stickVector(10, 4, radius);
  assert.deepEqual(dead, { x: 0, y: 0 });
  assert.equal(facingFromVector(dead.x, dead.y, 'left'), 'left');

  const full = stickVector(60, 0, radius);
  assert.deepEqual(full, { x: 1, y: 0 });
  assert.equal(facingFromVector(full.x, full.y, 'down'), 'right');

  const diagonal = stickVector(80, 80, radius);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assert.equal(facingFromVector(diagonal.x, diagonal.y, 'up'), 'right');
  assert.equal(facingFromVector(-0.2, -0.9, 'right'), 'up');
});

function play(hero, monks, input, dt = 1 / 60) {
  return stepWorld({ hero, monks, phase: 'play', fade: 0, deaths: 0 }, input, dt, OPEN);
}

test('the sword hits once, ahead of the hero, then waits out its cooldown', () => {
  const idle = { move: { x: 0, y: 0 }, attack: false };
  const swing = { move: { x: 0, y: 0 }, attack: true };
  const facing = { ...createSliceHero({ col: 1, row: 1 }), facing: 'right' };
  let result = play(facing, [createMonk(TILE * 2, TILE)], swing);
  assert.ok(result.events.includes('swing'));
  assert.equal(result.world.monks[0].hp, 1);
  assert.ok(result.world.monks[0].x > 32);
  result = play(result.world.hero, result.world.monks, swing);
  assert.equal(result.world.monks[0].hp, 1);
  result = play(result.world.hero, result.world.monks, idle, 0.4);
  result = play(result.world.hero, result.world.monks, swing);
  assert.equal(result.world.monks[0].hp, 0);
  assert.equal(result.world.monks[0].alive, false);

  const missed = play(
    { ...createSliceHero({ col: 2, row: 1 }), facing: 'right' },
    [createMonk(TILE, TILE)],
    swing,
  );
  assert.equal(missed.world.monks[0].hp, 2);

  const moving = play(facing, [createMonk(TILE * 2, TILE)], { move: { x: 1, y: 0 }, attack: true });
  assert.ok(moving.world.hero.x > facing.x);
  assert.equal(moving.world.hero.swordFacing, 'right');
  assert.equal(moving.world.monks[0].hp, 1);
  const stillMoving = play(moving.world.hero, moving.world.monks, {
    move: { x: 0, y: -1 },
    attack: true,
  });
  assert.ok(stillMoving.world.hero.y < moving.world.hero.y);
  assert.equal(stillMoving.world.hero.facing, 'up');
  assert.equal(stillMoving.world.hero.swordFacing, 'right');
  assert.equal(stillMoving.world.monks[0].hp, 1);
});

test('contact costs a heart, knockback stops on a wall, and death restores three hearts', () => {
  const idle = { move: { x: 0, y: 0 }, attack: false };
  const hit = play(createSliceHero({ col: 1, row: 1 }), [createMonk(TILE, TILE)], idle);
  assert.equal(hit.world.hero.hp, START_HEARTS - 1);
  assert.ok(hit.events.includes('hurt'));
  const overlapped = play(
    { ...hit.world.hero, x: TILE, y: TILE },
    [createMonk(TILE, TILE)],
    idle,
  );
  assert.equal(overlapped.world.hero.hp, START_HEARTS - 1);

  const stopped = knockback(TILE, TILE, 'left', OPEN);
  assert.equal(overlapsSolid(stopped.x, stopped.y, OPEN), false);
  assert.ok(stopped.x < TILE);

  const dying = play({ ...createSliceHero({ col: 1, row: 1 }), hp: 1 }, [createMonk(TILE, TILE)], idle);
  assert.equal(dying.world.phase, 'dying');
  assert.equal(dying.world.hero.hp, 0);
  const named = { ...dying.world, roomName: 'combat_a', rng: () => 0 };
  const fading = stepWorld(named, idle, 1.5);
  assert.equal(fading.world.phase, 'fadeOut');
  const restored = stepWorld(fading.world, idle, 0.35);
  const spawn = ROOMS.combat_a.spawn;
  const monk = ROOMS.combat_a.monks[0];
  const door = ROOMS.combat_a.door;
  assert.equal(restored.world.phase, 'fadeIn');
  assert.equal(restored.world.roomName, 'combat_a');
  assert.equal(restored.world.hero.hp, 3);
  assert.equal(restored.world.hero.x, spawn.col * TILE);
  assert.equal(restored.world.hero.y, spawn.row * TILE);
  assert.equal(restored.world.deaths, 1);
  assert.equal(restored.world.sealed, false);
  assert.equal(restored.world.monks[0].hp, 2);
  assert.equal(restored.world.monks[0].x, monk.col * TILE);
  assert.equal(restored.world.bossDeaths, 0);
  assert.deepEqual(restored.world.bossHpAtEachDeath, []);
  assert.equal(restored.world.monks[0].alive, true);
  assert.equal(restored.world.tiles[door.row][door.col], 'doorLocked');
});

test('the monk chases inside four tiles and stands outside them', () => {
  const dt = 1;
  const home = TILE;
  const near = stepWorld(
    {
      hero: { ...createSliceHero({ col: 1, row: 1 }), x: home + MONK_AGGRO_TILES * TILE, y: home },
      monks: [createMonk(home, home)],
      phase: 'play',
      fade: 0,
      deaths: 0,
    },
    { move: { x: 0, y: 0 }, attack: false },
    dt,
    OPEN,
  );
  assert.ok(near.world.monks[0].x > home);

  const far = stepWorld(
    {
      hero: { ...createSliceHero({ col: 1, row: 1 }), x: home + MONK_AGGRO_TILES * TILE + 1, y: home },
      monks: [createMonk(home, home)],
      phase: 'play',
      fade: 0,
      deaths: 0,
    },
    { move: { x: 0, y: 0 }, attack: false },
    dt,
    OPEN,
  );
  assert.equal(far.world.monks[0].x, home);
});

const idle = { move: { x: 0, y: 0 }, attack: false };

test('the entry seals after the hero leaves it and blocks the way back', () => {
  let world = createWorld();
  const spawn = ROOMS.start.spawn;
  assert.equal(world.tiles[spawn.row][spawn.col], 'floor');
  const dt = 1 / 60;
  for (let i = 0; i < 40; i += 1) {
    world = stepWorld(world, { move: { x: 1, y: 0 }, attack: false }, dt).world;
  }
  assert.equal(world.sealed, true);
  assert.equal(world.tiles[spawn.row][spawn.col], 'wall');
  const x = world.hero.x;
  for (let i = 0; i < 90; i += 1) {
    world = stepWorld(world, { move: { x: -1, y: 0 }, attack: false }, dt).world;
  }
  assert.ok(world.hero.x >= TILE - 2);
  assert.ok(world.hero.x < x);
});

test('the forward door stays locked until every monk is dead', () => {
  const world = createWorld({ roomName: 'combat_a' });
  const door = ROOMS.combat_a.door;
  assert.equal(world.tiles[door.row][door.col], 'doorLocked');
  const parked = stepWorld(
    { ...world, hero: { ...world.hero, x: door.col * TILE, y: door.row * TILE } },
    idle,
    1 / 60,
  );
  assert.equal(parked.world.phase, 'play');
  assert.equal(parked.world.tiles[door.row][door.col], 'doorLocked');
  const open = stepWorld(
    { ...world, monks: world.monks.map((monk) => ({ ...monk, hp: 0, alive: false })) },
    idle,
    1 / 60,
  );
  assert.equal(open.world.phase, 'play');
  assert.equal(open.world.tiles[door.row][door.col], 'doorOpen');
});

test('an open door fades into the next room and ignores input during the fade', () => {
  const start = createWorld({ rng: () => 0 });
  const door = ROOMS.start.door;
  assert.equal(start.tiles[door.row][door.col], 'doorOpen');
  const entered = stepWorld(
    { ...start, hero: { ...start.hero, x: door.col * TILE, y: door.row * TILE } },
    { move: { x: 1, y: 0 }, attack: true },
    1 / 60,
  );
  assert.equal(entered.world.phase, 'roomOut');
  const during = stepWorld(entered.world, { move: { x: 1, y: 0 }, attack: true }, 0.05);
  assert.equal(during.world.phase, 'roomOut');
  assert.equal(during.world.hero.x, entered.world.hero.x);
  assert.equal(during.events.length, 0);
  const swapped = stepWorld(
    during.world,
    { move: { x: 1, y: 0 }, attack: true, nextRoom: 'combat_a' },
    0.1,
  );
  assert.equal(swapped.world.phase, 'roomIn');
  assert.equal(swapped.world.roomName, 'combat_a');
  assert.equal(swapped.world.hero.x, ROOMS.combat_a.spawn.col * TILE);
  assert.equal(swapped.world.hero.y, ROOMS.combat_a.spawn.row * TILE);
  assert.equal(swapped.world.hero.hp, START_HEARTS);
  assert.equal(swapped.world.sealed, false);
  assert.equal(swapped.world.tiles[ROOMS.combat_a.door.row][ROOMS.combat_a.door.col], 'doorLocked');
  const arrived = stepWorld(swapped.world, { move: { x: 1, y: 0 }, attack: true }, 0.15);
  assert.equal(arrived.world.phase, 'play');
  assert.equal(arrived.world.hero.x, swapped.world.hero.x);
  assert.equal(arrived.world.hero.swordLeft, 0);

  const nextDoor = ROOMS.combat_a.door;
  const left = stepWorld(
    {
      ...arrived.world,
      monks: arrived.world.monks.map((monk) => ({ ...monk, hp: 0, alive: false })),
      hero: { ...arrived.world.hero, x: nextDoor.col * TILE, y: nextDoor.row * TILE },
    },
    idle,
    1 / 60,
  );
  assert.equal(left.world.phase, 'roomOut');
  const waiting = stepWorld(left.world, idle, 0.15);
  assert.equal(waiting.world.phase, 'roomOut');
  assert.equal(waiting.world.roomName, 'combat_a');
  const again = stepWorld(waiting.world, { ...idle, nextRoom: 'chest' }, 0);
  assert.equal(again.world.roomName, 'chest');
  assert.notEqual(again.world.roomName, 'combat_a');
});

test('fractional minutes reach the director, and wrap-up reserves the warden then the exit', () => {
  let state = createRunState(10, 1);
  const start = nextBeat(state, { beats: SLICE_BEATS });
  assert.equal(start && start.room, 'start');
  state = recordBeat(state, /** @type {NonNullable<typeof start>} */ (start), 0.4, 0);
  assert.equal(state.elapsedMinutes, 0.4);
  state = { ...state, forceFinale: true };
  const boss = nextBeat(state, { beats: SLICE_BEATS });
  assert.equal(boss && sliceBeatById(boss.id)?.room, 'boss');
  state = recordBeat(state, /** @type {NonNullable<typeof boss>} */ (boss), 1.5, 0);
  const exit = nextBeat(state, { beats: SLICE_BEATS });
  assert.equal(exit && sliceBeatById(exit.id)?.room, 'exit');
  state = recordBeat(state, /** @type {NonNullable<typeof exit>} */ (exit), 0.5, 0);
  assert.equal(nextBeat(state, { beats: SLICE_BEATS }), null);
  const maiden = nextSliceBeat(state);
  assert.equal(maiden && maiden.room, 'maiden');
  assert.equal(maiden && maiden.minMinutes, 0.2);
  assert.equal(maiden && maiden.typicalMinutes, 0.3);
  assert.equal(maiden && maiden.maxMinutes, 0.5);
  state = recordBeat(state, /** @type {NonNullable<typeof maiden>} */ (maiden), 0.3, 0);
  assert.equal(nextSliceBeat(state), null);
});

test('a slice room is not played twice in a row, and combat rooms are all seen before one repeats', () => {
  let state = createRunState(10, 7);
  /** @type {Set<string>} */
  const seenCombat = new Set();
  let lastRoom = '';
  let repeated = false;
  for (let guard = 0; guard < 40; guard += 1) {
    const beat = nextSliceBeat(state);
    assert.ok(beat);
    assert.notEqual(beat.room, lastRoom);
    if (beat.type === 'combat') {
      if (seenCombat.has(beat.room)) {
        assert.equal(seenCombat.size, 9);
        repeated = true;
        break;
      }
      seenCombat.add(beat.room);
    }
    state = recordBeat(state, beat, beat.typicalMinutes, 0);
    lastRoom = beat.room;
  }
  assert.equal(seenCombat.size, 9);
  assert.equal(repeated, true);
});

test('potions heal, monk hearts drop, and both follow the room', () => {
  const idle = { move: { x: 0, y: 0 }, attack: false };
  const chest = createWorld({ roomName: 'chest' });
  const spot = ROOMS.chest.chests[0];
  const facing = {
    ...chest.hero,
    x: (spot.col - 1) * TILE,
    y: spot.row * TILE,
    facing: 'right',
    hp: 2,
  };
  const capped = stepWorld(
    { ...chest, hero: facing, potions: 2, potionsFound: 2 },
    { ...idle, interact: true },
    1 / 60,
  );
  assert.equal(capped.world.lootTaken, true);
  assert.equal(capped.world.potions, 2);
  assert.equal(capped.world.potionsFound, 2);
  assert.equal(capped.world.tiles[spot.row][spot.col], 'chestOpen');

  const boss = createWorld({ roomName: 'boss', rng: () => 0 });
  const drank = stepWorld(
    { ...boss, maxHearts: MAX_HP, potions: 1, hero: { ...boss.hero, hp: 3 } },
    { move: { x: 1, y: 0 }, attack: false, usePotion: true },
    1 / 60,
  );
  assert.equal(drank.world.potions, 0);
  assert.equal(drank.world.potionsUsed, 1);
  assert.equal(drank.world.hero.hp, 5);
  assert.ok(drank.world.hero.x > boss.hero.x);
  assert.equal(drank.world.boss && drank.world.boss.alive, true);
  assert.ok(drank.events.includes('potion'));
  assert.equal(drank.world.pickups.length, 0);

  const full = stepWorld(
    { ...boss, maxHearts: MAX_HP, potions: 1, hero: { ...boss.hero, hp: MAX_HP } },
    { ...idle, usePotion: true },
    1 / 60,
  );
  assert.equal(full.world.potions, 1);
  assert.equal(full.world.potionsUsed, 0);
  assert.equal(full.world.hero.hp, MAX_HP);
  assert.equal(full.events.includes('potion'), false);

  const topped = stepWorld(
    { ...boss, maxHearts: MAX_HP, potions: 1, hero: { ...boss.hero, hp: 4 } },
    { ...idle, usePotion: true },
    1 / 60,
  );
  assert.equal(topped.world.hero.hp, MAX_HP);
  assert.equal(topped.world.potions, 0);

  const fight = createWorld({ roomName: 'combat_a', rng: () => 0 });
  const monk = fight.monks[0];
  const struck = stepWorld(
    {
      ...fight,
      hero: { ...fight.hero, x: monk.x - TILE, y: monk.y, facing: 'right', hp: 4 },
      monks: fight.monks.map((item, index) => (index === 0 ? { ...item, hp: 1 } : item)),
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(struck.world.monks[0].alive, false);
  assert.equal(struck.world.pickups.length, 1);
  const drop = struck.world.pickups[0];
  assert.equal(drop.x, struck.world.monks[0].x);
  assert.equal(drop.y, struck.world.monks[0].y);

  const missed = stepWorld(
    {
      ...fight,
      rng: () => 1,
      hero: { ...fight.hero, x: monk.x - TILE, y: monk.y, facing: 'right' },
      monks: fight.monks.map((item, index) => (index === 0 ? { ...item, hp: 1 } : item)),
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(missed.world.monks[0].alive, false);
  assert.equal(missed.world.pickups.length, 0);

  const warden = ROOMS.boss.bosses[0];
  const bossKill = stepWorld(
    {
      ...boss,
      rng: () => 0,
      hero: { ...boss.hero, x: (warden.col - 1) * TILE, y: warden.row * TILE, facing: 'right' },
      boss: boss.boss && { ...boss.boss, hp: 1 },
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(bossKill.world.boss && bossKill.world.boss.alive, false);
  assert.equal(bossKill.world.pickups.length, 0);

  const waiting = stepWorld(
    {
      ...struck.world,
      maxHearts: MAX_HP,
      hero: { ...struck.world.hero, x: drop.x, y: drop.y, hp: MAX_HP },
    },
    idle,
    1 / 60,
  );
  assert.equal(waiting.world.hero.hp, MAX_HP);
  assert.equal(waiting.world.pickups.length, 1);

  const picked = stepWorld(
    { ...waiting.world, hero: { ...waiting.world.hero, hp: 4 } },
    idle,
    1 / 60,
  );
  assert.equal(picked.world.hero.hp, 5);
  assert.equal(picked.world.pickups.length, 0);
  assert.equal(picked.world.heartsPickedUp, 1);

  const aging = stepWorld(
    {
      ...fight,
      monks: fight.monks.map((item) => ({ ...item, hp: 0, alive: false })),
      pickups: [{ x: 0, y: 0, age: 0 }],
      hero: { ...fight.hero, hp: MAX_HP },
    },
    idle,
    7.9,
  );
  assert.equal(aging.world.pickups.length, 1);
  const gone = stepWorld(aging.world, idle, 0.1);
  assert.equal(gone.world.pickups.length, 0);

  const door = ROOMS.combat_a.door;
  const leaving = stepWorld(
    {
      ...fight,
      potions: 1,
      monks: fight.monks.map((item) => ({ ...item, hp: 0, alive: false })),
      pickups: [{ x: TILE, y: TILE, age: 1 }],
      hero: { ...fight.hero, x: door.col * TILE, y: door.row * TILE, hp: 4 },
    },
    idle,
    1 / 60,
  );
  assert.equal(leaving.world.phase, 'roomOut');
  assert.equal(leaving.world.pickups.length, 0);
  assert.equal(leaving.world.potions, 1);

  const dying = stepWorld(
    {
      ...fight,
      potions: 2,
      pickups: [{ x: TILE, y: TILE, age: 1 }],
      hero: { ...fight.hero, x: monk.x, y: monk.y, hp: 1 },
    },
    idle,
    1 / 60,
  );
  assert.equal(dying.world.phase, 'dying');
  const fading = stepWorld(dying.world, idle, 1.5);
  assert.equal(fading.world.phase, 'fadeOut');
  const respawned = stepWorld(fading.world, idle, 0.35);
  assert.equal(respawned.world.phase, 'fadeIn');
  assert.equal(respawned.world.hero.hp, 3);
  assert.equal(respawned.world.potions, 2);
  assert.equal(respawned.world.pickups.length, 0);
});

test('a chest opens once, a sign speaks, and a campfire restores hearts', () => {
  const chest = createWorld({ roomName: 'chest' });
  const spot = ROOMS.chest.chests[0];
  const facing = {
    ...chest.hero,
    x: (spot.col - 1) * TILE,
    y: spot.row * TILE,
    facing: 'right',
    hp: 2,
  };
  assert.equal(chest.tiles[spot.row][spot.col], 'chest');
  const opened = stepWorld({ ...chest, hero: facing }, { ...idle, interact: true }, 1 / 60);
  assert.equal(opened.world.lootTaken, true);
  assert.equal(opened.world.potions, 1);
  assert.equal(opened.world.potionsFound, 1);
  assert.equal(opened.world.tiles[spot.row][spot.col], 'chestOpen');
  const again = stepWorld(opened.world, { ...idle, interact: true }, 1 / 60);
  assert.equal(again.world.lootTaken, true);
  assert.equal(again.world.potions, 1);
  assert.equal(again.world.potionsFound, 1);

  const start = createWorld();
  const sign = ROOMS.start.signs[0];
  const reader = {
    ...start.hero,
    x: (sign.col - 1) * TILE,
    y: sign.row * TILE,
    facing: 'right',
  };
  const read = stepWorld({ ...start, hero: reader }, { ...idle, interact: true }, 1 / 60);
  assert.equal(read.world.sign, ROOMS.start.signs[0].text);
  const dismissed = stepWorld(read.world, { ...idle, dismiss: true }, 1 / 60);
  assert.equal(dismissed.world.sign, null);

  const fire = createWorld({ roomName: 'campfire' });
  const camp = ROOMS.campfire.campfires[0];
  let holder = {
    ...fire,
    hero: { ...fire.hero, x: camp.col * TILE, y: (camp.row + 1) * TILE, facing: 'up', hp: 1 },
  };
  for (let i = 0; i < 60; i += 1) {
    holder = stepWorld(holder, { ...idle, interactHeld: true }, 1 / 60).world;
  }
  assert.equal(holder.hero.hp, 1);
  for (let i = 0; i < 60; i += 1) {
    holder = stepWorld(holder, { ...idle, interactHeld: true }, 1 / 60).world;
  }
  assert.equal(holder.hero.hp, START_HEARTS);
  const dropped = stepWorld(
    { ...holder, hero: { ...holder.hero, hp: 1 }, campfireHold: 0.4 },
    idle,
    1 / 60,
  );
  assert.equal(dropped.world.campfireHold, 0);
  assert.equal(dropped.world.hero.hp, 1);
});

test('a death in the boss room keeps the warden hp and resets the rest', () => {
  const idleInput = { move: { x: 0, y: 0 }, attack: false };
  const spawned = createWorld({ roomName: 'boss', rng: () => 0 });
  const home = spawned.boss;
  assert.ok(home);
  const damaged = {
    ...spawned,
    phase: 'fadeOut',
    fade: 0,
    hero: { ...spawned.hero, hp: 0 },
    boss: { ...home, hp: 5, phase: 'dash', phaseTime: 0.2, shotTime: 2, x: home.x + TILE * 3, y: home.y + TILE },
    shot: { x: TILE, y: TILE, vx: 1, vy: 0 },
  };
  const restored = stepWorld(damaged, idleInput, 0.35);
  const spawn = ROOMS.boss.bosses[0];
  const door = ROOMS.boss.door;
  assert.equal(restored.world.phase, 'fadeIn');
  assert.equal(restored.world.hero.hp, 3);
  assert.equal(restored.world.hero.x, ROOMS.boss.spawn.col * TILE);
  assert.equal(restored.world.hero.y, ROOMS.boss.spawn.row * TILE);
  assert.equal(restored.world.deaths, 1);
  assert.equal(restored.world.bossDeaths, 1);
  assert.deepEqual(restored.world.bossHpAtEachDeath, [5]);
  assert.equal(restored.world.boss && restored.world.boss.hp, 5);
  assert.equal(restored.world.boss && restored.world.boss.alive, true);
  assert.equal(restored.world.boss && restored.world.boss.x, spawn.col * TILE);
  assert.equal(restored.world.boss && restored.world.boss.y, spawn.row * TILE);
  assert.equal(restored.world.boss && restored.world.boss.phase, 'idle');
  assert.equal(restored.world.boss && restored.world.boss.phaseTime, 0);
  assert.equal(restored.world.boss && restored.world.boss.shotTime, 0);
  assert.equal(restored.world.shot, null);
  assert.equal(restored.world.tiles[door.row][door.col], 'doorLocked');

  const playing = stepWorld(restored.world, idleInput, 0.35);
  assert.equal(playing.world.phase, 'play');
  const waited = stepWorld(playing.world, idleInput, 1);
  assert.equal(waited.world.boss && waited.world.boss.hp, 5);

  const again = stepWorld(
    {
      ...waited.world,
      phase: 'fadeOut',
      fade: 0,
      hero: { ...waited.world.hero, hp: 0 },
      shot: { x: 0, y: 0, vx: 1, vy: 0 },
    },
    idleInput,
    0.35,
  );
  assert.equal(again.world.boss && again.world.boss.hp, 5);
  assert.equal(again.world.boss && again.world.boss.x, spawn.col * TILE);
  assert.equal(again.world.bossDeaths, 2);
  assert.deepEqual(again.world.bossHpAtEachDeath, [5, 5]);
  assert.equal(again.world.shot, null);

  const finished = {
    ...spawned,
    phase: 'fadeOut',
    fade: 0,
    hero: { ...spawned.hero, hp: 0 },
    boss: home && { ...home, hp: 0, alive: false },
    bossDeaths: 0,
    bossHpAtEachDeath: [],
  };
  const afterWin = stepWorld(finished, idleInput, 0.35);
  assert.equal(afterWin.world.boss && afterWin.world.boss.hp, 0);
  assert.equal(afterWin.world.boss && afterWin.world.boss.alive, false);
  assert.equal(afterWin.world.bossDeaths, 0);
  assert.equal(afterWin.world.tiles[door.row][door.col], 'doorOpen');
});

test('the warden lunges, throws one shot, and opens the door at 0 hp', () => {
  let world = createWorld({ roomName: 'boss' });
  const door = ROOMS.boss.door;
  assert.equal(world.tiles[door.row][door.col], 'doorLocked');
  assert.equal(world.boss && world.boss.hp, 8);
  const home = world.boss;
  world = {
    ...world,
    hero: { ...world.hero, x: home.x + TILE * 3, y: home.y },
  };
  const dt = 1 / 60;
  for (let i = 0; i < 3 * 60; i += 1) world = stepWorld(world, idle, dt).world;
  assert.equal(world.boss && world.boss.phase, 'telegraph');
  for (let i = 0; i < 30; i += 1) world = stepWorld(world, idle, dt).world;
  assert.equal(world.boss && world.boss.phase, 'dash');
  assert.ok(world.boss && world.boss.dashX > 0);
  const before = world.boss.x;
  world = stepWorld(world, idle, dt).world;
  assert.ok(world.boss && world.boss.x > before);
  for (let i = 0; i < 24; i += 1) world = stepWorld(world, idle, dt).world;
  assert.equal(world.boss && world.boss.phase, 'recover');
  const parked = world.boss.x;
  world = stepWorld(world, idle, dt).world;
  assert.equal(world.boss && world.boss.x, parked);

  const armed = createWorld({ roomName: 'boss' });
  const ready = stepWorld(
    {
      ...armed,
      boss: armed.boss && { ...armed.boss, phase: 'recover', phaseTime: 0, shotTime: 2.5 - dt },
      hero: armed.boss ? { ...armed.hero, x: armed.boss.x + TILE * 4, y: armed.boss.y } : armed.hero,
    },
    idle,
    dt,
  );
  assert.ok(ready.world.shot);
  const flown = stepWorld(ready.world, idle, dt);
  assert.ok(ready.world.shot && flown.world.shot && flown.world.shot.x > ready.world.shot.x);

  const blocked = createWorld({ roomName: 'boss' });
  const gone = stepWorld(
    {
      ...blocked,
      shot: { x: 0, y: TILE * 5, vx: -80, vy: 0 },
      boss: blocked.boss && { ...blocked.boss, phase: 'recover', phaseTime: 0, shotTime: 0 },
    },
    idle,
    dt,
  );
  assert.equal(gone.world.shot, null);

  const room = createWorld({ roomName: 'boss' });
  const killed = stepWorld(
    {
      ...room,
      boss: room.boss && { ...room.boss, x: room.hero.x + TILE, y: room.hero.y, hp: 1, phase: 'recover', phaseTime: 0, shotTime: 0 },
      hero: { ...room.hero, facing: 'right', swordLeft: 0.1, swordHit: false, swordFacing: 'right' },
    },
    idle,
    dt,
  );
  assert.equal(killed.world.boss && killed.world.boss.alive, false);
  assert.equal(killed.world.tiles[door.row][door.col], 'doorOpen');
});

test('the exit door leads to the maiden room and wrap-up skips to the boss', () => {
  const exit = createWorld({ roomName: 'exit' });
  const door = ROOMS.exit.door;
  assert.equal(exit.tiles[door.row][door.col], 'doorOpen');
  const done = stepWorld(
    { ...exit, hero: { ...exit.hero, x: door.col * TILE, y: door.row * TILE } },
    idle,
    1 / 60,
  );
  assert.equal(done.world.runComplete, false);
  assert.equal(done.world.phase, 'roomOut');
  const maiden = stepWorld(done.world, { ...idle, nextRoom: 'maiden' }, 0.15);
  assert.equal(maiden.world.roomName, 'maiden');
  assert.equal(maiden.world.runComplete, false);

  const camp = createWorld({ roomName: 'campfire' });
  const left = stepWorld(
    {
      ...camp,
      wrapUp: true,
      hero: { ...camp.hero, x: ROOMS.campfire.door.col * TILE, y: ROOMS.campfire.door.row * TILE },
    },
    idle,
    1 / 60,
  );
  assert.equal(left.world.phase, 'roomOut');
  const boss = stepWorld(left.world, { ...idle, nextRoom: 'boss' }, 0.15);
  assert.equal(boss.world.roomName, 'boss');
});

test('the maiden blocks the hero, and the rescue text ends the run', () => {
  const room = createWorld({ roomName: 'maiden' });
  assert.equal(room.tiles.flat().includes('pillar'), false);
  assert.equal(room.monks.length, 0);
  assert.equal(room.boss, null);
  const beside = {
    ...room.hero,
    x: (MAIDEN_COL - 1) * TILE,
    y: MAIDEN_ROW * TILE,
    facing: 'right',
  };
  let blocked = stepWorld({ ...room, hero: beside }, { move: { x: 1, y: 0 }, attack: false }, 1 / 60);
  for (let step = 0; step < 60; step += 1) {
    blocked = stepWorld(blocked.world, { move: { x: 1, y: 0 }, attack: false }, 1 / 60);
  }
  assert.equal(rectsOverlap(bodyRect(blocked.world.hero.x, blocked.world.hero.y), bodyRect(MAIDEN_COL * TILE, MAIDEN_ROW * TILE)), false);
  assert.ok(blocked.world.hero.x > beside.x);
  assert.ok(blocked.world.hero.x < MAIDEN_COL * TILE);

  const away = stepWorld(room, { move: null, attack: false, interact: true }, 1 / 60);
  assert.equal(away.world.sign, null);
  assert.equal(away.world.runComplete, false);

  const turned = stepWorld(
    { ...room, hero: { ...beside, facing: 'down' } },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(turned.world.sign, null);

  const opened = stepWorld(
    { ...room, hero: beside },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  const nudged = stepWorld(
    { ...room, hero: beside },
    { move: { x: 0, y: 1 }, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(nudged.world.sign, MAIDEN_LINES[0]);
  assert.equal(nudged.world.maidenLine, 0);
  assert.equal(opened.world.sign, MAIDEN_LINES[0]);
  assert.equal(opened.world.maidenLine, 0);
  assert.equal(opened.world.runComplete, false);
  const held = stepWorld(opened.world, { move: { x: 1, y: 0 }, attack: true }, 1 / 60);
  assert.equal(held.world.hero.x, opened.world.hero.x);
  assert.equal(held.world.hero.swordLeft, 0);
  const second = stepWorld(opened.world, { move: null, attack: false, interact: true }, 1 / 60);
  assert.equal(second.world.sign, MAIDEN_LINES[1]);
  assert.equal(second.world.runComplete, false);
  assert.equal(finishTitle({ rescued: false }), 'Run finished');
  const finished = stepWorld(second.world, { move: null, attack: false, dismiss: true }, 1 / 60);
  assert.equal(finished.world.runComplete, true);
  assert.equal(finished.world.rescued, true);
  assert.equal(finished.world.sign, null);
  assert.equal(finishTitle({ rescued: true }), 'You rescued her!');
  const after = stepWorld(finished.world, { move: { x: 1, y: 0 }, attack: true }, 1 / 60);
  assert.equal(after.world.hero.x, finished.world.hero.x);

  const body = {
    version: 10,
    maxHearts: 3,
    heartOverworld: false,
    heartDungeon: false,
    swordLevel: 1,
    ironChestOpened: false,
    ironFoundMinutes: null,
    steelFoundMinutes: null,
    mazeElapsed: 0,
    mazePace: 1,
    mazeId: '0,0',
    visited: ['0,0'],
    cleared: [],
    openedChests: [],
    wrapPending: false,
    wardenHp: null,
    hasKey: true,
    keyChestOpened: true,
    bossDoorUnlocked: true,
    doorUnlock: 'key',
    keyFoundMinutes: 1.25,
    seed: 1,
    budget: 10,
    startedAt: '2026-01-01T00:00:00.000Z',
    beatId: 'slice_maiden',
    roomName: 'maiden',
    tier: 0,
    hearts: 3,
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
    roomIndex: 1,
    entries: [],
    bossHp: null,
    bossHpAtEachDeath: [],
    director: {
      budgetMinutes: 10,
      seed: 1,
      elapsedMinutes: 1,
      paceFactor: 1,
      forceFinale: false,
      completed: [{ beatId: 'slice_exit', actualMinutes: 0.5, pausedMinutes: 0 }],
    },
  };
  const saved = parseSliceResume(body);
  assert.equal(saved && saved.roomName, 'maiden');
  assert.equal(saved && saved.beatId, 'slice_maiden');
  assert.equal(saved && saved.hasKey, true);
  assert.equal(saved && saved.keyChestOpened, true);
  assert.equal(saved && saved.bossDoorUnlocked, true);
  assert.equal(saved && saved.doorUnlock, 'key');
  assert.equal(saved && saved.keyFoundMinutes, 1.25);
  assert.equal(parseSliceResume({ ...body, version: 4 }), null);
  assert.equal(parseSliceResume({ ...body, doorUnlock: null }), null);
});

test('archivists replace the farthest markers, and only in tiers 1 and 2', () => {
  const calm = createWorld({ roomName: 'combat_a', tier: 0 });
  assert.equal(calm.archivists.length, 0);
  assert.equal(calm.monks.length, ROOMS.combat_a.monks.length);

  const mid = createWorld({ roomName: 'combat_a', tier: 1 });
  assert.equal(mid.archivists.length, 1);
  assert.equal(mid.monks.length, ROOMS.combat_a.monks.length - 1);
  const entry = ROOMS.combat_a.spawn;
  const far = steps(mid.archivists[0], entry);
  for (const monk of mid.monks) assert.ok(far >= steps(monk, entry));

  const late = createWorld({ roomName: 'combat_h', tier: 2 });
  assert.equal(late.archivists.length, 2);
  assert.equal(late.monks.length, 1);

  const boss = createWorld({ roomName: 'boss', tier: 2 });
  assert.equal(boss.archivists.length, 0);
  assert.ok(boss.boss);

  const pair = assignEnemyRoles(
    [
      { col: 1, row: 1 },
      { col: 2, row: 1 },
    ],
    { col: 0, row: 5 },
    2,
  );
  assert.equal(pair.archivists.length, 1);
  assert.equal(pair.monks.length, 1);
  const tied = assignEnemyRoles(
    [
      { col: 5, row: 5 },
      { col: 0, row: 10 },
    ],
    { col: 0, row: 5 },
    1,
  );
  assert.deepEqual(tied.archivists, [{ col: 0, row: 10 }]);
});

test('an archivist keeps its distance, throws ink, and dies like a monk', () => {
  const room = createWorld({ roomName: 'combat_a', tier: 2, rng: () => 0 });
  const standing = {
    ...room.archivists[0],
    x: 4 * TILE,
    y: 3 * TILE,
    phase: 'wait',
    wait: 0,
    telegraph: 0,
    walk: 0,
  };
  const held = stepWorld(
    {
      ...room,
      archivists: [standing],
      hero: { ...room.hero, x: 8 * TILE, y: 3 * TILE, hp: 5, invuln: 0 },
    },
    idle,
    3,
  );
  assert.equal(held.world.archivists[0].x, standing.x);
  assert.equal(held.world.archivists[0].phase, 'telegraph');
  assert.equal(held.world.archivists[0].facing, 'right');
  assert.equal(held.world.inks.length, 0);
  const thrown = stepWorld(held.world, idle, 0.4);
  assert.equal(thrown.world.archivists[0].phase, 'wait');
  assert.equal(thrown.world.archivists[0].wait, 0.4);
  assert.equal(thrown.world.inks.length, 1);
  assert.ok(thrown.world.inks[0].vx > INK_TILES_PER_SECOND * TILE - 0.01);
  assert.equal(thrown.world.inks[0].vy, 0);

  const backing = stepWorld(
    {
      ...room,
      archivists: [{ ...standing, x: 4 * TILE }],
      hero: { ...room.hero, x: 4 * TILE + 8, y: 3 * TILE, hp: 5, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.ok(backing.world.archivists[0].x < 4 * TILE);
  assert.equal(backing.world.archivists[0].facing, 'right');

  const cornered = stepWorld(
    {
      ...room,
      archivists: [{ ...standing, x: 14, y: TILE }],
      hero: { ...room.hero, x: 14 + TILE, y: TILE, hp: 5, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.equal(cornered.world.archivists[0].x, 14);

  const closing = stepWorld(
    {
      ...room,
      archivists: [{ ...standing, x: 2 * TILE }],
      hero: { ...room.hero, x: 2 * TILE + 6 * TILE, y: 3 * TILE, hp: 5, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.ok(closing.world.archivists[0].x > 2 * TILE);

  const struck = stepWorld(
    {
      ...room,
      rng: () => 0,
      archivists: [{ ...standing, hp: 1 }],
      hero: { ...room.hero, x: 3 * TILE, y: 3 * TILE, facing: 'right', hp: 4, invuln: 0 },
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(struck.world.archivists[0].alive, false);
  assert.equal(struck.world.archivistsKilled, 1);
  assert.equal(struck.world.pickups.length, 1);
  assert.equal(struck.world.archivists[0].hp, 0);

  const missed = stepWorld(
    {
      ...room,
      rng: () => 1,
      archivists: [{ ...standing, hp: 1 }],
      hero: { ...room.hero, x: 3 * TILE, y: 3 * TILE, facing: 'right', hp: 5, invuln: 0 },
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(missed.world.pickups.length, 0);

  const door = ROOMS.combat_a.door;
  const monksDead = stepWorld(
    { ...room, monks: room.monks.map((monk) => ({ ...monk, hp: 0, alive: false })) },
    idle,
    1 / 60,
  );
  assert.equal(monksDead.world.tiles[door.row][door.col], 'doorLocked');
  const clear = stepWorld(
    {
      ...monksDead.world,
      archivists: monksDead.world.archivists.map((archivist) => ({ ...archivist, hp: 0, alive: false })),
    },
    idle,
    1 / 60,
  );
  assert.equal(clear.world.tiles[door.row][door.col], 'doorOpen');

  const ids = room.archivists.map((archivist) => archivist.id);
  const dying = stepWorld(
    {
      ...room,
      archivistsKilled: 1,
      hero: { ...room.hero, x: room.archivists[0].x, y: room.archivists[0].y, hp: 1, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.equal(dying.world.phase, 'dying');
  const fading = stepWorld(dying.world, idle, 1.5);
  assert.equal(fading.world.phase, 'fadeOut');
  const back = stepWorld(fading.world, idle, 0.35);
  assert.equal(back.world.phase, 'fadeIn');
  assert.equal(back.world.tier, 2);
  assert.deepEqual(
    back.world.archivists.map((archivist) => archivist.id),
    ids,
  );
  assert.equal(back.world.archivists[0].hp, ARCHIVIST_HP);
  assert.equal(back.world.hero.hp, 3);
  assert.equal(back.world.archivistsKilled, 1);
  assert.equal(back.world.inks.length, 0);
});

test('ink hurts the hero, stops on a wall, and ignores the sword', () => {
  const room = createWorld({ roomName: 'combat_a', tier: 0 });
  const hit = stepWorld(
    {
      ...room,
      hero: { ...room.hero, hp: 5, invuln: 0 },
      inks: [{ x: room.hero.x, y: room.hero.y, vx: 0, vy: 0 }],
    },
    idle,
    1 / 60,
  );
  assert.equal(hit.world.hero.hp, 4);
  assert.equal(hit.world.inks.length, 0);
  assert.equal(hit.world.inkHitsTaken, 1);
  assert.ok(hit.events.includes('hurt'));

  const blinked = stepWorld(
    {
      ...room,
      hero: { ...room.hero, hp: 5, invuln: 0.5 },
      inks: [{ x: room.hero.x, y: room.hero.y, vx: 0, vy: 0 }],
    },
    idle,
    1 / 60,
  );
  assert.equal(blinked.world.hero.hp, 5);
  assert.equal(blinked.world.inks.length, 0);
  assert.equal(blinked.world.inkHitsTaken, 0);

  const wall = stepWorld(
    {
      ...room,
      inks: [{ x: 10 * TILE, y: TILE, vx: INK_TILES_PER_SECOND * TILE, vy: 0 }],
    },
    idle,
    1,
  );
  assert.equal(wall.world.inks.length, 0);
  assert.equal(wall.world.hero.hp, room.hero.hp);
  assert.equal(wall.world.inkHitsTaken, 0);

  const swung = stepWorld(
    {
      ...room,
      hero: { ...room.hero, facing: 'right', hp: 5, invuln: 0 },
      inks: [{ x: 8 * TILE, y: 3 * TILE, vx: 0, vy: 0 }],
    },
    { ...idle, attack: true },
    1 / 60,
  );
  assert.equal(swung.world.inks.length, 1);
  assert.equal(swung.world.hero.hp, 5);
});

test('a swing emits one sword sound, and each kill emits one death sound', () => {
  const swing = { move: { x: 0, y: 0 }, attack: true };
  const hero = { ...createSliceHero({ col: 1, row: 1 }), facing: 'down' };
  const missed = play(hero, [], swing);
  assert.equal(count(missed.events, 'sword_swing'), 1);
  const blocked = play(missed.world.hero, [], swing);
  assert.equal(count(blocked.events, 'sword_swing'), 0);

  const monk = play(
    { ...createSliceHero({ col: 1, row: 1 }), facing: 'right' },
    [{ ...createMonk(TILE * 2, TILE), hp: 1 }],
    swing,
  );
  assert.equal(count(monk.events, 'sword_swing'), 1);
  assert.deepEqual(deaths(monk.events), ['monk']);
  assert.equal(soundIdFor(monk.events.find((event) => event?.type === 'enemy_died')), 'monk_death');

  const room = createWorld({ roomName: 'combat_a', tier: 2, rng: () => 1 });
  const archivist = stepWorld(
    {
      ...room,
      archivists: [{ ...room.archivists[0], x: 4 * TILE, y: 3 * TILE, hp: 1 }],
      monks: room.monks.map((item) => ({ ...item, hp: 0, alive: false })),
      hero: { ...room.hero, x: 3 * TILE, y: 3 * TILE, facing: 'right', hp: 5, invuln: 0 },
    },
    swing,
    1 / 60,
  );
  assert.deepEqual(deaths(archivist.events), ['archivist']);
  assert.equal(soundIdFor(archivist.events.find((event) => event?.type === 'enemy_died')), 'archivist_death');

  const bossRoom = createWorld({ roomName: 'boss' });
  const warden = stepWorld(
    {
      ...bossRoom,
      boss: { ...bossRoom.boss, x: bossRoom.hero.x + TILE, y: bossRoom.hero.y, hp: 1 },
      hero: { ...bossRoom.hero, facing: 'right' },
    },
    swing,
    1 / 60,
  );
  assert.equal(warden.world.boss.alive, false);
  assert.deepEqual(deaths(warden.events), ['warden']);
  assert.equal(soundIdFor(warden.events.find((event) => event?.type === 'enemy_died')), 'warden_death');
});

test('every enemy death has a sound', () => {
  for (const kind of ['monk', 'archivist', 'warden', 'bear', 'lizard', 'spider']) {
    const id = soundIdFor({ type: 'enemy_died', kind });
    assert.equal(id, `${kind}_death`);
    assert.equal(SOUND_FILES[id], `${kind}_death.wav`);
  }
});

test('hurt, hearts, the door, and potions each emit one sound', () => {
  assert.equal(heroHurtAllowed(150, 0), true);
  assert.equal(heroHurtAllowed(149, 0), false);

  const start = stepWorld(createWorld(), idle, 1 / 60);
  assert.equal(count(start.events, 'door_open'), 0);

  const fight = createWorld({ roomName: 'combat_a', tier: 0 });
  const monk = fight.monks[0];
  const touched = stepWorld(
    {
      ...fight,
      hero: { ...fight.hero, x: monk.x, y: monk.y, hp: 4, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.equal(count(touched.events, 'hero_hurt'), 1);
  assert.equal(touched.world.hero.hp, 3);

  const killed = stepWorld(
    {
      ...fight,
      hero: { ...fight.hero, x: monk.x, y: monk.y, hp: 1, invuln: 0 },
    },
    idle,
    1 / 60,
  );
  assert.equal(killed.world.phase, 'dying');
  assert.equal(count(killed.events, 'hero_hurt'), 0);
  assert.equal(count(killed.events, 'hero_died'), 1);
  assert.equal(soundIdFor(killed.events.find((event) => event?.type === 'hero_died')), 'hero_death');

  const heart = stepWorld(
    {
      ...fight,
      maxHearts: MAX_HP,
      hero: { ...fight.hero, hp: 4 },
      pickups: [{ x: fight.hero.x, y: fight.hero.y, age: 0 }],
    },
    idle,
    1 / 60,
  );
  assert.equal(count(heart.events, 'heart_pickup'), 1);
  assert.equal(heart.world.hero.hp, 5);
  const full = stepWorld(
    {
      ...fight,
      maxHearts: MAX_HP,
      hero: { ...fight.hero, hp: 5 },
      pickups: [{ x: fight.hero.x, y: fight.hero.y, age: 0 }],
    },
    idle,
    1 / 60,
  );
  assert.equal(count(full.events, 'heart_pickup'), 0);
  assert.equal(full.world.pickups.length, 1);

  const cleared = stepWorld(
    { ...fight, monks: fight.monks.map((item) => ({ ...item, hp: 0, alive: false })) },
    idle,
    1 / 60,
  );
  assert.equal(cleared.world.tiles[ROOMS.combat_a.door.row][ROOMS.combat_a.door.col], 'doorOpen');
  assert.equal(count(cleared.events, 'door_open'), 1);
  const held = stepWorld(cleared.world, idle, 1 / 60);
  assert.equal(count(held.events, 'door_open'), 0);

  const chest = createWorld({ roomName: 'chest' });
  const spot = ROOMS.chest.chests[0];
  const found = stepWorld(
    {
      ...chest,
      hero: { ...chest.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { ...idle, interact: true },
    1 / 60,
  );
  assert.equal(found.world.potions, 1);
  assert.equal(count(found.events, 'potion_pickup'), 1);
  const capped = stepWorld(
    {
      ...chest,
      potions: 2,
      hero: { ...chest.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { ...idle, interact: true },
    1 / 60,
  );
  assert.equal(capped.world.lootTaken, true);
  assert.equal(capped.world.potions, 2);
  assert.equal(count(capped.events, 'potion_pickup'), 0);

  const drank = stepWorld(
    { ...chest, maxHearts: MAX_HP, potions: 1, hero: { ...chest.hero, hp: 3 } },
    { ...idle, usePotion: true },
    1 / 60,
  );
  assert.equal(drank.world.potions, 0);
  assert.equal(drank.world.hero.hp, 5);
  assert.equal(count(drank.events, 'potion_drink'), 1);
  const refused = stepWorld(
    { ...chest, maxHearts: MAX_HP, potions: 1, hero: { ...chest.hero, hp: 5 } },
    { ...idle, usePotion: true },
    1 / 60,
  );
  assert.equal(refused.world.potions, 1);
  assert.equal(count(refused.events, 'potion_drink'), 0);
  const empty = stepWorld(
    { ...chest, potions: 0, hero: { ...chest.hero, hp: 3 } },
    { ...idle, usePotion: true },
    1 / 60,
  );
  assert.equal(count(empty.events, 'potion_drink'), 0);
});

test('a killed enemy leaves a ghost and the fight result stays the same', () => {
  const idle = { move: { x: 0, y: 0 }, attack: false };
  const swing = { move: { x: 0, y: 0 }, attack: true };
  const room = createWorld({ roomName: 'combat_a', rng: () => 0 });
  const door = ROOMS.combat_a.door;
  const target = room.monks[0];
  const killed = stepWorld(
    {
      ...room,
      hero: {
        ...room.hero,
        x: target.x - TILE,
        y: target.y,
        facing: 'right',
        hp: MAX_HP,
        invuln: 0,
        swordWait: 0,
      },
      monks: room.monks.map((monk, index) =>
        index === 0 ? { ...monk, hp: 1 } : { ...monk, hp: 0, alive: false },
      ),
    },
    swing,
    1 / 60,
  );
  assert.equal(killed.world.ghosts.length, 1);
  assert.equal(killed.world.ghosts[0].kind, 'monk');
  assert.equal(killed.world.ghosts[0].age, 0);
  assert.equal(killed.world.monks.length, room.monks.length);
  assert.equal(killed.world.monks[0].alive, false);
  assert.equal(killed.world.pickups.length, 1);
  assert.equal(killed.world.tiles[door.row][door.col], 'doorOpen');
  assert.equal(count(killed.events, 'enemy_died'), 1);

  const held = stepWorld(killed.world, idle, 0.299);
  assert.equal(held.world.ghosts.length, 1);
  assert.equal(held.world.monks[0].alive, false);
  assert.equal(held.world.pickups.length, 1);
  assert.equal(held.world.tiles[door.row][door.col], 'doorOpen');
  const gone = stepWorld(held.world, idle, 0.002);
  assert.equal(gone.world.ghosts.length, 0);

  const bossRoom = createWorld({ roomName: 'boss', rng: () => 0 });
  const bossDoor = ROOMS.boss.door;
  const warden = stepWorld(
    {
      ...bossRoom,
      hero: {
        ...bossRoom.hero,
        x: bossRoom.boss.x - TILE,
        y: bossRoom.boss.y,
        facing: 'right',
        hp: MAX_HP,
        invuln: 0,
        swordWait: 0,
      },
      boss: { ...bossRoom.boss, hp: 1 },
    },
    swing,
    1 / 60,
  );
  assert.equal(warden.world.ghosts.length, 1);
  assert.equal(warden.world.ghosts[0].kind, 'warden');
  assert.equal(warden.world.boss.alive, false);
  assert.equal(warden.world.pickups.length, 0);
  assert.equal(warden.world.tiles[bossDoor.row][bossDoor.col], 'doorOpen');
  const wardenHeld = stepWorld(warden.world, idle, 0.599);
  assert.equal(wardenHeld.world.ghosts.length, 1);
  const wardenGone = stepWorld(wardenHeld.world, idle, 0.002);
  assert.equal(wardenGone.world.ghosts.length, 0);

  const reset = stepWorld({ ...warden.world, phase: 'fadeOut', fade: 0 }, idle, 0.35);
  assert.equal(reset.world.phase, 'fadeIn');
  assert.equal(reset.world.ghosts.length, 0);
});

test('dust lingers after a death, and the hero bursts before respawn', () => {
  const idle = { move: { x: 0, y: 0 }, attack: false };
  const swing = { move: { x: 0, y: 0 }, attack: true };
  const room = createWorld({ roomName: 'combat_a', rng: () => 1 });
  const target = room.monks[0];
  const killed = stepWorld(
    {
      ...room,
      hero: {
        ...room.hero,
        x: target.x - TILE,
        y: target.y,
        facing: 'right',
        hp: MAX_HP,
        invuln: 0,
        swordWait: 0,
      },
      monks: room.monks.map((monk, index) =>
        index === 0 ? { ...monk, hp: 1 } : { ...monk, hp: 0, alive: false },
      ),
    },
    swing,
    1 / 60,
  );
  assert.equal(killed.world.dust.length, 1);
  assert.equal(killed.world.dust[0].motes.length, 6);
  assert.equal(killed.world.dust[0].limit, 5);
  const dusty = stepWorld(killed.world, idle, 4.999);
  assert.equal(dusty.world.dust.length, 1);
  const cleared = stepWorld(dusty.world, idle, 0.002);
  assert.equal(cleared.world.dust.length, 0);

  const tiered = createWorld({ roomName: 'combat_a', tier: 2, rng: () => 1 });
  const archivist = { ...tiered.archivists[0], x: 4 * TILE, y: 3 * TILE, hp: 1 };
  const inked = stepWorld(
    {
      ...tiered,
      hero: {
        ...tiered.hero,
        x: 3 * TILE,
        y: 3 * TILE,
        facing: 'right',
        hp: MAX_HP,
        invuln: 0,
        swordWait: 0,
      },
      monks: tiered.monks.map((monk) => ({ ...monk, hp: 0, alive: false })),
      archivists: [archivist],
    },
    swing,
    1 / 60,
  );
  assert.equal(inked.world.dust.length, 1);
  assert.equal(inked.world.dust[0].kind, 'archivist');
  assert.equal(inked.world.dust[0].motes.length, 6);
  assert.equal(inked.world.dust[0].limit, 5);

  const bossRoom = createWorld({ roomName: 'boss', rng: () => 1 });
  const home = bossRoom.boss;
  const warden = stepWorld(
    {
      ...bossRoom,
      hero: {
        ...bossRoom.hero,
        x: home.x - TILE,
        y: home.y,
        facing: 'right',
        hp: MAX_HP,
        invuln: 0,
        swordWait: 0,
      },
      boss: { ...home, hp: 1 },
    },
    swing,
    1 / 60,
  );
  assert.equal(warden.world.dust.length, 1);
  assert.equal(warden.world.dust[0].motes.length, 14);
  assert.equal(warden.world.dust[0].limit, 8);
  const wardenHeld = stepWorld(warden.world, idle, 7.999);
  assert.equal(wardenHeld.world.dust.length, 1);
  const wardenGone = stepWorld(wardenHeld.world, idle, 0.002);
  assert.equal(wardenGone.world.dust.length, 0);

  const left = stepWorld(
    { ...killed.world, phase: 'roomOut', fade: 0, nextRoom: 'chest' },
    idle,
    0.15,
  );
  assert.equal(left.world.roomName, 'chest');
  assert.equal(left.world.dust.length, 0);

  const piled = Array.from({ length: 5 }, () => makeDust({ x: 0, y: 0, id: 'warden' }, 'warden'));
  const capped = capDust(piled);
  const kept = capped.reduce((sum, cloud) => sum + cloud.motes.length, 0);
  assert.equal(kept, DUST_CAP);

  const dying = stepWorld(
    {
      ...bossRoom,
      dust: killed.world.dust,
      hero: { ...bossRoom.hero, x: home.x + TILE, y: home.y, hp: 1, invuln: 0 },
      boss: { ...home, hp: 5, x: home.x + TILE },
      pickups: [{ x: TILE, y: TILE, age: 1 }],
    },
    idle,
    1 / 60,
  );
  assert.equal(dying.world.phase, 'dying');
  assert.equal(dying.world.bones, null);
  assert.equal(count(dying.events, 'hero_died'), 1);
  assert.equal(count(dying.events, 'hero_hurt'), 0);
  const flashed = stepWorld(dying.world, idle, 0.1);
  assert.equal(flashed.world.phase, 'dying');
  assert.equal(flashed.world.bones.length, 7);
  const frozen = stepWorld(flashed.world, { move: { x: 1, y: 0 }, attack: true }, 1);
  assert.equal(frozen.world.boss.x, dying.world.boss.x);
  assert.equal(frozen.world.boss.hp, 5);
  assert.equal(frozen.world.pickups[0].age, 1);
  const burst = stepWorld(dying.world, idle, 1.5);
  assert.equal(burst.world.phase, 'fadeOut');
  assert.equal(burst.world.bones.length, 7);
  const back = stepWorld(burst.world, idle, 0.35);
  assert.equal(back.world.phase, 'fadeIn');
  assert.equal(back.world.hero.hp, 3);
  assert.equal(back.world.boss.hp, 5);
  assert.equal(back.world.boss.alive, true);
  assert.equal(back.world.bossDeaths, 1);
  assert.deepEqual(back.world.bossHpAtEachDeath, [5]);
  assert.equal(back.world.bones, null);
  assert.equal(back.world.dust.length, 0);
});

function count(events, type) {
  return events.filter((event) => event?.type === type).length;
}

function deaths(events) {
  return events.filter((event) => event?.type === 'enemy_died').map((event) => event.kind);
}

function steps(body, entry) {
  return Math.abs(body.x / TILE - entry.col) + Math.abs(body.y / TILE - entry.row);
}
