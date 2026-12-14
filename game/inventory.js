// @ts-check

/**
 * Rows for the Items panel. Display only: it does not change the world.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { SWORD_DAMAGE, SWORD_NAMES, clampSwordLevel } from './sword.js';

/**
 * @param {{
 *   swordLevel: number,
 *   hp: number,
 *   maxHp: number,
 *   potions: number,
 *   hasKey: boolean,
 *   gateKey?: boolean,
 * }} state
 */
export function inventoryRows(state) {
  const level = clampSwordLevel(state.swordLevel);
  return {
    sword: {
      name: SWORD_NAMES[level - 1],
      damage: `Damage ${SWORD_DAMAGE[level - 1]}`,
      icon: level,
    },
    hearts: `${state.hp} / ${state.maxHp}`,
    potions: `x ${state.potions}`,
    key: state.hasKey ? 'held' : 'none',
    gateKey: state.gateKey ? 'held' : 'none',
  };
}

/**
 * The panel stays closed while another overlay is up.
 * @param {{ text: boolean, paused: boolean, map: boolean, ended: boolean }} gate
 */
export function itemsBlocked(gate) {
  return gate.text === true || gate.paused === true || gate.map === true || gate.ended === true;
}
