// @ts-check

/**
 * Seeded random in the mulberry32 family.
 * The returned function yields floats in [0, 1).
 * Same seed, same sequence, so a run can be replayed.
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mix a run seed with a label into a uint32.
 * Each director decision gets its own stream, so nextBeat stays a pure
 * function and does not have to store RNG state on the run.
 * @param {number} seed
 * @param {string} salt
 * @returns {number}
 */
export function mixSeed(seed, salt) {
  let hash = (seed >>> 0) ^ 0x811c9dc5;
  for (let i = 0; i < salt.length; i += 1) {
    hash ^= salt.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
