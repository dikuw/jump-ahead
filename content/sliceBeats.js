// @ts-check

/**
 * Beat library for the Zelda slice. Same shape as the text beats, plus the
 * room template the beat loads. The text library in engine/beats.js is separate.
 * Intensities other than the campfire are not in the spec. combat_a, combat_b,
 * and combat_c ramp 2, 3, 4 so the director's rising curve has something to
 * climb. combat_d through combat_i use combat_a's estimates and intensity.
 * Campfire is 1, as specified.
 *
 * The minute estimates below replace the original spec values. They come from
 * a measured playthrough. Combat assumes the 3–4 monk rooms. The warden and
 * the exit are still the spec values.
 */

import { nextBeat } from '../engine/director.js';
import { ROOMS } from './rooms.js';

/**
 * @typedef {import('../engine/beats.js').BeatType} BeatType
 * @typedef {import('../engine/beats.js').Phase} Phase
 * @typedef {import('../engine/beats.js').Beat & { room: string }} SliceBeat
 */

/** @type {SliceBeat[]} */
export const SLICE_BEATS = [
  {
    id: 'slice_start',
    type: 'explore',
    phase: ['setup'],
    minMinutes: 0.15,
    typicalMinutes: 0.25,
    maxMinutes: 0.4,
    intensity: 1,
    tags: [],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    room: 'start',
  },
  {
    id: 'slice_combat_a',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 0.35,
    typicalMinutes: 0.5,
    maxMinutes: 0.8,
    intensity: 2,
    tags: [],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
    room: 'combat_a',
  },
  {
    id: 'slice_combat_b',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 0.35,
    typicalMinutes: 0.5,
    maxMinutes: 0.8,
    intensity: 3,
    tags: [],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
    room: 'combat_b',
  },
  {
    id: 'slice_combat_c',
    type: 'combat',
    phase: ['rising'],
    minMinutes: 0.35,
    typicalMinutes: 0.5,
    maxMinutes: 0.8,
    intensity: 4,
    tags: [],
    optional: false,
    repeatable: true,
    requires: [],
    grants: [],
    room: 'combat_c',
  },
  ...['d', 'e', 'f', 'g', 'h', 'i'].map((letter) => ({
    id: `slice_combat_${letter}`,
    type: /** @type {BeatType} */ ('combat'),
    phase: /** @type {Phase[]} */ (['rising']),
    minMinutes: 0.35,
    typicalMinutes: 0.5,
    maxMinutes: 0.8,
    intensity: 2,
    tags: /** @type {string[]} */ ([]),
    optional: false,
    repeatable: true,
    requires: /** @type {string[]} */ ([]),
    grants: /** @type {string[]} */ ([]),
    room: `combat_${letter}`,
  })),
  {
    id: 'slice_chest',
    type: 'loot',
    phase: ['rising'],
    minMinutes: 0.2,
    typicalMinutes: 0.3,
    maxMinutes: 0.5,
    intensity: 2,
    tags: [],
    optional: true,
    repeatable: false,
    requires: [],
    grants: [],
    room: 'chest',
  },
  {
    id: 'slice_campfire',
    type: 'rest',
    phase: ['rising'],
    minMinutes: 0.2,
    typicalMinutes: 0.3,
    maxMinutes: 0.5,
    intensity: 1,
    tags: [],
    optional: true,
    repeatable: false,
    requires: [],
    grants: [],
    room: 'campfire',
  },
  {
    id: 'slice_warden_t1',
    type: 'boss',
    phase: ['climax'],
    minMinutes: 1.0,
    typicalMinutes: 1.5,
    maxMinutes: 2.2,
    intensity: 5,
    tags: [],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    tier: 1,
    room: 'boss',
  },
  {
    id: 'slice_exit',
    type: 'story',
    phase: ['resolution'],
    minMinutes: 0.3,
    typicalMinutes: 0.5,
    maxMinutes: 0.7,
    intensity: 1,
    tags: [],
    optional: false,
    repeatable: false,
    requires: [],
    grants: [],
    room: 'exit',
  },
];

/**
 * The ending after the exit. It is not in SLICE_BEATS, so the director still
 * finishes on the warden and then the exit. Wrap it up cannot skip this beat.
 * @type {SliceBeat}
 */
export const MAIDEN_BEAT = {
  id: 'slice_maiden',
  type: 'story',
  phase: ['resolution'],
  minMinutes: 0.2,
  typicalMinutes: 0.3,
  maxMinutes: 0.5,
  intensity: 1,
  tags: [],
  optional: false,
  repeatable: false,
  requires: [],
  grants: [],
  room: 'maiden',
};

/** @type {ReadonlyMap<string, SliceBeat>} */
const BY_ID = new Map([...SLICE_BEATS, MAIDEN_BEAT].map((beat) => [beat.id, beat]));

/**
 * @param {string} id
 * @returns {SliceBeat | undefined}
 */
export function sliceBeatById(id) {
  return BY_ID.get(id);
}

/**
 * Next slice beat. The shared director is not changed.
 * The room just played is left out of the library, so it cannot be next.
 * Unseen combat rooms are offered first. If that pool has no rising beat
 * that fits, seen combat rooms are allowed, still without the room just played.
 * @param {import('../engine/director.js').RunState} runState
 * @returns {SliceBeat | null}
 */
export function nextSliceBeat(runState) {
  const last = runState.completed[runState.completed.length - 1];
  if (last?.beatId === 'slice_maiden') return null;
  if (last?.beatId === 'slice_exit') return MAIDEN_BEAT;
  const seenRooms = new Set();
  for (const entry of runState.completed) {
    const beat = BY_ID.get(entry.beatId);
    if (beat) seenRooms.add(beat.room);
  }
  const skipRoom = last ? BY_ID.get(last.beatId)?.room : undefined;
  const preferred = pickSlice(runState, seenRooms, true, skipRoom);
  if (preferred && (preferred.phase.includes('setup') || preferred.phase.includes('rising'))) {
    return preferred;
  }
  const open = pickSlice(runState, seenRooms, false, skipRoom);
  if (open && open.phase.includes('rising')) return open;
  return preferred ?? open;
}

/**
 * @param {import('../engine/director.js').RunState} runState
 * @param {Set<string>} seenRooms
 * @param {boolean} unseenCombatOnly
 * @param {string | undefined} skipRoom
 * @returns {SliceBeat | null}
 */
function pickSlice(runState, seenRooms, unseenCombatOnly, skipRoom) {
  const beats = SLICE_BEATS.filter((beat) => {
    // The director finds a served climax or resolution by looking the completed
    // id up in this library. Those beats stay even when their room was just played.
    const risingOnly = beat.phase.length === 1 && beat.phase[0] === 'rising';
    if (skipRoom && beat.room === skipRoom && risingOnly) return false;
    if (unseenCombatOnly && beat.type === 'combat' && seenRooms.has(beat.room)) return false;
    return true;
  });
  const chosen = nextBeat(runState, { beats });
  if (!chosen) return null;
  const slice = BY_ID.get(chosen.id);
  if (!slice) throw new Error(`Director returned ${chosen.id}, which is not a slice beat`);
  return slice;
}

for (const beat of [...SLICE_BEATS, MAIDEN_BEAT]) {
  if (!Object.prototype.hasOwnProperty.call(ROOMS, beat.room)) {
    throw new Error(`${beat.id} names an unknown room ${beat.room}`);
  }
  if (!(beat.minMinutes <= beat.typicalMinutes && beat.typicalMinutes <= beat.maxMinutes)) {
    throw new Error(`Bad duration on ${beat.id}`);
  }
  Object.freeze(beat);
}
Object.freeze(SLICE_BEATS);
