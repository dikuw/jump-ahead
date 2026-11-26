// @ts-check

/**
 * (dx, dy) -> stick vector and facing.
 * Run from the project root: node ./game/input.selftest.js
 */

import { facingFromVector, stickVector } from './input.js';

const RADIUS = 100;

/** @type {string[]} */
const missed = [];

/**
 * @param {string} name
 * @param {boolean} ok
 * @param {string} detail
 */
function check(name, ok, detail) {
  if (ok) {
    console.log(`ok        ${name}  (${detail})`);
    return;
  }
  console.log(`FAIL      ${name}  (${detail})`);
  missed.push(name);
}

/**
 * @param {number} value
 * @returns {string}
 */
function num(value) {
  return value.toFixed(3);
}

/**
 * @param {number} dx
 * @param {number} dy
 * @param {import('./input.js').Facing} previous
 */
function sample(dx, dy, previous) {
  const vector = stickVector(dx, dy, RADIUS);
  const facing = facingFromVector(vector.x, vector.y, previous);
  return { vector, facing };
}

const dead = sample(10, 0, 'left');
check(
  'deadzone',
  dead.vector.x === 0 && dead.vector.y === 0 && dead.facing === 'left',
  `(10, 0) -> (${num(dead.vector.x)}, ${num(dead.vector.y)}) facing ${dead.facing}`,
);

const partial = sample(30, 0, 'down');
const partialSpeed = (0.3 - 0.15) / (0.6 - 0.15);
check(
  'partial deflection',
  Math.abs(partial.vector.x - partialSpeed) < 1e-9 && partial.vector.y === 0 && partial.facing === 'right',
  `(30, 0) -> (${num(partial.vector.x)}, ${num(partial.vector.y)}) facing ${partial.facing}`,
);

const full = sample(60, 0, 'down');
check(
  'full at 60%',
  full.vector.x === 1 && full.vector.y === 0 && full.facing === 'right',
  `(60, 0) -> (${num(full.vector.x)}, ${num(full.vector.y)}) facing ${full.facing}`,
);

const past = sample(90, -20, 'left');
check(
  'past full stays at 1',
  Math.abs(Math.hypot(past.vector.x, past.vector.y) - 1) < 1e-9 && past.facing === 'right',
  `(90, -20) -> (${num(past.vector.x)}, ${num(past.vector.y)}) facing ${past.facing}`,
);

const diagonal = sample(80, 80, 'up');
check(
  'diagonal is length 1',
  Math.abs(Math.hypot(diagonal.vector.x, diagonal.vector.y) - 1) < 1e-9 &&
    Math.abs(diagonal.vector.x - diagonal.vector.y) < 1e-9 &&
    diagonal.facing === 'right',
  `(80, 80) -> (${num(diagonal.vector.x)}, ${num(diagonal.vector.y)}) facing ${diagonal.facing}`,
);

const up = sample(10, -80, 'right');
check(
  'dominant vertical',
  up.facing === 'up' && up.vector.y < 0,
  `(10, -80) -> (${num(up.vector.x)}, ${num(up.vector.y)}) facing ${up.facing}`,
);

const released = facingFromVector(0, 0, 'left');
check('release keeps facing', released === 'left', `(0, 0) -> facing ${released}`);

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
