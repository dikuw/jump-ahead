import { createAudioPlayer, preload, setAudioModeAsync } from 'expo-audio';

import { SFX_VOLUME, SOUND_FILES, heroHurtAllowed } from '../../content/sounds.js';

/**
 * Four players per sound, so a new swing can start while an older one is still going.
 * One player cannot overlap itself.
 */
const POOL = 4;

const SOURCES = {
  sword_swing: require('../../assets/sounds/sword_swing.wav'),
  monk_death: require('../../assets/sounds/monk_death.wav'),
  archivist_death: require('../../assets/sounds/archivist_death.wav'),
  warden_death: require('../../assets/sounds/warden_death.wav'),
  bear_death: require('../../assets/sounds/bear_death.wav'),
  lizard_death: require('../../assets/sounds/lizard_death.wav'),
  spider_death: require('../../assets/sounds/spider_death.wav'),
  hero_hurt: require('../../assets/sounds/hero_hurt.wav'),
  hero_death: require('../../assets/sounds/hero_death.wav'),
  heart_pickup: require('../../assets/sounds/heart_pickup.wav'),
  heart_container: require('../../assets/sounds/heart_container.wav'),
  door_open: require('../../assets/sounds/door_open.wav'),
  potion_pickup: require('../../assets/sounds/potion_pickup.wav'),
  potion_drink: require('../../assets/sounds/potion_drink.wav'),
};

for (const source of Object.values(SOURCES)) preload(source);

setAudioModeAsync({
  playsInSilentMode: false,
  interruptionMode: 'mixWithOthers',
  shouldPlayInBackground: false,
}).catch(() => {});

/** @type {Record<string, import('expo-audio').AudioPlayer[]>} */
const pools = {};
/** @type {Record<string, number>} */
const cursors = {};

for (const [id, source] of Object.entries(SOURCES)) {
  pools[id] = Array.from({ length: POOL }, () => {
    const player = createAudioPlayer(source);
    player.volume = SFX_VOLUME;
    return player;
  });
  cursors[id] = 0;
}

let paused = false;
let backgrounded = false;
let lastHeroHurtMs = Number.NEGATIVE_INFINITY;

/** Pause blocks new sounds. It does not cut one that already started. */
export function setSoundPaused(value) {
  paused = value;
}

/** A real background cuts anything still playing and blocks new sounds. */
export function setSoundBackground(value) {
  backgrounded = value;
  if (value) stopSounds();
}

/** Inactive and unknown still count as on screen. Only background mutes. */
export function soundAppState(state) {
  setSoundBackground(state === 'background');
}

export function stopSounds() {
  for (const list of Object.values(pools)) {
    for (const player of list) {
      try {
        player.pause();
      } catch {
        /* already released */
      }
    }
  }
}

/**
 * @param {string} id
 */
export function playSound(id) {
  if (paused || backgrounded) return;
  if (!Object.hasOwn(SOUND_FILES, id)) return;
  if (id === 'hero_hurt') {
    const now = Date.now();
    if (!heroHurtAllowed(now, lastHeroHurtMs)) return;
    lastHeroHurtMs = now;
  }
  const list = pools[id];
  if (!list || list.length === 0) return;
  const cursor = cursors[id] ?? 0;
  cursors[id] = cursor + 1;
  const player = list[cursor % list.length];
  player.volume = SFX_VOLUME;
  try {
    const sought = player.seekTo(0);
    if (sought && typeof sought.catch === 'function') sought.catch(() => {});
  } catch {
    /* the clip can still play from the start */
  }
  try {
    player.play();
  } catch {
    /* no audio device */
  }
}
