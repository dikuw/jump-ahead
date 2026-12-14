// @ts-check

/**
 * Overworld screens. One seed builds one world. The fight does not read it
 * until the hero walks onto the cave, and then the dungeon starts as itself.
 * Plain ESM: do not import React, React Native, or Expo.
 *
 * Tune the grid in OVERWORLD_GRIDS. The numbers below shape one screen.
 */

import { INTERACT_MESSAGES } from '../content/interactMessages.js';
import { isSolid } from '../content/tiles.js';
import { LOCKED_DOOR_LINE, DOOR_OPENS_LINE } from './sliceWorld.js';
import { swordHitDamage } from './sword.js';
import { nextSliceBeat } from '../content/sliceBeats.js';
import { createRunState, recordBeat } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { bearForEntry, bearSpawns, bearSwipeRect, stepBear } from './bear.js';
import { lizardBodyRect, lizardForEntry, lizardSpawns, lizardTongueRect, stepLizard } from './lizard.js';
import { SPIDER_HEART_DROP_CHANCE, spiderBodyRect, spiderForEntry, spiderSpawns, stepSpider } from './spider.js';
import {
  FLASH_SECONDS,
  HURT_INVULN,
  SWORD_ACTIVE,
  SWORD_COOLDOWN,
  awayFacing,
  bodyRect,
  knockback,
  rectsOverlap,
  swordRect,
} from './combat.js';
import { assignBiomes, BIOME_LOOK, ENTRANCE_DISTANCE_SHARE, FLOOR_MAIN } from './biomes.js';
import { COLS, ROWS, TILE, overworldGrid } from './constants.js';
import { HITBOX } from './collision.js';
import { capDust, dustFromDeaths, stepDust } from './dust.js';
import { ghostsFromDeaths, stepGhosts } from './deathGhost.js';
import { HERO_DEATH_SECONDS, HERO_FLASH_SECONDS, poseBones, spawnBones } from './heroDeath.js';
import { facingFromVector } from './input.js';
import { placeOverworldHeart } from './hearts.js';
import { MAX_HP, START_HEARTS, clampMaxHearts, createSliceHero, TILES_PER_SECOND } from './sliceHero.js';
import { HEART_DROP_CHANCE, HEART_DROP_SECONDS, POTION_CAP, POTION_HEAL, RESPAWN_HP } from './sliceWorld.js';

const INSET = (TILE - HITBOX) / 2;

/** Share of the budget the overworld beat estimates. */
export const OVERWORLD_SHARE = 0.25;

/** Some grass screens get one or two short path strips. */
const PATH_CHANCE = 0.5;

/** A scatter tile grows a neighbor this often. Desert and grass both use it. */
const PAIR_CHANCE = 0.45;

const RETRIES = 20;

/** Two-tile gap. The origin sits in the middle of the edge: 4, 5, 6, or 7. */
const GAP_MIN = 4;
const GAP_SPAN = 4;

/** Bottom interior, left of the two center columns. The tiles around it are cleared. The south border stays. */
export const SPAWN_COL = 5;
export const SPAWN_ROW = 10;

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {'grass' | 'desert' | 'mountain' | 'snow'} Biome
 * @typedef {{ north: number | null, south: number | null, west: number | null, east: number | null }} Gaps
 * @typedef {{
 *   col: number,
 *   row: number,
 *   biome: Biome,
 *   tiles: string[][],
 *   gaps: Gaps,
 *   entrance: { col: number, row: number } | null,
 *   gate: { col: number, row: number } | null,
 * }} OverworldScreen
 * @typedef {{
 *   width: number,
 *   height: number,
 *   screens: OverworldScreen[][],
 *   start: { col: number, row: number },
 *   spawn: { col: number, row: number },
 *   entrance: { screenCol: number, screenRow: number, col: number, row: number },
 *   gate: { screenCol: number, screenRow: number, col: number, row: number },
 *   ironChest: { screenCol: number, screenRow: number, col: number, row: number } | null,
 *   heart: { screenCol: number, screenRow: number, col: number, row: number } | null,
 *   oldMan: { col: number, row: number } | null,
 * }} Overworld
 * @typedef {{
 *   hero: import('./sliceHero.js').SliceHero,
 *   screenCol: number,
 *   screenRow: number,
 *   potions: number,
 *   potionsUsed: number,
 *   entry: { x: number, y: number, facing: Facing },
 *   enteredDungeon: boolean,
 *   dungeonEntered: 0 | 1 | 2,
 *   gateKey: boolean,
 *   gateUnlocked: boolean,
 *   swordLevel: number,
 *   ironChestOpened: boolean,
 *   maxHearts: number,
 *   heartOverworld: boolean,
 *   note: string | null,
 *   seed: number,
 *   killed: string[],
 *   lizardsKilled: string[],
 *   spidersKilled: string[],
 *   bears: import('./bear.js').Bear[],
 *   lizards: import('./lizard.js').Lizard[],
 *   spiders: import('./spider.js').Spider[],
 *   pickups: import('./sliceWorld.js').HeartPickup[],
 *   ghosts: import('./deathGhost.js').DeathGhost[],
 *   dust: import('./dust.js').DustCloud[],
 *   phase: 'play' | 'dying',
 *   deathTime: number,
 *   bones: import('./heroDeath.js').Bone[] | null,
 * }} OverworldState
 */

/** @type {import('./bear.js').Bear[]} */
const NO_BEARS = [];
/** @type {import('./lizard.js').Lizard[]} */
const NO_LIZARDS = [];
/** @type {import('./spider.js').Spider[]} */
const NO_SPIDERS = [];
/** @type {string[]} */
const NO_KILLED = [];
/** @type {string[]} */
const NO_LIZARD_KILLS = [];
/** @type {string[]} */
const NO_SPIDER_KILLS = [];
/** @type {import('./sliceWorld.js').HeartPickup[]} */
const NO_PICKUPS = [];
/** @type {import('./deathGhost.js').DeathGhost[]} */
const NO_GHOSTS = [];
/** @type {import('./dust.js').DustCloud[]} */
const NO_DUST = [];

/**
 * Bottom row. Middle column, or the left of the two middle columns when the width is even.
 * @param {number} width
 * @param {number} height
 */
export function startScreen(width, height) {
  const col = width % 2 === 0 ? width / 2 - 1 : Math.floor(width / 2);
  return { col, row: height - 1 };
}

/**
 * @param {number} seed
 * @param {number} budgetMinutes
 * @returns {Overworld}
 */
export function generateOverworld(seed, budgetMinutes) {
  const grid = overworldGrid(budgetMinutes);
  const start = startScreen(grid.width, grid.height);
  const biomes = assignBiomes(seed, grid.width, grid.height, start, budgetMinutes);
  const entranceAt = pickEntranceScreen(seed, grid.width, grid.height, start, biomes);
  const gateAt = pickGateScreen(seed, grid.width, grid.height, start, biomes);
  /** @type {OverworldScreen[][]} */
  const screens = [];
  for (let row = 0; row < grid.height; row += 1) {
    /** @type {OverworldScreen[]} */
    const line = [];
    for (let col = 0; col < grid.width; col += 1) {
      const biome = biomes[`${col},${row}`];
      if (!biome) throw new Error(`No biome for screen ${col},${row}`);
      const cave = col === entranceAt.col && row === entranceAt.row;
      const gate = col === gateAt.col && row === gateAt.row;
      line.push(makeScreen(seed, col, row, grid.width, grid.height, cave, gate, biome));
    }
    screens.push(line);
  }
  const home = screens[start.row]?.[start.col];
  if (!home) throw new Error('The start screen is missing');
  clearSpawn(home.tiles, BIOME_LOOK.grass.floors[0]);
  const cave = findEntrance(screens);
  if (!cave) throw new Error('The overworld has no entrance');
  const gate = findGate(screens);
  if (!gate) throw new Error('The overworld has no gate');
  const world = {
    width: grid.width,
    height: grid.height,
    screens,
    start,
    spawn: { col: SPAWN_COL, row: SPAWN_ROW },
    entrance: cave,
    gate,
    ironChest: null,
    heart: /** @type {Overworld['heart']} */ (null),
    oldMan: /** @type {Overworld['oldMan']} */ (null),
  };
  world.heart = placeOverworldHeart(world, seed);
  world.oldMan = placeOldMan(home, seed);
  return world;
}

/**
 * @param {Overworld} world
 * @param {{
 *   hp?: number,
 *   potions?: number,
 *   potionsUsed?: number,
 *   screenCol?: number,
 *   screenRow?: number,
 *   x?: number,
 *   y?: number,
 *   facing?: Facing,
 *   seed?: number,
 *   killed?: string[],
 *   lizardsKilled?: string[],
 *   spidersKilled?: string[],
 *   swordLevel?: number,
 *   ironChestOpened?: boolean,
 *   gateKey?: boolean,
 *   gateUnlocked?: boolean,
 *   maxHearts?: number,
 *   heartOverworld?: boolean,
 * }} [options]
 * @returns {OverworldState}
 */
export function beginOverworld(world, options = {}) {
  const screenCol = options.screenCol ?? world.start.col;
  const screenRow = options.screenRow ?? world.start.row;
  const hero = createSliceHero({ col: world.spawn.col, row: world.spawn.row }, options.hp ?? START_HEARTS);
  if (options.x != null && options.y != null) {
    hero.x = options.x;
    hero.y = options.y;
  }
  if (options.facing) hero.facing = options.facing;
  hero.swordFacing = hero.facing;
  const entry = { x: hero.x, y: hero.y, facing: hero.facing };
  const seed = options.seed ?? 0;
  const killed = options.killed ? options.killed.slice() : NO_KILLED;
  const lizardsKilled = options.lizardsKilled ? options.lizardsKilled.slice() : NO_LIZARD_KILLS;
  const spidersKilled = options.spidersKilled ? options.spidersKilled.slice() : NO_SPIDER_KILLS;
  const bears = arrivedBears(world, seed, screenCol, screenRow, entry, killed);
  const lizards = arrivedLizards(world, seed, screenCol, screenRow, entry, lizardsKilled, bears);
  return {
    hero,
    screenCol,
    screenRow,
    potions: options.potions ?? 0,
    potionsUsed: options.potionsUsed ?? 0,
    entry,
    enteredDungeon: false,
    dungeonEntered: 0,
    gateKey: options.gateKey === true,
    gateUnlocked: options.gateUnlocked === true,
    swordLevel: options.swordLevel ?? 1,
    ironChestOpened: options.ironChestOpened === true,
    maxHearts: clampMaxHearts(options.maxHearts ?? START_HEARTS),
    heartOverworld: options.heartOverworld === true,
    note: null,
    seed,
    killed,
    lizardsKilled,
    spidersKilled,
    bears,
    lizards,
    spiders: arrivedSpiders(world, seed, screenCol, screenRow, entry, spidersKilled, bears, lizards),
    pickups: NO_PICKUPS,
    ghosts: NO_GHOSTS,
    dust: NO_DUST,
    phase: 'play',
    deathTime: 0,
    bones: null,
  };
}

/**
 * Walk, swing, and drink. A gap cuts to the neighbor. The cave ends the walk.
 * A bear, a lizard, or a spider on the screen uses the same sword, knockback, and heart rules as a monk.
 * Trees, bushes, rocks, and water stop the body the way a wall does.
 * The swing does not change them.
 * @param {Overworld} world
 * @param {OverworldState} state
 * @param {{ move: { x: number, y: number } | null, attack: boolean, usePotion: boolean, interact?: boolean, dismiss?: boolean }} input
 * @param {number} dtSeconds
 * @returns {{ state: OverworldState, events: import('./sliceWorld.js').WorldEvent[] }}
 */
export function stepOverworld(world, state, input, dtSeconds) {
  if (state.enteredDungeon) return { state, events: [] };
  if (state.note) return stepOverworldNote(state, input);
  if (state.phase === 'dying') return stepOverworldDying(world, state, dtSeconds);
  const screen = world.screens[state.screenRow]?.[state.screenCol];
  if (!screen) return { state, events: [] };
  /** @type {import('./sliceWorld.js').WorldEvent[]} */
  const events = [];
  let hero = state.hero;
  let potions = state.potions;
  let potionsUsed = state.potionsUsed;
  const heartMax = state.maxHearts ?? START_HEARTS;
  if (input.usePotion && potions > 0 && hero.hp > 0 && hero.hp < heartMax && potions <= POTION_CAP) {
    potions -= 1;
    potionsUsed += 1;
    hero = { ...hero, hp: Math.min(heartMax, hero.hp + POTION_HEAL) };
    events.push('potion');
    events.push({ type: 'potion_drink' });
  }
  if (input.attack && hero.swordWait <= 0 && hero.hp > 0) {
    hero = {
      ...hero,
      swordLeft: SWORD_ACTIVE,
      swordWait: SWORD_COOLDOWN,
      swordFacing: hero.facing,
      swordHit: false,
    };
    events.push('swing');
    events.push({ type: 'sword_swing' });
  }
  const ground = groundTiles(
    screen,
    world,
    state.ironChestOpened === true,
    state.screenCol,
    state.screenRow,
    state.gateUnlocked === true,
  );
  const moved = slide(hero, input.move, dtSeconds, ground, screen.gaps);
  hero = moved.hero;
  if (moved.depart) {
    const shifted = shiftScreen(world, state, hero, moved.depart, potions, potionsUsed, dtSeconds);
    return { state: shifted, events };
  }
  const gate = world.gate;
  if (
    input.interact === true &&
    state.gateUnlocked !== true &&
    gate &&
    gate.screenCol === state.screenCol &&
    gate.screenRow === state.screenRow &&
    nearCell(hero, gate)
  ) {
    if (state.gateKey === true) {
      return {
        state: {
          ...state,
          hero,
          potions,
          potionsUsed,
          gateKey: false,
          gateUnlocked: true,
          note: DOOR_OPENS_LINE,
        },
        events: [{ type: 'door_open' }],
      };
    }
    return {
      state: { ...state, hero, potions, potionsUsed, note: LOCKED_DOOR_LINE },
      events: [],
    };
  }
  const man = world.oldMan;
  if (
    input.interact === true &&
    man &&
    state.screenCol === world.start.col &&
    state.screenRow === world.start.row &&
    nearTile(hero, man.col, man.row)
  ) {
    return {
      state: { ...state, hero, potions, potionsUsed, note: INTERACT_MESSAGES.old_man },
      events,
    };
  }
  const fought = fightBears(state, hero, ground, events, dtSeconds);
  hero = tickTimers(fought.hero, dtSeconds);
  let maxHearts = state.maxHearts ?? START_HEARTS;
  let heartOverworld = state.heartOverworld === true;
  const heartSpot = world.heart;
  if (
    !fought.lethal &&
    hero.hp > 0 &&
    !heartOverworld &&
    maxHearts < MAX_HP &&
    heartSpot &&
    heartSpot.screenCol === state.screenCol &&
    heartSpot.screenRow === state.screenRow &&
    rectsOverlap(bodyRect(hero.x, hero.y), { x: heartSpot.col * TILE, y: heartSpot.row * TILE, w: TILE, h: TILE })
  ) {
    maxHearts += 1;
    hero = { ...hero, hp: maxHearts };
    heartOverworld = true;
    events.push({ type: 'heart_container' });
  }
  if (fought.lethal) {
    return {
      state: {
        ...state,
        hero,
        potions,
        potionsUsed,
        bears: fought.bears,
        lizards: fought.lizards,
        spiders: fought.spiders,
        pickups: fought.pickups,
        ghosts: fought.ghosts,
        dust: fought.dust,
        killed: fought.killed,
        lizardsKilled: fought.lizardsKilled,
        spidersKilled: fought.spidersKilled,
        phase: 'dying',
        deathTime: 0,
        bones: null,
      },
      events,
    };
  }
  const onEntrance = groundTile(ground, hero.x, hero.y) === 'ow_entrance';
  const onGate =
    onEntrance &&
    world.gate.screenCol === state.screenCol &&
    world.gate.screenRow === state.screenRow;
  const dungeonEntered = onGate ? 2 : onEntrance ? 1 : 0;
  const enteredDungeon = dungeonEntered !== 0;
  if (
    hero === state.hero &&
    potions === state.potions &&
    potionsUsed === state.potionsUsed &&
    fought.bears === state.bears &&
    fought.lizards === state.lizards &&
    fought.spiders === state.spiders &&
    fought.pickups === state.pickups &&
    fought.ghosts === state.ghosts &&
    fought.dust === state.dust &&
    fought.killed === state.killed &&
    fought.lizardsKilled === state.lizardsKilled &&
    fought.spidersKilled === state.spidersKilled &&
    maxHearts === (state.maxHearts ?? START_HEARTS) &&
    heartOverworld === (state.heartOverworld === true) &&
    !enteredDungeon
  ) {
    return { state, events };
  }
  return {
    state: {
      ...state,
      hero,
      potions,
      potionsUsed,
      maxHearts,
      heartOverworld,
      enteredDungeon,
      dungeonEntered,
      bears: fought.bears,
      lizards: fought.lizards,
      spiders: fought.spiders,
      pickups: fought.pickups,
      ghosts: fought.ghosts,
      dust: fought.dust,
      killed: fought.killed,
      lizardsKilled: fought.lizardsKilled,
      spidersKilled: fought.spidersKilled,
      phase: 'play',
      deathTime: 0,
      bones: null,
    },
    events,
  };
}

/**
 * The overworld beat is 25% of this run's budget. It is not in the dungeon
 * library, so the director never picks it as a room.
 * Recording it updates pace and elapsed. The completed list is then cleared
 * so the first dungeon room is still the start room. Wrap-up leaves
 * forceFinale set, and the director opens on the boss.
 * @param {number} budgetMinutes
 * @param {number} seed
 * @param {number} actualMinutes
 * @param {number} pausedMinutes
 * @param {boolean} forceFinale
 */
export function handoffDirector(budgetMinutes, seed, actualMinutes, pausedMinutes, forceFinale) {
  const beat = overworldBeat(budgetMinutes);
  const recorded = recordBeat(createRunState(budgetMinutes, seed), beat, actualMinutes, pausedMinutes);
  const director = {
    budgetMinutes: recorded.budgetMinutes,
    seed: recorded.seed,
    elapsedMinutes: recorded.elapsedMinutes,
    completed: /** @type {import('../engine/director.js').CompletedBeat[]} */ ([]),
    paceFactor: recorded.paceFactor,
    forceFinale,
  };
  const opening = nextSliceBeat(director);
  if (!opening) throw new Error('No dungeon room after the overworld');
  return { beat, director, opening };
}

/**
 * @param {number} budgetMinutes
 */
export function overworldBeat(budgetMinutes) {
  const typical = budgetMinutes * OVERWORLD_SHARE;
  return {
    id: 'slice_overworld',
    type: /** @type {import('../engine/beats.js').BeatType} */ ('explore'),
    phase: /** @type {import('../engine/beats.js').Phase[]} */ (['setup']),
    minMinutes: typical * 0.5,
    typicalMinutes: typical,
    maxMinutes: typical * 2,
    intensity: 1,
    tags: /** @type {string[]} */ ([]),
    optional: false,
    repeatable: false,
    requires: /** @type {string[]} */ ([]),
    grants: /** @type {string[]} */ ([]),
    room: 'overworld',
  };
}

/**
 * A snow screen at least 70% of the way to the farthest snow screen, rounded up.
 * If none qualifies, the snow screen farthest from the start. Ties use the seed.
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {{ col: number, row: number }} start
 * @param {Record<string, Biome>} biomes
 */
function pickEntranceScreen(seed, width, height, start, biomes) {
  /** @type {{ col: number, row: number, dist: number }[]} */
  const snow = [];
  let snowFar = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (biomes[`${col},${row}`] !== 'snow') continue;
      const dist = Math.abs(col - start.col) + Math.abs(row - start.row);
      if (dist > snowFar) snowFar = dist;
      snow.push({ col, row, dist });
    }
  }
  const need = Math.ceil(ENTRANCE_DISTANCE_SHARE * snowFar);
  const qualified = snow.filter((cell) => cell.dist >= need);
  let pool = qualified;
  if (pool.length === 0) {
    pool = snow.filter((cell) => cell.dist === snowFar);
  }
  const rng = mulberry32(mixSeed(seed, 'entrance-screen'));
  const picked = pool[Math.floor(rng() * pool.length)];
  if (!picked) throw new Error('The grid has no snow screen for the entrance');
  return picked;
}

/**
 * A mountain screen at least 70% of the way to the farthest mountain, rounded up.
 * If none qualifies, the farthest mountain screen. Ties use the seed.
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {{ col: number, row: number }} start
 * @param {Record<string, Biome>} biomes
 */
function pickGateScreen(seed, width, height, start, biomes) {
  /** @type {{ col: number, row: number, dist: number }[]} */
  const mountains = [];
  let far = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (biomes[`${col},${row}`] !== 'mountain') continue;
      const dist = Math.abs(col - start.col) + Math.abs(row - start.row);
      if (dist > far) far = dist;
      mountains.push({ col, row, dist });
    }
  }
  const need = Math.ceil(ENTRANCE_DISTANCE_SHARE * far);
  const qualified = mountains.filter((cell) => cell.dist >= need);
  let pool = qualified;
  if (pool.length === 0) pool = mountains.filter((cell) => cell.dist === far);
  const rng = mulberry32(mixSeed(seed, 'gate-screen'));
  const picked = pool[Math.floor(rng() * pool.length)];
  if (!picked) throw new Error('The grid has no mountain screen for the gate');
  return picked;
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @param {boolean} gate
 * @param {Biome} biome
 * @returns {OverworldScreen}
 */
function makeScreen(seed, col, row, width, height, cave, gate, biome) {
  for (let attempt = 0; attempt < RETRIES; attempt += 1) {
    const built = tryScreen(seed, col, row, width, height, cave, gate, biome, attempt);
    if (built) return built;
  }
  return fallbackScreen(seed, col, row, width, height, cave, gate, biome);
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @param {boolean} gate
 * @param {Biome} biome
 * @param {number} attempt
 * @returns {OverworldScreen | null}
 */
function tryScreen(seed, col, row, width, height, cave, gate, biome, attempt) {
  const look = BIOME_LOOK[biome];
  const rng = mulberry32(mixSeed(seed, `ow:${col},${row}:${attempt}`));
  const tiles = paintFloor(rng, look);
  const gaps = paintBorder(tiles, seed, col, row, width, height, look);
  const reserve = cave || gate ? 3 : 0;
  paintWater(tiles, rng, reserve, look);
  if (look.cliffs) paintCliffs(tiles, rng, reserve, look);
  paintScatter(tiles, rng, reserve, look);
  if (look.paths) paintPaths(tiles, rng);
  /** @type {{ col: number, row: number } | null} */
  let mouth = null;
  if (cave || gate) {
    mouth = placeEntrance(tiles, rng, look.entranceRock);
    if (!mouth) return null;
  }
  if (!gapsConnected(tiles, gaps, mouth)) return null;
  if (gate && mouth) {
    const line = tiles[mouth.row];
    if (line) line[mouth.col] = 'doorLocked';
  }
  return {
    col,
    row,
    biome,
    tiles,
    gaps,
    entrance: cave ? mouth : null,
    gate: gate ? mouth : null,
  };
}

/**
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {boolean} cave
 * @param {boolean} gate
 * @param {Biome} biome
 * @returns {OverworldScreen}
 */
function fallbackScreen(seed, col, row, width, height, cave, gate, biome) {
  const look = BIOME_LOOK[biome];
  const rng = mulberry32(mixSeed(seed, `ow:${col},${row}:clear`));
  const tiles = paintFloor(rng, look);
  const gaps = paintBorder(tiles, seed, col, row, width, height, look);
  for (let y = 1; y < ROWS - 1; y += 1) {
    const line = tiles[y];
    if (!line) continue;
    for (let x = 1; x < COLS - 1; x += 1) {
      if (isSolid(line[x])) line[x] = look.floors[0];
    }
  }
  const mouth = cave || gate ? placeEntrance(tiles, rng, look.entranceRock) : null;
  if ((cave || gate) && !mouth) throw new Error(`No cave tile on screen ${col},${row}`);
  if (gate && mouth) {
    const line = tiles[mouth.row];
    if (line) line[mouth.col] = 'doorLocked';
  }
  return {
    col,
    row,
    biome,
    tiles,
    gaps,
    entrance: cave ? mouth : null,
    gate: gate ? mouth : null,
  };
}

/**
 * @param {() => number} rng
 * @param {import('./biomes.js').BiomeLook} look
 * @returns {string[][]}
 */
function paintFloor(rng, look) {
  /** @type {string[][]} */
  const tiles = [];
  const rest = (1 - FLOOR_MAIN) / 2;
  for (let row = 0; row < ROWS; row += 1) {
    /** @type {string[]} */
    const line = [];
    for (let col = 0; col < COLS; col += 1) {
      const roll = rng();
      if (roll < FLOOR_MAIN) line.push(look.floors[0]);
      else if (roll < FLOOR_MAIN + rest) line.push(look.floors[1]);
      else line.push(look.floors[2]);
    }
    tiles.push(line);
  }
  return tiles;
}

/**
 * The biome border on the rim. A shared two-tile gap where a neighbor exists.
 * @param {string[][]} tiles
 * @param {number} seed
 * @param {number} col
 * @param {number} row
 * @param {number} width
 * @param {number} height
 * @param {import('./biomes.js').BiomeLook} look
 * @returns {Gaps}
 */
function paintBorder(tiles, seed, col, row, width, height, look) {
  for (let i = 0; i < COLS; i += 1) {
    const top = tiles[0];
    const bottom = tiles[ROWS - 1];
    if (top) top[i] = look.border;
    if (bottom) bottom[i] = look.border;
  }
  for (let i = 0; i < ROWS; i += 1) {
    const line = tiles[i];
    if (!line) continue;
    line[0] = look.border;
    line[COLS - 1] = look.border;
  }
  /** @type {Gaps} */
  const gaps = { north: null, south: null, west: null, east: null };
  const floor = look.floors[0];
  if (row > 0) gaps.north = openGap(tiles, seed, col, row - 1, col, row, 'north', floor);
  if (row < height - 1) gaps.south = openGap(tiles, seed, col, row, col, row + 1, 'south', floor);
  if (col > 0) gaps.west = openGap(tiles, seed, col - 1, row, col, row, 'west', floor);
  if (col < width - 1) gaps.east = openGap(tiles, seed, col, row, col + 1, row, 'east', floor);
  return gaps;
}

/**
 * @param {string[][]} tiles
 * @param {number} seed
 * @param {number} aCol
 * @param {number} aRow
 * @param {number} bCol
 * @param {number} bRow
 * @param {'north' | 'south' | 'west' | 'east'} edge
 * @param {string} floor
 */
function openGap(tiles, seed, aCol, aRow, bCol, bRow, edge, floor) {
  const origin = gapOrigin(seed, aCol, aRow, bCol, bRow);
  if (edge === 'north' || edge === 'south') {
    const line = tiles[edge === 'north' ? 0 : ROWS - 1];
    if (line) {
      line[origin] = floor;
      line[origin + 1] = floor;
    }
  } else {
    const x = edge === 'west' ? 0 : COLS - 1;
    for (let step = 0; step < 2; step += 1) {
      const line = tiles[origin + step];
      if (line) line[x] = floor;
    }
  }
  return origin;
}

/**
 * @param {number} seed
 * @param {number} aCol
 * @param {number} aRow
 * @param {number} bCol
 * @param {number} bRow
 */
function gapOrigin(seed, aCol, aRow, bCol, bRow) {
  const rng = mulberry32(mixSeed(seed, `gap:${aCol},${aRow}:${bCol},${bRow}`));
  return GAP_MIN + Math.floor(rng() * GAP_SPAN);
}

/**
 * Grass ponds vary from 2 to 3. Desert oases and mountain tarns are 2x2.
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {number} reserve
 * @param {import('./biomes.js').BiomeLook} look
 */
function paintWater(tiles, rng, reserve, look) {
  if (rng() >= look.waterChance) return;
  const size = look.waterMin === look.waterMax ? look.waterMin : rng() < 0.5 ? look.waterMin : look.waterMax;
  const span = 10 - size + 1;
  const c0 = 1 + Math.floor(rng() * span);
  const r0 = 1 + Math.floor(rng() * span);
  if (countBlocking(tiles) + size * size > blockCap(look.blockShare, reserve)) return;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const line = tiles[r0 + y];
      if (line) line[c0 + x] = 'ow_water';
    }
  }
}

/**
 * Two short cliff lines, each 2 to 4 tiles, so the mountain has corridors.
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {number} reserve
 * @param {import('./biomes.js').BiomeLook} look
 */
function paintCliffs(tiles, rng, reserve, look) {
  const cap = blockCap(look.blockShare, reserve);
  for (let run = 0; run < 2; run += 1) {
    const length = 2 + Math.floor(rng() * 3);
    const horizontal = rng() < 0.5;
    let col = 1 + Math.floor(rng() * 10);
    let row = 1 + Math.floor(rng() * 10);
    for (let step = 0; step < length; step += 1) {
      if (col < 1 || col > 10 || row < 1 || row > 10) break;
      if (countBlocking(tiles) >= cap) return;
      const line = tiles[row];
      if (line && !isSolid(line[col])) line[col] = look.border;
      if (horizontal) col += 1;
      else row += 1;
    }
  }
}

/**
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {number} reserve
 * @param {import('./biomes.js').BiomeLook} look
 */
function paintScatter(tiles, rng, reserve, look) {
  const cap = blockCap(look.blockShare, reserve);
  const extras = look.scatterMin + Math.floor(rng() * look.scatterSpan);
  for (let placed = 0; placed < extras; placed += 1) {
    if (countBlocking(tiles) >= cap) return;
    const col = 1 + Math.floor(rng() * 10);
    const row = 1 + Math.floor(rng() * 10);
    const kind = look.blockers[Math.floor(rng() * look.blockers.length)] ?? look.blockers[0];
    const line = tiles[row];
    if (!line || isSolid(line[col])) continue;
    line[col] = kind;
    if (rng() < PAIR_CHANCE && countBlocking(tiles) < cap) {
      const dc = rng() < 0.5 ? (rng() < 0.5 ? -1 : 1) : 0;
      const dr = dc === 0 ? (rng() < 0.5 ? -1 : 1) : 0;
      const nr = row + dr;
      const nc = col + dc;
      const next = tiles[nr];
      if (next && nr >= 1 && nr <= 10 && nc >= 1 && nc <= 10 && !isSolid(next[nc])) {
        next[nc] = kind;
      }
    }
  }
}

/**
 * @param {string[][]} tiles
 * @param {() => number} rng
 */
function paintPaths(tiles, rng) {
  if (rng() >= PATH_CHANCE) return;
  const strips = rng() < 0.5 ? 2 : 1;
  for (let strip = 0; strip < strips; strip += 1) {
    const horizontal = rng() < 0.5;
    const length = 3 + Math.floor(rng() * 2);
    let col = 1 + Math.floor(rng() * 10);
    let row = 1 + Math.floor(rng() * 10);
    for (let step = 0; step < length; step += 1) {
      if (col < 1 || col > 10 || row < 1 || row > 10) break;
      const line = tiles[row];
      if (!line || isSolid(line[col]) || line[col] === 'ow_entrance') break;
      line[col] = 'ow_path';
      if (horizontal) col += 1;
      else row += 1;
    }
  }
}

/**
 * Cave mouth. Rocks on the left, right, and top. The tile below stays walkable.
 * Columns 2–9 and rows 2–8, counting from 0.
 * @param {string[][]} tiles
 * @param {() => number} rng
 * @param {string} rock
 * @returns {{ col: number, row: number } | null}
 */
function placeEntrance(tiles, rng, rock) {
  /** @type {{ col: number, row: number }[]} */
  const spots = [];
  for (let row = 2; row <= 8; row += 1) {
    for (let col = 2; col <= 9; col += 1) spots.push({ col, row });
  }
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = spots[i];
    spots[i] = spots[j] ?? spots[i];
    spots[j] = swap ?? spots[j];
  }
  for (const spot of spots) {
    if (!spot) continue;
    const below = tiles[spot.row + 1];
    const line = tiles[spot.row];
    const above = tiles[spot.row - 1];
    if (!line || !below || !above) continue;
    if (isSolid(below[spot.col])) continue;
    line[spot.col] = 'ow_entrance';
    line[spot.col - 1] = rock;
    line[spot.col + 1] = rock;
    above[spot.col] = rock;
    return spot;
  }
  return null;
}

/**
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 * @param {{ col: number, row: number } | null} entrance
 */
function gapsConnected(tiles, gaps, entrance) {
  /** @type {{ c: number, r: number }[]} */
  const goals = [];
  if (gaps.north != null) {
    goals.push({ c: gaps.north, r: 0 }, { c: gaps.north + 1, r: 0 });
  }
  if (gaps.south != null) {
    goals.push({ c: gaps.south, r: ROWS - 1 }, { c: gaps.south + 1, r: ROWS - 1 });
  }
  if (gaps.west != null) {
    goals.push({ c: 0, r: gaps.west }, { c: 0, r: gaps.west + 1 });
  }
  if (gaps.east != null) {
    goals.push({ c: COLS - 1, r: gaps.east }, { c: COLS - 1, r: gaps.east + 1 });
  }
  if (entrance) {
    goals.push({ c: entrance.col, r: entrance.row });
    goals.push({ c: entrance.col, r: entrance.row + 1 });
  }
  if (goals.length === 0) return true;
  const origin = goals[0];
  if (!origin) return false;
  const seen = flood(tiles, origin.c, origin.r);
  return goals.every((cell) => seen.has(`${cell.c},${cell.r}`));
}

/**
 * @param {string[][]} tiles
 * @param {number} col
 * @param {number} row
 */
function flood(tiles, col, row) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {{ c: number, r: number }[]} */
  const queue = [{ c: col, r: row }];
  while (queue.length > 0) {
    const cell = queue.pop();
    if (!cell) continue;
    if (cell.c < 0 || cell.r < 0 || cell.c >= COLS || cell.r >= ROWS) continue;
    const key = `${cell.c},${cell.r}`;
    if (seen.has(key)) continue;
    const line = tiles[cell.r];
    if (!line || isSolid(line[cell.c])) continue;
    seen.add(key);
    queue.push(
      { c: cell.c + 1, r: cell.r },
      { c: cell.c - 1, r: cell.r },
      { c: cell.c, r: cell.r + 1 },
      { c: cell.c, r: cell.r - 1 },
    );
  }
  return seen;
}

/**
 * @param {string[][]} tiles
 * @param {string} floor
 */
function clearSpawn(tiles, floor) {
  for (let row = SPAWN_ROW - 1; row <= SPAWN_ROW + 1; row += 1) {
    // The south edge of the map has no gap. Leave those trees so it does not look open.
    if (row >= ROWS - 1) continue;
    for (let col = SPAWN_COL - 1; col <= SPAWN_COL + 1; col += 1) {
      const line = tiles[row];
      if (!line || col < 0 || col >= COLS) continue;
      if (isSolid(line[col])) line[col] = floor;
    }
  }
}

/**
 * @param {OverworldScreen[][]} screens
 */
function findEntrance(screens) {
  for (const line of screens) {
    for (const screen of line) {
      if (!screen.entrance) continue;
      return {
        screenCol: screen.col,
        screenRow: screen.row,
        col: screen.entrance.col,
        row: screen.entrance.row,
      };
    }
  }
  return null;
}

/**
 * @param {OverworldScreen[][]} screens
 */
function findGate(screens) {
  for (const line of screens) {
    for (const screen of line) {
      if (!screen.gate) continue;
      return {
        screenCol: screen.col,
        screenRow: screen.row,
        col: screen.gate.col,
        row: screen.gate.row,
      };
    }
  }
  return null;
}

/**
 * @param {string[][]} tiles
 */
function countBlocking(tiles) {
  let count = 0;
  for (let row = 1; row < ROWS - 1; row += 1) {
    const line = tiles[row];
    if (!line) continue;
    for (let col = 1; col < COLS - 1; col += 1) {
      if (isSolid(line[col])) count += 1;
    }
  }
  return count;
}

/**
 * @param {number} share
 * @param {number} [reserve] Tiles held for the cave rocks.
 */
function blockCap(share, reserve = 0) {
  return Math.max(0, Math.floor((COLS - 2) * (ROWS - 2) * share) - reserve);
}

/**
 * The hero crossed a gap. The bear on the old screen is dropped.
 * A living bear on the new screen starts at its spawn.
 * @param {Overworld} world
 * @param {OverworldState} state
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {{ dir: 'north' | 'south' | 'west' | 'east', x: number, y: number }} left
 * @param {number} potions
 * @param {number} potionsUsed
 * @param {number} dtSeconds
 * @returns {OverworldState}
 */
function shiftScreen(world, state, hero, left, potions, potionsUsed, dtSeconds) {
  let screenCol = state.screenCol;
  let screenRow = state.screenRow;
  if (left.dir === 'west') screenCol -= 1;
  else if (left.dir === 'east') screenCol += 1;
  else if (left.dir === 'north') screenRow -= 1;
  else screenRow += 1;
  const arrived = { ...hero, x: left.x, y: left.y };
  const entry = { x: arrived.x, y: arrived.y, facing: arrived.facing };
  const standing = world.screens[screenRow]?.[screenCol];
  const standingTiles = standing
    ? groundTiles(standing, world, state.ironChestOpened === true, screenCol, screenRow, state.gateUnlocked === true)
    : null;
  const onEntrance = standingTiles ? groundTile(standingTiles, arrived.x, arrived.y) === 'ow_entrance' : false;
  const onGate = onEntrance && world.gate.screenCol === screenCol && world.gate.screenRow === screenRow;
  const dungeonEntered = onGate ? 2 : onEntrance ? 1 : 0;
  const enteredDungeon = dungeonEntered !== 0;
  const bears = arrivedBears(world, state.seed, screenCol, screenRow, entry, state.killed);
  const lizards = arrivedLizards(world, state.seed, screenCol, screenRow, entry, state.lizardsKilled ?? NO_LIZARD_KILLS, bears);
  return {
    ...state,
    hero: tickTimers(arrived, dtSeconds),
    screenCol,
    screenRow,
    potions,
    potionsUsed,
    entry,
    enteredDungeon,
    dungeonEntered,
    bears,
    lizards,
    spiders: arrivedSpiders(
      world,
      state.seed,
      screenCol,
      screenRow,
      entry,
      state.spidersKilled ?? NO_SPIDER_KILLS,
      bears,
      lizards,
    ),
    pickups: NO_PICKUPS,
    ghosts: NO_GHOSTS,
    dust: NO_DUST,
    phase: 'play',
    deathTime: 0,
    bones: null,
  };
}

/**
 * @param {Overworld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number, facing: Facing }} entry
 * @param {string[]} killed
 */
function arrivedBears(world, seed, screenCol, screenRow, entry, killed) {
  const bear = bearForEntry(world, seed, screenCol, screenRow, entry, killed);
  return bear ? [bear] : NO_BEARS;
}

/**
 * @param {Overworld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number, facing: Facing }} entry
 * @param {string[]} killed
 * @param {import('./bear.js').Bear[]} bears
 */
function arrivedLizards(world, seed, screenCol, screenRow, entry, killed, bears) {
  const standing = bears[0];
  const bearTile = standing ? { col: standing.x / TILE, row: standing.y / TILE } : null;
  const lizard = lizardForEntry(world, seed, screenCol, screenRow, entry, killed, bearTile);
  return lizard ? [lizard] : NO_LIZARDS;
}

/**
 * @param {Overworld} world
 * @param {number} seed
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {{ x: number, y: number, facing: Facing }} entry
 * @param {string[]} killed
 * @param {import('./bear.js').Bear[]} bears
 * @param {import('./lizard.js').Lizard[]} lizards
 */
function arrivedSpiders(world, seed, screenCol, screenRow, entry, killed, bears, lizards) {
  /** @type {{ col: number, row: number }[]} */
  const standing = [];
  if (bears[0]) standing.push({ col: bears[0].x / TILE, row: bears[0].y / TILE });
  if (lizards[0]) standing.push({ col: lizards[0].x / TILE, row: lizards[0].y / TILE });
  const spider = spiderForEntry(world, seed, screenCol, screenRow, entry, killed, standing);
  return spider ? [spider] : NO_SPIDERS;
}

/**
 * Move each enemy, then one sword hit, then contact. The bear is checked
 * before the lizard. A new ghost or dust cloud is appended after the age
 * step, so this frame does not shorten it.
 * @param {OverworldState} state
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {string[][]} tiles
 * @param {import('./sliceWorld.js').WorldEvent[]} events
 * @param {number} dtSeconds
 */
function fightBears(state, hero, tiles, events, dtSeconds) {
  const before = state.bears ?? NO_BEARS;
  const stepped = before.map((bear) => stepBear(bear, hero, dtSeconds, tiles));
  let struck = false;
  const after = stepped.map((bear) => {
    if (struck || !bear.alive || hero.swordLeft <= 0 || hero.swordHit) return bear;
    if (!rectsOverlap(swordRect(hero.x, hero.y, hero.swordFacing), bodyRect(bear.x, bear.y))) return bear;
    struck = true;
    const knocked = knockback(bear.x, bear.y, hero.swordFacing, tiles);
    const hp = bear.hp - swordHitDamage(state.swordLevel, false);
    return { ...bear, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
  });
  if (struck) hero = { ...hero, swordHit: true };
  const lizardsBefore = state.lizards ?? NO_LIZARDS;
  const lizardsStepped = lizardsBefore.map((lizard) => stepLizard(lizard, hero, dtSeconds, tiles));
  const lizardsAfter = lizardsStepped.map((lizard) => {
    if (struck || !lizard.alive || hero.swordLeft <= 0 || hero.swordHit) return lizard;
    if (!rectsOverlap(swordRect(hero.x, hero.y, hero.swordFacing), lizardBodyRect(lizard.x, lizard.y))) return lizard;
    struck = true;
    const knocked = knockback(lizard.x, lizard.y, hero.swordFacing, tiles);
    const hp = lizard.hp - swordHitDamage(state.swordLevel, false);
    return { ...lizard, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
  });
  if (struck) hero = { ...hero, swordHit: true };
  const spidersBefore = state.spiders ?? NO_SPIDERS;
  const spidersStepped = spidersBefore.map((spider) => stepSpider(spider, hero, dtSeconds, tiles));
  const spidersAfter = spidersStepped.map((spider) => {
    if (struck || !spider.alive || hero.swordLeft <= 0 || hero.swordHit) return spider;
    if (!rectsOverlap(swordRect(hero.x, hero.y, hero.swordFacing), spiderBodyRect(spider.x, spider.y))) return spider;
    struck = true;
    const knocked = knockback(spider.x, spider.y, hero.swordFacing, tiles);
    const hp = spider.hp - swordHitDamage(state.swordLevel, false);
    return { ...spider, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
  });
  if (struck) hero = { ...hero, swordHit: true };
  for (let index = 0; index < after.length; index += 1) {
    const next = after[index];
    if (stepped[index]?.alive && next && !next.alive) events.push({ type: 'enemy_died', kind: 'bear' });
  }
  for (let index = 0; index < lizardsAfter.length; index += 1) {
    const next = lizardsAfter[index];
    if (lizardsStepped[index]?.alive && next && !next.alive) events.push({ type: 'enemy_died', kind: 'lizard' });
  }
  for (let index = 0; index < spidersAfter.length; index += 1) {
    const next = spidersAfter[index];
    if (spidersStepped[index]?.alive && next && !next.alive) events.push({ type: 'enemy_died', kind: 'spider' });
  }
  let ghosts = stepGhosts(state.ghosts ?? NO_GHOSTS, dtSeconds);
  const bornGhosts = ghostsFromDeaths(stepped, after, 'bear')
    .concat(ghostsFromDeaths(lizardsStepped, lizardsAfter, 'lizard'))
    .concat(ghostsFromDeaths(spidersStepped, spidersAfter, 'spider'));
  if (bornGhosts.length > 0) ghosts = ghosts.concat(bornGhosts);
  let dust = stepDust(state.dust ?? NO_DUST, dtSeconds);
  const bornDust = dustFromDeaths(stepped, after, 'bear')
    .concat(dustFromDeaths(lizardsStepped, lizardsAfter, 'lizard'))
    .concat(dustFromDeaths(spidersStepped, spidersAfter, 'spider'));
  if (bornDust.length > 0) dust = capDust(dust.concat(bornDust));
  let killed = state.killed ?? NO_KILLED;
  let lizardsKilled = state.lizardsKilled ?? NO_LIZARD_KILLS;
  let spidersKilled = state.spidersKilled ?? NO_SPIDER_KILLS;
  let pickups = state.pickups ?? NO_PICKUPS;
  for (let index = 0; index < after.length; index += 1) {
    const prev = stepped[index];
    const next = after[index];
    if (!prev?.alive || !next || next.alive) continue;
    if (!killed.includes(next.id)) killed = killed.concat(next.id);
    const drop = heartDrop(state.seed, next.id, next.x, next.y, 'bear');
    if (drop) pickups = pickups.concat(drop);
  }
  for (let index = 0; index < lizardsAfter.length; index += 1) {
    const prev = lizardsStepped[index];
    const next = lizardsAfter[index];
    if (!prev?.alive || !next || next.alive) continue;
    if (!lizardsKilled.includes(next.id)) lizardsKilled = lizardsKilled.concat(next.id);
    const drop = heartDrop(state.seed, next.id, next.x, next.y, 'lizard');
    if (drop) pickups = pickups.concat(drop);
  }
  for (let index = 0; index < spidersAfter.length; index += 1) {
    const prev = spidersStepped[index];
    const next = spidersAfter[index];
    if (!prev?.alive || !next || next.alive) continue;
    if (!spidersKilled.includes(next.id)) spidersKilled = spidersKilled.concat(next.id);
    const drop = heartDrop(state.seed, next.id, next.x, next.y, 'spider');
    if (drop) pickups = pickups.concat(drop);
  }
  const bears = keptBears(before, after);
  const lizards = keptLizards(lizardsBefore, lizardsAfter);
  const spiders = keptSpiders(spidersBefore, spidersAfter);
  let lethal = false;
  if (hero.hp > 0 && hero.invuln <= 0) {
    const touching = bears.find((bear) => rectsOverlap(bodyRect(hero.x, hero.y), bodyRect(bear.x, bear.y)));
    if (touching) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(touching, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      events.push('hurt');
      if (hp <= 0) {
        events.push({ type: 'hero_died' });
        lethal = true;
      } else events.push({ type: 'hero_hurt' });
    }
  }
  if (hero.hp > 0 && hero.invuln <= 0) {
    const swiping = bears.find((bear) => {
      const box = bearSwipeRect(bear);
      return box != null && rectsOverlap(bodyRect(hero.x, hero.y), box);
    });
    if (swiping) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(swiping, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      events.push('hurt');
      if (hp <= 0) {
        events.push({ type: 'hero_died' });
        lethal = true;
      } else events.push({ type: 'hero_hurt' });
    }
  }
  if (hero.hp > 0 && hero.invuln <= 0) {
    const touching = lizards.find((lizard) => rectsOverlap(bodyRect(hero.x, hero.y), lizardBodyRect(lizard.x, lizard.y)));
    if (touching) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(touching, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      events.push('hurt');
      if (hp <= 0) {
        events.push({ type: 'hero_died' });
        lethal = true;
      } else events.push({ type: 'hero_hurt' });
    }
  }
  if (hero.hp > 0 && hero.invuln <= 0) {
    const licking = lizards.find((lizard) => {
      const box = lizardTongueRect(lizard, tiles);
      return box != null && rectsOverlap(bodyRect(hero.x, hero.y), box);
    });
    if (licking) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(licking, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      events.push('hurt');
      if (hp <= 0) {
        events.push({ type: 'hero_died' });
        lethal = true;
      } else events.push({ type: 'hero_hurt' });
    }
  }
  if (hero.hp > 0 && hero.invuln <= 0) {
    const touching = spiders.find((spider) => rectsOverlap(bodyRect(hero.x, hero.y), spiderBodyRect(spider.x, spider.y)));
    if (touching) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(touching, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      events.push('hurt');
      if (hp <= 0) {
        events.push({ type: 'hero_died' });
        lethal = true;
      } else events.push({ type: 'hero_hurt' });
    }
  }
  if (!lethal) {
    const collected = collectHearts(pickups, hero, dtSeconds, state.maxHearts ?? START_HEARTS);
    pickups = collected.pickups;
    if (collected.gained > 0) hero = { ...hero, hp: collected.hp };
    for (let index = 0; index < collected.gained; index += 1) events.push({ type: 'heart_pickup' });
  }
  return { hero, bears, lizards, spiders, pickups, ghosts, dust, killed, lizardsKilled, spidersKilled, lethal };
}

/**
 * @param {import('./bear.js').Bear[]} before
 * @param {import('./bear.js').Bear[]} after
 */
function keptBears(before, after) {
  if (before.length === after.length) {
    let same = true;
    for (let index = 0; index < before.length; index += 1) {
      if (before[index] !== after[index]) {
        same = false;
        break;
      }
    }
    if (same) return before;
  }
  return after.filter((bear) => bear.alive);
}

/**
 * @param {import('./lizard.js').Lizard[]} before
 * @param {import('./lizard.js').Lizard[]} after
 */
function keptLizards(before, after) {
  if (before.length === after.length) {
    let same = true;
    for (let index = 0; index < before.length; index += 1) {
      if (before[index] !== after[index]) {
        same = false;
        break;
      }
    }
    if (same) return before;
  }
  return after.filter((lizard) => lizard.alive);
}

/**
 * @param {import('./spider.js').Spider[]} before
 * @param {import('./spider.js').Spider[]} after
 */
function keptSpiders(before, after) {
  if (before.length === after.length) {
    let same = true;
    for (let index = 0; index < before.length; index += 1) {
      if (before[index] !== after[index]) {
        same = false;
        break;
      }
    }
    if (same) return before;
  }
  return after.filter((spider) => spider.alive);
}

/**
 * The bear and the lizard use the monk's 15%. The spider uses 20%.
 * A missing roll does not drop one.
 * The heart sits on the corpse and is cleared when the screen changes.
 * @param {number} seed
 * @param {string} id
 * @param {number} x
 * @param {number} y
 * @param {'bear' | 'lizard' | 'spider'} kind
 * @returns {import('./sliceWorld.js').HeartPickup | null}
 */
function heartDrop(seed, id, x, y, kind) {
  const roll = mulberry32(mixSeed(seed, `${kind}-heart:${id}`))();
  const chance = kind === 'spider' ? SPIDER_HEART_DROP_CHANCE : HEART_DROP_CHANCE;
  if (roll >= chance) return null;
  return { x, y, age: 0 };
}

/**
 * Hearts older than 8 seconds are gone. A full hero leaves the heart.
 * @param {import('./sliceWorld.js').HeartPickup[]} pickups
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {number} dtSeconds
 * @param {number} maxHearts
 */
function collectHearts(pickups, hero, dtSeconds, maxHearts) {
  if (pickups.length === 0) return { pickups, hp: hero.hp, gained: 0 };
  let hp = hero.hp;
  let gained = 0;
  /** @type {import('./sliceWorld.js').HeartPickup[]} */
  const next = [];
  const body = bodyRect(hero.x, hero.y);
  for (const drop of pickups) {
    const age = drop.age + dtSeconds;
    if (age >= HEART_DROP_SECONDS) continue;
    const tile = { x: drop.x, y: drop.y, w: TILE, h: TILE };
    if (hp > 0 && hp < maxHearts && rectsOverlap(body, tile)) {
      hp = Math.min(maxHearts, hp + 1);
      gained += 1;
      continue;
    }
    next.push(age === drop.age ? drop : { ...drop, age });
  }
  return { pickups: next.length === pickups.length && gained === 0 && next.every((drop, index) => drop === pickups[index]) ? pickups : next, hp, gained };
}

/**
 * The last heart plays the dungeon death pictures, then the hero is back
 * at this screen's entry with 3 hearts. There is no room-reload fade.
 * Living bears, lizards, and spiders return to their spawn tiles. Killed ones stay dead.
 * @param {Overworld} world
 * @param {OverworldState} state
 * @param {number} dtSeconds
 * @returns {{ state: OverworldState, events: import('./sliceWorld.js').WorldEvent[] }}
 */
function stepOverworldDying(world, state, dtSeconds) {
  const deathTime = state.deathTime + dtSeconds;
  const ghosts = stepGhosts(state.ghosts ?? NO_GHOSTS, dtSeconds);
  const dust = stepDust(state.dust ?? NO_DUST, dtSeconds);
  let bones = state.bones;
  if (deathTime >= HERO_FLASH_SECONDS) {
    const tBurst = deathTime - HERO_FLASH_SECONDS;
    if (!bones) bones = spawnBones(state.hero);
    bones = poseBones(bones, tBurst);
  }
  if (deathTime >= HERO_DEATH_SECONDS) {
    const entry = state.entry;
    const bears = arrivedBears(world, state.seed, state.screenCol, state.screenRow, entry, state.killed);
    const lizards = arrivedLizards(
      world,
      state.seed,
      state.screenCol,
      state.screenRow,
      entry,
      state.lizardsKilled ?? NO_LIZARD_KILLS,
      bears,
    );
    const hero = {
      ...state.hero,
      x: entry.x,
      y: entry.y,
      facing: entry.facing,
      swordFacing: entry.facing,
      hp: RESPAWN_HP,
      invuln: 0,
      swordLeft: 0,
      swordWait: 0,
      swordHit: false,
    };
    return {
      state: {
        ...state,
        hero,
        bears,
        lizards,
        spiders: arrivedSpiders(
          world,
          state.seed,
          state.screenCol,
          state.screenRow,
          entry,
          state.spidersKilled ?? NO_SPIDER_KILLS,
          bears,
          lizards,
        ),
        pickups: NO_PICKUPS,
        ghosts: NO_GHOSTS,
        dust: NO_DUST,
        phase: 'play',
        deathTime: 0,
        bones: null,
      },
      events: [],
    };
  }
  return { state: { ...state, deathTime, ghosts, dust, bones }, events: [] };
}

/**
 * One iron-sword chest. Not the start, the entrance, or a mountain screen.
 * The tile is walkable, at least 3 tiles from every gap, and has a connected neighbor.
 * @param {Overworld} world
 * @param {number} seed
 * @returns {Overworld['ironChest']}
 */
export function placeIronChest(world, seed) {
  const rng = mulberry32(mixSeed(seed >>> 0, 'iron-chest'));
  const bears = bearSpawns(world, seed);
  const lizards = lizardSpawns(world, seed);
  const spiders = spiderSpawns(world, seed);
  /** @type {NonNullable<Overworld['ironChest']>[]} */
  const spots = [];
  for (let row = 0; row < world.height; row += 1) {
    for (let col = 0; col < world.width; col += 1) {
      if (col === world.start.col && row === world.start.row) continue;
      if (col === world.entrance.screenCol && row === world.entrance.screenRow) continue;
      const screen = world.screens[row]?.[col];
      if (!screen || screen.biome === 'mountain') continue;
      const key = `${col},${row}`;
      /** @type {Set<string>} */
      const taken = new Set();
      for (const spawn of [bears[key], lizards[key], spiders[key]]) {
        if (spawn) taken.add(`${spawn.col},${spawn.row}`);
      }
      const open = reachableFloor(screen);
      for (let y = 1; y < ROWS - 1; y += 1) {
        for (let x = 1; x < COLS - 1; x += 1) {
          if (taken.has(`${x},${y}`)) continue;
          const tile = screen.tiles[y]?.[x];
          if (!tile || isSolid(tile) || tile === 'ow_entrance') continue;
          if (!clearOfGaps(x, y, screen.gaps)) continue;
          const linked = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => open.has(`${x + /** @type {number} */ (dx)},${y + /** @type {number} */ (dy)}`));
          if (!linked) continue;
          spots.push({ screenCol: col, screenRow: row, col: x, row: y });
        }
      }
    }
  }
  if (spots.length === 0) return null;
  return spots[Math.floor(rng() * spots.length)] ?? null;
}

/**
 * @param {number} col
 * @param {number} row
 * @param {Gaps} gaps
 */
function clearOfGaps(col, row, gaps) {
  for (const cell of gapCells(gaps)) {
    if (Math.max(Math.abs(cell.col - col), Math.abs(cell.row - row)) < 3) return false;
  }
  return true;
}

/**
 * @param {Gaps} gaps
 * @returns {{ col: number, row: number }[]}
 */
function gapCells(gaps) {
  /** @type {{ col: number, row: number }[]} */
  const cells = [];
  if (gaps.north != null) {
    cells.push({ col: gaps.north, row: 0 }, { col: gaps.north + 1, row: 0 });
  }
  if (gaps.south != null) {
    cells.push({ col: gaps.south, row: ROWS - 1 }, { col: gaps.south + 1, row: ROWS - 1 });
  }
  if (gaps.west != null) {
    cells.push({ col: 0, row: gaps.west }, { col: 0, row: gaps.west + 1 });
  }
  if (gaps.east != null) {
    cells.push({ col: COLS - 1, row: gaps.east }, { col: COLS - 1, row: gaps.east + 1 });
  }
  return cells;
}

/**
 * Walkable tiles that can be reached from a gap.
 * @param {OverworldScreen} screen
 */
function reachableFloor(screen) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {{ col: number, row: number }[]} */
  const queue = [];
  /**
   * @param {number} col
   * @param {number} row
   */
  const add = (col, row) => {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return;
    const tile = screen.tiles[row]?.[col];
    if (!tile || isSolid(tile)) return;
    const key = `${col},${row}`;
    if (seen.has(key)) return;
    seen.add(key);
    queue.push({ col, row });
  };
  for (const cell of gapCells(screen.gaps)) {
    add(cell.col, cell.row);
    add(cell.col + (cell.row === 0 || cell.row === ROWS - 1 ? 0 : 1), cell.row);
    if (cell.row === 0) add(cell.col, 1);
    if (cell.row === ROWS - 1) add(cell.col, ROWS - 2);
    if (cell.col === 0) add(1, cell.row);
    if (cell.col === COLS - 1) add(COLS - 2, cell.row);
  }
  while (queue.length > 0) {
    const cell = queue.shift();
    if (!cell) break;
    add(cell.col + 1, cell.row);
    add(cell.col - 1, cell.row);
    add(cell.col, cell.row + 1);
    add(cell.col, cell.row - 1);
  }
  return seen;
}

/**
 * The chest blocks like a pillar. The stored floor tile stays put.
 * @param {OverworldScreen} screen
 * @param {Overworld['ironChest']} chest
 * @param {boolean} opened
 * @param {number} screenCol
 * @param {number} screenRow
 */
function chestTiles(screen, chest, opened, screenCol, screenRow) {
  if (!chest || chest.screenCol !== screenCol || chest.screenRow !== screenRow) return screen.tiles;
  const tiles = screen.tiles.map((row) => row.slice());
  const line = tiles[chest.row];
  if (line) line[chest.col] = opened ? 'chestOpen' : 'chest';
  return tiles;
}

/**
 * The chest overlay, plus the old man on the start screen. He is solid.
 * The floor tile under him stays in the screen so the drawing can show both.
 * @param {OverworldScreen} screen
 * @param {Overworld} world
 * @param {boolean} opened
 * @param {number} screenCol
 * @param {number} screenRow
 * @param {boolean} gateUnlocked
 */
function groundTiles(screen, world, opened, screenCol, screenRow, gateUnlocked) {
  let tiles = chestTiles(screen, world.ironChest, opened, screenCol, screenRow);
  const man = world.oldMan;
  if (man && screenCol === world.start.col && screenRow === world.start.row) {
    if (tiles === screen.tiles) tiles = tiles.map((row) => row.slice());
    const line = tiles[man.row];
    if (line) line[man.col] = 'old_man';
  }
  if (gateUnlocked && screenCol === world.gate.screenCol && screenRow === world.gate.screenRow) {
    if (tiles === screen.tiles) tiles = tiles.map((row) => row.slice());
    const line = tiles[world.gate.row];
    if (line) line[world.gate.col] = 'ow_entrance';
  }
  return tiles;
}

/**
 * What the screen draws. A locked gate stays the locked door.
 * An unlocked gate draws the cave mouth.
 * @param {OverworldScreen} screen
 * @param {Overworld} world
 * @param {boolean} gateUnlocked
 */
export function visibleTiles(screen, world, gateUnlocked) {
  if (!gateUnlocked || screen.col !== world.gate.screenCol || screen.row !== world.gate.screenRow) {
    return screen.tiles;
  }
  const tiles = screen.tiles.map((row) => row.slice());
  const line = tiles[world.gate.row];
  if (line) line[world.gate.col] = 'ow_entrance';
  return tiles;
}

/**
 * The tile under the snow cave. Leaving dungeon 1 stands the hero here.
 * @param {Overworld} world
 */
export function dungeon1ReturnTile(world) {
  return {
    screenCol: world.entrance.screenCol,
    screenRow: world.entrance.screenRow,
    x: world.entrance.col * TILE,
    y: (world.entrance.row + 1) * TILE,
    facing: /** @type {Facing} */ ('up'),
  };
}

/**
 * Chebyshev distance of one tile, including the cell itself.
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {{ col: number, row: number }} cell
 */
function nearCell(hero, cell) {
  const heroCol = Math.floor((hero.x + TILE / 2) / TILE);
  const heroRow = Math.floor((hero.y + TILE / 2) / TILE);
  return Math.abs(cell.col - heroCol) <= 1 && Math.abs(cell.row - heroRow) <= 1;
}

/**
 * One standing tile on the start screen. The seed orders the candidates.
 * A tile that would split the gaps is skipped for the next one.
 * @param {OverworldScreen} screen
 * @param {number} seed
 * @returns {{ col: number, row: number } | null}
 */
function placeOldMan(screen, seed) {
  /** @type {{ col: number, row: number }[]} */
  const spots = [];
  /** @type {{ col: number, row: number }[]} */
  const blocked = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (isSolid(screen.tiles[row]?.[col])) blocked.push({ col, row });
    }
  }
  /** @type {{ col: number, row: number }[]} */
  const gaps = [];
  if (screen.gaps.north != null) {
    gaps.push({ col: screen.gaps.north, row: 0 }, { col: screen.gaps.north + 1, row: 0 });
  }
  if (screen.gaps.south != null) {
    gaps.push({ col: screen.gaps.south, row: ROWS - 1 }, { col: screen.gaps.south + 1, row: ROWS - 1 });
  }
  if (screen.gaps.west != null) {
    gaps.push({ col: 0, row: screen.gaps.west }, { col: 0, row: screen.gaps.west + 1 });
  }
  if (screen.gaps.east != null) {
    gaps.push({ col: COLS - 1, row: screen.gaps.east }, { col: COLS - 1, row: screen.gaps.east + 1 });
  }
  for (let row = 1; row < ROWS - 1; row += 1) {
    for (let col = 1; col < COLS - 1; col += 1) {
      if (isSolid(screen.tiles[row]?.[col])) continue;
      if (Math.max(Math.abs(col - SPAWN_COL), Math.abs(row - SPAWN_ROW)) < 3) continue;
      if (gaps.some((gap) => Math.max(Math.abs(col - gap.col), Math.abs(row - gap.row)) < 2)) continue;
      if (blocked.some((tile) => Math.max(Math.abs(col - tile.col), Math.abs(row - tile.row)) < 2)) continue;
      spots.push({ col, row });
    }
  }
  const rng = mulberry32(mixSeed(seed, 'old-man'));
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = spots[i];
    spots[i] = spots[j] ?? spots[i];
    spots[j] = swap ?? spots[j];
  }
  for (const spot of spots) {
    if (!spot) continue;
    const tiles = screen.tiles.map((row) => row.slice());
    const line = tiles[spot.row];
    if (line) line[spot.col] = 'old_man';
    if (gapsConnected(tiles, screen.gaps, null)) return spot;
  }
  return null;
}

/**
 * The hero's center tile is the old man's tile or one of the eight around it.
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {number} col
 * @param {number} row
 */
function nearTile(hero, col, row) {
  const hereCol = Math.floor((hero.x + TILE / 2) / TILE);
  const hereRow = Math.floor((hero.y + TILE / 2) / TILE);
  return Math.abs(hereCol - col) <= 1 && Math.abs(hereRow - row) <= 1;
}

/**
 * @param {import('./sliceHero.js').SliceHero} hero
 */
function facedCell(hero) {
  const col = Math.floor((hero.x + TILE / 2) / TILE);
  const row = Math.floor((hero.y + TILE / 2) / TILE);
  if (hero.facing === 'left') return { col: col - 1, row };
  if (hero.facing === 'right') return { col: col + 1, row };
  if (hero.facing === 'up') return { col, row: row - 1 };
  return { col, row: row + 1 };
}

/**
 * The sword line uses the same hold as a dungeon note. A potion still drinks.
 * @param {OverworldState} state
 * @param {{ usePotion: boolean, interact?: boolean, dismiss?: boolean }} input
 */
function stepOverworldNote(state, input) {
  let potions = state.potions;
  let potionsUsed = state.potionsUsed;
  let hero = state.hero;
  /** @type {import('./sliceWorld.js').WorldEvent[]} */
  const events = [];
  const heartMax = state.maxHearts ?? START_HEARTS;
  if (input.usePotion && potions > 0 && hero.hp > 0 && hero.hp < heartMax && potions <= POTION_CAP) {
    potions -= 1;
    potionsUsed += 1;
    hero = { ...hero, hp: Math.min(heartMax, hero.hp + POTION_HEAL) };
    events.push('potion');
    events.push({ type: 'potion_drink' });
  }
  const note = input.interact === true || input.dismiss === true ? null : state.note;
  if (hero === state.hero && potions === state.potions && note === state.note) return { state, events };
  return { state: { ...state, hero, potions, potionsUsed, note }, events };
}

/**
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {{ x: number, y: number } | null} move
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 */
function slide(hero, move, dtSeconds, tiles, gaps) {
  const x = move?.x ?? 0;
  const y = move?.y ?? 0;
  const facing = facingFromVector(x, y, hero.facing);
  if (x === 0 && y === 0) {
    const next = facing === hero.facing ? hero : { ...hero, facing };
    return { hero: next, depart: /** @type {null} */ (null) };
  }
  const dist = TILES_PER_SECOND * TILE * dtSeconds;
  let nextX = hero.x;
  if (!bodyHits(hero.x + x * dist, hero.y, tiles, gaps)) nextX = hero.x + x * dist;
  let nextY = hero.y;
  if (!bodyHits(nextX, hero.y + y * dist, tiles, gaps)) nextY = hero.y + y * dist;
  const depart = departure(nextX, nextY, gaps);
  if (nextX === hero.x && nextY === hero.y && facing === hero.facing) {
    return { hero, depart: null };
  }
  return { hero: { ...hero, x: nextX, y: nextY, facing }, depart };
}

/**
 * One tile past a gap is open. Every other outside cell is solid.
 * @param {number} x
 * @param {number} y
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 */
function bodyHits(x, y, tiles, gaps) {
  const left = x + INSET;
  const top = y + INSET;
  const right = x + INSET + HITBOX;
  const bottom = y + INSET + HITBOX;
  const x0 = Math.floor(left / TILE);
  const y0 = Math.floor(top / TILE);
  const x1 = Math.floor((right - 1e-9) / TILE);
  const y1 = Math.floor((bottom - 1e-9) / TILE);
  for (let row = y0; row <= y1; row += 1) {
    for (let col = x0; col <= x1; col += 1) {
      if (cellSolid(tiles, gaps, col, row)) return true;
    }
  }
  return false;
}

/**
 * @param {string[][]} tiles
 * @param {Gaps} gaps
 * @param {number} col
 * @param {number} row
 */
function cellSolid(tiles, gaps, col, row) {
  if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
    return isSolid(tiles[row]?.[col]);
  }
  if (row === -1 && gaps.north != null && col >= gaps.north && col <= gaps.north + 1) return false;
  if (row === ROWS && gaps.south != null && col >= gaps.south && col <= gaps.south + 1) return false;
  if (col === -1 && gaps.west != null && row >= gaps.west && row <= gaps.west + 1) return false;
  if (col === COLS && gaps.east != null && row >= gaps.east && row <= gaps.east + 1) return false;
  return true;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Gaps} gaps
 * @returns {{ dir: 'north' | 'south' | 'west' | 'east', x: number, y: number } | null}
 */
function departure(x, y, gaps) {
  const cx = x + TILE / 2;
  const cy = y + TILE / 2;
  if (cx < 0 && gaps.west != null) return { dir: 'west', x: x + COLS * TILE, y };
  if (cx >= COLS * TILE && gaps.east != null) return { dir: 'east', x: x - COLS * TILE, y };
  if (cy < 0 && gaps.north != null) return { dir: 'north', x, y: y + ROWS * TILE };
  if (cy >= ROWS * TILE && gaps.south != null) return { dir: 'south', x, y: y - ROWS * TILE };
  return null;
}

/**
 * @param {string[][]} tiles
 * @param {number} x
 * @param {number} y
 */
function groundTile(tiles, x, y) {
  const col = Math.floor((x + TILE / 2) / TILE);
  const row = Math.floor((y + TILE / 2) / TILE);
  return tiles[row]?.[col];
}

/**
 * @param {import('./sliceHero.js').SliceHero} hero
 * @param {number} dtSeconds
 */
function tickTimers(hero, dtSeconds) {
  if (hero.swordLeft <= 0 && hero.swordWait <= 0 && hero.invuln <= 0) return hero;
  const swordLeft = Math.max(0, hero.swordLeft - dtSeconds);
  const swordWait = Math.max(0, hero.swordWait - dtSeconds);
  const invuln = Math.max(0, hero.invuln - dtSeconds);
  if (swordLeft === hero.swordLeft && swordWait === hero.swordWait && invuln === hero.invuln) return hero;
  return { ...hero, swordLeft, swordWait, invuln };
}
