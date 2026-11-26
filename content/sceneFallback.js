// @ts-check

import { STEPS_PER_MINUTE } from './config.js';

/**
 * @typedef {import('../engine/beats.js').Beat} Beat
 * @typedef {{ label: string, result?: string, outcome?: 'safe' | 'risky' }} Choice
 * @typedef {{ text: string, choices: Choice[] }} Step
 */

/** @type {Record<string, string[]>} */
const TEMPLATES = {
  combat: [
    'A {tag} shape steps into the fight.',
    'Steel rings against the {tag}.',
    'You give ground, then take it back.',
    'The {tag} line breaks.',
  ],
  explore: [
    'The {tag} dark stretches ahead.',
    'You follow the {tag} marks on the wall.',
    'A side opening smells of the {tag}.',
    'The passage opens a little.',
  ],
  puzzle: [
    'A {tag} mechanism waits.',
    'You try the {tag} pattern.',
    'One piece clicks into place.',
    'The {tag} lock gives way.',
  ],
  loot: [
    'A {tag} cache sits half-hidden.',
    'You sort through the {tag} find.',
    'Most of it is junk. One piece is not.',
    'You pocket what you can carry.',
  ],
  rest: [
    'The {tag} quiet lets you stop.',
    'You check the hurt and the gear.',
    'Breathing slows.',
    'You are ready to move.',
  ],
  story: [
    'The {tag} moment hangs.',
    'Someone says what everyone heard.',
    'You answer, and the {tag} shifts.',
    'The group moves as one.',
  ],
  boss: [
    'The {tag} presence fills the room.',
    'The first exchange goes badly.',
    'You find the opening.',
    'The {tag} fight turns.',
  ],
};

/**
 * @param {Beat} beat
 * @returns {number}
 */
export function stepCountForBeat(beat) {
  return Math.max(2, Math.round(beat.typicalMinutes * STEPS_PER_MINUTE));
}

/**
 * Placeholder steps used when /content/scenes.json has no entry for this beat.
 * @param {Beat} beat
 * @returns {Step[]}
 */
export function fallbackSteps(beat) {
  const count = stepCountForBeat(beat);
  const templates = TEMPLATES[beat.type] ?? TEMPLATES.story ?? [];
  const tag = beat.tags[0] ?? beat.type;
  /** @type {Step[]} */
  const steps = [];

  for (let index = 0; index < count; index += 1) {
    const template = templates[index % templates.length] ?? 'The {tag} moment passes.';
    const text = `Placeholder. ${template.replaceAll('{tag}', tag)}`;
    const last = index === count - 1;
    if (last) {
      steps.push({ text, choices: [{ label: 'Continue', outcome: 'safe' }] });
      continue;
    }
    /** @type {Choice[]} */
    const choices = [
      {
        label: 'Press on',
        outcome: 'risky',
        ...(index % 2 === 0 ? { result: `The ${tag} shifts.` } : {}),
      },
      { label: 'Look closer', outcome: 'safe' },
    ];
    if (index % 3 === 0) {
      choices.push({ label: 'Hold', outcome: 'safe', result: 'You wait a breath.' });
    }
    steps.push({ text, choices });
  }

  return steps;
}
