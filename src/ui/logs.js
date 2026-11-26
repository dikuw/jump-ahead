import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'jump-ahead.runs.v1';

/**
 * @returns {Promise<object[]>}
 */
export async function loadRuns() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * @param {object} log
 * @returns {Promise<object[]>}
 */
export async function saveRun(log) {
  const runs = await loadRuns();
  const index = runs.findIndex(
    (item) =>
      item &&
      /** @type {{ startedAt?: string, seed?: number }} */ (item).startedAt ===
        /** @type {{ startedAt?: string }} */ (log).startedAt &&
      /** @type {{ seed?: number }} */ (item).seed ===
        /** @type {{ seed?: number }} */ (log).seed,
  );
  if (index >= 0) runs[index] = log;
  else runs.push(log);
  await AsyncStorage.setItem(KEY, JSON.stringify(runs));
  return runs;
}
