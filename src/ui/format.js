/**
 * @param {number} minutes
 * @returns {string}
 */
export function formatClock(minutes) {
  const totalSeconds = Math.max(0, Math.round(minutes * 60));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * @param {number} minutes
 * @returns {number}
 */
export function roundMinutes(minutes) {
  return Math.round(minutes * 1000) / 1000;
}
