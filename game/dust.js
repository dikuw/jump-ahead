// @ts-check

/**
 * Visual dust after an enemy death. The fight does not read this.
 * A monk, an archivist, a bear, a lizard, or a spider leaves 6 motes for 5 seconds. The Warden leaves 14 for 8.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { dustColors } from '../content/deathColors.js';
import { mixSeed, mulberry32 } from '../engine/rng.js';
import { frameAtDeath } from './deathGhost.js';

/** @typedef {'monk' | 'archivist' | 'warden' | 'bear' | 'lizard' | 'spider'} DustKind */
/**
 * @typedef {{
 *   index: number,
 *   ox: number,
 *   oy: number,
 *   color: string,
 * }} DustMote
 * @typedef {{
 *   id: string,
 *   kind: DustKind,
 *   x: number,
 *   y: number,
 *   age: number,
 *   limit: number,
 *   count: number,
 *   motes: DustMote[],
 * }} DustCloud
 */

export const DUST_CAP = 60;
const SPAWN_SECONDS = 0.5;
const FADE_SECONDS = 1.5;
const STAGE_SECONDS = 0.5;

/**
 * @param {DustKind} kind
 */
export function dustCount(kind) {
  return kind === 'warden' ? 14 : 6;
}

/**
 * @param {DustKind} kind
 */
export function dustLimit(kind) {
  return kind === 'warden' ? 8 : 5;
}

/**
 * @param {{
 *   x: number,
 *   y: number,
 *   id?: string,
 *   facing?: string,
 *   walk?: number,
 *   phase?: string,
 *   breath?: number,
 * }} enemy
 * @param {DustKind} kind
 * @returns {DustCloud}
 */
export function makeDust(enemy, kind) {
  const count = dustCount(kind);
  const sourceId = enemy.id ?? kind;
  const id = `${kind}:${sourceId}`;
  const facing = enemy.facing ?? 'down';
  const frame = frameAtDeath(enemy, kind);
  const colors = dustColors(kind, facing, frame);
  const rng = mulberry32(mixSeed(0, `dust:${kind}:${sourceId}`));
  /** @type {DustMote[]} */
  const motes = [];
  for (let index = 0; index < count; index += 1) {
    motes.push({
      index,
      ox: Math.floor(rng() * 16),
      oy: Math.floor(rng() * 16),
      color: colors[index % colors.length] ?? colors[0],
    });
  }
  return {
    id,
    kind,
    x: enemy.x,
    y: enemy.y,
    age: 0,
    limit: dustLimit(kind),
    count,
    motes,
  };
}

/**
 * @param {{ alive: boolean, x: number, y: number, id?: string, facing?: string, walk?: number, phase?: string, breath?: number }[]} before
 * @param {{ alive: boolean, x: number, y: number, id?: string, facing?: string, walk?: number, phase?: string, breath?: number }[]} after
 * @param {DustKind} kind
 * @returns {DustCloud[]}
 */
export function dustFromDeaths(before, after, kind) {
  /** @type {DustCloud[]} */
  const born = [];
  for (let index = 0; index < after.length; index += 1) {
    const next = after[index];
    if (before[index]?.alive && next && !next.alive) born.push(makeDust(next, kind));
  }
  return born;
}

/**
 * Drop the oldest motes until the cap holds. An empty cloud is removed.
 * @param {DustCloud[]} clouds
 * @returns {DustCloud[]}
 */
export function capDust(clouds) {
  let total = 0;
  for (const cloud of clouds) total += cloud.motes.length;
  if (total <= DUST_CAP) return clouds;
  const next = clouds.map((cloud) => ({ ...cloud, motes: cloud.motes.slice() }));
  while (total > DUST_CAP && next.length > 0) {
    const oldest = next[0];
    if (!oldest || oldest.motes.length === 0) {
      next.shift();
      continue;
    }
    oldest.motes.shift();
    total -= 1;
    if (oldest.motes.length === 0) next.shift();
  }
  return next;
}

/**
 * Age clouds on the fixed step. A cloud born this step is appended afterward.
 * @param {DustCloud[]} clouds
 * @param {number} dtSeconds
 * @returns {DustCloud[]}
 */
export function stepDust(clouds, dtSeconds) {
  if (clouds.length === 0) return clouds;
  /** @type {DustCloud[]} */
  const next = [];
  let changed = false;
  for (let index = 0; index < clouds.length; index += 1) {
    const cloud = clouds[index];
    if (!cloud) continue;
    const age = cloud.age + dtSeconds;
    if (age >= cloud.limit) {
      changed = true;
      continue;
    }
    changed = true;
    next.push({ ...cloud, age });
  }
  return changed ? next : clouds;
}

/**
 * @param {DustCloud} cloud
 * @param {number} index
 */
function spawnAt(cloud, index) {
  const gaps = Math.max(1, cloud.count - 1);
  return (index / gaps) * SPAWN_SECONDS;
}

/**
 * Drawn, or hidden by the staggered spawn or the tick fade.
 * The last 1.5 seconds uses 2 of 3 ticks, then 1 of 3, then none.
 * @param {DustCloud} cloud
 * @param {DustMote} mote
 */
export function moteVisible(cloud, mote) {
  const born = spawnAt(cloud, mote.index);
  if (cloud.age < born) return false;
  const fadeAt = cloud.limit - FADE_SECONDS;
  if (cloud.age < fadeAt) return true;
  const stage = Math.min(2, Math.floor((cloud.age - fadeAt) / STAGE_SECONDS));
  const show = 2 - stage;
  if (show <= 0) return false;
  const tick = Math.floor(cloud.age * 60);
  return (tick + mote.index) % 3 < show;
}

/**
 * Footprint cell, plus the upward drift and the sideways sway.
 * @param {DustCloud} cloud
 * @param {DustMote} mote
 * @returns {{ x: number, y: number }}
 */
export function motePlace(cloud, mote) {
  const t = Math.max(0, cloud.age - spawnAt(cloud, mote.index));
  const phase = (mote.index / Math.max(1, cloud.count)) * Math.PI * 2;
  const sway = 3 * Math.sin((Math.PI * 2 * t) / 3 + phase);
  return {
    x: cloud.x + mote.ox + sway,
    y: cloud.y + mote.oy - 2 * t,
  };
}
