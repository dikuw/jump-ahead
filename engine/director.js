// @ts-check

/**
 * Picks the next beat just in time so a run lands on its time budget
 * and always finishes with a climax and a resolution.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { BEATS } from './beats.js';
import { mixSeed, mulberry32 } from './rng.js';

/**
 * @typedef {import('./beats.js').Beat} Beat
 * @typedef {import('./beats.js').Phase} Phase
 */

/**
 * A beat the player has already finished.
 * actualMinutes is active play. pausedMinutes is an interruption and is not
 * part of the pace sample or the elapsed total.
 * @typedef {Object} CompletedBeat
 * @property {string} beatId
 * @property {number} actualMinutes
 * @property {number} pausedMinutes
 */

/**
 * Run record. nextBeat does not modify it.
 * After each beat, build the next state with recordBeat.
 * @typedef {Object} RunState
 * @property {number} budgetMinutes Time the run should land on
 * @property {number} seed Master seed for director jitter
 * @property {number} elapsedMinutes Active minutes only
 * @property {CompletedBeat[]} completed Beats played, in order
 * @property {number} paceFactor EMA of active/typical. 1 at the start, clamped to 0.5–2
 * @property {boolean} forceFinale When set, the next selection is the shortest climax, then the shortest resolution. The beat already in play is left alone.
 */

/**
 * @typedef {Object} DirectorOptions
 * @property {Beat[]} [beats] Library override. Defaults to the shipped beats.
 */

const PACE_ALPHA = 0.4;
const PACE_MIN = 0.5;
const PACE_MAX = 2;
const FINE_TUNE_MINUTES = 2;
const VARIETY_WINDOW = 3;
const REPEAT_GAP = 6;
const REPEAT_PENALTY = 3;

const INTENSITY_WEIGHT = 3;
const SAME_TYPE_PENALTY = 4;
const RECENT_TYPE_PENALTY = 1.5;
const TAG_PENALTY = 0.75;
const OPTIONAL_BONUS = 5;
const OPTIONAL_EARLY_PENALTY = 2;
const JITTER = 0.4;

/**
 * Climax length the finale should aim at, in the same units as typicalMinutes.
 * 10% of the budget, clamped to 3–12.
 * @param {number} budgetMinutes
 * @returns {number}
 */
export function targetClimaxMinutes(budgetMinutes) {
  return clamp(0.1 * budgetMinutes, 3, 12);
}

/**
 * @param {number} budgetMinutes
 * @param {number} seed
 * @returns {RunState}
 */
export function createRunState(budgetMinutes, seed) {
  return {
    budgetMinutes,
    seed,
    elapsedMinutes: 0,
    completed: [],
    paceFactor: 1,
    forceFinale: false,
  };
}

/**
 * Pace after a finished beat: EMA of active/typical, alpha 0.4, clamped to 0.5–2.
 * Pauses are not part of this sample.
 * @param {number} paceFactor
 * @param {number} actualMinutes
 * @param {number} typicalMinutes
 * @returns {number}
 */
export function nextPaceFactor(paceFactor, actualMinutes, typicalMinutes) {
  if (!(typicalMinutes > 0)) return clampedPace(paceFactor);
  const sample = actualMinutes / typicalMinutes;
  const next = PACE_ALPHA * sample + (1 - PACE_ALPHA) * paceFactor;
  return clamp(next, PACE_MIN, PACE_MAX);
}

/**
 * Record a finished beat. Returns a new run state.
 * Elapsed advances by active minutes. Pauses are stored and ignored by pace.
 * @param {RunState} runState
 * @param {Beat} beat
 * @param {number} actualMinutes Active minutes only
 * @param {number} [pausedMinutes] Interruption, stored on the beat and left out of elapsed
 * @returns {RunState}
 */
export function recordBeat(runState, beat, actualMinutes, pausedMinutes = 0) {
  const paused = pausedMinutes > 0 ? pausedMinutes : 0;
  const active = actualMinutes > 0 ? actualMinutes : 0;
  return {
    budgetMinutes: runState.budgetMinutes,
    seed: runState.seed,
    elapsedMinutes: runState.elapsedMinutes + active,
    completed: [
      ...runState.completed,
      { beatId: beat.id, actualMinutes: active, pausedMinutes: paused },
    ],
    paceFactor: nextPaceFactor(runState.paceFactor, active, beat.typicalMinutes),
    forceFinale: runState.forceFinale === true,
  };
}

/**
 * Same record as recordBeat. Kept so existing callers share that one path.
 * @param {RunState} runState
 * @param {Beat} beat
 * @param {number} actualMinutes
 * @param {number} [pausedMinutes]
 * @returns {RunState}
 */
export function commitBeat(runState, beat, actualMinutes, pausedMinutes = 0) {
  return recordBeat(runState, beat, actualMinutes, pausedMinutes);
}

/**
 * Target intensity ramps from 1 to 4 across the rising phase.
 * @param {RunState} runState
 * @param {DirectorOptions} [options]
 * @returns {number}
 */
export function risingTargetIntensity(runState, options) {
  const beats = libraryOf(options);
  const setupMinutes = minutesInPhase(runState, 'setup', beats);
  const risingBudget =
    runState.budgetMinutes - endReserve(runState, beats) - setupMinutes;
  const risingElapsed = Math.max(0, runState.elapsedMinutes - setupMinutes);
  if (!(risingBudget > 0)) return 4;
  const progress = clamp(risingElapsed / risingBudget, 0, 1);
  return 1 + 3 * progress;
}

/**
 * Next beat, or null once a climax and a resolution have both been served.
 * Also null when the library has no legal beat for the phase it must play.
 * Does not mutate runState.
 * @param {RunState} runState
 * @param {DirectorOptions} [options]
 * @returns {Beat | null}
 */
export function nextBeat(runState, options) {
  const beats = libraryOf(options);
  const climaxServed = hasPhase(runState, 'climax', beats);
  const resolutionServed = hasPhase(runState, 'resolution', beats);
  if (climaxServed && resolutionServed) return null;

  // Wrap-up is applied between beats. A scene already on screen plays out.
  if (runState.forceFinale) {
    if (!climaxServed) return shortestInPhase(runState, 'climax', beats);
    return shortestInPhase(runState, 'resolution', beats);
  }

  if (runState.completed.length === 0) {
    return pickSetup(runState, beats);
  }

  if (climaxServed) return pickResolution(runState, beats);

  const pace = clampedPace(runState.paceFactor);
  const timeLeft = runState.budgetMinutes - runState.elapsedMinutes;
  const risingLeft = timeLeft - endReserve(runState, beats);
  const fitting = availableBeats(runState, 'rising', beats).filter(
    (beat) => estimateMinutes(beat, pace) <= risingLeft + 1e-6,
  );
  // A repeatable beat served in the last 6 is skipped unless nothing else fits.
  const eligible = withoutRecentRepeats(fitting, runState);

  if (eligible.length === 0) return pickClimax(runState, beats);
  return pickRising(runState, eligible, risingLeft, beats);
}

/**
 * @param {RunState} runState
 * @param {Beat[]} beats
 * @returns {Beat | null}
 */
function pickSetup(runState, beats) {
  const setups = availableBeats(runState, 'setup', beats);
  if (setups.length === 0) return null;
  const pace = clampedPace(runState.paceFactor);
  const risingLeft =
    runState.budgetMinutes - runState.elapsedMinutes - endReserve(runState, beats);
  return chooseBeat(setups, runState.seed, 'setup', (beat) =>
    estimateMinutes(beat, pace) <= risingLeft ? 1 : 0,
  );
}

/**
 * Score rising beats by intensity, variety, repeats, fine-tuning, and jitter.
 * @param {RunState} runState
 * @param {Beat[]} fitting
 * @param {number} risingLeft
 * @param {Beat[]} beats
 * @returns {Beat}
 */
function pickRising(runState, fitting, risingLeft, beats) {
  const target = risingTargetIntensity(runState, { beats });
  const recent = recentBeats(runState, VARIETY_WINDOW, beats);
  const previous = recent[recent.length - 1];

  return chooseBeat(
    fitting,
    runState.seed,
    `rising:${runState.completed.length}`,
    (beat) => {
      let score = -Math.abs(beat.intensity - target) * INTENSITY_WEIGHT;
      score -= REPEAT_PENALTY * timesServed(runState, beat.id);

      if (previous && beat.type === previous.type) {
        score -= SAME_TYPE_PENALTY;
      } else if (recent.some((other) => other.type === beat.type)) {
        score -= RECENT_TYPE_PENALTY;
      }

      for (const tag of beat.tags) {
        if (recent.some((other) => other.tags.includes(tag))) {
          score -= TAG_PENALTY;
        }
      }

      if (beat.optional) {
        score +=
          risingLeft < fineTuneWindow(beats) ? OPTIONAL_BONUS : -OPTIONAL_EARLY_PENALTY;
      }

      return score;
    },
  );
}

/**
 * Closest climax to the budget's target that still leaves room for a resolution.
 * If none fits, the shortest climax.
 * @param {RunState} runState
 * @param {Beat[]} beats
 * @returns {Beat | null}
 */
function pickClimax(runState, beats) {
  const climaxes = availableBeats(runState, 'climax', beats);
  if (climaxes.length === 0) return null;
  const pace = clampedPace(runState.paceFactor);
  const timeLeft = runState.budgetMinutes - runState.elapsedMinutes;
  const cheapestResolution = cheapestTypical(beats, 'resolution');
  const target = targetClimaxMinutes(runState.budgetMinutes);
  return pickClosest(
    runState,
    climaxes,
    target,
    (beat) =>
      (beat.typicalMinutes + cheapestResolution) * pace <= timeLeft + 1e-6,
    `climax:${runState.completed.length}`,
  );
}

/**
 * Same closest-to-target rule as the climax, fitted to the time that is left.
 * @param {RunState} runState
 * @param {Beat[]} beats
 * @returns {Beat | null}
 */
function pickResolution(runState, beats) {
  const resolutions = availableBeats(runState, 'resolution', beats);
  if (resolutions.length === 0) return null;
  const pace = clampedPace(runState.paceFactor);
  const timeLeft = runState.budgetMinutes - runState.elapsedMinutes;
  const target = targetClimaxMinutes(runState.budgetMinutes);
  return pickClosest(
    runState,
    resolutions,
    target,
    (beat) => estimateMinutes(beat, pace) <= timeLeft + 1e-6,
    `resolution:${runState.completed.length}`,
  );
}

/**
 * @param {RunState} runState
 * @param {Beat[]} candidates
 * @param {number} target
 * @param {(beat: Beat) => boolean} fits
 * @param {string} salt
 * @returns {Beat}
 */
function pickClosest(runState, candidates, target, fits, salt) {
  const fitting = candidates.filter(fits);
  const pool = fitting.length > 0 ? fitting : shortestVariants(candidates);
  const distance = Math.min(
    ...pool.map((beat) => Math.abs(beat.typicalMinutes - target)),
  );
  const finalists = pool.filter(
    (beat) => Math.abs(beat.typicalMinutes - target) <= distance + 1e-9,
  );
  return chooseBeat(finalists, runState.seed, salt, () => 0);
}

/**
 * Shortest beat in a phase. Ties keep library order.
 * @param {RunState} runState
 * @param {Phase} phase
 * @param {Beat[]} beats
 * @returns {Beat | null}
 */
function shortestInPhase(runState, phase, beats) {
  const pool = availableBeats(runState, phase, beats);
  if (pool.length === 0) return null;
  let best = pool[0];
  if (!best) return null;
  for (const beat of pool) {
    if (beat.typicalMinutes < best.typicalMinutes) best = beat;
  }
  return best;
}

/**
 * @param {Beat[]} beats
 * @returns {Beat[]}
 */
function shortestVariants(beats) {
  const shortest = Math.min(...beats.map((beat) => beat.typicalMinutes));
  return beats.filter((beat) => beat.typicalMinutes === shortest);
}

/**
 * Highest score wins. A small seeded jitter breaks ties so runs differ.
 * @param {Beat[]} candidates
 * @param {number} seed
 * @param {string} salt
 * @param {(beat: Beat) => number} scoreOf
 * @returns {Beat}
 */
function chooseBeat(candidates, seed, salt, scoreOf) {
  if (candidates.length === 0) {
    throw new Error(`No beat candidates for ${salt}`);
  }
  const rand = mulberry32(mixSeed(seed, salt));
  /** @type {Beat | undefined} */
  let best;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const score = scoreOf(candidate) + (rand() - 0.5) * JITTER;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  if (!best) {
    throw new Error(`No beat candidates for ${salt}`);
  }
  return best;
}

/**
 * Right phase, and not already used when the beat cannot repeat.
 * requires and grants are not consulted.
 * @param {RunState} runState
 * @param {Phase} phase
 * @param {Beat[]} beats
 * @returns {Beat[]}
 */
function availableBeats(runState, phase, beats) {
  const used = new Set(runState.completed.map((entry) => entry.beatId));
  return beats.filter((beat) => {
    if (!beat.phase.includes(phase)) return false;
    if (!beat.repeatable && used.has(beat.id)) return false;
    return true;
  });
}

/**
 * Drop beats served in the last 6 unless that would leave no candidate.
 * @param {Beat[]} candidates
 * @param {RunState} runState
 * @returns {Beat[]}
 */
function withoutRecentRepeats(candidates, runState) {
  if (candidates.length === 0) return candidates;
  const recent = new Set();
  const start = Math.max(0, runState.completed.length - REPEAT_GAP);
  for (let index = start; index < runState.completed.length; index += 1) {
    const entry = runState.completed[index];
    if (entry) recent.add(entry.beatId);
  }
  const fresh = candidates.filter((beat) => !recent.has(beat.id));
  return fresh.length > 0 ? fresh : candidates;
}

/**
 * @param {RunState} runState
 * @param {string} beatId
 * @returns {number}
 */
function timesServed(runState, beatId) {
  let count = 0;
  for (const entry of runState.completed) {
    if (entry.beatId === beatId) count += 1;
  }
  return count;
}

/**
 * @param {RunState} runState
 * @param {Phase} phase
 * @param {Beat[]} beats
 * @returns {boolean}
 */
function hasPhase(runState, phase, beats) {
  return runState.completed.some((entry) => {
    const beat = findBeat(beats, entry.beatId);
    return beat !== undefined && beat.phase.includes(phase);
  });
}

/**
 * @param {RunState} runState
 * @param {number} count
 * @param {Beat[]} beats
 * @returns {Beat[]}
 */
function recentBeats(runState, count, beats) {
  /** @type {Beat[]} */
  const found = [];
  const start = Math.max(0, runState.completed.length - count);
  for (let index = start; index < runState.completed.length; index += 1) {
    const entry = runState.completed[index];
    if (!entry) continue;
    const beat = findBeat(beats, entry.beatId);
    if (beat) found.push(beat);
  }
  return found;
}

/**
 * @param {RunState} runState
 * @param {Phase} phase
 * @param {Beat[]} beats
 * @returns {number}
 */
function minutesInPhase(runState, phase, beats) {
  let total = 0;
  for (const entry of runState.completed) {
    const beat = findBeat(beats, entry.beatId);
    if (beat && beat.phase.includes(phase)) total += entry.actualMinutes;
  }
  return total;
}

/**
 * Clock time held for the finale. The climax in that reserve is the one
 * closest to targetClimaxMinutes, plus the cheapest resolution.
 * Holding only the cheapest climax would make every longer finale fail its fit check.
 * @param {RunState} runState
 * @param {Beat[]} beats
 * @returns {number}
 */
function endReserve(runState, beats) {
  const climaxes = beats.filter((beat) => beat.phase.includes('climax'));
  const resolutions = beats.filter((beat) => beat.phase.includes('resolution'));
  if (climaxes.length === 0 || resolutions.length === 0) return 0;
  const planned = closestTypical(
    climaxes,
    targetClimaxMinutes(runState.budgetMinutes),
  );
  const cheapestResolution = Math.min(
    ...resolutions.map((beat) => beat.typicalMinutes),
  );
  return (planned + cheapestResolution) * clampedPace(runState.paceFactor);
}

/**
 * @param {Beat[]} beats
 * @param {number} target
 * @returns {number}
 */
function closestTypical(beats, target) {
  let best = beats[0]?.typicalMinutes ?? 0;
  let bestDistance = Infinity;
  for (const beat of beats) {
    const distance = Math.abs(beat.typicalMinutes - target);
    if (distance < bestDistance) {
      best = beat.typicalMinutes;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * @param {Beat[]} beats
 * @param {Phase} phase
 * @returns {number}
 */
function cheapestTypical(beats, phase) {
  const matching = beats.filter((beat) => beat.phase.includes(phase));
  if (matching.length === 0) return 0;
  return Math.min(...matching.map((beat) => beat.typicalMinutes));
}

/**
 * @param {Beat[]} beats
 * @param {string} id
 * @returns {Beat | undefined}
 */
function findBeat(beats, id) {
  return beats.find((beat) => beat.id === id);
}

/**
 * @param {DirectorOptions} [options]
 * @returns {Beat[]}
 */
function libraryOf(options) {
  return options?.beats ?? BEATS;
}

/**
 * Last stretch of the rising phase, where a short optional beat is welcome.
 * Two minutes for the text library. A library whose longest rising beat is
 * shorter than that uses that beat's length, so the same rule still means
 * "about one beat left" and the text library's window stays two minutes.
 * @param {Beat[]} beats
 * @returns {number}
 */
function fineTuneWindow(beats) {
  let longest = 0;
  for (const beat of beats) {
    if (!beat.phase.includes('rising')) continue;
    if (beat.typicalMinutes > longest) longest = beat.typicalMinutes;
  }
  if (!(longest > 0) || longest >= FINE_TUNE_MINUTES) return FINE_TUNE_MINUTES;
  return longest;
}

/**
 * @param {Beat} beat
 * @param {number} paceFactor
 * @returns {number}
 */
function estimateMinutes(beat, paceFactor) {
  return beat.typicalMinutes * paceFactor;
}

/**
 * @param {number} paceFactor
 * @returns {number}
 */
function clampedPace(paceFactor) {
  return clamp(paceFactor, PACE_MIN, PACE_MAX);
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
