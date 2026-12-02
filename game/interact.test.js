// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { INTERACT_MESSAGES } from '../content/interactMessages.js';
import { ROOMS } from '../content/rooms.js';
import { createClock as createActiveClock, readClock, setClockRunning } from '../src/ui/clock.js';
import { TILE } from './constants.js';
import { messageFor } from './interact.js';
import { createWorld, stepWorld } from './sliceWorld.js';

const press = { move: { x: 0, y: 0 }, attack: false, interact: true };

test('every decor kind that can appear has a message', () => {
  assert.equal(messageFor('decor_skull'), 'Some unfortunate adventurer met his end here.');
  assert.equal(messageFor('decor_bones_a'), 'A heap of old bones. Whatever they belonged to is long gone.');
  assert.equal(messageFor('decor_bones_b'), 'Scattered bones, gnawed clean.');
  assert.equal(messageFor('decor_slime_a'), "A puddle of slime. It's still warm.");
  assert.equal(messageFor('decor_slime_b'), 'Something slick dragged itself across here.');
  assert.equal(messageFor('decor_rubble'), "Fallen stones. The ceiling here isn't as solid as it looks.");
  assert.equal(messageFor('pillar'), 'A cold stone pillar with some ancient indecipherable carvings.');
  const cobweb = 'Thick, old cobwebs. Nothing has disturbed them in years.';
  for (const corner of ['tl', 'tr', 'bl', 'br']) {
    assert.equal(messageFor(`decor_cobweb_${corner}`), cobweb);
  }
  assert.equal(INTERACT_MESSAGES.cobweb, cobweb);
});

test('B within range opens the message, and B out of range does nothing', () => {
  const world = createWorld({ roomName: 'combat_i' });
  const hero = { ...world.hero, x: 5 * TILE, y: 5 * TILE, facing: 'down' };
  const near = stepWorld(
    { ...world, hero },
    { ...press, decor: [{ col: 5, row: 5, id: 'decor_skull' }] },
    1 / 60,
  );
  assert.equal(near.world.note, INTERACT_MESSAGES.skull);

  const far = stepWorld(
    { ...world, hero },
    { ...press, decor: [{ col: 8, row: 8, id: 'decor_skull' }] },
    1 / 60,
  );
  assert.equal(far.world.note, null);

  const pillar = stepWorld(
    {
      ...world,
      roomName: 'combat_d',
      hero: { ...world.hero, x: 3 * TILE, y: 5 * TILE, facing: 'right' },
    },
    press,
    1 / 60,
  );
  assert.equal(pillar.world.note, INTERACT_MESSAGES.pillar);
});

test('the second and third presses reopen the same message', () => {
  const world = createWorld({ roomName: 'combat_i' });
  const decor = [{ col: 5, row: 5, id: 'decor_bones_b' }];
  let current = {
    ...world,
    hero: { ...world.hero, x: 5 * TILE, y: 5 * TILE, facing: 'down' },
  };
  const opened = [];
  for (let count = 0; count < 3; count += 1) {
    current = stepWorld(current, { ...press, decor }, 1 / 60).world;
    opened.push(current.note);
    current = stepWorld(current, { ...press, decor }, 1 / 60).world;
    assert.equal(current.note, null);
  }
  assert.deepEqual(opened, [
    INTERACT_MESSAGES.bones_b,
    INTERACT_MESSAGES.bones_b,
    INTERACT_MESSAGES.bones_b,
  ]);
});

test('the closest object wins, and a faced tie beats list order', () => {
  const world = createWorld({ roomName: 'combat_i' });
  const hero = { ...world.hero, x: 5 * TILE, y: 5 * TILE, facing: 'down' };
  const decor = [
    { col: 6, row: 6, id: 'decor_skull' },
    { col: 5, row: 4, id: 'decor_rubble' },
  ];
  const closer = stepWorld({ ...world, hero }, { ...press, decor }, 1 / 60);
  assert.equal(closer.world.note, INTERACT_MESSAGES.rubble);

  const tied = [
    { col: 5, row: 4, id: 'decor_bones_a' },
    { col: 6, row: 5, id: 'decor_slime_a' },
  ];
  const faced = stepWorld(
    { ...world, hero: { ...hero, facing: 'right' } },
    { ...press, decor: tied },
    1 / 60,
  );
  assert.equal(faced.world.note, INTERACT_MESSAGES.slime_a);
  const earlier = stepWorld({ ...world, hero }, { ...press, decor: tied }, 1 / 60);
  assert.equal(earlier.world.note, INTERACT_MESSAGES.bones_a);
});

test('a chest or a campfire in range wins over decor', () => {
  const chest = createWorld({ roomName: 'chest' });
  const spot = ROOMS.chest.chests[0];
  const looted = stepWorld(
    {
      ...chest,
      hero: { ...chest.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { ...press, decor: [{ col: spot.col - 1, row: spot.row, id: 'decor_skull' }] },
    1 / 60,
  );
  assert.equal(looted.world.lootTaken, true);
  assert.equal(looted.world.note, null);

  const fire = createWorld({ roomName: 'campfire' });
  const camp = ROOMS.campfire.campfires[0];
  const held = stepWorld(
    {
      ...fire,
      hero: { ...fire.hero, x: camp.col * TILE, y: (camp.row + 1) * TILE, facing: 'up', hp: 1 },
    },
    {
      ...press,
      interactHeld: true,
      decor: [{ col: camp.col, row: camp.row + 1, id: 'decor_slime_b' }],
    },
    1 / 60,
  );
  assert.ok(held.world.campfireHold > 0);
  assert.equal(held.world.note, null);
});

test('movement, the sword, and enemies freeze while a message is open, then resume', () => {
  const world = createWorld({ roomName: 'combat_i' });
  const monk = world.monks[0];
  const reading = {
    ...world,
    hero: { ...world.hero, x: monk.x - 2 * TILE, y: monk.y, facing: 'right' },
    note: INTERACT_MESSAGES.skull,
    pickups: [{ x: 48, y: 48, age: 1 }],
  };
  const frozen = stepWorld(reading, { move: { x: 1, y: 0 }, attack: true }, 0.2);
  assert.equal(frozen.world, reading);
  assert.equal(frozen.world.hero.swordLeft, 0);
  assert.equal(frozen.world.monks[0].x, monk.x);
  assert.equal(frozen.world.pickups[0].age, 1);

  const closed = stepWorld(reading, press, 1 / 60);
  assert.equal(closed.world.note, null);
  const chased = stepWorld(closed.world, { move: { x: 0, y: 0 }, attack: false }, 0.2);
  assert.notEqual(chased.world.monks[0].x, monk.x);
});

test('the active-play clock does not advance while a message is open', () => {
  const start = 1_000_000;
  const running = createActiveClock(start);
  const opened = setClockRunning(running, start + 1000, false);
  const whileOpen = readClock(opened, start + 5000, 1).activeMinutes;
  assert.equal(whileOpen, readClock(opened, start + 1000, 1).activeMinutes);
  const resumed = setClockRunning(opened, start + 5000, true);
  assert.ok(readClock(resumed, start + 6000, 1).activeMinutes > whileOpen);
});
