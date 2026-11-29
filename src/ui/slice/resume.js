import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  BUDGET_STEPS,
  SLICE_RESUME_VERSION,
  createSliceSave,
  parseSliceResume,
} from '../../../game/sliceSave.js';

export { BUDGET_STEPS, SLICE_RESUME_VERSION, parseSliceResume };

const KEY = 'jump-ahead.slice.v1';

const save = createSliceSave({
  get: () => AsyncStorage.getItem(KEY),
  set: (body) => AsyncStorage.setItem(KEY, body),
  remove: () => AsyncStorage.removeItem(KEY),
});

export function loadSliceResume() {
  return save.load();
}

/**
 * @param {object} data
 */
export function writeSliceResume(data) {
  return save.write(data);
}

export function clearSliceResume() {
  return save.clear();
}

/** Quit. Later writes in this session do not put the run back. */
export function abandonSliceRun() {
  return save.abandon();
}

/** A new run from the start screen may save again. */
export function allowSliceResume() {
  save.allow();
}
