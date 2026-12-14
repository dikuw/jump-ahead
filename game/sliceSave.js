// @ts-check

/**
 * Saved slice run. Version 9 drops saves from before the snow north,
 * including any in-progress version 8 save.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { sliceBeatById } from '../content/sliceBeats.js';
import { COLS, ROWS, TILE, overworldGrid, sliceBudgetSteps } from './constants.js';
import { BOSS_HP } from './enemies.js';
import { MAX_HP, START_HEARTS } from './sliceHero.js';
import { POTION_CAP } from './sliceWorld.js';

/** Bump this when the saved shape changes. Older saves are discarded. */
export const SLICE_RESUME_VERSION = 10;

export const BUDGET_STEPS = sliceBudgetSteps();

/**
 * @typedef {{
 *   get: () => Promise<string | null>,
 *   set: (body: string) => Promise<void>,
 *   remove: () => Promise<void>,
 * }} SliceStorage
 */

/**
 * Where a loaded save sends the app. Null is the start screen.
 * @param {object | null} saved
 * @returns {'start' | 'overworld' | 'dungeon'}
 */
export function sliceLaunch(saved) {
  if (!saved) return 'start';
  if (/** @type {{ mode?: string }} */ (saved).mode === 'overworld') return 'overworld';
  return 'dungeon';
}

/**
 * @param {unknown} raw
 * @returns {object | null}
 */
export function parseSliceResume(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const saved = /** @type {Record<string, unknown>} */ (raw);
  if (saved.version !== SLICE_RESUME_VERSION) return null;
  if (saved.mode === 'overworld') return parseOverworld(saved);
  if (saved.mode != null) return null;
  if (!BUDGET_STEPS.includes(/** @type {number} */ (saved.budget))) return null;
  if (!Number.isInteger(saved.seed) || /** @type {number} */ (saved.seed) < 0) return null;
  if (typeof saved.startedAt !== 'string' || saved.startedAt.length === 0) return null;
  if (typeof saved.beatId !== 'string') return null;
  const beat = sliceBeatById(saved.beatId);
  if (!beat || beat.room !== saved.roomName) return null;
  if (!Number.isInteger(saved.tier) || /** @type {number} */ (saved.tier) < 0 || /** @type {number} */ (saved.tier) > 3) {
    return null;
  }
  if (!heartFields(saved, true)) return null;
  if (!whole(saved.potions) || /** @type {number} */ (saved.potions) < 0 || /** @type {number} */ (saved.potions) > POTION_CAP) {
    return null;
  }
  if (!count(saved.potionsFound) || !count(saved.potionsUsed) || !count(saved.heartsPickedUp)) return null;
  if (!count(saved.archivistsKilled) || !count(saved.inkHitsTaken)) return null;
  if (!count(saved.deaths) || !count(saved.damageTaken) || !count(saved.bossDeaths)) return null;
  if (typeof saved.lootTaken !== 'boolean' || typeof saved.wrapUp !== 'boolean') return null;
  if (!minutes(saved.activeMinutes) || !minutes(saved.pausedMinutes)) return null;
  if (!minutes(saved.markActive) || !minutes(saved.markPaused)) return null;
  if (!Number.isInteger(saved.roomIndex) || /** @type {number} */ (saved.roomIndex) < 0) return null;
  if (!Array.isArray(saved.entries) || !saved.entries.every((entry) => entry && typeof entry === 'object')) {
    return null;
  }
  if (!Array.isArray(saved.bossHpAtEachDeath)) return null;
  if (!saved.bossHpAtEachDeath.every((hp) => typeof hp === 'number' && hp >= 0 && hp <= BOSS_HP)) return null;
  const bossRoom = beat.room === 'boss';
  if (bossRoom) {
    if (typeof saved.bossHp !== 'number' || saved.bossHp < 0 || saved.bossHp > BOSS_HP) return null;
  } else if (saved.bossHp !== null) return null;
  const director = saved.director;
  if (!director || typeof director !== 'object') return null;
  const run = /** @type {Record<string, unknown>} */ (director);
  if (run.budgetMinutes !== saved.budget || run.seed !== saved.seed) return null;
  if (typeof run.elapsedMinutes !== 'number' || run.elapsedMinutes < 0) return null;
  if (typeof run.paceFactor !== 'number' || !Number.isFinite(run.paceFactor)) return null;
  if (typeof run.forceFinale !== 'boolean') return null;
  if (!Array.isArray(run.completed)) return null;
  const completedOk = run.completed.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const beatEntry = /** @type {Record<string, unknown>} */ (item);
    return (
      typeof beatEntry.beatId === 'string' &&
      sliceBeatById(beatEntry.beatId) != null &&
      typeof beatEntry.actualMinutes === 'number' &&
      beatEntry.actualMinutes >= 0 &&
      typeof beatEntry.pausedMinutes === 'number' &&
      beatEntry.pausedMinutes >= 0
    );
  });
  if (!completedOk) return null;
  if (saved.roomIndex !== run.completed.length) return null;
  if (typeof saved.mazeElapsed !== 'number' || saved.mazeElapsed < 0) return null;
  if (typeof saved.mazePace !== 'number' || !Number.isFinite(/** @type {number} */ (saved.mazePace))) return null;
  if (typeof saved.mazeId !== 'string' || saved.mazeId.length === 0) return null;
  if (!idList(saved.visited) || !idList(saved.cleared) || !idList(saved.openedChests)) return null;
  if (typeof saved.wrapPending !== 'boolean') return null;
  if (!(saved.wardenHp === null || (typeof saved.wardenHp === 'number' && saved.wardenHp >= 0 && saved.wardenHp <= BOSS_HP))) {
    return null;
  }
  if (typeof saved.hasKey !== 'boolean' || typeof saved.keyChestOpened !== 'boolean') return null;
  if (typeof saved.bossDoorUnlocked !== 'boolean') return null;
  if (saved.doorUnlock !== null && saved.doorUnlock !== 'key' && saved.doorUnlock !== 'wrap_it_up') return null;
  if (saved.bossDoorUnlocked === true && saved.doorUnlock == null) return null;
  if (saved.bossDoorUnlocked !== true && saved.doorUnlock != null) return null;
  if (saved.keyFoundMinutes !== null && (typeof saved.keyFoundMinutes !== 'number' || saved.keyFoundMinutes < 0)) {
    return null;
  }
  if (saved.keyChestOpened === true && typeof saved.keyFoundMinutes !== 'number') return null;
  if (saved.keyChestOpened !== true && saved.keyFoundMinutes !== null) return null;
  if (!swordFields(saved)) return null;
  return saved;
}

/**
 * Memory plus the abandon flag. A write queued before Quit still sees the flag
 * and does not put the run back.
 * @param {SliceStorage} storage
 */
export function createSliceSave(storage) {
  let abandoned = false;
  /** @type {Promise<void>} */
  let tail = Promise.resolve();

  /**
   * @param {() => Promise<void> | void} task
   */
  function enqueue(task) {
    tail = tail
      .catch(() => {})
      .then(task)
      .then(() => {})
      .catch(() => {});
    return tail;
  }

  function clear() {
    return enqueue(() => storage.remove());
  }

  return {
    abandon() {
      abandoned = true;
      return clear();
    },
    allow() {
      abandoned = false;
    },
    abandoned() {
      return abandoned;
    },
    /**
     * @param {object} data
     */
    write(data) {
      if (abandoned) return tail;
      const body = JSON.stringify(data);
      return enqueue(() => {
        if (abandoned) return undefined;
        return storage.set(body);
      });
    },
    async load() {
      if (abandoned) return null;
      try {
        const raw = await storage.get();
        if (!raw) return null;
        const parsed = parseSliceResume(JSON.parse(raw));
        if (!parsed) {
          await clear();
          return null;
        }
        return parsed;
      } catch {
        await clear();
        return null;
      }
    },
    clear,
  };
}

/**
 * @param {Record<string, unknown>} saved
 */
function parseOverworld(saved) {
  if (!BUDGET_STEPS.includes(/** @type {number} */ (saved.budget))) return null;
  const grid = overworldGrid(/** @type {number} */ (saved.budget));
  if (!grid || saved.gridWidth !== grid.width || saved.gridHeight !== grid.height) return null;
  if (!Number.isInteger(saved.seed) || /** @type {number} */ (saved.seed) < 0) return null;
  if (typeof saved.startedAt !== 'string' || saved.startedAt.length === 0) return null;
  if (!Number.isInteger(saved.screenCol) || !Number.isInteger(saved.screenRow)) return null;
  if (
    /** @type {number} */ (saved.screenCol) < 0 ||
    /** @type {number} */ (saved.screenCol) >= grid.width ||
    /** @type {number} */ (saved.screenRow) < 0 ||
    /** @type {number} */ (saved.screenRow) >= grid.height
  ) {
    return null;
  }
  const limit = COLS * TILE;
  if (typeof saved.entryX !== 'number' || saved.entryX < -TILE || saved.entryX >= limit) return null;
  if (typeof saved.entryY !== 'number' || saved.entryY < -TILE || saved.entryY >= ROWS * TILE) return null;
  if (saved.facing !== 'up' && saved.facing !== 'down' && saved.facing !== 'left' && saved.facing !== 'right') {
    return null;
  }
  if (!heartFields(saved, false)) return null;
  if (!whole(saved.potions) || /** @type {number} */ (saved.potions) < 0 || /** @type {number} */ (saved.potions) > POTION_CAP) {
    return null;
  }
  if (!count(saved.potionsUsed)) return null;
  if (!minutes(saved.activeMinutes) || !minutes(saved.pausedMinutes)) return null;
  if (typeof saved.wrapUp !== 'boolean') return null;
  if (!Array.isArray(saved.screensVisited)) return null;
  if (!saved.screensVisited.every((item) => typeof item === 'string')) return null;
  const bearsKilled = saved.bearsKilled == null ? [] : saved.bearsKilled;
  if (!Array.isArray(bearsKilled) || !bearsKilled.every((item) => typeof item === 'string')) return null;
  const lizardsKilled = saved.lizardsKilled == null ? [] : saved.lizardsKilled;
  if (!Array.isArray(lizardsKilled) || !lizardsKilled.every((item) => typeof item === 'string')) return null;
  const spidersKilled = saved.spidersKilled == null ? [] : saved.spidersKilled;
  if (!Array.isArray(spidersKilled) || !spidersKilled.every((item) => typeof item === 'string')) return null;
  if (!swordFields(saved)) return null;
  return { ...saved, bearsKilled, lizardsKilled, spidersKilled };
}

/**
 * Current hearts stay inside the run's maximum. The maximum is the start
 * plus one for each container already collected.
 * @param {Record<string, unknown>} saved
 * @param {boolean} dungeon
 */
function heartFields(saved, dungeon) {
  if (!whole(saved.maxHearts)) return false;
  const maxHearts = /** @type {number} */ (saved.maxHearts);
  if (maxHearts < START_HEARTS || maxHearts > MAX_HP) return false;
  if (typeof saved.heartOverworld !== 'boolean') return false;
  const dungeonTaken = dungeon ? saved.heartDungeon === true : false;
  if (dungeon && typeof saved.heartDungeon !== 'boolean') return false;
  const containers = (saved.heartOverworld ? 1 : 0) + (dungeonTaken ? 1 : 0);
  if (maxHearts !== START_HEARTS + containers) return false;
  if (!whole(saved.hearts) || /** @type {number} */ (saved.hearts) < 1 || /** @type {number} */ (saved.hearts) > maxHearts) {
    return false;
  }
  return true;
}

/**
 * Sword level stays, and a found sword remembers when it was found.
 * @param {Record<string, unknown>} saved
 */
function swordFields(saved) {
  if (saved.swordLevel !== 1 && saved.swordLevel !== 2 && saved.swordLevel !== 3) return false;
  if (typeof saved.ironChestOpened !== 'boolean') return false;
  if (saved.ironFoundMinutes !== null && (typeof saved.ironFoundMinutes !== 'number' || saved.ironFoundMinutes < 0)) {
    return false;
  }
  if (saved.steelFoundMinutes !== null && (typeof saved.steelFoundMinutes !== 'number' || saved.steelFoundMinutes < 0)) {
    return false;
  }
  if (/** @type {number} */ (saved.swordLevel) >= 2 && typeof saved.ironFoundMinutes !== 'number') return false;
  if (/** @type {number} */ (saved.swordLevel) < 2 && saved.ironFoundMinutes !== null) return false;
  if (/** @type {number} */ (saved.swordLevel) >= 3 && typeof saved.steelFoundMinutes !== 'number') return false;
  if (/** @type {number} */ (saved.swordLevel) < 3 && saved.steelFoundMinutes !== null) return false;
  if (saved.gateKey != null && typeof saved.gateKey !== 'boolean') return false;
  if (saved.gateUnlocked != null && typeof saved.gateUnlocked !== 'boolean') return false;
  return true;
}

/**
 * @param {unknown} value
 */
function idList(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * @param {unknown} value
 */
function whole(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

/**
 * @param {unknown} value
 */
function count(value) {
  return typeof value === 'number' && value >= 0 && Number.isFinite(value);
}

/**
 * @param {unknown} value
 */
function minutes(value) {
  return typeof value === 'number' && value >= 0 && Number.isFinite(value);
}
