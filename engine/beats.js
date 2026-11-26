// @ts-check

/**
 * Beat library for the vertical slice. Data only: timing, intensity, and tags.
 * requires and grants are part of the shape and are not enforced yet.
 */

/**
 * @typedef {'combat' | 'explore' | 'puzzle' | 'loot' | 'rest' | 'story' | 'boss'} BeatType
 */

/**
 * @typedef {'setup' | 'rising' | 'climax' | 'resolution'} Phase
 */

/**
 * One schedulable chunk of a run.
 * Durations are minutes at pace 1. The director estimates with typicalMinutes × paceFactor.
 * @typedef {Object} Beat
 * @property {string} id
 * @property {BeatType} type
 * @property {Phase[]} phase
 * @property {number} minMinutes
 * @property {number} typicalMinutes
 * @property {number} maxMinutes
 * @property {number} intensity 1–5
 * @property {string[]} tags
 * @property {boolean} optional Filler the director can drop early and prefer when little rising time is left
 * @property {boolean} repeatable
 * @property {string[]} requires Unused for now
 * @property {string[]} grants Unused for now
 * @property {1 | 2 | 3} [tier] Climax only. 1 short, 2 medium, 3 long
 */

/** @type {ReadonlySet<BeatType>} */
const BEAT_TYPES = new Set([
  'combat',
  'explore',
  'puzzle',
  'loot',
  'rest',
  'story',
  'boss',
]);

/** @type {ReadonlySet<Phase>} */
const PHASES = new Set(['setup', 'rising', 'climax', 'resolution']);

/**
 * @type {Beat[]}
 */
export const BEATS = [
  // Setup -----------------------------------------------------------------

  // The party reaches the crypt gate.
  {
    id: 'gate_arrival',
    type: 'story',
    phase: ['setup'],
    minMinutes: 1.8,
    typicalMinutes: 2,
    maxMinutes: 2.2,
    intensity: 1,
    tags: ['threshold'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
  // A hurried plan before the descent.
  {
    id: 'camp_briefing',
    type: 'story',
    phase: ['setup'],
    minMinutes: 1.3,
    typicalMinutes: 1.5,
    maxMinutes: 1.7,
    intensity: 1,
    tags: ['camp'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },

  // Rising ----------------------------------------------------------------

  // Skeletons walk a fixed route.
  {
    id: 'crypt_skeleton_patrol',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 2.7,
    typicalMinutes: 3,
    maxMinutes: 3.3,
    intensity: 2,
    tags: ['undead'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // Ghouls drop from a collapsed gallery.
  {
    id: 'ghoul_ambush',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 3.2,
    typicalMinutes: 3.5,
    maxMinutes: 3.9,
    intensity: 3,
    tags: ['undead'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // A plate-bound sentinel blocks the hall.
  {
    id: 'armored_sentinel',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 2,
    typicalMinutes: 2.2,
    maxMinutes: 2.4,
    intensity: 4,
    tags: ['construct'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // A fallen knight rises under a torn banner.
  {
    id: 'banner_knight',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 3.6,
    typicalMinutes: 4,
    maxMinutes: 4.4,
    intensity: 3,
    tags: ['human'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
  // A long corridor of guttering torches.
  {
    id: 'torch_corridor',
    type: 'explore',
    phase: ['rising'],
    minMinutes: 2.7,
    typicalMinutes: 3,
    maxMinutes: 3.3,
    intensity: 1,
    tags: ['dungeon'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // Knee-deep water hides the floor.
  {
    id: 'flooded_hall',
    type: 'explore',
    phase: ['rising'],
    minMinutes: 3.2,
    typicalMinutes: 3.5,
    maxMinutes: 3.9,
    intensity: 2,
    tags: ['water'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // A shallow alcove off the main path.
  {
    id: 'side_alcove',
    type: 'explore',
    phase: ['rising'],
    minMinutes: 1.1,
    typicalMinutes: 1.2,
    maxMinutes: 1.3,
    intensity: 3,
    tags: ['dungeon'],
    optional: true,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // A door sealed by a shifting rune.
  {
    id: 'rune_lock',
    type: 'puzzle',
    phase: ['rising'],
    minMinutes: 3.6,
    typicalMinutes: 4,
    maxMinutes: 4.4,
    intensity: 2,
    tags: ['rune'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
  // Reflections repeat a few seconds late.
  {
    id: 'mirror_gallery',
    type: 'puzzle',
    phase: ['rising'],
    minMinutes: 4.1,
    typicalMinutes: 4.5,
    maxMinutes: 5,
    intensity: 3,
    tags: ['illusion'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
  // Racks of rusted arms and a locked chest.
  {
    id: 'armory_cache',
    type: 'loot',
    phase: ['rising'],
    minMinutes: 2.3,
    typicalMinutes: 2.5,
    maxMinutes: 2.8,
    intensity: 2,
    tags: ['treasure'],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // Coins and a charm in a cracked niche.
  {
    id: 'pocket_cache',
    type: 'loot',
    phase: ['rising'],
    minMinutes: 1.1,
    typicalMinutes: 1.2,
    maxMinutes: 1.3,
    intensity: 4,
    tags: ['treasure'],
    optional: true,
    repeatable: true,
    requires: [],
    grants: [],
  },
  // A barred landing safe enough to pause.
  {
    id: 'catch_breath',
    type: 'rest',
    phase: ['rising'],
    minMinutes: 1,
    typicalMinutes: 1.1,
    maxMinutes: 1.2,
    intensity: 3,
    tags: ['safe'],
    optional: true,
    repeatable: true,
    requires: [],
    grants: [],
  },

  // Climax ----------------------------------------------------------------

  // The warden strikes and withdraws.
  {
    id: 'warden_skirmish',
    type: 'boss',
    phase: ['climax'],
    minMinutes: 2.7,
    typicalMinutes: 3,
    maxMinutes: 3.3,
    intensity: 5,
    tags: ['boss', 'undead'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    tier: 1,
  },
  // The warden unmakes the crypt around you.
  {
    id: 'warden_ascendant',
    type: 'boss',
    phase: ['climax'],
    minMinutes: 4,
    typicalMinutes: 4.5,
    maxMinutes: 5,
    intensity: 5,
    tags: ['boss', 'undead'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    tier: 2,
  },
  // The warden takes the field in full.
  {
    id: 'warden_sovereign',
    type: 'boss',
    phase: ['climax'],
    minMinutes: 5.4,
    typicalMinutes: 6,
    maxMinutes: 6.6,
    intensity: 5,
    tags: ['boss', 'undead'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    tier: 2,
  },
  // The crypt comes down with the warden.
  {
    id: 'warden_cataclysm',
    type: 'boss',
    phase: ['climax'],
    minMinutes: 9,
    typicalMinutes: 10,
    maxMinutes: 11,
    intensity: 5,
    tags: ['boss', 'undead'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    tier: 3,
  },

  // Resolution ------------------------------------------------------------

  // Daylight, and the gate behind you.
  {
    id: 'epilogue_brief',
    type: 'story',
    phase: ['resolution'],
    minMinutes: 1.3,
    typicalMinutes: 1.5,
    maxMinutes: 1.7,
    intensity: 1,
    tags: ['epilogue'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
  // The road out, and what the crypt took.
  {
    id: 'road_beyond',
    type: 'story',
    phase: ['resolution'],
    minMinutes: 2,
    typicalMinutes: 2.2,
    maxMinutes: 2.4,
    intensity: 1,
    tags: ['epilogue'],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
  },
];

validateAndFreeze(BEATS);

/** @type {ReadonlyMap<string, Beat>} */
const BEATS_BY_ID = new Map(BEATS.map((beat) => [beat.id, beat]));

/**
 * @param {string} id
 * @returns {Beat | undefined}
 */
export function getBeatById(id) {
  return BEATS_BY_ID.get(id);
}

/**
 * @param {Beat[]} beats
 */
function validateAndFreeze(beats) {
  /** @type {Set<string>} */
  const ids = new Set();
  for (const beat of beats) {
    if (ids.has(beat.id)) {
      throw new Error(`Duplicate beat id: ${beat.id}`);
    }
    ids.add(beat.id);
    if (!BEAT_TYPES.has(beat.type)) {
      throw new Error(`Bad type on ${beat.id}`);
    }
    if (
      beat.phase.length === 0 ||
      beat.phase.some((phase) => !PHASES.has(phase))
    ) {
      throw new Error(`Bad phase on ${beat.id}`);
    }
    if (
      !(
        beat.minMinutes > 0 &&
        beat.minMinutes <= beat.typicalMinutes &&
        beat.typicalMinutes <= beat.maxMinutes
      )
    ) {
      throw new Error(`Bad duration on ${beat.id}`);
    }
    if (
      !Number.isInteger(beat.intensity) ||
      beat.intensity < 1 ||
      beat.intensity > 5
    ) {
      throw new Error(`Bad intensity on ${beat.id}`);
    }
    if (typeof beat.optional !== 'boolean' || typeof beat.repeatable !== 'boolean') {
      throw new Error(`Bad flags on ${beat.id}`);
    }
    if (beat.phase.includes('climax') && beat.tier !== 1 && beat.tier !== 2 && beat.tier !== 3) {
      throw new Error(`Climax ${beat.id} needs tier 1, 2, or 3`);
    }
    Object.freeze(beat.phase);
    Object.freeze(beat.tags);
    Object.freeze(beat.requires);
    Object.freeze(beat.grants);
    Object.freeze(beat);
  }

  for (const phase of PHASES) {
    if (!beats.some((beat) => beat.phase.includes(phase))) {
      throw new Error(`Beat library has no ${phase} beat`);
    }
  }

  Object.freeze(beats);
}
