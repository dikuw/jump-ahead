// @ts-nocheck
// Node's test runner. The app tsconfig has no @types/node.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { ROOMS } from '../content/rooms.js';
import { createRunState } from '../engine/director.js';
import { BEAR_HP } from './bear.js';
import { SWORD_ACTIVE, swordRect } from './combat.js';
import { TILE } from './constants.js';
import { BOSS_HP, MONK_HP } from './enemies.js';
import { inventoryRows, itemsBlocked } from './inventory.js';
import { LIZARD_HP } from './lizard.js';
import { buildMaze, layoutFault } from './maze.js';
import { beginOverworld, generateOverworld, placeIronChest, stepOverworld } from './overworld.js';
import { createWorld, stepWorld } from './sliceWorld.js';
import { SPIDER_HP } from './spider.js';
import {
  BOSS_DAMAGE_CAP,
  IRON_SWORD_LINE,
  STEEL_SWORD_LINE,
  SWORD_DAMAGE,
  swordHitDamage,
  swordSwingFile,
} from './sword.js';

test('sword damage hits enemies in full and caps the Warden', () => {
  assert.deepEqual(SWORD_DAMAGE, [1, 2, 3]);
  assert.equal(BOSS_DAMAGE_CAP, 2);
  for (const level of [1, 2, 3]) {
    assert.equal(swordHitDamage(level, false), SWORD_DAMAGE[level - 1]);
    assert.equal(swordHitDamage(level, true), Math.min(BOSS_DAMAGE_CAP, SWORD_DAMAGE[level - 1]));
  }
  assert.equal(Math.ceil(BOSS_HP / swordHitDamage(1, true)), 8);
  assert.equal(Math.ceil(BOSS_HP / swordHitDamage(2, true)), 4);
  assert.equal(Math.ceil(BOSS_HP / swordHitDamage(3, true)), 4);
  assert.equal(Math.ceil(BEAR_HP / swordHitDamage(2, false)), 1);
  assert.equal(Math.ceil(LIZARD_HP / swordHitDamage(1, false)), 1);
  assert.equal(Math.ceil(SPIDER_HP / swordHitDamage(3, false)), 1);
  assert.equal(Math.ceil(MONK_HP / swordHitDamage(2, false)), 1);

  const bossHome = createWorld({ roomName: 'boss', swordLevel: 3 });
  const boss = bossHome.boss;
  const bossHit = stepWorld(
    {
      ...bossHome,
      hero: {
        ...bossHome.hero,
        x: boss.x - TILE,
        y: boss.y,
        facing: 'right',
        swordFacing: 'right',
        swordWait: 0,
      },
    },
    { move: null, attack: true },
    1 / 60,
  );
  assert.equal(bossHit.world.boss.hp, BOSS_HP - BOSS_DAMAGE_CAP);

  const maze = buildMaze(createRunState(10, 4));
  const combatId = Object.keys(maze.rooms).find((id) => maze.rooms[id].kind === 'combat');
  const room = createWorld({ maze, mazeId: combatId, hp: 5, swordLevel: 2 });
  const monk = room.monks.find((item) => item.alive);
  assert.ok(monk);
  const monkHit = stepWorld(
    {
      ...room,
      hero: {
        ...room.hero,
        x: monk.x - TILE,
        y: monk.y,
        facing: 'right',
        swordFacing: 'right',
        swordWait: 0,
      },
    },
    { move: null, attack: true },
    1 / 60,
  );
  const struck = monkHit.world.monks.find((item) => item.x !== monk.x || item.hp !== monk.hp);
  assert.ok(struck);
  assert.equal(struck.hp, monk.hp - SWORD_DAMAGE[1]);
});

test('the iron chest is one reachable tile off the start, the entrance, and the mountains', () => {
  for (const budget of [10, 12, 15, 17, 20, 23, 25, 27, 30]) {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const world = generateOverworld(seed, budget);
      const chest = world.ironChest;
      assert.ok(chest);
      assert.deepEqual(placeIronChest(world, seed), chest);
      assert.notEqual(`${chest.screenCol},${chest.screenRow}`, `${world.start.col},${world.start.row}`);
      assert.notEqual(
        `${chest.screenCol},${chest.screenRow}`,
        `${world.entrance.screenCol},${world.entrance.screenRow}`,
      );
      const screen = world.screens[chest.screenRow][chest.screenCol];
      assert.notEqual(screen.biome, 'mountain');
      assert.equal(screen.tiles[chest.row][chest.col] === 'chest', false);
      const gaps = [];
      if (screen.gaps.north != null) gaps.push([screen.gaps.north, 0], [screen.gaps.north + 1, 0]);
      if (screen.gaps.south != null) gaps.push([screen.gaps.south, 11], [screen.gaps.south + 1, 11]);
      if (screen.gaps.west != null) gaps.push([0, screen.gaps.west], [0, screen.gaps.west + 1]);
      if (screen.gaps.east != null) gaps.push([11, screen.gaps.east], [11, screen.gaps.east + 1]);
      for (const [col, row] of gaps) {
        assert.ok(Math.max(Math.abs(col - chest.col), Math.abs(row - chest.row)) >= 3);
        assert.equal(col === chest.col && row === chest.row, false);
      }
    }
  }
  const world = generateOverworld(3, 10);
  const chest = world.ironChest;
  let state = beginOverworld(world, { seed: 3, screenCol: chest.screenCol, screenRow: chest.screenRow, hp: 5 });
  state = {
    ...state,
    hero: {
      ...state.hero,
      x: (chest.col - 1) * TILE,
      y: chest.row * TILE,
      facing: 'right',
      swordFacing: 'right',
    },
  };
  const opened = stepOverworld(world, state, { move: null, attack: false, usePotion: false, interact: true }, 1 / 60);
  assert.equal(opened.state.ironChestOpened, true);
  assert.equal(opened.state.swordLevel, 2);
  assert.equal(opened.state.note, IRON_SWORD_LINE);
  const again = stepOverworld(
    world,
    { ...opened.state, note: null },
    { move: null, attack: false, usePotion: false, interact: true },
    1 / 60,
  );
  assert.equal(again.state.swordLevel, 2);
  assert.equal(again.state.note, null);
});

test('the steel chest is a chest room off the key, and the level survives death', () => {
  for (const budget of [10, 12, 15, 17, 20, 23, 25, 27, 30]) {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const fresh = buildMaze(createRunState(budget, seed));
      assert.equal(layoutFault(fresh), null);
      assert.ok(fresh.count >= 8);
      assert.ok(fresh.steelId);
      assert.notEqual(fresh.steelId, fresh.specialId);
      assert.notEqual(fresh.steelId, fresh.secondChestId);
      const room = fresh.rooms[fresh.steelId];
      assert.equal(room.offPath, true);
      assert.equal(room.deadEnd, true);
      const spent = createRunState(budget, seed);
      spent.elapsedMinutes = budget * 0.25;
      const cave = buildMaze(spent);
      assert.equal(layoutFault(cave), null);
      if (cave.count >= 8) {
        assert.ok(cave.steelId);
        assert.notEqual(cave.steelId, cave.specialId);
      } else {
        assert.equal(cave.steelId, null);
      }
    }
  }
  const maze = buildMaze(createRunState(10, 8));
  const spot = ROOMS.chest.chests[0];
  const chest = createWorld({ maze, mazeId: maze.steelId, hp: 5, swordLevel: 1 });
  assert.equal(chest.roomName, 'chest');
  assert.equal(chest.monks.length, 0);
  const opened = stepWorld(
    {
      ...chest,
      hero: { ...chest.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(opened.world.note, STEEL_SWORD_LINE);
  assert.equal(opened.world.swordLevel, 3);
  assert.equal(opened.world.potions, 0);
  assert.ok(opened.world.openedChests.includes(maze.steelId));
  const closed = stepWorld(opened.world, { move: null, attack: false, dismiss: true }, 1 / 60);
  const twice = stepWorld(
    {
      ...closed.world,
      hero: { ...closed.world.hero, x: (spot.col - 1) * TILE, y: spot.row * TILE, facing: 'right' },
    },
    { move: null, attack: false, interact: true },
    1 / 60,
  );
  assert.equal(twice.world.swordLevel, 3);
  assert.equal(twice.world.note, null);
  const dead = {
    ...closed.world,
    phase: 'fadeOut',
    fade: 0,
    hero: { ...closed.world.hero, hp: 0 },
  };
  let revived = dead;
  for (let i = 0; i < 30; i += 1) revived = stepWorld(revived, { move: null, attack: false }, 1 / 60).world;
  assert.equal(revived.hero.hp, 3);
  assert.equal(revived.swordLevel, 3);
  assert.ok(revived.openedChests.includes(maze.steelId));
  const elsewhere = createWorld({
    maze,
    mazeId: maze.startId,
    hp: revived.hero.hp,
    swordLevel: revived.swordLevel,
    openedChests: revived.openedChests,
  });
  assert.equal(elsewhere.swordLevel, 3);
  assert.equal(elsewhere.roomName, 'start');
});

test('the items panel lists the four rows and stays shut under another overlay', () => {
  const rows = inventoryRows({ swordLevel: 2, hp: 3, maxHp: 5, potions: 0, hasKey: false });
  assert.equal(rows.sword.name, 'Iron Sword');
  assert.equal(rows.sword.damage, 'Damage 2');
  assert.equal(rows.hearts, '3 / 5');
  assert.equal(rows.potions, 'x 0');
  assert.equal(rows.key, 'none');
  const held = inventoryRows({ swordLevel: 1, hp: 5, maxHp: 5, potions: 1, hasKey: true });
  assert.equal(held.sword.name, 'Training Sword');
  assert.equal(held.key, 'held');
  assert.equal(itemsBlocked({ text: false, paused: false, map: false, ended: false }), false);
  assert.equal(itemsBlocked({ text: true, paused: false, map: false, ended: false }), true);
  assert.equal(itemsBlocked({ text: false, paused: true, map: false, ended: false }), true);
  assert.equal(itemsBlocked({ text: false, paused: false, map: true, ended: false }), true);
  assert.equal(itemsBlocked({ text: false, paused: false, map: false, ended: true }), true);
});

test('each level draws its own swing picture and the hit rectangle stays 14 by 8', () => {
  assert.equal(swordSwingFile(1), 'sword_swing_1.png');
  assert.equal(swordSwingFile(2), 'sword_swing_2.png');
  assert.equal(swordSwingFile(3), 'sword_swing_3.png');
  assert.equal(SWORD_ACTIVE, 0.15);
  for (const facing of ['up', 'down', 'left', 'right']) {
    const rect = swordRect(0, 0, facing);
    const across = facing === 'left' || facing === 'right';
    assert.equal(rect.w, across ? TILE / 2 : (TILE * 7) / 8);
    assert.equal(rect.h, across ? (TILE * 7) / 8 : TILE / 2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const file of ['src/ui/slice/SliceScreen.jsx', 'src/ui/slice/OverworldScreen.jsx']) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(text, /swordSwingFile\(/);
    assert.match(text, /sword_swing_1\.png/);
    assert.match(text, /sword_swing_2\.png/);
    assert.match(text, /sword_swing_3\.png/);
    assert.equal(text.includes("spriteSource('sword'"), false);
  }
  const items = fs.readFileSync(path.join(root, 'src/ui/slice/ItemsPanel.jsx'), 'utf8');
  assert.match(items, /item_sword_1\.png/);
  assert.equal(items.includes('sword_swing_'), false);
  for (const scale of ['5', '6']) {
    assert.equal(fs.existsSync(path.join(root, 'assets', 'slice', scale, 'sword.png')), false);
  }
  const needles = ['5', '6'].map((scale) => `slice/${scale}/sword.png`);
  const hits = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (name === 'node_modules' || name === '.git') continue;
        walk(full);
        continue;
      }
      if (!name.endsWith('.js') && !name.endsWith('.jsx')) continue;
      const text = fs.readFileSync(full, 'utf8');
      if (needles.some((needle) => text.includes(needle))) hits.push(full);
    }
  };
  walk(root);
  assert.deepEqual(hits, []);
});
