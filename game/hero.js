// @ts-check

/**
 * Hearts and loot for one run.
 * Plain ESM: do not import React, React Native, or Expo.
 * Reaching 0 hearts never ends the run. The time budget does.
 */

import { mixSeed, mulberry32 } from '../engine/rng.js';

/** @typedef {'victory' | 'pyrrhic' | 'neutral'} ResolutionTone */
/** @typedef {'safe' | 'risky'} Outcome */

/**
 * @typedef {Object} HeroState
 * @property {number} hp Hearts remaining, 0 through 5
 * @property {string[]} loot Item ids, at most MAX_LOOT
 * @property {() => number} rng Seeded stream for risky rolls. Not a render concern.
 */

export const MAX_HP = 5;
export const MAX_LOOT = 3;

/** A good risky roll grants one of these until the hero is carrying three. */
export const LOOT_TABLE = [
  { id: 'draught', name: 'green draught' },
  { id: 'sword', name: 'short sword' },
  { id: 'flask', name: 'blue flask' },
];

const GOOD_CHANCE = 0.6;
const LOOT_CHANCE = 0.5;

/**
 * @param {number} seed Run seed
 * @returns {HeroState}
 */
export function createHero(seed) {
  return {
    hp: MAX_HP,
    loot: [],
    rng: mulberry32(mixSeed(seed, 'hero')),
  };
}

/**
 * Finale wording. 3 or more hearts is victory. 0 is pyrrhic.
 * 1 or 2 hearts keeps the plain ending.
 * @param {HeroState} hero
 * @returns {ResolutionTone}
 */
export function resolutionTone(hero) {
  if (hero.hp <= 0) return 'pyrrhic';
  if (hero.hp >= 3) return 'victory';
  return 'neutral';
}

/**
 * Apply a choice. Safe choices change nothing.
 * A risky choice is good 60% of the time. A bad roll costs one heart.
 * A good roll may add one loot icon.
 * @param {HeroState} hero
 * @param {Outcome | undefined} outcome
 * @returns {{ hero: HeroState, line: string | null }}
 */
export function applyChoice(hero, outcome) {
  if (outcome !== 'risky') return { hero, line: null };
  const good = hero.rng() < GOOD_CHANCE;
  if (!good) {
    const hp = Math.max(0, hero.hp - 1);
    return {
      hero: { ...hero, hp },
      line: hp === 0 ? 'A bad turn. You are wounded.' : 'A bad turn. You lose a heart.',
    };
  }
  const room = hero.loot.length < MAX_LOOT;
  const grant = room && hero.rng() < LOOT_CHANCE;
  if (!grant) return { hero, line: 'You come through it.' };
  const held = new Set(hero.loot);
  const open = LOOT_TABLE.filter((item) => !held.has(item.id));
  const item = open[Math.floor(hero.rng() * open.length)] ?? open[0];
  if (!item) return { hero, line: 'You come through it.' };
  return {
    hero: { ...hero, loot: [...hero.loot, item.id] },
    line: `You come through it with a ${item.name}.`,
  };
}
