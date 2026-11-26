// @ts-check

/**
 * Plays the director against synthetic players.
 * Run from the project root: npm run simulate
 *
 * Supported budgets (15, 30) must pass every player model.
 * Timing uses active play. Wall-clock finish, which includes pauses,
 * is reported and does not decide PASS.
 * 60 and 120 minutes are printed and excluded from PASS.
 */

import { BEATS } from '../engine/beats.js';
import { MAX_SUPPORTED_BUDGET_MINUTES } from '../engine/config.js';
import {
  createRunState,
  nextBeat,
  recordBeat,
  risingTargetIntensity,
} from '../engine/director.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';

/**
 * @typedef {import('../engine/beats.js').Beat} Beat
 * @typedef {import('../engine/beats.js').BeatType} BeatType
 * @typedef {'steady' | 'drifting' | 'biased' | 'interrupted' | 'chaos'} PlayerModel
 */

const BUDGETS = [15, 30, 60, 120];
const PLAYER_MODELS = /** @type {PlayerModel[]} */ ([
  'steady',
  'drifting',
  'biased',
  'interrupted',
  'chaos',
]);
const RUNS_PER_BUDGET = 1000;
const PLAYER_PACE_MIN = 0.6;
const PLAYER_PACE_MAX = 1.6;
const INTENSITY_SLACK = 1.5;
const MAX_BEATS = 10000;
const STEADY_WITHIN = 0.9;
const HARSH_WITHIN = 0.8;

const BEAT_TYPES = /** @type {BeatType[]} */ ([
  'combat',
  'explore',
  'puzzle',
  'loot',
  'rest',
  'story',
  'boss',
]);

/** @type {Record<BeatType, [number, number]>} */
const TYPE_BIAS = {
  puzzle: [1.2, 1.8],
  explore: [1.0, 1.5],
  combat: [0.6, 1.0],
  loot: [0.8, 1.2],
  rest: [0.8, 1.2],
  story: [0.8, 1.2],
  boss: [0.8, 1.2],
};

/**
 * @typedef {Object} SimulateOptions
 * @property {PlayerModel} [model]
 * @property {Beat[]} [beats]
 * @property {boolean} [lockPace]
 * @property {number} [runs]
 * @property {boolean} [wrapUp] Set forceFinale at a random point in the rising phase
 */

/**
 * @typedef {Object} PlayedRun
 * @property {number} seed
 * @property {string} paceNote
 * @property {number} elapsed Wall-clock minutes, active play plus pauses
 * @property {number} active Active-play minutes, pauses excluded
 * @property {Beat[]} played
 * @property {number} intensityViolations
 * @property {number} risingBeats
 * @property {number} illegalRepeats
 * @property {number} distinctBeats
 * @property {number} maxRepeat
 * @property {boolean} tier1Climax
 * @property {boolean} finished
 * @property {boolean} wrapFlagged
 * @property {number} beatsAfterFlag
 */

/**
 * @typedef {PlayedRun & { absError: number, signed: number }} ScoredRun
 */

/**
 * @typedef {Object} BudgetReport
 * @property {PlayerModel} model
 * @property {number} budget
 * @property {number} runs
 * @property {number} tolerance
 * @property {number} mae Mean absolute error of active play against the budget
 * @property {number} meanActive Mean active-play minutes
 * @property {number} meanWall Mean wall-clock minutes, including pauses
 * @property {number} within
 * @property {number} finished
 * @property {number} totalBeats
 * @property {number} meanDistinct
 * @property {number} meanMaxRepeat
 * @property {number} maxRepeat
 * @property {number} runsWithThreePlus
 * @property {number} tier1
 * @property {Map<string, number>} typeCounts
 * @property {number} illegalRepeats
 * @property {number} intensityViolations
 * @property {number} risingBeats
 * @property {Map<string, number>} finaleCounts
 * @property {ScoredRun[]} worst
 * @property {Beat[]} beats
 */

function main() {
  assertDeterministic();
  assertHardRules();

  /** @type {Map<PlayerModel, BudgetReport[]>} */
  const byModel = new Map();
  /** @type {string[]} */
  const failures = [];

  for (const model of PLAYER_MODELS) {
    /** @type {BudgetReport[]} */
    const reports = [];
    for (const budget of BUDGETS) {
      const report = simulateBudget(budget, { model });
      reports.push(report);
      failures.push(...criteriaFailures(report));
    }
    byModel.set(model, reports);
  }

  const wrap = checkForceFinale();
  failures.push(...wrap.failures);

  const history = readHistory();
  printReport(byModel, failures, history, wrap.lines);
  writeHistory(byModel);
  if (failures.length > 0) setExitCode(1);
}

/**
 * @param {number} budget
 * @param {SimulateOptions} [options]
 * @returns {BudgetReport}
 */
export function simulateBudget(budget, options = {}) {
  const model = options.model ?? 'steady';
  const beats = options.beats ?? BEATS;
  const runs = options.runs ?? RUNS_PER_BUDGET;
  const lockPace = options.lockPace ?? false;

  /** @type {Map<string, number>} */
  const typeCounts = new Map(BEAT_TYPES.map((type) => [type, 0]));
  /** @type {Map<string, number>} */
  const finaleCounts = new Map(
    beats
      .filter(
        (beat) =>
          beat.phase.includes('climax') || beat.phase.includes('resolution'),
      )
      .map((beat) => [beat.id, 0]),
  );
  /** @type {ScoredRun[]} */
  const worst = [];

  let absErrorSum = 0;
  let activeSum = 0;
  let wallSum = 0;
  let within = 0;
  let finished = 0;
  let totalBeats = 0;
  let distinctSum = 0;
  let maxRepeatSum = 0;
  let maxRepeat = 0;
  let runsWithThreePlus = 0;
  let tier1 = 0;
  let illegalRepeats = 0;
  let intensityViolations = 0;
  let risingBeats = 0;
  const tolerance = toleranceMinutes(budget);

  for (let index = 0; index < runs; index += 1) {
    const seed = runSeed(budget, index);
    const run = playRun(budget, seed, { model, beats, lockPace });
    const signed = run.active - budget;
    const absError = Math.abs(signed);

    absErrorSum += absError;
    activeSum += run.active;
    wallSum += run.elapsed;
    if (absError <= tolerance) within += 1;
    if (run.finished) finished += 1;
    totalBeats += run.played.length;
    distinctSum += run.distinctBeats;
    maxRepeatSum += run.maxRepeat;
    if (run.maxRepeat > maxRepeat) maxRepeat = run.maxRepeat;
    if (run.maxRepeat >= 3) runsWithThreePlus += 1;
    if (run.tier1Climax) tier1 += 1;
    illegalRepeats += run.illegalRepeats;
    intensityViolations += run.intensityViolations;
    risingBeats += run.risingBeats;

    for (const beat of run.played) {
      typeCounts.set(beat.type, (typeCounts.get(beat.type) ?? 0) + 1);
      if (finaleCounts.has(beat.id)) {
        finaleCounts.set(beat.id, (finaleCounts.get(beat.id) ?? 0) + 1);
      }
    }

    rememberWorst(worst, { ...run, absError, signed });
  }

  return {
    model,
    budget,
    runs,
    tolerance,
    mae: runs === 0 ? 0 : absErrorSum / runs,
    meanActive: runs === 0 ? 0 : activeSum / runs,
    meanWall: runs === 0 ? 0 : wallSum / runs,
    within,
    finished,
    totalBeats,
    meanDistinct: runs === 0 ? 0 : distinctSum / runs,
    meanMaxRepeat: runs === 0 ? 0 : maxRepeatSum / runs,
    maxRepeat,
    runsWithThreePlus,
    tier1,
    typeCounts,
    illegalRepeats,
    intensityViolations,
    risingBeats,
    finaleCounts,
    worst,
    beats,
  };
}

/**
 * Reasons this report misses a supported-budget criterion. Empty when it passes
 * or when the budget is above the supported maximum.
 * @param {BudgetReport} report
 * @returns {string[]}
 */
export function criteriaFailures(report) {
  if (report.budget > MAX_SUPPORTED_BUDGET_MINUTES) return [];
  /** @type {string[]} */
  const failures = [];
  const where = `${report.model} ${report.budget} min`;
  const withinRate = report.runs === 0 ? 0 : report.within / report.runs;
  const withinNeed = report.model === 'steady' ? STEADY_WITHIN : HARSH_WITHIN;
  if (withinRate < withinNeed) {
    failures.push(
      `${where}: within tolerance ${pct(withinRate)} (need ${pct(withinNeed)})`,
    );
  }
  if (report.finished !== report.runs) {
    const rate = report.runs === 0 ? 0 : report.finished / report.runs;
    failures.push(`${where}: climax and resolution ${pct(rate)} (need 100%)`);
  }
  if (report.illegalRepeats !== 0) {
    failures.push(`${where}: illegal repeats ${report.illegalRepeats} (need 0)`);
  }
  if (report.maxRepeat > 3) {
    failures.push(`${where}: max repeat ${report.maxRepeat} (need ≤ 3)`);
  }
  if (report.budget === 60 && report.meanMaxRepeat > 2.5) {
    failures.push(
      `${where}: mean max repeat ${report.meanMaxRepeat.toFixed(2)} (need ≤ 2.5)`,
    );
  }
  const tier1Rate = report.runs === 0 ? 0 : report.tier1 / report.runs;
  if (report.budget === 15 && tier1Rate < 0.7) {
    failures.push(`${where}: tier-1 climax ${pct(tier1Rate)} (need ≥ 70%)`);
  }
  if (report.budget === 60 && tier1Rate > 0.2) {
    failures.push(`${where}: tier-1 climax ${pct(tier1Rate)} (need ≤ 20%)`);
  }
  return failures;
}

/**
 * @param {number} budgetMinutes
 * @param {number} seed
 * @param {SimulateOptions} [options]
 * @returns {PlayedRun & { elapsedParts: number[] }}
 */
function playRun(budgetMinutes, seed, options = {}) {
  const model = options.model ?? 'steady';
  const beats = options.beats ?? BEATS;
  const lockPace = options.lockPace ?? false;
  const playerRng = mulberry32(mixSeed(seed, `${model}:player`));
  const profile = createProfile(model, playerRng);

  let state = createRunState(budgetMinutes, seed);
  /** @type {Beat[]} */
  const played = [];
  /** @type {number[]} */
  const elapsedParts = [];
  let activeMinutes = 0;
  let wallMinutes = 0;
  let intensityViolations = 0;
  let risingBeats = 0;
  let risingDone = 0;
  let wrapFlagged = false;
  let beatsAfterFlag = 0;
  const wrapUp = options.wrapUp === true;
  const triggerAfter = wrapUp ? 1 + Math.floor(playerRng() * 4) : 0;

  for (;;) {
    if (
      wrapUp &&
      !wrapFlagged &&
      risingDone >= triggerAfter &&
      !played.some((item) => item.phase.includes('climax'))
    ) {
      state = { ...state, forceFinale: true };
      wrapFlagged = true;
    }

    let beat = nextBeat(state, { beats });
    if (
      wrapUp &&
      beat &&
      !wrapFlagged &&
      risingDone > 0 &&
      beat.phase.includes('climax')
    ) {
      state = { ...state, forceFinale: true };
      wrapFlagged = true;
      beat = nextBeat(state, { beats });
    }
    if (!beat) break;
    if (played.length >= MAX_BEATS) {
      throw new Error(`Run ${budgetMinutes}/${seed} exceeded ${MAX_BEATS} beats`);
    }
    if (wrapFlagged) beatsAfterFlag += 1;

    if (beat.phase.includes('rising')) {
      risingBeats += 1;
      const target = risingTargetIntensity(state, { beats });
      if (Math.abs(beat.intensity - target) > INTENSITY_SLACK) {
        intensityViolations += 1;
      }
    }

    const multiplier = activeMultiplier(
      model,
      profile,
      beat,
      state.elapsedMinutes,
      budgetMinutes,
    );
    const actualMinutes = sampleActive(beat, multiplier, playerRng);
    const pausedMinutes = pauseMinutes(model, playerRng);
    played.push(beat);
    elapsedParts.push(actualMinutes);
    activeMinutes += actualMinutes;
    wallMinutes += actualMinutes + pausedMinutes;
    if (beat.phase.includes('rising')) risingDone += 1;
    state = recordBeat(state, beat, actualMinutes, pausedMinutes);
    if (lockPace) state = { ...state, paceFactor: 1 };
  }

  const repeats = repeatStats(played);
  return {
    seed,
    paceNote: paceNote(model, profile),
    elapsed: wallMinutes,
    active: activeMinutes,
    played,
    elapsedParts,
    intensityViolations,
    risingBeats,
    illegalRepeats: illegalRepeatCount(played),
    distinctBeats: repeats.distinct,
    maxRepeat: repeats.maxRepeat,
    tier1Climax: played.some(
      (beat) => beat.phase.includes('climax') && beat.tier === 1,
    ),
    finished: endingOk(played),
    wrapFlagged,
    beatsAfterFlag,
  };
}

/**
 * Wrap-up during the rising phase must still close on climax then resolution,
 * and in at most two beats after the flag.
 * @returns {{ failures: string[], lines: string[] }}
 */
function checkForceFinale() {
  /** @type {string[]} */
  const failures = [];
  /** @type {string[]} */
  const lines = [];
  const runs = 1000;
  for (const model of PLAYER_MODELS) {
    let missed = 0;
    let badEnd = 0;
    let tooLong = 0;
    let maxAfter = 0;
    for (let index = 0; index < runs; index += 1) {
      const seed = mixSeed(runSeed(30, index), `wrap:${model}`);
      const run = playRun(30, seed, { model, wrapUp: true });
      if (!run.wrapFlagged) missed += 1;
      if (!run.finished) badEnd += 1;
      if (run.beatsAfterFlag > 2) tooLong += 1;
      if (run.beatsAfterFlag > maxAfter) maxAfter = run.beatsAfterFlag;
    }
    lines.push(
      `${model}  flagged ${runs - missed}/${runs}  endings ${runs - badEnd}/${runs}  max beats after flag ${maxAfter}`,
    );
    if (missed > 0 || badEnd > 0 || tooLong > 0) {
      failures.push(
        `${model} wrap-up: missed flag ${missed}, bad endings ${badEnd}, over 2 beats ${tooLong}`,
      );
    }
  }
  return { failures, lines };
}

/**
 * @param {PlayerModel} model
 * @param {() => number} rng
 */
function createProfile(model, rng) {
  /** @type {Record<string, number>} */
  const bias = {};
  const usesPace =
    model === 'steady' ||
    model === 'interrupted' ||
    model === 'drifting' ||
    model === 'chaos';
  const start = usesPace ? drawPace(rng) : 1;
  const end = model === 'drifting' || model === 'chaos' ? drawPace(rng) : start;
  if (model === 'biased' || model === 'chaos') {
    for (const type of BEAT_TYPES) {
      const range = TYPE_BIAS[type];
      bias[type] = range[0] + rng() * (range[1] - range[0]);
    }
  }
  return { start, end, bias };
}

/**
 * @param {() => number} rng
 * @returns {number}
 */
function drawPace(rng) {
  return PLAYER_PACE_MIN + rng() * (PLAYER_PACE_MAX - PLAYER_PACE_MIN);
}

/**
 * @param {PlayerModel} model
 * @param {{ start: number, end: number, bias: Record<string, number> }} profile
 * @param {Beat} beat
 * @param {number} elapsed
 * @param {number} budget
 * @returns {number}
 */
function activeMultiplier(model, profile, beat, elapsed, budget) {
  const progress = budget > 0 ? clamp(elapsed / budget, 0, 1) : 1;
  const drifted = profile.start + (profile.end - profile.start) * progress;
  const typeBias = profile.bias[beat.type] ?? 1;
  if (model === 'drifting') return drifted;
  if (model === 'biased') return typeBias;
  if (model === 'chaos') return drifted * typeBias;
  return profile.start;
}

/**
 * @param {PlayerModel} model
 * @param {() => number} rng
 * @returns {number}
 */
function pauseMinutes(model, rng) {
  if (model !== 'interrupted' && model !== 'chaos') return 0;
  if (rng() >= 0.05) return 0;
  return 2 + rng() * 2;
}

/**
 * @param {Beat} beat
 * @param {number} multiplier
 * @param {() => number} rng
 * @returns {number}
 */
function sampleActive(beat, multiplier, rng) {
  const rolled = beat.minMinutes + (beat.maxMinutes - beat.minMinutes) * rng();
  return rolled * multiplier;
}

/**
 * @param {Beat[]} played
 * @returns {{ distinct: number, maxRepeat: number }}
 */
function repeatStats(played) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const beat of played) {
    counts.set(beat.id, (counts.get(beat.id) ?? 0) + 1);
  }
  let maxRepeat = 0;
  for (const count of counts.values()) {
    if (count > maxRepeat) maxRepeat = count;
  }
  return { distinct: counts.size, maxRepeat };
}

/**
 * @param {Beat[]} played
 * @returns {boolean}
 */
function endingOk(played) {
  if (played.length < 3) return false;
  const first = played[0];
  const penultimate = played[played.length - 2];
  const last = played[played.length - 1];
  if (!first || !penultimate || !last) return false;
  if (!first.phase.includes('setup')) return false;
  if (!penultimate.phase.includes('climax')) return false;
  if (!last.phase.includes('resolution')) return false;

  let climaxes = 0;
  let resolutions = 0;
  for (const beat of played) {
    if (beat.phase.includes('climax')) climaxes += 1;
    if (beat.phase.includes('resolution')) resolutions += 1;
  }
  return climaxes === 1 && resolutions === 1;
}

/**
 * @param {Beat[]} played
 * @returns {number}
 */
function illegalRepeatCount(played) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  let illegal = 0;
  for (const beat of played) {
    const seen = counts.get(beat.id) ?? 0;
    if (!beat.repeatable && seen >= 1) illegal += 1;
    counts.set(beat.id, seen + 1);
  }
  return illegal;
}

/**
 * @param {number} budget
 * @param {number} index
 * @returns {number}
 */
function runSeed(budget, index) {
  return (budget * 100003 + index + 1) >>> 0;
}

/**
 * ±10% of the budget. At 15 minutes that is ±1.5.
 * @param {number} budget
 * @returns {number}
 */
function toleranceMinutes(budget) {
  return budget === 15 ? 1.5 : budget * 0.1;
}

/**
 * @param {ScoredRun[]} worst
 * @param {ScoredRun} run
 */
function rememberWorst(worst, run) {
  worst.push(run);
  worst.sort((left, right) => right.absError - left.absError);
  if (worst.length > 3) worst.length = 3;
}

/**
 * model → budget minutes → intensity-violation count from the previous suite.
 * @typedef {Record<string, Record<string, number>>} IntensityHistory
 */

/**
 * @param {Map<PlayerModel, BudgetReport[]>} byModel
 * @param {string[]} failures
 * @param {IntensityHistory | null} history
 * @param {string[]} wrapLines
 */
function printReport(byModel, failures, history, wrapLines) {
  const rising = BEATS.filter((beat) => beat.phase.includes('rising')).length;
  console.log('Jump Ahead pacing');
  console.log(
    `${RUNS_PER_BUDGET} runs per model. Supported budgets: 15, 30. 60 and 120 are informational.`,
  );
  console.log(
    line('library', `${BEATS.length} beats, ${rising} rising`),
  );
  console.log('');

  for (const model of PLAYER_MODELS) {
    const reports = byModel.get(model) ?? [];
    console.log(model);
    for (const report of reports) printBudget(report, false, history);
    console.log('');
  }

  console.log('Worst model by budget');
  for (const budget of BUDGETS) {
    /** @type {BudgetReport[]} */
    const reports = [];
    for (const model of PLAYER_MODELS) {
      const report = (byModel.get(model) ?? []).find((item) => item.budget === budget);
      if (report) reports.push(report);
    }
    const worst = reports.reduce((best, report) =>
      worseThan(report, best) ? report : best,
    );
    printBudget(worst, true, history);
  }
  console.log('');

  printIntensityByBudget(byModel, history);
  console.log('');

  console.log('Wrap-up during rising');
  for (const line of wrapLines) console.log(`  ${line}`);
  console.log('');

  console.log(
    `Intensity violation: a rising beat more than ${INTENSITY_SLACK} from the ramp (1 at the start of rising, 4 just before the climax).`,
  );
  if (failures.length === 0) {
    console.log('PASS');
    return;
  }
  console.log('FAIL');
  for (const failure of failures) console.log(`- ${failure}`);
}

/**
 * @param {BudgetReport} report
 * @param {boolean} nameModel
 * @param {IntensityHistory | null} history
 */
function printBudget(report, nameModel, history) {
  const withinRate = report.runs === 0 ? 0 : report.within / report.runs;
  const finishedRate = report.runs === 0 ? 0 : report.finished / report.runs;
  const avgBeats = report.runs === 0 ? 0 : report.totalBeats / report.runs;
  const tripleRate = report.runs === 0 ? 0 : report.runsWithThreePlus / report.runs;
  const violationRate =
    report.risingBeats === 0 ? 0 : report.intensityViolations / report.risingBeats;
  const who = nameModel ? `${report.model}  ` : '';
  const info =
    report.budget > MAX_SUPPORTED_BUDGET_MINUTES
      ? '    informational (unsupported until the library has 40+ distinct beats)'
      : '';

  console.log(
    `${who}${report.budget} min    tolerance ${toleranceLabel(report.budget)}${info}`,
  );
  console.log(
    line(
      'finish vs budget',
      `MAE ${report.mae.toFixed(2)} min    mean active ${report.meanActive.toFixed(2)}`,
    ),
  );
  console.log(
    line(
      'wall clock',
      `mean ${report.meanWall.toFixed(2)}    informational`,
    ),
  );
  console.log(line('within tolerance', pct(withinRate)));
  console.log(line('climax and resolution', pct(finishedRate)));
  console.log(line('beats per run', avgBeats.toFixed(1)));
  console.log(line('distinct beats', report.meanDistinct.toFixed(1)));
  console.log(
    line(
      'highest repeat',
      `mean ${report.meanMaxRepeat.toFixed(2)}    max ${report.maxRepeat}`,
    ),
  );
  console.log(line('served 3+ times', pct(tripleRate)));
  console.log(line('types', formatCounts(report.typeCounts, report.totalBeats)));
  console.log(line('finales', formatFinales(report)));
  console.log(line('illegal repeats', String(report.illegalRepeats)));
  console.log(
    line(
      'intensity violations',
      `${report.intensityViolations} (${pct(violationRate)} of rising beats)    ${intensityDelta(report.intensityViolations, priorCount(history, report.model, report.budget))}`,
    ),
  );
  console.log('');
}

/**
 * Totals across player models. An increase in any model is called out
 * even when the total does not rise.
 * @param {Map<PlayerModel, BudgetReport[]>} byModel
 * @param {IntensityHistory | null} history
 */
function printIntensityByBudget(byModel, history) {
  console.log('Intensity by budget');
  for (const budget of BUDGETS) {
    /** @type {BudgetReport[]} */
    const reports = [];
    for (const model of PLAYER_MODELS) {
      const report = (byModel.get(model) ?? []).find((item) => item.budget === budget);
      if (report) reports.push(report);
    }
    const total = reports.reduce((sum, report) => sum + report.intensityViolations, 0);
    const prior = priorBudgetTotal(history, budget);
    const increases = reports.filter((report) => {
      const previous = priorCount(history, report.model, report.budget);
      return previous !== undefined && report.intensityViolations > previous;
    });
    const detail = increases
      .map((report) => {
        const previous = priorCount(history, report.model, report.budget);
        return `${report.model} ${previous}→${report.intensityViolations}`;
      })
      .join(', ');
    let note = intensityDelta(total, prior);
    if (detail && prior !== undefined && total <= prior) note = `UP (${detail})`;
    else if (detail) note = `${note} (${detail})`;
    const info =
      budget > MAX_SUPPORTED_BUDGET_MINUTES ? '    informational' : '';
    console.log(
      `  ${String(budget).padEnd(3)} min    ${total} violations    ${note}${info}`,
    );
  }
}

/**
 * @param {number} count
 * @param {number | undefined} prior
 * @returns {string}
 */
function intensityDelta(count, prior) {
  if (prior === undefined) return 'no previous run';
  if (count > prior) return `UP from ${prior}`;
  if (count < prior) return `down from ${prior}`;
  return 'unchanged';
}

/**
 * @param {IntensityHistory | null} history
 * @param {string} model
 * @param {number} budget
 * @returns {number | undefined}
 */
function priorCount(history, model, budget) {
  const value = history?.[model]?.[String(budget)];
  return typeof value === 'number' ? value : undefined;
}

/**
 * @param {IntensityHistory | null} history
 * @param {number} budget
 * @returns {number | undefined}
 */
function priorBudgetTotal(history, budget) {
  if (!history) return undefined;
  let sum = 0;
  let seen = false;
  for (const model of PLAYER_MODELS) {
    const value = history[model]?.[String(budget)];
    if (typeof value !== 'number') continue;
    sum += value;
    seen = true;
  }
  return seen ? sum : undefined;
}

/**
 * @returns {IntensityHistory | null}
 */
function readHistory() {
  try {
    const parsed = JSON.parse(nodeFs().readFileSync(historyPath(), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    return /** @type {IntensityHistory} */ (parsed);
  } catch {
    return null;
  }
}

/**
 * @param {Map<PlayerModel, BudgetReport[]>} byModel
 */
function writeHistory(byModel) {
  /** @type {IntensityHistory} */
  const data = {};
  for (const [model, reports] of byModel) {
    data[model] = {};
    for (const report of reports) {
      data[model][String(report.budget)] = report.intensityViolations;
    }
  }
  nodeFs().writeFileSync(historyPath(), `${JSON.stringify(data, null, 2)}\n`);
}

function historyPath() {
  const file = nodeUrl().fileURLToPath(import.meta.url);
  return nodePath().join(nodePath().dirname(file), 'intensity-baseline.json');
}

/**
 * @returns {{ readFileSync: (path: string, encoding: 'utf8') => string, writeFileSync: (path: string, data: string) => void }}
 */
function nodeFs() {
  return /** @type {{ readFileSync: (path: string, encoding: 'utf8') => string, writeFileSync: (path: string, data: string) => void }} */ (
    builtin('node:fs')
  );
}

/**
 * @returns {{ dirname: (path: string) => string, join: (...paths: string[]) => string }}
 */
function nodePath() {
  return /** @type {{ dirname: (path: string) => string, join: (...paths: string[]) => string }} */ (
    builtin('node:path')
  );
}

/**
 * @returns {{ fileURLToPath: (url: string | URL) => string }}
 */
function nodeUrl() {
  return /** @type {{ fileURLToPath: (url: string | URL) => string }} */ (
    builtin('node:url')
  );
}

/**
 * @param {string} id
 * @returns {object}
 */
function builtin(id) {
  const proc = /** @type {{ getBuiltinModule?: (name: string) => object } | undefined} */ (
    /** @type {any} */ (globalThis).process
  );
  const loaded = proc?.getBuiltinModule?.(id);
  if (!loaded) throw new Error(`${id} is unavailable`);
  return loaded;
}

/**
 * Lower within-rate is worse. MAE breaks a tie.
 * @param {BudgetReport} candidate
 * @param {BudgetReport} current
 * @returns {boolean}
 */
function worseThan(candidate, current) {
  const candidateRate = candidate.runs === 0 ? 0 : candidate.within / candidate.runs;
  const currentRate = current.runs === 0 ? 0 : current.within / current.runs;
  if (candidateRate !== currentRate) return candidateRate < currentRate;
  return candidate.mae > current.mae;
}

/**
 * @param {BudgetReport} report
 * @returns {string}
 */
function formatFinales(report) {
  const climaxes = report.beats.filter((beat) => beat.phase.includes('climax'));
  const resolutions = report.beats.filter((beat) =>
    beat.phase.includes('resolution'),
  );
  /**
   * @param {Beat[]} list
   * @param {boolean} withTier
   */
  const group = (list, withTier) =>
    list
      .map((beat) => {
        const rate =
          report.runs === 0
            ? 0
            : (report.finaleCounts.get(beat.id) ?? 0) / report.runs;
        const tier = withTier && beat.tier ? ` t${beat.tier}` : '';
        return `${beat.id}${tier} ${pct(rate)}`;
      })
      .join(' / ');
  return `climax ${group(climaxes, true)}    resolution ${group(resolutions, false)}`;
}

function assertDeterministic() {
  const first = fingerprint(60, 7, 'chaos');
  const second = fingerprint(60, 7, 'chaos');
  if (first !== second) {
    throw new Error('A seeded run did not replay identically');
  }
}

/**
 * A normal library still has to open on setup and close on climax then resolution.
 */
function assertHardRules() {
  const budgets = [5, 15, 30, 60, 120, 180];
  for (const budget of budgets) {
    for (let index = 0; index < 20; index += 1) {
      const seed = runSeed(budget, index);
      const run = playRun(budget, seed, { model: 'steady' });
      if (!run.finished || run.illegalRepeats > 0) {
        throw new Error(
          `Hard rules failed for budget ${budget}, seed ${seed}: ${run.played
            .map((beat) => beat.id)
            .join(' → ')}`,
        );
      }
    }
  }
}

/**
 * @param {number} budget
 * @param {number} seed
 * @param {PlayerModel} model
 * @returns {string}
 */
function fingerprint(budget, seed, model) {
  const run = playRun(budget, seed, { model });
  return run.played
    .map((beat, index) => `${beat.id}:${run.elapsedParts[index]?.toFixed(4)}`)
    .join('|');
}

/**
 * @param {PlayerModel} model
 * @param {{ start: number, end: number }} profile
 * @returns {string}
 */
function paceNote(model, profile) {
  if (model === 'biased') return 'type bias';
  if (model === 'drifting' || model === 'chaos') {
    return `${profile.start.toFixed(2)}→${profile.end.toFixed(2)}`;
  }
  return profile.start.toFixed(2);
}

/**
 * @param {number} budget
 * @returns {string}
 */
function toleranceLabel(budget) {
  if (budget === 15) return '±1.5 min';
  return `±10% (±${toleranceMinutes(budget)} min)`;
}

/**
 * @param {string} label
 * @param {string} value
 * @returns {string}
 */
function line(label, value) {
  return `  ${label.padEnd(24)} ${value}`;
}

/**
 * @param {number} rate
 * @returns {string}
 */
function pct(rate) {
  return `${(rate * 100).toFixed(1)}%`;
}

/**
 * @param {Map<string, number>} counts
 * @param {number} total
 * @returns {string}
 */
function formatCounts(counts, total) {
  return [...counts.entries()]
    .map(([name, count]) => {
      const rate = total === 0 ? 0 : count / total;
      return `${name} ${pct(rate)}`;
    })
    .join('   ');
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * @param {number} code
 */
function setExitCode(code) {
  const nodeProcess = /** @type {{ exitCode?: number } | undefined} */ (
    /** @type {any} */ (globalThis).process
  );
  if (nodeProcess) nodeProcess.exitCode = code;
}

function invokedDirectly() {
  const nodeProcess = /** @type {{ argv?: string[] } | undefined} */ (
    /** @type {any} */ (globalThis).process
  );
  const entry = nodeProcess?.argv?.[1];
  if (!entry) return false;
  const path = entry.replace(/\\/g, '/');
  const href = decodeURIComponent(import.meta.url);
  return href.endsWith(path);
}

if (invokedDirectly()) main();
