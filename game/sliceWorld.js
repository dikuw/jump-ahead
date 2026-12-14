// @ts-check

/**
 * Room flow for the slice: walk, sword, monks, the warden, hearts, doors.
 * The forward door stays locked until every enemy is dead.
 * Without a maze, the entry seals once the hero leaves it.
 * A maze room has a door on each linked side. Those doors open together
 * when the room is clear, and a cleared room stays cleared.
 * The antechamber's door toward the boss stays locked until the key
 * opens it, or Wrap it up does. The boss room's side follows the
 * normal rule. The key comes from the special dead-end chest.
 * Leaving through an open door fades for 150ms, loads the next room,
 * and fades back in. Death fades longer, respawns this room one tile
 * inside the west wall with 3 hearts, and adds one to deaths (the log).
 * Potions already carried stay. In a maze, only the room the hero died
 * in is reset. Other cleared rooms and opened chests stay.
 * Pickups clear on respawn and when the room ends. A death in the boss room
 * keeps the Warden's current HP. Its position, lunge, and shot start over,
 * and any shot in flight is removed. Deaths in every other room respawn
 * the enemies at full health. The room's tier chooses which markers are
 * archivists, and a death keeps that choice.
 * The exit door loads the next room, the same way every other door does.
 * The run ends in the maiden room, after her second line is dismissed.
 * The next room name comes from outside. This file does not pick an order.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { roomByName, resolveTiles } from '../content/rooms.js';
import { TILE } from './collision.js';
import {
  FLASH_SECONDS,
  HURT_INVULN,
  SWORD_ACTIVE,
  SWORD_COOLDOWN,
  awayFacing,
  bodyRect,
  inkRect,
  knockback,
  rectsOverlap,
  swordRect,
} from './combat.js';
import {
  assignEnemyRoles,
  createArchivists,
  createBoss,
  createMonks,
  stepArchivists,
  stepBoss,
  stepMonk,
} from './enemies.js';
import { ghostsFromDeaths, makeGhost, stepGhosts } from './deathGhost.js';
import { capDust, dustFromDeaths, makeDust, stepDust } from './dust.js';
import { HERO_DEATH_SECONDS, HERO_FLASH_SECONDS, poseBones, spawnBones } from './heroDeath.js';
import { decorLine } from './interact.js';
import { MAIDEN_COL, MAIDEN_LINES, MAIDEN_ROW } from './maiden.js';
import { ARRIVE_FACING, DOOR_AT, OPPOSITE, paintedGrid, standCell } from './maze.js';
import { createSliceHero, MAX_HP, START_HEARTS, clampMaxHearts, stepSliceHero } from './sliceHero.js';
import { IRON_SWORD_LINE, STEEL_SWORD_LINE, raiseSword, swordHitDamage } from './sword.js';

export const FADE_SECONDS = 0.35;
export const ROOM_FADE_SECONDS = 0.15;
export const RESPAWN_HP = START_HEARTS;
export const CAMPFIRE_SECONDS = 2;
export const POTION_CAP = 2;
export const POTION_HEAL = 2;
export const HEART_DROP_CHANCE = 0.15;
export const HEART_DROP_SECONDS = 8;

/** Shown when B is pressed beside a locked door, including the mountain gate. */
export const LOCKED_DOOR_LINE = 'The door is locked.';

/** Shown when a key opens a door. The gate and the boss door both use it. */
export const DOOR_OPENS_LINE = 'The key turns. The door swings open.';

/** Shown when either key is taken from its chest. */
export const KEY_FOUND_LINE = 'You found an iron key.';

/**
 * @typedef {import('./sliceHero.js').SliceHero} SliceHero
 * @typedef {import('./enemies.js').Monk} Monk
 * @typedef {import('./enemies.js').Archivist} Archivist
 * @typedef {import('./enemies.js').Boss} Boss
 * @typedef {import('./enemies.js').Shot} Shot
 * @typedef {import('../content/rooms.js').Cell} Cell
 * @typedef {'play' | 'dying' | 'fadeOut' | 'fadeIn' | 'roomOut' | 'roomIn'} Phase
 * @typedef {'swing' | 'hurt' | 'potion' | { type: 'sword_swing' } | { type: 'enemy_died', kind: 'monk' | 'archivist' | 'warden' | 'bear' | 'lizard' | 'spider' } | { type: 'hero_hurt' } | { type: 'hero_died' } | { type: 'heart_pickup' } | { type: 'heart_container' } | { type: 'door_open' } | { type: 'potion_pickup' } | { type: 'potion_drink' } | { type: 'key_found' } | { type: 'sword_found', which: 'iron' | 'steel' }} WorldEvent
 * @typedef {{ x: number, y: number, age: number }} HeartPickup
 * @typedef {{
 *   hero: SliceHero,
 *   monks: Monk[],
 *   archivists: Archivist[],
 *   boss: Boss | null,
 *   shot: Shot | null,
 *   inks: Shot[],
 *   tier: number,
 *   nextTier: number | null,
 *   archivistsKilled: number,
 *   inkHitsTaken: number,
 *   phase: Phase,
 *   fade: number,
 *   deaths: number,
 *   bossDeaths: number,
 *   bossHpAtEachDeath: number[],
 *   damageTaken: number,
 *   roomName: string,
 *   nextRoom: string | null,
 *   sealed: boolean,
 *   tiles: string[][],
 *   rng: () => number,
 *   wrapUp: boolean,
 *   lootTaken: boolean,
 *   potions: number,
 *   potionsFound: number,
 *   potionsUsed: number,
 *   heartsPickedUp: number,
 *   pickups: HeartPickup[],
 *   runComplete: boolean,
 *   sign: string | null,
 *   note: string | null,
 *   maidenLine: number | null,
 *   rescued: boolean,
 *   campfireHold: number,
 *   ghosts: import('./deathGhost.js').DeathGhost[],
 *   dust: import('./dust.js').DustCloud[],
 *   bones: import('./heroDeath.js').Bone[] | null,
 *   deathTime: number,
 *   maze: import('./maze.js').Maze | null,
 *   mazeId: string | null,
 *   cleared: string[],
 *   visited: string[],
 *   openedChests: string[],
 *   wrapPending: boolean,
 *   hasKey: boolean,
 *   gateKey: boolean,
 *   swordLevel: number,
 *   swordPickupTaken: boolean,
 *   leftDungeon: boolean,
 *   maxHearts: number,
 *   heartOverworld: boolean,
 *   heartDungeon: boolean,
 *   keyChestOpened: boolean,
 *   bossDoorUnlocked: boolean,
 *   doorUnlock: 'key' | 'wrap_it_up' | null,
 *   savedBossHp: number | null,
 *   nextMazeId: string | null,
 *   exitDir: string | null,
 *   exitLogged: boolean,
 * }} SliceWorld
 * @typedef {{
 *   move: { x: number, y: number } | null,
 *   attack: boolean,
 *   interact?: boolean,
 *   interactHeld?: boolean,
 *   wrap?: boolean,
 *   dismiss?: boolean,
 *   usePotion?: boolean,
 *   decor?: readonly { col: number, row: number, id: string }[],
 *   nextRoom?: string,
 *   nextTier?: number,
 * }} WorldInput
 */

/** Stable empty lists so an idle room can keep the same world object. */
const NO_ARCHIVISTS = /** @type {Archivist[]} */ ([]);
const NO_INKS = /** @type {Shot[]} */ ([]);
const NO_GHOSTS = /** @type {import('./deathGhost.js').DeathGhost[]} */ ([]);
const NO_DUST = /** @type {import('./dust.js').DustCloud[]} */ ([]);

/** Stable empty list so a room with no pickups can keep the same world object. */
const NO_PICKUPS = /** @type {HeartPickup[]} */ ([]);
const NO_MONKS = /** @type {Monk[]} */ ([]);
const NO_IDS = /** @type {string[]} */ ([]);

/**
 * @param {string} name
 * @param {() => number} rng
 * @param {number} hp
 * @param {boolean} lootTaken
 * @param {number | null} [bossHp] HP to keep. Null builds the Warden at full health.
 * @param {number} [tier] Tension tier at the start of this visit. The boss room ignores it.
 * @returns {Pick<SliceWorld, 'roomName' | 'rng' | 'hero' | 'monks' | 'archivists' | 'boss' | 'shot' | 'inks' | 'tier' | 'sealed' | 'tiles' | 'sign' | 'campfireHold'>}
 */
function loadRoom(name, rng, hp, lootTaken, bossHp = null, tier = 0) {
  const template = roomByName(name);
  let boss = template.bosses[0] ? createBoss(template.bosses[0]) : null;
  if (boss && bossHp != null) {
    boss = { ...boss, hp: bossHp, alive: bossHp > 0 };
  }
  const roles =
    template.bosses.length > 0
      ? { monks: template.monks, archivists: [] }
      : assignEnemyRoles(template.monks, template.spawn, tier);
  const archivists = roles.archivists.length === 0 ? NO_ARCHIVISTS : createArchivists(roles.archivists);
  const doorOpen = roles.monks.length === 0 && archivists.length === 0 && !(boss && boss.alive);
  return {
    roomName: name,
    rng,
    hero: createSliceHero(template.spawn, hp),
    monks: createMonks(roles.monks),
    archivists,
    boss,
    shot: null,
    inks: NO_INKS,
    tier,
    sealed: false,
    tiles: resolveTiles(template, {
      sealed: false,
      doorOpen,
      chestOpen: lootTaken && template.chests.length > 0,
    }),
    sign: null,
    campfireHold: 0,
  };
}

/**
 * @param {SliceWorld} world
 * @param {ReturnType<typeof loadRoom>} loaded
 * @param {Phase} phase
 * @param {number} fade
 * @param {number} deaths
 * @returns {SliceWorld}
 */
function carry(world, loaded, phase, fade, deaths) {
  return {
    ...loaded,
    phase,
    fade,
    deaths,
    bossDeaths: world.bossDeaths ?? 0,
    bossHpAtEachDeath: world.bossHpAtEachDeath ?? [],
    damageTaken: world.damageTaken ?? 0,
    nextRoom: null,
    wrapUp: world.wrapUp,
    lootTaken: world.lootTaken,
    potions: world.potions ?? 0,
    potionsFound: world.potionsFound ?? 0,
    potionsUsed: world.potionsUsed ?? 0,
    heartsPickedUp: world.heartsPickedUp ?? 0,
    pickups: NO_PICKUPS,
    ghosts: NO_GHOSTS,
    dust: NO_DUST,
    bones: null,
    deathTime: 0,
    sign: null,
    note: null,
    maidenLine: null,
    rescued: false,
    archivistsKilled: world.archivistsKilled ?? 0,
    inkHitsTaken: world.inkHitsTaken ?? 0,
    nextTier: null,
    runComplete: false,
    maze: world.maze ?? null,
    mazeId: world.mazeId ?? null,
    cleared: world.cleared ?? NO_IDS,
    visited: world.visited ?? NO_IDS,
    openedChests: world.openedChests ?? NO_IDS,
    wrapPending: world.wrapPending === true,
    hasKey: world.hasKey === true,
    gateKey: world.gateKey === true,
    swordLevel: world.swordLevel ?? 1,
    swordPickupTaken: world.swordPickupTaken === true,
    leftDungeon: false,
    maxHearts: world.maxHearts ?? START_HEARTS,
    heartOverworld: world.heartOverworld === true,
    heartDungeon: world.heartDungeon === true,
    keyChestOpened: world.keyChestOpened === true,
    bossDoorUnlocked: world.bossDoorUnlocked === true,
    doorUnlock: world.doorUnlock === 'key' || world.doorUnlock === 'wrap_it_up' ? world.doorUnlock : null,
    savedBossHp: world.savedBossHp ?? null,
    nextMazeId: null,
    exitDir: null,
    exitLogged: false,
  };
}

/**
 * A fresh room. Optional fields restore a saved visit: same hearts, potions,
 * and boss HP, with the room's enemies placed again from the template.
 * @param {{
 *   roomName?: string,
 *   rng?: () => number,
 *   tier?: number,
 *   hp?: number,
 *   lootTaken?: boolean,
 *   bossHp?: number | null,
 *   deaths?: number,
 *   bossDeaths?: number,
 *   bossHpAtEachDeath?: number[],
 *   damageTaken?: number,
 *   wrapUp?: boolean,
 *   potions?: number,
 *   potionsFound?: number,
 *   potionsUsed?: number,
 *   heartsPickedUp?: number,
 *   archivistsKilled?: number,
 *   inkHitsTaken?: number,
 *   maze?: import('./maze.js').Maze | null,
 *   mazeId?: string,
 *   cleared?: string[],
 *   visited?: string[],
 *   openedChests?: string[],
 *   wrapPending?: boolean,
 *   hasKey?: boolean,
 *   gateKey?: boolean,
 *   swordLevel?: number,
 *   swordPickupTaken?: boolean,
 *   maxHearts?: number,
 *   heartOverworld?: boolean,
 *   heartDungeon?: boolean,
 *   keyChestOpened?: boolean,
 *   bossDoorUnlocked?: boolean,
 *   doorUnlock?: 'key' | 'wrap_it_up' | null,
 * }} [options]
 * @returns {SliceWorld}
 */
export function createWorld(options = {}) {
  const rng = options.rng ?? Math.random;
  const roomName = options.roomName ?? 'start';
  const lootTaken = options.lootTaken === true;
  const maze = options.maze ?? null;
  /** @type {SliceWorld} */
  const shell = {
    ...loadRoom(
      roomName,
      rng,
      options.hp ?? START_HEARTS,
      lootTaken,
      options.bossHp === undefined ? null : options.bossHp,
      options.tier ?? 0,
    ),
    phase: 'play',
    fade: 0,
    deaths: options.deaths ?? 0,
    bossDeaths: options.bossDeaths ?? 0,
    bossHpAtEachDeath: options.bossHpAtEachDeath ? options.bossHpAtEachDeath.slice() : [],
    damageTaken: options.damageTaken ?? 0,
    nextRoom: null,
    wrapUp: options.wrapUp === true,
    lootTaken,
    potions: options.potions ?? 0,
    potionsFound: options.potionsFound ?? 0,
    potionsUsed: options.potionsUsed ?? 0,
    heartsPickedUp: options.heartsPickedUp ?? 0,
    pickups: NO_PICKUPS,
    ghosts: NO_GHOSTS,
    dust: NO_DUST,
    bones: null,
    deathTime: 0,
    note: null,
    maidenLine: null,
    rescued: false,
    archivistsKilled: options.archivistsKilled ?? 0,
    inkHitsTaken: options.inkHitsTaken ?? 0,
    nextTier: null,
    runComplete: false,
    maze,
    mazeId: null,
    cleared: Array.isArray(options.cleared) ? options.cleared.slice() : NO_IDS,
    visited: Array.isArray(options.visited) ? options.visited.slice() : NO_IDS,
    openedChests: Array.isArray(options.openedChests) ? options.openedChests.slice() : NO_IDS,
    wrapPending: options.wrapPending === true,
    hasKey: options.hasKey === true,
    gateKey: options.gateKey === true,
    swordLevel: options.swordLevel ?? 1,
    swordPickupTaken: options.swordPickupTaken === true,
    leftDungeon: false,
    maxHearts: clampMaxHearts(options.maxHearts ?? START_HEARTS),
    heartOverworld: options.heartOverworld === true,
    heartDungeon: options.heartDungeon === true,
    keyChestOpened: options.keyChestOpened === true,
    bossDoorUnlocked: options.bossDoorUnlocked === true,
    doorUnlock: options.doorUnlock === 'key' || options.doorUnlock === 'wrap_it_up' ? options.doorUnlock : null,
    savedBossHp: options.bossHp === undefined ? null : options.bossHp,
    nextMazeId: null,
    exitDir: null,
    exitLogged: false,
  };
  if (!maze) return shell;
  const explicit = typeof options.mazeId === 'string';
  const startId = explicit ? options.mazeId : options.wrapUp ? (maze.small ? maze.specialId : maze.anteId) : maze.startId;
  if (options.wrapUp && !maze.small && startId === maze.anteId && !Array.isArray(options.cleared)) {
    shell.cleared = [maze.anteId];
    if (!shell.bossDoorUnlocked) {
      shell.bossDoorUnlocked = true;
      shell.doorUnlock = 'wrap_it_up';
    }
  }
  return enterMaze(shell, /** @type {string} */ (startId), null, { phase: 'play' });
}

/**
 * Load one maze room. A cleared room has no enemies and open doors.
 * Chest rooms never spawn the monk painted in the template.
 * Respawn stands one tile inside the west wall. A door arrival stands
 * one tile inside the opposite door.
 * @param {SliceWorld} world
 * @param {string} id
 * @param {string | null} arrivalDir
 * @param {{ phase?: Phase, deaths?: number, respawn?: boolean }} [options]
 * @returns {SliceWorld}
 */
function enterMaze(world, id, arrivalDir, options = {}) {
  const maze = world.maze;
  if (!maze) throw new Error('No maze');
  const room = maze.rooms[id];
  if (!room) throw new Error(`No maze room ${id}`);
  const name = room.id === maze.steelId ? 'chest' : room.template;
  const template = roomByName(name);
  const cleared = world.cleared ?? NO_IDS;
  const quiet =
    room.kind === 'start' ||
    room.kind === 'chest' ||
    room.id === maze.steelId ||
    room.kind === 'campfire' ||
    room.kind === 'exit' ||
    room.kind === 'maiden' ||
    cleared.includes(id);
  const chestOpen = (world.openedChests ?? NO_IDS).includes(id);
  /** @type {Boss | null} */
  let boss = null;
  /** @type {Monk[]} */
  let monks = NO_MONKS;
  /** @type {Archivist[]} */
  let archivists = NO_ARCHIVISTS;
  if (room.kind === 'boss') {
    const spot = template.bosses[0];
    if (spot) {
      boss = createBoss(spot);
      const hp = world.savedBossHp;
      if (boss && hp != null) boss = { ...boss, hp, alive: hp > 0 };
    }
  } else if (!quiet) {
    const roles = assignEnemyRoles(template.monks, template.spawn, room.tier);
    monks = createMonks(roles.monks);
    archivists = roles.archivists.length === 0 ? NO_ARCHIVISTS : createArchivists(roles.archivists);
  }
  const doorOpen =
    monks.every((monk) => !monk.alive) &&
    archivists.every((archivist) => !archivist.alive) &&
    !(boss && boss.alive);
  const tiles = paintMazeTiles(world, room, doorOpen, chestOpen);
  const fromCave = options.respawn === true || !arrivalDir;
  const dir = fromCave ? 'west' : arrivalDir;
  const spot = standCell(name, dir);
  const facing = /** @type {import('./sliceHero.js').Facing} */ (
    fromCave ? 'right' : ARRIVE_FACING[/** @type {'north'} */ (dir)] ?? 'down'
  );
  const hp = options.respawn ? RESPAWN_HP : world.hero.hp;
  const visited = world.visited ?? NO_IDS;
  const loaded = {
    roomName: name,
    rng: world.rng,
    hero: { ...createSliceHero(spot, hp), facing },
    monks,
    archivists,
    boss,
    shot: null,
    inks: NO_INKS,
    tier: room.tier,
    sealed: false,
    tiles,
    sign: null,
    campfireHold: 0,
  };
  return {
    ...carry(world, loaded, options.phase ?? 'play', 0, options.deaths ?? world.deaths ?? 0),
    mazeId: id,
    visited: visited.includes(id) ? visited : [...visited, id],
    cleared,
  };
}

/**
 * @param {SliceWorld} world
 * @param {WorldInput} input
 * @param {number} dtSeconds
 * @param {string[][]} [tiles]
 * @returns {{ world: SliceWorld, events: WorldEvent[] }}
 */
export function stepWorld(world, input, dtSeconds, tiles = world.tiles) {
  if (input.nextRoom && input.nextRoom !== world.nextRoom) {
    world = { ...world, nextRoom: input.nextRoom, nextTier: input.nextTier ?? world.nextTier ?? null };
  }
  if (world.runComplete) return { world, events: [] };
  if (world.phase === 'dying') return stepDying(world, dtSeconds);
  if (world.phase !== 'play') return stepFade(world, dtSeconds);
  return stepPlay(world, input, dtSeconds, tiles);
}

/**
 * @param {SliceWorld} world
 * @param {number} dtSeconds
 * @returns {{ world: SliceWorld, events: WorldEvent[] }}
 */
function stepFade(world, dtSeconds) {
  const ghosts = stepGhosts(world.ghosts ?? NO_GHOSTS, dtSeconds);
  let aged = ghosts === (world.ghosts ?? NO_GHOSTS) ? world : { ...world, ghosts };
  const dust = stepDust(aged.dust ?? NO_DUST, dtSeconds);
  if (dust !== (aged.dust ?? NO_DUST)) aged = { ...aged, dust };
  const limit = aged.phase === 'roomOut' || aged.phase === 'roomIn' ? ROOM_FADE_SECONDS : FADE_SECONDS;
  const fade = aged.fade + dtSeconds;
  if (fade < limit) return { world: { ...aged, fade }, events: [] };
  if (aged.phase === 'fadeOut') {
    const boss = aged.roomName === 'boss' ? aged.boss : null;
    const died =
      boss && boss.alive
        ? {
            ...aged,
            bossDeaths: (aged.bossDeaths ?? 0) + 1,
            bossHpAtEachDeath: [...(aged.bossHpAtEachDeath ?? []), boss.hp],
          }
        : aged;
    if (died.maze && died.mazeId) {
      const cleared = (died.cleared ?? NO_IDS).filter((roomId) => roomId !== died.mazeId);
      const savedBossHp = boss ? boss.hp : died.savedBossHp ?? null;
      return {
        world: enterMaze({ ...died, cleared, savedBossHp }, died.mazeId, null, {
          respawn: true,
          phase: 'fadeIn',
          deaths: aged.deaths + 1,
        }),
        events: [],
      };
    }
    return {
      world: carry(
        died,
        loadRoom(aged.roomName, aged.rng, RESPAWN_HP, aged.lootTaken, boss ? boss.hp : null, aged.tier ?? 0),
        'fadeIn',
        0,
        aged.deaths + 1,
      ),
      events: [],
    };
  }
  if (aged.phase === 'roomOut') {
    if (aged.maze) {
      if (!aged.nextMazeId) {
        return { world: { ...aged, fade: Math.min(fade, limit) }, events: [] };
      }
      const arrival = aged.exitDir ? (OPPOSITE[aged.exitDir] ?? null) : null;
      return {
        world: enterMaze(aged, aged.nextMazeId, arrival, { phase: 'roomIn', deaths: aged.deaths }),
        events: [],
      };
    }
    if (!aged.nextRoom) {
      return { world: { ...aged, fade: Math.min(fade, limit) }, events: [] };
    }
    return {
      world: carry(
        aged,
        loadRoom(aged.nextRoom, aged.rng, aged.hero.hp, aged.lootTaken, null, aged.nextTier ?? 0),
        'roomIn',
        0,
        aged.deaths,
      ),
      events: [],
    };
  }
  return { world: { ...aged, phase: 'play', fade: 0 }, events: [] };
}

/**
 * The hero is down. Enemies, shots, pickups, and their timers stay put.
 * At 1.5 seconds the old respawn fade begins.
 * @param {SliceWorld} world
 * @param {number} dtSeconds
 * @returns {{ world: SliceWorld, events: WorldEvent[] }}
 */
function stepDying(world, dtSeconds) {
  const deathTime = (world.deathTime ?? 0) + dtSeconds;
  const ghosts = stepGhosts(world.ghosts ?? NO_GHOSTS, dtSeconds);
  const dust = stepDust(world.dust ?? NO_DUST, dtSeconds);
  let bones = world.bones ?? null;
  if (deathTime >= HERO_FLASH_SECONDS) {
    const tBurst = deathTime - HERO_FLASH_SECONDS;
    if (!bones) bones = spawnBones(world.hero);
    bones = poseBones(bones, tBurst);
  }
  if (deathTime >= HERO_DEATH_SECONDS) {
    return {
      world: { ...world, phase: 'fadeOut', fade: 0, deathTime, ghosts, dust, bones },
      events: [],
    };
  }
  return { world: { ...world, deathTime, ghosts, dust, bones }, events: [] };
}

/**
 * @param {{ x: number, y: number }} hero
 * @param {Cell} cell
 * @returns {boolean}
 */
function overlapsCell(hero, cell) {
  return rectsOverlap(bodyRect(hero.x, hero.y), {
    x: cell.col * TILE,
    y: cell.row * TILE,
    w: TILE,
    h: TILE,
  });
}

/**
 * The tile directly ahead of the hero's center.
 * @param {SliceHero} hero
 * @returns {Cell}
 */
/**
 * The maiden's 12x12 box stops the hero. A blocked axis is dropped.
 * @param {SliceHero} hero
 * @param {{ x: number, y: number } | null | undefined} move
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {SliceHero}
 */
function avoidMaiden(hero, move, dtSeconds, tiles) {
  const box = bodyRect(MAIDEN_COL * TILE, MAIDEN_ROW * TILE);
  const stepped = stepSliceHero(hero, move ?? null, dtSeconds, tiles);
  if (!rectsOverlap(bodyRect(stepped.x, stepped.y), box)) return stepped;
  if (move && move.x !== 0) {
    const slid = stepSliceHero(hero, { x: move.x, y: 0 }, dtSeconds, tiles);
    if (!rectsOverlap(bodyRect(slid.x, slid.y), box)) return slid;
  }
  if (move && move.y !== 0) {
    const slid = stepSliceHero(hero, { x: 0, y: move.y }, dtSeconds, tiles);
    if (!rectsOverlap(bodyRect(slid.x, slid.y), box)) return { ...slid, x: hero.x };
  }
  return stepped.facing === hero.facing ? hero : { ...hero, facing: stepped.facing };
}

/**
 * B facing the maiden opens line 1. B again shows line 2. B again ends the run.
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @param {WorldInput} input
 * @param {string | null} signed
 * @returns {{ sign: string | null, maidenLine: number | null, rescued: boolean }}
 */
function speakMaiden(world, hero, input, signed) {
  if (world.roomName !== 'maiden') {
    return { sign: input.dismiss ? null : signed, maidenLine: null, rescued: false };
  }
  const line = world.maidenLine ?? null;
  if (line != null && (input.dismiss || input.interact)) {
    if (line === 0) return { sign: MAIDEN_LINES[1], maidenLine: 1, rescued: false };
    return { sign: null, maidenLine: null, rescued: true };
  }
  const cell = facedCell(hero);
  if (line == null && input.interact === true && !world.sign && cell.col === MAIDEN_COL && cell.row === MAIDEN_ROW) {
    return { sign: MAIDEN_LINES[0], maidenLine: 0, rescued: false };
  }
  return { sign: world.sign, maidenLine: line, rescued: world.rescued === true };
}

/**
 * The tile directly ahead of the hero's center.
 * @param {SliceHero} hero
 * @returns {Cell}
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
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @param {Monk[]} monks
 * @param {Boss | null} boss
 * @param {Archivist[]} archivists
 * @returns {{ sealed: boolean, tiles: string[][], entering: boolean, runComplete: boolean, opened: boolean, exitDir: string | null, leftDungeon: boolean } | null}
 */
function applyRoom(world, hero, monks, boss, archivists) {
  if (!world.roomName) return null;
  if (world.maze && world.mazeId) return applyMazeDoors(world, hero, monks, boss, archivists);
  const template = roomByName(world.roomName);
  const sealed = world.sealed || !overlapsCell(hero, template.spawn);
  const doorOpen =
    monks.every((monk) => !monk.alive) &&
    archivists.every((archivist) => !archivist.alive) &&
    !(boss && boss.alive);
  const hasDoor = template.door.col >= 0 && template.door.row >= 0;
  const wasOpen = hasDoor && world.tiles?.[template.door.row]?.[template.door.col] === 'doorOpen';
  const chestOpen = world.lootTaken && template.chests.length > 0;
  const chestWasOpen = world.tiles?.[template.chests[0]?.row]?.[template.chests[0]?.col] === 'chestOpen';
  const doorMatches = !hasDoor || doorOpen === wasOpen;
  const tiles =
    sealed === world.sealed && doorMatches && chestOpen === chestWasOpen
      ? world.tiles
      : resolveTiles(template, { sealed, doorOpen, chestOpen });
  const onDoor = hasDoor && doorOpen && hero.hp > 0 && overlapsCell(hero, template.door);
  return {
    sealed,
    tiles,
    entering: onDoor,
    runComplete: false,
    opened: hasDoor && doorOpen && !wasOpen,
    exitDir: null,
    leftDungeon: false,
  };
}

/**
 * The antechamber door that leads to the boss. Null in every other room.
 * @param {SliceWorld} world
 * @param {{ id: string }} room
 * @returns {{ cell: Cell, id: string } | null}
 */
function expectedBossTile(world, room) {
  const maze = world.maze;
  if (!maze || room.id !== maze.anteId) return null;
  const cell = DOOR_AT[maze.bossDir];
  if (!cell) return null;
  return { cell, id: world.bossDoorUnlocked === true ? 'doorOpen' : 'doorLocked' };
}

/**
 * The room the hero sees. The steel pointer keeps the maze template for the
 * simulator and is drawn as the chest room.
 * @param {SliceWorld} world
 * @param {import('./maze.js').MazeRoom} room
 * @returns {string}
 */
function shownRoom(world, room) {
  return world.maze && room.id === world.maze.steelId ? 'chest' : room.template;
}

/**
 * @param {SliceWorld} world
 * @param {import('./maze.js').MazeRoom} room
 * @param {boolean} enemiesClear
 * @param {boolean} chestOpen
 * @returns {string[][]}
 */
function paintMazeTiles(world, room, enemiesClear, chestOpen) {
  const name = shownRoom(world, room);
  const template = roomByName(name);
  const tiles = resolveTiles(
    { ...template, grid: paintedGrid(name, Object.keys(room.links)) },
    { sealed: false, doorOpen: enemiesClear, chestOpen },
  );
  const boss = expectedBossTile(world, room);
  const exitId = exitDoorTile(world, room, chestOpen);
  if ((!boss || tiles[boss.cell.row]?.[boss.cell.col] === boss.id) && !exitId) return tiles;
  const next = tiles.map((row) => row.slice());
  if (boss) {
    const line = next[boss.cell.row];
    if (line && line[boss.cell.col] !== boss.id) line[boss.cell.col] = boss.id;
  }
  if (exitId && world.maze?.exitDoor) {
    const line = next[world.maze.exitDoor.row];
    if (line) line[world.maze.exitDoor.col] = exitId;
  }
  return next;
}

/**
 * The first dungeon's way out. It sits in the key room and stays shut
 * until the gate key is taken.
 * @param {SliceWorld} world
 * @param {import('./maze.js').MazeRoom} room
 * @param {boolean} chestOpen
 * @returns {string | null}
 */
function exitDoorTile(world, room, chestOpen) {
  const maze = world.maze;
  if (!maze?.small || !maze.exitDoor || room.id !== maze.specialId) return null;
  return chestOpen ? 'doorOpen' : 'doorLocked';
}

/**
 * @param {SliceWorld} world
 * @param {import('./maze.js').MazeRoom} room
 * @param {string[][]} tiles
 * @param {boolean} enemiesClear
 * @param {boolean} chestOpen
 * @returns {boolean}
 */
function mazeTilesMatch(world, room, tiles, enemiesClear, chestOpen) {
  const template = roomByName(shownRoom(world, room));
  const chestCell = template.chests[0];
  const chestWasOpen = !!chestCell && tiles?.[chestCell.row]?.[chestCell.col] === 'chestOpen';
  if (chestOpen !== chestWasOpen) return false;
  for (const dir of Object.keys(room.links)) {
    const cell = DOOR_AT[dir];
    if (!cell) continue;
    const bossSide = room.id === world.maze?.anteId && dir === world.maze.bossDir;
    const want = bossSide
      ? world.bossDoorUnlocked === true
        ? 'doorOpen'
        : 'doorLocked'
      : enemiesClear
        ? 'doorOpen'
        : 'doorLocked';
    if (tiles?.[cell.row]?.[cell.col] !== want) return false;
  }
  const exitId = exitDoorTile(world, room, chestOpen);
  if (exitId && world.maze?.exitDoor) {
    const door = world.maze.exitDoor;
    if (tiles?.[door.row]?.[door.col] !== exitId) return false;
  }
  return true;
}

/**
 * Linked doors share one open flag, so a room clear plays the door sound once.
 * The antechamber's boss door is the exception until it is unlocked.
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @param {Monk[]} monks
 * @param {Boss | null} boss
 * @param {Archivist[]} archivists
 * @returns {{ sealed: boolean, tiles: string[][], entering: boolean, runComplete: boolean, opened: boolean, exitDir: string | null, leftDungeon: boolean }}
 */
function applyMazeDoors(world, hero, monks, boss, archivists) {
  const maze = world.maze;
  const room = maze && world.mazeId ? maze.rooms[world.mazeId] : null;
  if (!maze || !room) {
    return { sealed: false, tiles: world.tiles, entering: false, runComplete: false, opened: false, exitDir: null, leftDungeon: false };
  }
  const enemiesClear =
    monks.every((monk) => !monk.alive) &&
    archivists.every((archivist) => !archivist.alive) &&
    !(boss && boss.alive);
  const chestOpen =
    (world.openedChests ?? NO_IDS).includes(room.id) && roomByName(shownRoom(world, room)).chests.length > 0;
  const tiles = mazeTilesMatch(world, room, world.tiles, enemiesClear, chestOpen)
    ? world.tiles
    : paintMazeTiles(world, room, enemiesClear, chestOpen);
  const dirs = Object.keys(room.links);
  let opened = false;
  for (const dir of dirs) {
    const cell = DOOR_AT[dir];
    if (!cell) continue;
    const before = world.tiles?.[cell.row]?.[cell.col];
    const after = tiles[cell.row]?.[cell.col];
    if (before !== 'doorOpen' && after === 'doorOpen') opened = true;
  }
  /** @type {string | null} */
  let exitDir = null;
  if (hero.hp > 0) {
    for (const dir of dirs) {
      const cell = DOOR_AT[dir];
      if (cell && tiles[cell.row]?.[cell.col] === 'doorOpen' && overlapsCell(hero, cell)) {
        exitDir = dir;
        break;
      }
    }
  }
  const exit = maze.small && maze.exitDoor && room.id === maze.specialId ? maze.exitDoor : null;
  const leftDungeon = !!(
    exit &&
    hero.hp > 0 &&
    tiles[exit.row]?.[exit.col] === 'doorOpen' &&
    overlapsCell(hero, exit)
  );
  return {
    sealed: false,
    tiles,
    entering: exitDir != null && !leftDungeon,
    runComplete: false,
    opened,
    exitDir: leftDungeon ? null : exitDir,
    leftDungeon,
  };
}

/**
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @param {boolean} interactEdge
 * @param {boolean} held
 * @param {number} dtSeconds
 * @returns {{ hero: SliceHero, lootTaken: boolean, openedChests: string[], sign: string | null, campfireHold: number, potions: number, potionsFound: number, hasKey: boolean, gateKey: boolean, keyChestOpened: boolean, keyNote: string | null, swordLevel: number, swordNote: string | null }}
 */
function interact(world, hero, interactEdge, held, dtSeconds) {
  let lootTaken = world.lootTaken;
  let openedChests = world.openedChests ?? NO_IDS;
  let potions = world.potions ?? 0;
  let potionsFound = world.potionsFound ?? 0;
  let sign = world.sign;
  let campfireHold = world.campfireHold;
  let hasKey = world.hasKey === true;
  let gateKey = world.gateKey === true;
  let keyChestOpened = world.keyChestOpened === true;
  /** @type {string | null} */
  let keyNote = null;
  let swordLevel = world.swordLevel ?? 1;
  /** @type {string | null} */
  let swordNote = null;
  if (!world.roomName) {
    return {
      hero,
      lootTaken,
      openedChests,
      sign,
      campfireHold,
      potions,
      potionsFound,
      hasKey,
      gateKey,
      keyChestOpened,
      keyNote,
      swordLevel,
      swordNote,
    };
  }
  const template = roomByName(world.roomName);
  const cell = facedCell(hero);
  const id = template.grid[cell.row]?.[cell.col];
  if (interactEdge && !sign) {
    const already = world.maze && world.mazeId ? openedChests.includes(world.mazeId) : lootTaken;
    if (id === 'chest' && !already) {
      lootTaken = true;
      if (world.maze && world.mazeId) openedChests = [...openedChests, world.mazeId];
      if (world.maze && world.mazeId === world.maze.specialId) {
        keyChestOpened = true;
        keyNote = KEY_FOUND_LINE;
        if (world.maze.small) gateKey = true;
        else hasKey = true;
      } else if (world.maze && world.mazeId === world.maze.steelId) {
        // The steel room stays in the maze. The third sword is on the key-room floor.
      } else if (potions < POTION_CAP) {
        potions += 1;
        potionsFound += 1;
      }
    }
    if (id === 'sign') {
      const found = template.signs.find((item) => item.col === cell.col && item.row === cell.row);
      if (found?.text) sign = found.text;
    }
  }
  const onFire = template.campfires.some((item) => item.col === cell.col && item.row === cell.row);
  if (held && onFire && hero.hp > 0) {
    campfireHold += dtSeconds;
    if (campfireHold + 1e-4 >= CAMPFIRE_SECONDS) {
      hero = { ...hero, hp: world.maxHearts ?? START_HEARTS };
      campfireHold = 0;
    }
  } else if (campfireHold !== 0) {
    campfireHold = 0;
  }
  return {
    hero,
    lootTaken,
    openedChests,
    sign,
    campfireHold,
    potions,
    potionsFound,
    hasKey,
    gateKey,
    keyChestOpened,
    keyNote,
    swordLevel,
    swordNote,
  };
}

/**
 * B within one tile of the locked boss door. The door's own tile counts.
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @returns {boolean}
 */
function nearLockedDoor(world, hero) {
  const maze = world.maze;
  if (!maze || world.mazeId !== maze.anteId || world.bossDoorUnlocked === true) return false;
  const cell = DOOR_AT[maze.bossDir];
  if (!cell) return false;
  const heroCol = Math.floor((hero.x + TILE / 2) / TILE);
  const heroRow = Math.floor((hero.y + TILE / 2) / TILE);
  return Math.abs(cell.col - heroCol) <= 1 && Math.abs(cell.row - heroRow) <= 1;
}

/**
 * A chest, sign, campfire, or the maiden on the faced tile still wins.
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @returns {boolean}
 */
function facedAction(world, hero) {
  if (!world.roomName) return false;
  const template = roomByName(world.roomName);
  const cell = facedCell(hero);
  const id = template.grid[cell.row]?.[cell.col];
  if (id === 'chest' || id === 'sign' || id === 'campfire') return true;
  return world.roomName === 'maiden' && cell.col === MAIDEN_COL && cell.row === MAIDEN_ROW;
}

/**
 * A decor line is on screen. B or a tap closes it.
 * Enemies, shots, drops, and timers stay where they are.
 * A potion still drinks. Movement and the sword do not run.
 * @param {SliceWorld} world
 * @param {WorldInput} input
 * @returns {{ world: SliceWorld, events: WorldEvent[] }}
 */
function stepNote(world, input) {
  let hero = world.hero;
  let potions = world.potions ?? 0;
  let potionsUsed = world.potionsUsed ?? 0;
  /** @type {WorldEvent[]} */
  const events = [];
  const heartMax = world.maxHearts ?? START_HEARTS;
  if (input.usePotion && potions > 0 && hero.hp > 0 && hero.hp < heartMax) {
    potions -= 1;
    potionsUsed += 1;
    hero = { ...hero, hp: Math.min(heartMax, hero.hp + POTION_HEAL) };
    events.push('potion');
    events.push({ type: 'potion_drink' });
  }
  const note = input.interact === true || input.dismiss === true ? null : world.note;
  if (hero === world.hero && potions === (world.potions ?? 0) && note === world.note) {
    return { world, events };
  }
  return { world: { ...world, hero, potions, potionsUsed, note }, events };
}

/**
 * @param {SliceWorld} world
 * @param {WorldInput} input
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {{ world: SliceWorld, events: WorldEvent[] }}
 */
function stepPlay(world, input, dtSeconds, tiles) {
  if (world.note) return stepNote(world, input);
  /** @type {WorldEvent[]} */
  const events = [];
  let hero = world.hero;
  const heroAtPress = hero;
  let potions = world.potions ?? 0;
  let potionsUsed = world.potionsUsed ?? 0;
  const talking = world.roomName === 'maiden' && world.maidenLine != null;
  const heartMax = world.maxHearts ?? START_HEARTS;
  if (input.usePotion && potions > 0 && hero.hp > 0 && hero.hp < heartMax) {
    potions -= 1;
    potionsUsed += 1;
    hero = { ...hero, hp: Math.min(heartMax, hero.hp + POTION_HEAL) };
    events.push('potion');
    events.push({ type: 'potion_drink' });
  }
  if (!talking && input.attack && hero.swordWait <= 0 && hero.hp > 0) {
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
  if (!talking) {
    hero =
      world.roomName === 'maiden'
        ? avoidMaiden(hero, input.move, dtSeconds, tiles)
        : stepSliceHero(hero, input.move, dtSeconds, tiles);
  }
  let monks = world.monks.map((monk) => stepMonk(monk, hero, dtSeconds, tiles));
  let boss = world.boss;
  let shot = world.shot;
  if (boss) {
    const stepped = stepBoss(boss, hero, dtSeconds, tiles, shot);
    boss = stepped.boss;
    shot = stepped.shot;
  }
  const steppedArchivists = stepArchivists(
    world.archivists ?? NO_ARCHIVISTS,
    hero,
    dtSeconds,
    tiles,
    world.inks ?? NO_INKS,
  );
  let archivists = steppedArchivists.archivists;
  let inks = steppedArchivists.inks;

  if (hero.swordLeft > 0 && !hero.swordHit) {
    const box = swordRect(hero.x, hero.y, hero.swordFacing);
    let struck = false;
    monks = monks.map((monk) => {
      if (struck || !monk.alive) return monk;
      if (!rectsOverlap(box, bodyRect(monk.x, monk.y))) return monk;
      struck = true;
      const knocked = knockback(monk.x, monk.y, hero.swordFacing, tiles);
      const hp = monk.hp - swordHitDamage(world.swordLevel, false);
      return { ...monk, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
    });
    if (!struck) {
      archivists = archivists.map((archivist) => {
        if (struck || !archivist.alive) return archivist;
        if (!rectsOverlap(box, bodyRect(archivist.x, archivist.y))) return archivist;
        struck = true;
        const knocked = knockback(archivist.x, archivist.y, hero.swordFacing, tiles);
        const hp = archivist.hp - swordHitDamage(world.swordLevel, false);
        return { ...archivist, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
      });
    }
    if (!struck && boss && boss.alive && rectsOverlap(box, bodyRect(boss.x, boss.y))) {
      struck = true;
      const knocked = knockback(boss.x, boss.y, hero.swordFacing, tiles, TILE / 2);
      const hp = boss.hp - swordHitDamage(world.swordLevel, true);
      boss = { ...boss, ...knocked, hp, alive: hp > 0, flash: FLASH_SECONDS };
      if (!boss.alive) shot = null;
    }
    if (struck) hero = { ...hero, swordHit: true };
  }

  events.push(...diedEvents(world.monks, monks, 'monk'));
  events.push(...diedEvents(world.archivists ?? NO_ARCHIVISTS, archivists, 'archivist'));
  if (world.boss?.alive && boss && !boss.alive) events.push({ type: 'enemy_died', kind: 'warden' });

  let ghosts = stepGhosts(world.ghosts ?? NO_GHOSTS, dtSeconds);
  const bornGhosts = [
    ...ghostsFromDeaths(world.monks, monks, 'monk'),
    ...ghostsFromDeaths(world.archivists ?? NO_ARCHIVISTS, archivists, 'archivist'),
  ];
  if (world.boss?.alive && boss && !boss.alive) bornGhosts.push(makeGhost(boss, 'warden'));
  if (bornGhosts.length > 0) ghosts = ghosts.concat(bornGhosts);

  let dust = stepDust(world.dust ?? NO_DUST, dtSeconds);
  const bornDust = [
    ...dustFromDeaths(world.monks, monks, 'monk'),
    ...dustFromDeaths(world.archivists ?? NO_ARCHIVISTS, archivists, 'archivist'),
  ];
  if (world.boss?.alive && boss && !boss.alive) bornDust.push(makeDust(boss, 'warden'));
  if (bornDust.length > 0) dust = capDust(dust.concat(bornDust));

  const born = [
    ...heartDrops(world.monks, monks, world.rng),
    ...heartDrops(world.archivists ?? NO_ARCHIVISTS, archivists, world.rng),
  ];
  let pickups = born.length === 0 ? (world.pickups ?? NO_PICKUPS) : [...(world.pickups ?? []), ...born];
  const archivistsKilled = (world.archivistsKilled ?? 0) + deathsBetween(world.archivists ?? NO_ARCHIVISTS, archivists);
  let inkHitsTaken = world.inkHitsTaken ?? 0;

  if (hero.invuln <= 0 && hero.hp > 0) {
    const body = bodyRect(hero.x, hero.y);
    const monk = monks.find((item) => item.alive && rectsOverlap(body, bodyRect(item.x, item.y)));
    const archivist =
      !monk && archivists.find((item) => item.alive && rectsOverlap(body, bodyRect(item.x, item.y)));
    const bossTouch = !monk && !archivist && boss && boss.alive && rectsOverlap(body, bodyRect(boss.x, boss.y));
    const from = monk ?? archivist ?? (bossTouch ? boss : null);
    if (from) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(from, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      if (hp <= 0) {
        noteLethal(events);
        return {
          world: finish(
            { ...world, pickups, archivists, inks, archivistsKilled, inkHitsTaken, ghosts, dust },
            tickHero(hero, dtSeconds),
            monks,
            boss,
            shot,
            input,
            'dying',
            events,
          ),
          events,
        };
      }
      noteHurt(events);
    }
  }

  if (shot && hero.hp > 0 && rectsOverlap(bodyRect(shot.x, shot.y), bodyRect(hero.x, hero.y))) {
    const from = shot;
    shot = null;
    if (hero.invuln <= 0) {
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(from, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      if (hp <= 0) {
        noteLethal(events);
        return {
          world: finish(
            { ...world, pickups, archivists, inks, archivistsKilled, inkHitsTaken, ghosts, dust },
            tickHero(hero, dtSeconds),
            monks,
            boss,
            shot,
            input,
            'dying',
            events,
          ),
          events,
        };
      }
      noteHurt(events);
    }
  }

  if (inks.length > 0 && hero.hp > 0) {
    /** @type {Shot[]} */
    const kept = [];
    let removed = false;
    for (let index = 0; index < inks.length; index += 1) {
      const ink = inks[index];
      if (!ink) continue;
      if (!rectsOverlap(inkRect(ink.x, ink.y), bodyRect(hero.x, hero.y))) {
        kept.push(ink);
        continue;
      }
      removed = true;
      if (hero.invuln > 0) continue;
      const hp = hero.hp - 1;
      const knocked = knockback(hero.x, hero.y, awayFacing(ink, hero), tiles);
      hero = { ...hero, ...knocked, hp, invuln: HURT_INVULN };
      inkHitsTaken += 1;
      if (hp <= 0) {
        noteLethal(events);
        return {
          world: finish(
            {
              ...world,
              pickups,
              archivists,
              inks: kept.concat(inks.slice(index + 1)),
              archivistsKilled,
              inkHitsTaken,
              ghosts,
              dust,
            },
            tickHero(hero, dtSeconds),
            monks,
            boss,
            shot,
            input,
            'dying',
            events,
          ),
          events,
        };
      }
      noteHurt(events);
    }
    if (removed) inks = kept;
  }

  hero = tickHero(hero, dtSeconds);
  const collected = takeHearts(pickups, hero, dtSeconds, world.maxHearts ?? START_HEARTS);
  pickups = collected.pickups;
  if (collected.gained > 0) hero = { ...hero, hp: collected.hp };
  for (let index = 0; index < collected.gained; index += 1) events.push({ type: 'heart_pickup' });
  let maxHearts = world.maxHearts ?? START_HEARTS;
  let heartDungeon = world.heartDungeon === true;
  const heartSpot = world.maze?.heart;
  if (
    hero.hp > 0 &&
    !heartDungeon &&
    maxHearts < MAX_HP &&
    heartSpot &&
    world.mazeId === heartSpot.roomId &&
    rectsOverlap(bodyRect(hero.x, hero.y), { x: heartSpot.col * TILE, y: heartSpot.row * TILE, w: TILE, h: TILE })
  ) {
    maxHearts += 1;
    hero = { ...hero, hp: maxHearts };
    heartDungeon = true;
    events.push({ type: 'heart_container' });
  }
  const heartsPickedUp = (world.heartsPickedUp ?? 0) + collected.gained;
  const potionsBeforeChest = potions;
  const used = interact(
    { ...world, potions, potionsFound: world.potionsFound ?? 0 },
    hero,
    input.interact === true,
    input.interactHeld === true,
    dtSeconds,
  );
  hero = used.hero;
  potions = used.potions;
  const potionsFound = used.potionsFound;
  const lootTaken = used.lootTaken;
  const openedChests = used.openedChests;
  const hasKey = used.hasKey;
  const keyChestOpened = used.keyChestOpened;
  if (potions > potionsBeforeChest) events.push({ type: 'potion_pickup' });
  if (used.keyNote) events.push({ type: 'key_found' });
  let swordLevel = used.swordLevel;
  let swordPickupTaken = world.swordPickupTaken === true;
  /** @type {string | null} */
  let swordNote = used.swordNote;
  const swordSpot = world.maze?.sword;
  if (
    !swordPickupTaken &&
    swordSpot &&
    hero.hp > 0 &&
    world.mazeId === swordSpot.roomId &&
    rectsOverlap(bodyRect(hero.x, hero.y), { x: swordSpot.col * TILE, y: swordSpot.row * TILE, w: TILE, h: TILE })
  ) {
    const raised = raiseSword(swordLevel, swordSpot.level);
    swordPickupTaken = true;
    if (raised !== swordLevel) {
      swordLevel = raised;
      swordNote = swordSpot.level >= 3 ? STEEL_SWORD_LINE : IRON_SWORD_LINE;
      events.push({ type: 'sword_found', which: swordSpot.level >= 3 ? 'steel' : 'iron' });
    }
  }
  let spoken = speakMaiden(world, hero, input, used.sign);
  if (
    world.roomName === 'maiden' &&
    input.interact === true &&
    (world.maidenLine ?? null) == null &&
    spoken.maidenLine == null
  ) {
    spoken = speakMaiden(world, heroAtPress, input, used.sign);
  }
  const sign = spoken.sign;
  const maidenLine = spoken.maidenLine;
  const rescued = spoken.rescued;
  let bossDoorUnlocked = world.bossDoorUnlocked === true;
  let doorUnlock = world.doorUnlock === 'key' || world.doorUnlock === 'wrap_it_up' ? world.doorUnlock : null;
  /** @type {string | null} */
  let note = used.keyNote || swordNote;
  if (!note && input.interact === true && !sign && maidenLine == null) {
    if (!facedAction(world, hero) && nearLockedDoor(world, hero)) {
      if (hasKey) {
        bossDoorUnlocked = true;
        if (!doorUnlock) doorUnlock = 'key';
        note = DOOR_OPENS_LINE;
      } else {
        note = LOCKED_DOOR_LINE;
      }
    } else {
      note = decorLine(world, hero, input.decor ?? []);
    }
  }
  const heldKey = note === DOOR_OPENS_LINE ? false : hasKey;
  const heldGate = used.gateKey;
  const campfireHold = used.campfireHold;
  const wrapUp = world.wrapUp || input.wrap === true;
  const wrapPending = world.wrapPending === true || (wrapUp && !world.wrapUp);
  const room = applyRoom(
    { ...world, lootTaken, openedChests, bossDoorUnlocked, hasKey: heldKey, gateKey: heldGate },
    hero,
    monks,
    boss,
    archivists,
  );
  if (room?.opened) events.push({ type: 'door_open' });
  const carried = {
    potions,
    potionsFound,
    potionsUsed,
    heartsPickedUp,
    pickups,
    maxHearts,
    heartDungeon,
  };
  if (rescued) {
    return {
      world: {
        ...world,
        hero,
        monks,
        archivists,
        boss,
        shot,
        inks,
        archivistsKilled,
        inkHitsTaken,
        ghosts,
        dust,
        sealed: room ? room.sealed : world.sealed,
        tiles: room ? room.tiles : world.tiles,
        lootTaken,
        openedChests,
        ...carried,
        pickups: NO_PICKUPS,
        sign: null,
        maidenLine: null,
        rescued: true,
        campfireHold,
        wrapUp,
        wrapPending,
        hasKey: heldKey,
        gateKey: heldGate,
        keyChestOpened,
        bossDoorUnlocked,
        doorUnlock,
        swordLevel,
        swordPickupTaken,
        leftDungeon: room?.leftDungeon === true,
        runComplete: true,
        damageTaken: damageAfter(world, events),
      },
      events,
    };
  }
  if (room?.entering) {
    let nextMazeId = world.nextMazeId;
    let pending = wrapPending;
    let cleared = world.cleared ?? NO_IDS;
    const savedBossHp = boss ? boss.hp : world.savedBossHp ?? null;
    if (world.maze && world.mazeId && room.exitDir) {
      const leaving = world.maze.rooms[world.mazeId];
      nextMazeId = leaving?.links[room.exitDir] ?? null;
      if (!cleared.includes(world.mazeId)) cleared = [...cleared, world.mazeId];
      if (pending) {
        if (world.maze.small) {
          nextMazeId = world.maze.specialId;
          pending = false;
        } else {
          nextMazeId = world.maze.anteId;
          pending = false;
          if (!cleared.includes(world.maze.anteId)) cleared = [...cleared, world.maze.anteId];
          if (!bossDoorUnlocked) {
            bossDoorUnlocked = true;
            doorUnlock = 'wrap_it_up';
          }
        }
      }
    }
    return {
      world: {
        ...world,
        hero,
        monks,
        archivists,
        boss,
        shot,
        inks,
        archivistsKilled,
        inkHitsTaken,
        ghosts,
        dust,
        sealed: room.sealed,
        tiles: room.tiles,
        lootTaken,
        openedChests,
        ...carried,
        pickups: NO_PICKUPS,
        sign: null,
        note: null,
        maidenLine: null,
        rescued: false,
        campfireHold: 0,
        wrapUp,
        wrapPending: pending,
        hasKey: heldKey,
        gateKey: heldGate,
        keyChestOpened,
        bossDoorUnlocked,
        doorUnlock,
        swordLevel,
        swordPickupTaken,
        leftDungeon: room?.leftDungeon === true,
        cleared,
        savedBossHp,
        nextMazeId,
        exitDir: room.exitDir,
        exitLogged: false,
        phase: 'roomOut',
        fade: 0,
        damageTaken: damageAfter(world, events),
      },
      events,
    };
  }
  const sealed = room ? room.sealed : world.sealed;
  const nextTiles = room ? room.tiles : world.tiles;
  if (
    hero === world.hero &&
    monks.every((monk, index) => monk === world.monks[index]) &&
    archivists.length === (world.archivists ?? NO_ARCHIVISTS).length &&
    archivists.every((archivist, index) => archivist === (world.archivists ?? NO_ARCHIVISTS)[index]) &&
    boss === world.boss &&
    shot === world.shot &&
    inks === (world.inks ?? NO_INKS) &&
    archivistsKilled === (world.archivistsKilled ?? 0) &&
    inkHitsTaken === (world.inkHitsTaken ?? 0) &&
    events.length === 0 &&
    sealed === world.sealed &&
    nextTiles === world.tiles &&
    lootTaken === world.lootTaken &&
    potions === (world.potions ?? 0) &&
    potionsFound === (world.potionsFound ?? 0) &&
    potionsUsed === (world.potionsUsed ?? 0) &&
    heartsPickedUp === (world.heartsPickedUp ?? 0) &&
    maxHearts === (world.maxHearts ?? START_HEARTS) &&
    heartDungeon === (world.heartDungeon === true) &&
    pickups === (world.pickups ?? NO_PICKUPS) &&
    ghosts === (world.ghosts ?? NO_GHOSTS) &&
    dust === (world.dust ?? NO_DUST) &&
    sign === world.sign &&
    note === (world.note ?? null) &&
    maidenLine === (world.maidenLine ?? null) &&
    rescued === (world.rescued === true) &&
    campfireHold === world.campfireHold &&
    wrapUp === world.wrapUp &&
    wrapPending === (world.wrapPending === true) &&
    openedChests === (world.openedChests ?? NO_IDS) &&
    heldKey === (world.hasKey === true) &&
    heldGate === (world.gateKey === true) &&
    keyChestOpened === (world.keyChestOpened === true) &&
    bossDoorUnlocked === (world.bossDoorUnlocked === true) &&
    doorUnlock === (world.doorUnlock ?? null) &&
    swordLevel === (world.swordLevel ?? 1) &&
    swordPickupTaken === (world.swordPickupTaken === true) &&
    (room?.leftDungeon === true) === (world.leftDungeon === true)
  ) {
    return { world, events };
  }
  return {
    world: {
      ...world,
      hero,
      monks,
      archivists,
      boss,
      shot,
      inks,
      archivistsKilled,
      inkHitsTaken,
      ghosts,
      dust,
      sealed,
      tiles: nextTiles,
      lootTaken,
      openedChests,
      ...carried,
      sign,
      note,
      maidenLine,
      rescued,
      campfireHold,
      wrapUp,
      wrapPending,
      hasKey: heldKey,
      gateKey: heldGate,
      keyChestOpened,
      bossDoorUnlocked,
      doorUnlock,
      swordLevel,
      swordPickupTaken,
      leftDungeon: room?.leftDungeon === true,
      damageTaken: damageAfter(world, events),
    },
    events,
  };
}

/**
 * Death still records the swing and the room flags from this step.
 * @param {SliceWorld} world
 * @param {SliceHero} hero
 * @param {Monk[]} monks
 * @param {Boss | null} boss
 * @param {Shot | null} shot
 * @param {WorldInput} input
 * @param {'dying'} phase
 * @param {WorldEvent[]} events
 * @returns {SliceWorld}
 */
function finish(world, hero, monks, boss, shot, input, phase, events) {
  return {
    ...world,
    hero,
    monks,
    boss,
    shot,
    sign: null,
    campfireHold: 0,
    damageTaken: damageAfter(world, events),
    wrapUp: world.wrapUp || input.wrap === true,
    wrapPending: world.wrapPending === true || ((world.wrapUp || input.wrap === true) && !world.wrapUp),
    phase,
    fade: 0,
    deathTime: 0,
    bones: null,
  };
}

/**
 * One event per enemy whose HP just hit 0. Two deaths in one step make two events.
 * @param {{ alive: boolean }[]} before
 * @param {{ alive: boolean }[]} after
 * @param {'monk' | 'archivist' | 'warden'} kind
 * @returns {{ type: 'enemy_died', kind: 'monk' | 'archivist' | 'warden' }[]}
 */
function diedEvents(before, after, kind) {
  /** @type {{ type: 'enemy_died', kind: 'monk' | 'archivist' | 'warden' }[]} */
  const sounds = [];
  for (let index = 0; index < after.length; index += 1) {
    const next = after[index];
    if (before[index]?.alive && next && !next.alive) sounds.push({ type: 'enemy_died', kind });
  }
  return sounds;
}

/**
 * @param {{ alive: boolean }[]} before
 * @param {{ alive: boolean }[]} after
 * @returns {number}
 */
function deathsBetween(before, after) {
  let count = 0;
  for (let index = 0; index < after.length; index += 1) {
    const next = after[index];
    if (before[index]?.alive && next && !next.alive) count += 1;
  }
  return count;
}

/**
 * The heart is already gone. The sound event rides along with the old hurt flag.
 * @param {WorldEvent[]} events
 */
function noteHurt(events) {
  events.push('hurt');
  events.push({ type: 'hero_hurt' });
}

/**
 * The hit that drops the last heart. The hurt sound is not played for it.
 * @param {WorldEvent[]} events
 */
function noteLethal(events) {
  events.push('hurt');
  events.push({ type: 'hero_died' });
}

/**
 * Hits only. A heal in the same step does not erase the hit.
 * @param {SliceWorld} world
 * @param {WorldEvent[]} events
 * @returns {number}
 */
function damageAfter(world, events) {
  const before = world.damageTaken ?? 0;
  return before + (events.includes('hurt') ? 1 : 0);
}

/**
 * A monk or an archivist that just died leaves a heart 15% of the time. The Warden does not.
 * @param {{ alive: boolean, x: number, y: number }[]} before
 * @param {{ alive: boolean, x: number, y: number }[]} after
 * @param {(() => number) | undefined} rng
 * @returns {HeartPickup[]}
 */
function heartDrops(before, after, rng) {
  /** @type {HeartPickup[]} */
  const drops = [];
  for (let index = 0; index < after.length; index += 1) {
    const monk = after[index];
    if (!before[index]?.alive || !monk || monk.alive) continue;
    const roll = rng ? rng() : 1;
    if (roll >= HEART_DROP_CHANCE) continue;
    drops.push({ x: monk.x, y: monk.y, age: 0 });
  }
  return drops;
}

/**
 * Hearts older than 8 seconds are gone. Walking over one restores a heart
 * unless the hero is already full, in which case it stays.
 * @param {HeartPickup[]} pickups
 * @param {SliceHero} hero
 * @param {number} dtSeconds
 * @param {number} maxHearts
 * @returns {{ pickups: HeartPickup[], hp: number, gained: number }}
 */
function takeHearts(pickups, hero, dtSeconds, maxHearts) {
  if (pickups.length === 0) return { pickups, hp: hero.hp, gained: 0 };
  let hp = hero.hp;
  let gained = 0;
  /** @type {HeartPickup[]} */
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
  return { pickups: next, hp, gained };
}

/**
 * @param {SliceHero} hero
 * @param {number} dtSeconds
 * @returns {SliceHero}
 */
function tickHero(hero, dtSeconds) {
  if (hero.invuln <= 0 && hero.swordLeft <= 0 && hero.swordWait <= 0) return hero;
  const invuln = Math.max(0, hero.invuln - dtSeconds);
  const swordLeft = Math.max(0, hero.swordLeft - dtSeconds);
  const swordWait = Math.max(0, hero.swordWait - dtSeconds);
  if (invuln === hero.invuln && swordLeft === hero.swordLeft && swordWait === hero.swordWait) return hero;
  return { ...hero, invuln, swordLeft, swordWait };
}
