// @ts-check

/**
 * Which Tiny Dungeon sprite a beat uses.
 * Ids match the files written by scripts/scale-art.js.
 * The pack has no heart and no campfire: hearts use the red flask,
 * and a rest beat uses the wall flame.
 */

/**
 * @typedef {import('../engine/beats.js').Beat} Beat
 * @typedef {'done' | 'current' | 'unknown' | 'ahead'} PathState
 * @typedef {{ icon: string, state: PathState }} PathCell
 */

/** Shown on the start screen. License checked on kenney.nl (CC0). */
export const ART_CREDIT = 'Art: Kenney Tiny Dungeon (CC0)';

/** @type {Record<string, string>} */
const TAG_SPRITES = {
  undead: 'skull',
  construct: 'hood',
  human: 'scout',
  dungeon: 'stairs',
  water: 'slime',
  rune: 'rune',
  illusion: 'doorOpen',
  treasure: 'chest',
  safe: 'flame',
  camp: 'table',
  threshold: 'bossDoor',
  epilogue: 'doorOpen',
  boss: 'demon',
};

/** @type {Record<string, string>} */
const TYPE_SPRITES = {
  combat: 'skull',
  explore: 'stairs',
  puzzle: 'rune',
  loot: 'chest',
  rest: 'flame',
  story: 'knight',
  boss: 'demon',
};

/**
 * Backdrop tiles plus the beat's figure. Recomputed per beat, not animated.
 * @param {Beat} beat
 * @returns {{ backdrop: string[], sprite: string }}
 */
export function sceneArt(beat) {
  return {
    backdrop: backdropFor(beat),
    sprite: spriteFor(beat),
  };
}

/**
 * Icon for a room the party has already entered, or the room they are in.
 * @param {Beat} beat
 * @returns {string}
 */
export function roomIcon(beat) {
  if (beat.type === 'boss' || beat.phase.includes('climax')) return 'bossDoor';
  if (beat.phase.includes('resolution')) return 'doorOpen';
  if (beat.type === 'loot') return 'chest';
  if (beat.type === 'rest') return 'flame';
  if (beat.type === 'puzzle') return 'rune';
  if (beat.type === 'explore') return 'door';
  if (beat.type === 'combat') return 'skull';
  return 'knight';
}

/**
 * Past rooms, the current room, then one unknown and the boss door.
 * The director has not picked the future, so those rooms stay off the strip.
 * During the climax the current cell is the boss door.
 * During the resolution the current cell is the way out.
 * @param {Beat[]} completed
 * @param {Beat | null} current
 * @returns {PathCell[]}
 */
export function pathCells(completed, current) {
  /** @type {PathCell[]} */
  const cells = completed.map((beat) => ({ icon: roomIcon(beat), state: 'done' }));
  if (!current) return cells;
  if (current.type === 'boss' || current.phase.includes('climax')) {
    cells.push({ icon: 'bossDoor', state: 'current' });
    return cells;
  }
  if (current.phase.includes('resolution')) {
    cells.push({ icon: 'doorOpen', state: 'current' });
    return cells;
  }
  cells.push({ icon: roomIcon(current), state: 'current' });
  cells.push({ icon: 'floor', state: 'unknown' });
  cells.push({ icon: 'bossDoor', state: 'ahead' });
  return cells;
}

/**
 * Flame size and color for the fuel still left. Sizes are pre-scaled files.
 * @param {number} remainingFraction 0 when the budget is spent, 1 at the start
 * @returns {{ sprite: string, size: number, color: string }}
 */
export function torchArt(remainingFraction) {
  const fuel = Number.isFinite(remainingFraction)
    ? Math.min(1, Math.max(0, remainingFraction))
    : 0;
  if (fuel > 2 / 3) return { sprite: 'flame', size: 64, color: '#FFD36A' };
  if (fuel > 1 / 3) return { sprite: 'flame3', size: 48, color: '#F08A3E' };
  return { sprite: 'flame2', size: 32, color: '#C93838' };
}

/**
 * @param {Beat} beat
 * @returns {string}
 */
function spriteFor(beat) {
  if (beat.type === 'boss' || beat.tags.includes('boss')) return 'demon';
  for (const tag of beat.tags) {
    const sprite = TAG_SPRITES[tag];
    if (sprite) return sprite;
  }
  return TYPE_SPRITES[beat.type] ?? 'knight';
}

/**
 * @param {Beat} beat
 * @returns {string[]}
 */
function backdropFor(beat) {
  const tag = beat.tags[0] ?? '';
  if (tag === 'water') {
    return ['floorPale', 'floorPale', 'floorPale', 'floorPale', 'floorPale'];
  }
  if (tag === 'camp' || tag === 'safe' || tag === 'epilogue') {
    return ['floorSand', 'floorSand', 'floorSand', 'floorSand', 'floorSand'];
  }
  return ['wall', 'floor', 'floor', 'floor', 'wall'];
}
