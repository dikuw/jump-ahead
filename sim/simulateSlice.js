// @ts-check

/**
 * Roaming player against the slice beat library.
 * Run from the project root: npm run simulate:slice
 *
 * A room takes its typical minutes times a lognormal factor whose mean is 1
 * (sigma 0.15). Each combat room then has a 10–20% chance of a death retry
 * that adds 0.3–0.6 minutes. The boss fight uses that same factor, then a
 * geometric number of deaths at p 0.5 per attempt. Each of those deaths adds
 * 0.15–0.3 minutes. A run is flawless when that count is zero.
 *
 * At 5 minutes the run must finish within ±15% on at least 80% of runs,
 * always end on the boss room then the exit room, and never repeat a
 * beat that is not repeatable. A 10-minute miss is printed and is not a failure.
 * This file does not change the text-game thresholds.
 */

import { SLICE_BEATS, nextSliceBeat } from '../content/sliceBeats.js';
import { createRunState, recordBeat } from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';

const RUNS = 1000;
const SIGMA = 0.15;
const BUDGETS = [5, 10];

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
 * @param {number} budget
 * @param {number} seed
 */
function play(budget, seed) {
  const rng = mulberry32(mixSeed(seed, 'slice-roaming'));
  let state = createRunState(budget, seed);
  /** @type {import('../content/sliceBeats.js').SliceBeat[]} */
  const played = [];
  let active = 0;
  let bossDeaths = 0;
  let flawlessBoss = false;
  let foughtBoss = false;
  for (let guard = 0; guard < 10000; guard += 1) {
    const beat = nextSliceBeat(state);
    if (!beat) break;
    const sliceBeat = SLICE_BEATS.find((item) => item.id === beat.id);
    if (!sliceBeat) throw new Error(`Director returned ${beat.id}, which is not a slice beat`);
    const taken = roomMinutes(sliceBeat, rng);
    played.push(sliceBeat);
    active += taken.minutes;
    if (sliceBeat.type === 'boss') {
      foughtBoss = true;
      bossDeaths = taken.bossDeaths;
      flawlessBoss = taken.flawless;
    }
    state = recordBeat(state, sliceBeat, taken.minutes, 0);
  }
  return {
    played,
    active,
    boss_deaths: bossDeaths,
    flawless_boss: foughtBoss && flawlessBoss,
  };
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
  for (let index = 0; index < RUNS; index += 1) {
    const seed = (budget * 100003 + index + 1) >>> 0;
    const run = play(budget, seed);
    activeSum += run.active;
    bossDeathSum += run.boss_deaths;
    if (run.flawless_boss) flawless += 1;
    if (Math.abs(run.active - budget) <= tolerance) within += 1;
    const penultimate = run.played[run.played.length - 2];
    const last = run.played[run.played.length - 1];
    if (penultimate?.room === 'boss' && last?.room === 'exit') endings += 1;
    illegal += illegalRepeats(run.played);
    const combat = combatRoomStats(run.played);
    distinctSum += combat.distinct;
    backToBack += combat.backToBack;
    if (combat.maxAppearances > maxAppearances) maxAppearances = combat.maxAppearances;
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
  };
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
      `${tag} ${report.budget} min: boss then exit ${(endRate * 100).toFixed(1)}% (need 100%)`,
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
  for (const budget of BUDGETS) {
    const report = simulate(budget);
    const required = budget === 5;
    const notes = judge(report, required);
    console.log(
      [
        `${report.budget} min roaming`,
        `runs ${report.runs}`,
        `mean active ${report.meanActive.toFixed(2)}`,
        `within ±${report.tolerance.toFixed(2)} ${report.within}/${report.runs}`,
        `boss then exit ${report.endings}/${report.runs}`,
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
  if (blockers.length > 0) {
    console.log('FAIL');
    const nodeProcess = /** @type {{ exitCode?: number }} */ (globalThis.process);
    nodeProcess.exitCode = 1;
    return;
  }
  console.log('PASS');
}

main();
