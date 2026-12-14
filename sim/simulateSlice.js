// @ts-check

/**
 * Maze explorer against the slice beat library.
 * Run from the project root: npm run simulate:slice
 *
 * The bot walks depth-first until it first enters the key chest, then walks
 * from that room to the antechamber and fights the boss, the exit, and the
 * maiden. That first visit is the chest opening. Turning the key adds no time.
 * Branches the walk would have taken after the key are skipped.
 * A room's first visit takes its typical minutes times a lognormal factor
 * whose mean is 1 (sigma 0.15). Each combat room then has a 10–20% chance
 * of a death retry that adds 0.3–0.6 minutes.
 * The boss fight uses that same factor, then a geometric number of deaths at
 * p 0.5 per attempt. Each of those deaths adds 0.15–0.3 minutes. A return
 * from a branch taken before the key adds only the crossing time.
 * A run is flawless when the boss death count is zero.
 *
 * Crossing one room is 9 tiles at 4 tiles a second, 0.0375 minutes. The first
 * room has no inbound crossing. Every later step pays it, including the walk
 * back from a dead end taken before the key, and the walk from the key to
 * the antechamber.
 *
 * At 5 minutes the run must finish within ±15% on at least 80% of runs,
 * always end on the boss room, then the exit room, then the maiden room,
 * and never repeat a beat that is not repeatable. A miss at any other budget
 * is printed and is not a failure, except the same-room-twice line.
 * This file does not change the text-game thresholds.
 */

import { sliceBeatById } from '../content/sliceBeats.js';
import { createRunState } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { buildSmallMaze, dungeon1Fault, dungeon1RoomCount } from '../game/dungeon1.js';
import { WALK_MINUTES, buildMaze, layoutFault } from '../game/maze.js';
import { OVERWORLD_SHARE, generateOverworld } from '../game/overworld.js';
import { START_HEARTS } from '../game/sliceHero.js';

const RUNS = 1000;
const SIGMA = 0.15;
const BUDGETS = Array.from({ length: 21 }, (_, index) => 10 + index);

/**
 * @param {() => number} rng
 * @returns {number}
 */
function lognormal(rng) {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const mu = -0.5 * SIGMA * SIGMA;
  return Math.exp(mu + SIGMA * z);
}

/**
 * @param {import('../content/sliceBeats.js').SliceBeat} beat
 * @param {() => number} rng
 * @returns {{ minutes: number, bossDeaths: number, flawless: boolean }}
 */
function roomMinutes(beat, rng) {
  let minutes = beat.typicalMinutes * lognormal(rng);
  if (beat.type === 'combat') {
    const chance = 0.1 + 0.1 * rng();
    if (rng() < chance) minutes += 0.3 + 0.3 * rng();
  }
  if (beat.type !== 'boss') return { minutes, bossDeaths: 0, flawless: false };
  let bossDeaths = 0;
  while (rng() < 0.5) {
    bossDeaths += 1;
    minutes += 0.15 + 0.15 * rng();
  }
  return { minutes, bossDeaths, flawless: bossDeaths === 0 };
}

/**
 * Rooms from `fromId` to `toId`, not including the start.
 * Boss, exit, and maiden are not maze steps.
 * @param {import('../game/maze.js').Maze} maze
 * @param {string} fromId
 * @param {string} toId
 * @returns {string[]}
 */
function route(maze, fromId, toId) {
  /** @type {Map<string, string | null>} */
  const prev = new Map([[fromId, null]]);
  /** @type {string[]} */
  const queue = [fromId];
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id || id === toId) break;
    for (const nextId of Object.values(maze.rooms[id]?.links ?? {})) {
      if (nextId === maze.bossId || nextId === maze.exitId || nextId === maze.maidenId) continue;
      if (prev.has(nextId)) continue;
      prev.set(nextId, /** @type {string} */ (id));
      queue.push(nextId);
    }
  }
  if (!prev.has(toId)) throw new Error(`No path from ${fromId} to ${toId}`);
  /** @type {string[]} */
  const forward = [];
  let cursor = toId;
  while (cursor !== fromId) {
    forward.push(cursor);
    const before = prev.get(cursor);
    if (!before) throw new Error(`Broken path at ${cursor}`);
    cursor = before;
  }
  forward.reverse();
  return forward;
}

/**
 * @param {number} budget
 * @param {number} seed
 */
function play(budget, seed) {
  const prelude = roamDungeon1(budget, seed);
  const maze = buildMaze(createRunState(budget, seed));
  const rng = mulberry32(mixSeed(seed, 'slice-roaming'));
  /** @type {import('../content/sliceBeats.js').SliceBeat[]} */
  const played = [];
  let active = 0;
  let bossDeaths = 0;
  let flawlessBoss = false;
  let foughtBoss = false;
  /** @type {Set<string>} */
  const seen = new Set();

  /**
   * @param {string} id
   * @param {string | null} parentId
   */
  function enter(id, parentId) {
    if (parentId) active += WALK_MINUTES;
    if (seen.has(id)) return;
    seen.add(id);
    const room = maze.rooms[id];
    const beat = sliceBeatById(room?.beatId ?? '');
    if (!beat) throw new Error(`Missing beat for ${id}`);
    const taken = roomMinutes(beat, rng);
    active += taken.minutes;
    played.push(beat);
  }

  /**
   * @param {string} id
   * @param {string | null} parentId
   */
  function walk(id, parentId) {
    enter(id, parentId);
    const room = maze.rooms[id];
    /** @type {string[]} */
    const children = [];
    for (const otherId of Object.values(room?.links ?? {})) {
      if (otherId === parentId || otherId === maze.bossId || otherId === maze.exitId || otherId === maze.maidenId) {
        continue;
      }
      children.push(otherId);
    }
    children.sort((a, b) => {
      const aChest = maze.rooms[a]?.template === 'chest' ? 1 : 0;
      const bChest = maze.rooms[b]?.template === 'chest' ? 1 : 0;
      return aChest - bChest || a.localeCompare(b);
    });
    for (const child of children) {
      walk(child, id);
      if (seen.has(maze.specialId)) return;
      active += WALK_MINUTES;
    }
  }

  walk(maze.startId, null);
  if (!seen.has(maze.specialId)) throw new Error(`Explorer missed the key chest ${maze.specialId}`);
  for (const id of route(maze, maze.specialId, maze.anteId)) {
    if (seen.has(id)) active += WALK_MINUTES;
    else enter(id, maze.specialId);
  }
  for (const id of [maze.bossId, maze.exitId, maze.maidenId]) {
    active += WALK_MINUTES;
    const beat = sliceBeatById(maze.rooms[id]?.beatId ?? '');
    if (!beat) throw new Error(`Missing tail beat ${id}`);
    const taken = roomMinutes(beat, rng);
    active += taken.minutes;
    played.push(beat);
    if (beat.type === 'boss') {
      foughtBoss = true;
      bossDeaths = taken.bossDeaths;
      flawlessBoss = taken.flawless;
    }
  }
  return {
    played,
    active: active + prelude.active,
    boss_deaths: bossDeaths,
    flawless_boss: foughtBoss && flawlessBoss,
    pickedContainer: prelude.picked,
    heartFallback: prelude.fallback,
    hearts: prelude.picked ? START_HEARTS + 1 : START_HEARTS,
    maxHearts: prelude.picked ? START_HEARTS + 1 : START_HEARTS,
  };
}

/**
 * Dungeon 1, then the walk from its cave to the mountain gate.
 * Dungeon 2 keeps its own clock rolls.
 * @param {number} budget
 * @param {number} seed
 */
function roamDungeon1(budget, seed) {
  const rng = mulberry32(mixSeed(seed, 'dungeon1-roaming'));
  const rooms = dungeon1RoomCount(budget * (1 - OVERWORLD_SHARE));
  const maze = buildSmallMaze(seed, rooms);
  let active = 0;
  let picked = false;
  /** @type {Set<string>} */
  const seen = new Set();
  /**
   * @param {string} id
   * @param {string | null} parentId
   */
  const enter = (id, parentId) => {
    if (parentId) active += WALK_MINUTES;
    if (seen.has(id)) return;
    seen.add(id);
    const beat = sliceBeatById(maze.rooms[id]?.beatId ?? '');
    if (!beat) throw new Error(`Missing dungeon 1 beat for ${id}`);
    active += roomMinutes(beat, rng).minutes;
    if (maze.heart && maze.heart.roomId === id) picked = true;
  };
  /**
   * @param {string} id
   * @param {string | null} parentId
   */
  const walk = (id, parentId) => {
    enter(id, parentId);
    /** @type {string[]} */
    const children = [];
    for (const otherId of Object.values(maze.rooms[id]?.links ?? {})) {
      if (otherId !== parentId) children.push(otherId);
    }
    children.sort();
    for (const child of children) {
      walk(child, id);
      active += WALK_MINUTES;
    }
  };
  walk(maze.startId, null);
  if (!seen.has(maze.specialId)) throw new Error(`Dungeon 1 missed its key room ${maze.specialId}`);
  const world = generateOverworld(seed, budget);
  const screens =
    Math.abs(world.gate.screenCol - world.entrance.screenCol) +
    Math.abs(world.gate.screenRow - world.entrance.screenRow);
  active += screens * WALK_MINUTES;
  return { active, picked, fallback: maze.heart?.fallback === true };
}

/**
 * @param {import('../content/sliceBeats.js').SliceBeat[]} played
 * @returns {number}
 */
function illegalRepeats(played) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  let illegal = 0;
  for (const beat of played) {
    const count = seen.get(beat.id) ?? 0;
    if (!beat.repeatable && count >= 1) illegal += 1;
    seen.set(beat.id, count + 1);
  }
  return illegal;
}

/**
 * @param {number} budget
 */
/**
 * @param {import('../content/sliceBeats.js').SliceBeat[]} played
 * @returns {{ distinct: number, maxAppearances: number, backToBack: number }}
 */
function combatRoomStats(played) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  let backToBack = 0;
  for (let index = 0; index < played.length; index += 1) {
    const beat = played[index];
    const previous = played[index - 1];
    if (previous && beat.room === previous.room) backToBack += 1;
    if (beat.type !== 'combat') continue;
    counts.set(beat.room, (counts.get(beat.room) ?? 0) + 1);
  }
  let maxAppearances = 0;
  for (const count of counts.values()) {
    if (count > maxAppearances) maxAppearances = count;
  }
  return { distinct: counts.size, maxAppearances, backToBack };
}

/**
 * @param {number} budget
 */
function simulate(budget) {
  const tolerance = budget * 0.15;
  let within = 0;
  let endings = 0;
  let illegal = 0;
  let activeSum = 0;
  let flawless = 0;
  let bossDeathSum = 0;
  let distinctSum = 0;
  let maxAppearances = 0;
  let backToBack = 0;
  let heartPickups = 0;
  let heartFallbacks = 0;
  /** @type {number[]} */
  const actives = [];
  for (let index = 0; index < RUNS; index += 1) {
    const seed = (budget * 100003 + index + 1) >>> 0;
    const run = play(budget, seed);
    actives.push(run.active);
    activeSum += run.active;
    bossDeathSum += run.boss_deaths;
    if (run.flawless_boss) flawless += 1;
    if (run.pickedContainer) heartPickups += 1;
    if (run.heartFallback) heartFallbacks += 1;
    if (Math.abs(run.active - budget) <= tolerance) within += 1;
    const boss = run.played[run.played.length - 3];
    const exit = run.played[run.played.length - 2];
    const maiden = run.played[run.played.length - 1];
    if (boss?.room === 'boss' && exit?.room === 'exit' && maiden?.id === 'slice_maiden') endings += 1;
    illegal += illegalRepeats(run.played);
    const combat = combatRoomStats(run.played);
    distinctSum += combat.distinct;
    backToBack += combat.backToBack;
    if (combat.maxAppearances > maxAppearances) maxAppearances = combat.maxAppearances;
  }
  actives.sort((a, b) => a - b);
  let above = 0;
  let below = 0;
  for (const value of actives) {
    if (value > budget + tolerance) above += 1;
    else if (value < budget - tolerance) below += 1;
  }
  return {
    budget,
    runs: RUNS,
    tolerance,
    within,
    endings,
    illegal,
    flawless,
    meanBossDeaths: bossDeathSum / RUNS,
    meanActive: activeSum / RUNS,
    meanDistinctCombat: distinctSum / RUNS,
    maxCombatAppearances: maxAppearances,
    backToBack,
    p10: rank(actives, 10),
    median: rank(actives, 50),
    p90: rank(actives, 90),
    above,
    below,
    heartPickups,
    heartFallbacks,
  };
}

/**
 * @param {number[]} sorted
 * @param {number} p
 */
function rank(sorted, p) {
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)] ?? 0;
}

function checkLayouts() {
  let faults = 0;
  let heartFallback = 0;
  let heartMazes = 0;
  for (const budget of BUDGETS) {
    /** @type {Map<number, number>} */
    const fresh = new Map();
    /** @type {Map<number, number>} */
    const after = new Map();
    let extra = 0;
    let added = 0;
    let camp = 0;
    let second = 0;
    let budgetHearts = 0;
    /** @type {Map<number, number>} */
    const smallCounts = new Map();
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const maze = buildMaze(createRunState(budget, seed));
      const fault = layoutFault(maze);
      if (fault) {
        faults += 1;
        if (faults <= 5) console.log(`layout ${budget} seed ${seed}: ${fault}`);
      }
      fresh.set(maze.count, (fresh.get(maze.count) ?? 0) + 1);
      if (maze.extraChest) extra += 1;
      if (maze.added) added += 1;
      if (maze.campfireId) camp += 1;
      if (maze.secondChestId) second += 1;
      const spent = createRunState(budget, seed);
      spent.elapsedMinutes = budget * 0.25;
      const cave = buildMaze(spent);
      const caveFault = layoutFault(cave);
      if (caveFault) {
        faults += 1;
        if (faults <= 5) console.log(`cave ${budget} seed ${seed}: ${caveFault}`);
      }
      after.set(cave.count, (after.get(cave.count) ?? 0) + 1);
      const timeLeft = budget * (1 - OVERWORLD_SHARE);
      const small = buildSmallMaze(seed, dungeon1RoomCount(timeLeft));
      const smallFault = dungeon1Fault(small);
      if (smallFault) {
        faults += 1;
        if (faults <= 5) console.log(`dungeon 1 ${budget} seed ${seed}: ${smallFault}`);
      }
      if (!cave.sword || cave.sword.level !== 3 || cave.sword.roomId !== cave.specialId) {
        faults += 1;
        if (faults <= 5) console.log(`dungeon 2 sword ${budget} seed ${seed}`);
      }
      if (cave.heart) {
        faults += 1;
        if (faults <= 5) console.log(`dungeon 2 still has a heart ${budget} seed ${seed}`);
      }
      if (small.heart?.fallback) budgetHearts += 1;
      smallCounts.set(small.count, (smallCounts.get(small.count) ?? 0) + 1);
    }
    /**
     * @param {Map<number, number>} counts
     */
    const line = (counts) =>
      [...counts.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([count, times]) => `${count} on ${times}`)
        .join(', ');
    console.log(
      [
        `${budget} min rooms ${line(fresh)}`,
        `after the overworld estimate ${line(after)}`,
        `extra chest ${extra}`,
        `padded ${added}`,
        `campfire ${camp}`,
        `second chest ${second}`,
        `heart fallback ${budgetHearts}`,
        `dungeon 1 rooms ${line(smallCounts)}`,
      ].join('  '),
    );
    heartFallback += budgetHearts;
    heartMazes += RUNS;
  }
  console.log(`dungeon heart fallback ${heartFallback} of ${heartMazes} mazes`);
  console.log(`crossing ${WALK_MINUTES} min (9 tiles at 4 tiles a second)`);
  console.log('the explorer opens the key chest, then walks to the antechamber');
  return faults;
}

/**
 * @param {ReturnType<typeof simulate>} report
 * @param {boolean} required
 * @returns {string[]}
 */
function judge(report, required) {
  /** @type {string[]} */
  const failures = [];
  const withinRate = report.within / report.runs;
  const endRate = report.endings / report.runs;
  const tag = required ? 'FAIL' : 'note';
  if (withinRate < 0.8) {
    failures.push(
      `${tag} ${report.budget} min: within ±15% ${(withinRate * 100).toFixed(1)}% (need 80%)`,
    );
  }
  if (endRate < 1) {
    failures.push(
      `${tag} ${report.budget} min: boss then exit then maiden ${(endRate * 100).toFixed(1)}% (need 100%)`,
    );
  }
  if (report.illegal !== 0) {
    failures.push(`${tag} ${report.budget} min: illegal repeats ${report.illegal} (need 0)`);
  }
  if (report.backToBack !== 0) {
    failures.push(`${tag} ${report.budget} min: same room twice in a row ${report.backToBack} (need 0)`);
  }
  return failures;
}

function main() {
  /** @type {string[]} */
  const blockers = [];
  const faults = checkLayouts();
  if (faults > 0) blockers.push(`layout faults ${faults}`);
  let heartPickups = 0;
  let heartFallbacks = 0;
  let heartRuns = 0;
  for (const budget of BUDGETS) {
    const report = simulate(budget);
    heartPickups += report.heartPickups;
    heartFallbacks += report.heartFallbacks;
    heartRuns += report.runs;
    const required = budget === 5;
    const notes = judge(report, required);
    console.log(
      [
        `${report.budget} min roaming`,
        `runs ${report.runs}`,
        `mean active ${report.meanActive.toFixed(2)}`,
        `p10 ${report.p10.toFixed(2)}`,
        `median ${report.median.toFixed(2)}`,
        `p90 ${report.p90.toFixed(2)}`,
        `below ${report.below}`,
        `above ${report.above}`,
        `within ±${report.tolerance.toFixed(2)} ${report.within}/${report.runs}`,
        `boss then exit then maiden ${report.endings}/${report.runs}`,
        `illegal repeats ${report.illegal}`,
        `flawless ${report.flawless}/${report.runs}`,
        `mean boss deaths ${report.meanBossDeaths.toFixed(2)}`,
      ].join('  '),
    );
    if (budget === 5) {
      console.log(
        [
          '5 min combat rooms',
          `mean distinct ${report.meanDistinctCombat.toFixed(2)}`,
          `most times one template appeared ${report.maxCombatAppearances}`,
        ].join('  '),
      );
    }
    for (const line of notes) console.log(line);
    if (required) blockers.push(...notes);
    else blockers.push(...notes.filter((line) => line.includes('same room twice')));
  }
  console.log(
    `explorer starts at ${START_HEARTS} hearts; the room path picks up the dungeon container on ${heartPickups} of ${heartRuns}; farthest-room fallback ${heartFallbacks}`,
  );
  if (blockers.length > 0) {
    console.log('FAIL');
    const nodeProcess = /** @type {{ exitCode?: number }} */ (globalThis.process);
    nodeProcess.exitCode = 1;
    return;
  }
  console.log('PASS');
}

main();
