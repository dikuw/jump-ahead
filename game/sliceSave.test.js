// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import test from 'node:test';

import { budgetFromTrack } from './constants.js';
import {
  SLICE_RESUME_VERSION,
  createSliceSave,
  parseSliceResume,
  sliceLaunch,
} from './sliceSave.js';

test('a 48-point thumb can land on every minute from 10 to 30', () => {
  const width = 353;
  const thumb = 48;
  assert.equal(budgetFromTrack(0, width, thumb), 10);
  assert.equal(budgetFromTrack(width, width, thumb), 30);
  const travel = width - thumb;
  for (let minute = 10; minute <= 30; minute += 1) {
    const center = ((minute - 10) / 20) * travel + thumb / 2;
    assert.equal(budgetFromTrack(center, width, thumb), minute);
  }
});

test('quit clears the save and a later write does not put it back', async () => {
  const mem = memory();
  const save = createSliceSave(mem);
  const saved = overworldSave();
  await save.write(saved);
  assert.equal(JSON.parse(mem.value).seed, 1);
  const queued = save.write({ ...saved, hearts: 4 });
  await save.abandon();
  await queued;
  assert.equal(mem.value, null);
  await save.write(saved);
  assert.equal(mem.value, null);
  assert.equal(save.abandoned(), true);

  const cold = createSliceSave(mem);
  assert.equal(await cold.load(), null);
  assert.equal(sliceLaunch(null), 'start');
});

test('an old version or a corrupt save is discarded', async () => {
  assert.equal(SLICE_RESUME_VERSION, 10);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 9 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 7 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 6 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), budget: 5 }), null);
  const seventeen = parseSliceResume({ ...overworldSave(), budget: 17, gridWidth: 5, gridHeight: 3 });
  assert.equal(seventeen && seventeen.budget, 17);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 4 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 3 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 2 }), null);
  assert.equal(parseSliceResume({ ...overworldSave(), version: 1 }), null);
  assert.equal(parseSliceResume(null), null);
  assert.equal(parseSliceResume({ version: 2 }), null);
  assert.equal(parseSliceResume('nope'), null);

  const mem = memory();
  mem.value = JSON.stringify({ ...overworldSave(), version: 1 });
  const old = createSliceSave(mem);
  assert.equal(await old.load(), null);
  assert.equal(mem.value, null);
  assert.equal(sliceLaunch(null), 'start');

  mem.value = '{not json';
  const broken = createSliceSave(mem);
  assert.equal(await broken.load(), null);
  assert.equal(mem.value, null);

  mem.value = JSON.stringify(overworldSave());
  const current = createSliceSave(mem);
  const loaded = await current.load();
  assert.equal(loaded.seed, 1);
  assert.deepEqual(loaded.lizardsKilled, []);
  assert.deepEqual(loaded.spidersKilled, []);
  assert.equal(sliceLaunch(loaded), 'overworld');
  const withLizard = parseSliceResume({ ...overworldSave(), lizardsKilled: ['0,1'], spidersKilled: ['2,0'] });
  assert.deepEqual(withLizard.lizardsKilled, ['0,1']);
  assert.deepEqual(withLizard.spidersKilled, ['2,0']);
});

function overworldSave() {
  return {
    version: 10,
    maxHearts: 3,
    heartOverworld: false,
    swordLevel: 1,
    ironChestOpened: false,
    ironFoundMinutes: null,
    steelFoundMinutes: null,
    mode: 'overworld',
    budget: 10,
    seed: 1,
    startedAt: '2026-11-29T00:00:00.000Z',
    gridWidth: 4,
    gridHeight: 3,
    screenCol: 1,
    screenRow: 2,
    entryX: 80,
    entryY: 160,
    facing: 'down',
    hearts: 3,
    potions: 0,
    potionsUsed: 0,
    activeMinutes: 0,
    pausedMinutes: 0,
    wrapUp: false,
    screensVisited: ['1,2'],
    bearsKilled: [],
  };
}

function memory() {
  return {
    value: /** @type {string | null} */ (null),
    get() {
      return Promise.resolve(this.value);
    },
    set(body) {
      this.value = body;
      return Promise.resolve();
    },
    remove() {
      this.value = null;
      return Promise.resolve();
    },
  };
}
