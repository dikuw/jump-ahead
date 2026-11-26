import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { DEV_TIME_SCALE } from '../../content/config.js';
import { createClock, readClock, setClockRunning } from './clock.js';

/**
 * Active play runs only while the app is active and the player has not paused.
 * Wall time keeps moving so pauses can be logged.
 */
export function useActiveClock() {
  const [paused, setPausedState] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pausedRef = useRef(false);
  const appActiveRef = useRef(AppState.currentState === 'active');
  const clockRef = useRef(
    setClockRunning(createClock(now), now, appActiveRef.current),
  );

  const apply = useCallback((userPaused, appActive, at) => {
    clockRef.current = setClockRunning(
      clockRef.current,
      at,
      !userPaused && appActive,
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

  const reset = useCallback(() => {
    const at = Date.now();
    pausedRef.current = false;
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
    reset,
    snapshot,
  };
}
