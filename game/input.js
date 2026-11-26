// @ts-check

/**
 * Analog stick. Plain ESM: do not import React, React Native, or Expo.
 * Touch offsets use screen space: positive x is right, positive y is down.
 * The vector length is the speed, from 0 to 1. Diagonals stay on the unit circle.
 */

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 * @typedef {{ x: number, y: number }} Stick
 */

/** Inside this fraction of the pad radius the stick is zero. */
export const STICK_DEADZONE = 0.15;

/** At this fraction of the pad radius the stick is full speed. */
export const STICK_FULL = 0.6;

/**
 * @param {number} x
 * @param {number} y
 * @returns {Stick}
 */
export function normalize(x, y) {
  const length = Math.hypot(x, y);
  if (length === 0) return { x: 0, y: 0 };
  return { x: x / length, y: y / length };
}

/**
 * Touch offset from the pad center, in the same units as `radius`.
 * Deadzone is 15% of the radius. Full speed is 60% and beyond.
 * @param {number} dx
 * @param {number} dy
 * @param {number} radius
 * @returns {Stick}
 */
export function stickVector(dx, dy, radius) {
  if (radius <= 0) return { x: 0, y: 0 };
  const deflection = Math.hypot(dx, dy) / radius;
  if (deflection <= STICK_DEADZONE) return { x: 0, y: 0 };
  const speed = Math.min(1, (deflection - STICK_DEADZONE) / (STICK_FULL - STICK_DEADZONE));
  const direction = normalize(dx, dy);
  return { x: direction.x * speed, y: direction.y * speed };
}

/**
 * Dominant cardinal of the last non-zero vector. A zero vector keeps `previous`.
 * An exact tie (|x| === |y|) goes horizontal.
 * @param {number} x
 * @param {number} y
 * @param {Facing} previous
 * @returns {Facing}
 */
export function facingFromVector(x, y, previous) {
  if (x === 0 && y === 0) return previous;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}
