// @ts-check

/**
 * Runs the simulator against deliberately broken setups.
 * Each one must FAIL its check. A broken setup that still passes exits non-zero.
 * Run from the project root: npm run simulate:selftest
 */

import { BEATS } from '../engine/beats.js';
import { simulateBudget } from './simulate.js';

const RUNS = 1000;
const SUPPORTED = [15, 30, 60];

/** @type {string[]} */
const missed = [];

/**
 * @param {string} name
 * @param {boolean} detected
 * @param {string} detail
 */
function check(name, detected, detail) {
  if (detected) {
    console.log(`detected  ${name}  (${detail})`);
    return;
  }
  console.log(`MISSED    ${name}  broken setup still passed (${detail})`);
  missed.push(name);
}

/**
 * @param {number} rate
 * @returns {string}
 */
function pct(rate) {
  return `${(rate * 100).toFixed(1)}%`;
}

const noHighIntensity = BEATS.filter(
  (beat) => !(beat.phase.includes('rising') && beat.intensity >= 4),
);
const intensityReport = simulateBudget(60, {
  beats: noHighIntensity,
  model: 'steady',
  runs: RUNS,
});
check(
  'rising intensity 4–5 removed',
  intensityReport.intensityViolations > 0,
  `${intensityReport.intensityViolations} intensity violations`,
);

const locked = SUPPORTED.map((budget) => {
  const report = simulateBudget(budget, {
    model: 'drifting',
    lockPace: true,
    runs: RUNS,
  });
  const rate = report.runs === 0 ? 0 : report.within / report.runs;
  return { budget, rate };
});
check(
  'pace locked at 1.0 under drifting',
  locked.some((item) => item.rate < 0.8),
  locked.map((item) => `${item.budget} min ${pct(item.rate)}`).join(', '),
);

const longBeats = BEATS.filter((beat) => beat.minMinutes >= 6);
const longReport = simulateBudget(15, {
  beats: longBeats,
  model: 'steady',
  runs: RUNS,
});
const longRate = longReport.runs === 0 ? 0 : longReport.within / longReport.runs;
check(
  'only beats with minMinutes ≥ 6, 15 min',
  longRate < 0.9,
  `${longBeats.length} beats in library, within tolerance ${pct(longRate)}`,
);

const noClimax = BEATS.filter((beat) => !beat.phase.includes('climax'));
const climaxReport = simulateBudget(30, {
  beats: noClimax,
  model: 'steady',
  runs: RUNS,
});
const finishedRate =
  climaxReport.runs === 0 ? 0 : climaxReport.finished / climaxReport.runs;
check(
  'climax beats removed',
  finishedRate < 1,
  `climax and resolution ${pct(finishedRate)}`,
);

if (missed.length > 0) {
  console.log('FAIL');
  for (const name of missed) console.log(`- ${name}`);
  const nodeProcess = /** @type {{ exitCode?: number } | undefined} */ (
    /** @type {any} */ (globalThis).process
  );
  if (nodeProcess) nodeProcess.exitCode = 1;
} else {
  console.log('PASS');
}
