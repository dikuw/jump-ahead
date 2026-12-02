import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { DEV_TIME_SCALE } from '../../content/config.js';
import { createClock, readClock, setClockRunning } from './clock.js';

/**
 * @typedef {{ paused?: boolean, activeMinutes: number, pausedMinutes: number }} ClockSeed
 */

/**
 * Active play runs only while the app is active and the player has not paused.
 * Wall time keeps moving so pauses can be logged.
 * A seed continues a saved run. Without one, the clock starts at zero.
 * @param {ClockSeed | null} [initial]
 */
export function useActiveClock(initial = null) {
  const [paused, setPausedState] = useState(initial?.paused === true);
  const [now, setNow] = useState(() => Date.now());
  const pausedRef = useRef(initial?.paused === true);
  const heldRef = useRef(false);
  const appActiveRef = useRef(AppState.currentState === 'active');
  const clockRef = useRef(
    initial
      ? clockFromSaved(initial, now, pausedRef.current, appActiveRef.current)
      : setClockRunning(createClock(now), now, appActiveRef.current),
  );

  const apply = useCallback((userPaused, appActive, at) => {
    clockRef.current = setClockRunning(
      clockRef.current,
      at,
      !userPaused && !heldRef.current && appActive,
    );
    setNow(at);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const active = next === 'active';
      appActiveRef.current = active;
      apply(pausedRef.current, active, Date.now());
    });
    return () => subscription.remove();
  }, [apply]);

  const setPaused = useCallback(
    (value) => {
      pausedRef.current = value;
      setPausedState(value);
      apply(value, appActiveRef.current, Date.now());
    },
    [apply],
  );

  const setHeld = useCallback(
    (value) => {
      if (heldRef.current === value) return;
      heldRef.current = value;
      apply(pausedRef.current, appActiveRef.current, Date.now());
    },
    [apply],
  );

  const reset = useCallback(() => {
    const at = Date.now();
    pausedRef.current = false;
    heldRef.current = false;
    setPausedState(false);
    clockRef.current = setClockRunning(createClock(at), at, appActiveRef.current);
    setNow(at);
  }, []);

  const snapshot = useCallback(
    () => readClock(clockRef.current, Date.now(), DEV_TIME_SCALE),
    [],
  );

  return {
    ...readClock(clockRef.current, now, DEV_TIME_SCALE),
    paused,
    setPaused,
    setHeld,
    reset,
    snapshot,
  };
}

/**
 * Saved minutes are the scaled values the HUD shows.
 * @param {ClockSeed} initial
 * @param {number} now
 * @param {boolean} userPaused
 * @param {boolean} appActive
 */
function clockFromSaved(initial, now, userPaused, appActive) {
  const scale = DEV_TIME_SCALE > 0 ? DEV_TIME_SCALE : 1;
  const activeMs = (Math.max(0, initial.activeMinutes) * 60000) / scale;
  const pausedMs = Math.max(0, initial.pausedMinutes) * 60000;
  const running = !userPaused && appActive;
  return {
    wallStart: now - activeMs - pausedMs,
    accumulated: activeMs,
    segmentStart: running ? now : null,
  };
}
