import sceneLibrary from '../../content/scenes.json';
import { fallbackSteps } from '../../content/sceneFallback.js';

/**
 * Real scenes live in /content/scenes.json, keyed by beat id.
 * Resolution beats also carry victory, pyrrhic, and neutral variants.
 * A missing entry uses the placeholder fallback.
 * @param {{ id: string }} beat
 * @param {'victory' | 'pyrrhic' | 'neutral' | null} [tone]
 */
export function stepsForBeat(beat, tone) {
  const scene = /** @type {Record<string, any>} */ (sceneLibrary)[beat.id];
  if (scene && typeof scene === 'object') {
    const variant = tone && Array.isArray(scene[tone]) ? scene[tone] : null;
    if (variant && variant.length > 0) return variant;
    if (Array.isArray(scene.neutral) && scene.neutral.length > 0 && tone) {
      return scene.neutral;
    }
    if (Array.isArray(scene.steps) && scene.steps.length > 0) return scene.steps;
  }
  return fallbackSteps(/** @type {import('../../engine/beats.js').Beat} */ (beat));
}
