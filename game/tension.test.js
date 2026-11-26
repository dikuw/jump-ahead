// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { ROOMS } from '../content/rooms.js';
import { DECOR_COUNT, placeDecor, tierFor } from './tension.js';

const run = (elapsed, budget = 10) => ({ elapsedMinutes: elapsed, budgetMinutes: budget });

test('setup and the exit are calm, and the boss is always tier 3', () => {
  assert.equal(tierFor({ phase: ['setup'] }, run(0)), 0);
  assert.equal(tierFor({ phase: ['setup'] }, run(9)), 0);
  assert.equal(tierFor({ phase: ['resolution'] }, run(9)), 0);
  assert.equal(tierFor({ phase: ['climax'] }, run(0)), 3);
  assert.equal(tierFor({ phase: ['climax'] }, run(9, 5)), 3);
});

test('rising tiers follow the active budget already used', () => {
  const rising = { phase: ['rising'] };
  assert.equal(tierFor(rising, run(0)), 0);
  assert.equal(tierFor(rising, run(3.49)), 0);
  assert.equal(tierFor(rising, run(3.5)), 1);
  assert.equal(tierFor(rising, run(6.49)), 1);
  assert.equal(tierFor(rising, run(6.5)), 2);
  assert.equal(tierFor(rising, run(9)), 2);
  assert.equal(tierFor(rising, run(1.74, 5)), 0);
  assert.equal(tierFor(rising, run(1.75, 5)), 1);
  assert.equal(tierFor(rising, run(3.25, 5)), 2);
});

test('decor follows the tier rules in every room and stays put for the same index', () => {
  const corners = new Set(['1,1', '10,1', '1,10', '10,10']);
  const web = {
    '1,1': 'decor_cobweb_tl',
    '10,1': 'decor_cobweb_tr',
    '1,10': 'decor_cobweb_bl',
    '10,10': 'decor_cobweb_br',
  };
  for (const room of Object.values(ROOMS)) {
    assert.equal(placeDecor(room, 1, 0, 0).length, 0);
    for (const tier of [1, 2, 3]) {
      const placed = placeDecor(room, 42, 3, tier);
      const again = placeDecor(room, 42, 3, tier);
      assert.deepEqual(again, placed);
      assert.equal(placed.length, DECOR_COUNT[tier], `${room.name} tier ${tier}`);
      const seen = new Set();
      for (const item of placed) {
        const key = `${item.col},${item.row}`;
        assert.equal(seen.has(key), false, key);
        seen.add(key);
        assert.equal(room.grid[item.row][item.col], 'floor');
        assert.equal(touchesBlocked(room, item.col, item.row), false, `${room.name} ${key}`);
        if (item.id.startsWith('decor_cobweb')) {
          assert.ok(tier >= 2);
          assert.equal(web[key], item.id);
        } else if (item.id === 'decor_skull') {
          assert.ok(tier >= 2);
        } else {
          assert.ok(
            ['decor_rubble', 'decor_bones_a', 'decor_bones_b', 'decor_slime_a', 'decor_slime_b'].includes(item.id),
          );
        }
        if (!corners.has(key)) assert.equal(item.id.startsWith('decor_cobweb'), false);
      }
    }
  }
});

const BLOCKS = new Set(['entry', 'door', 'monk', 'boss', 'chest', 'sign', 'campfire', 'pillar']);

function touchesBlocked(room, col, row) {
  const spots = [
    [col, row],
    [col + 1, row],
    [col - 1, row],
    [col, row + 1],
    [col, row - 1],
  ];
  return spots.some(([x, y]) => BLOCKS.has(room.grid[y]?.[x]));
}
