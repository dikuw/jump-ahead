import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { EndScreen } from '../ui/EndScreen.jsx';
import { loadRuns } from '../ui/logs.js';
import { RunScreen } from '../ui/RunScreen.jsx';
import { SliceScreen } from '../ui/slice/SliceScreen.jsx';
import { SliceStart } from '../ui/slice/SliceStart.jsx';
import { StartScreen } from '../ui/StartScreen.jsx';

export default function App() {
  const [mode, setMode] = useState('text');
  const [screen, setScreen] = useState('start');
  const [budget, setBudget] = useState(15);
  const [saved, setSaved] = useState(0);
  const [log, setLog] = useState(/** @type {object | null} */ (null));
  const [sliceBudget, setSliceBudget] = useState(/** @type {number | null} */ (null));
  const [sliceLog, setSliceLog] = useState(/** @type {object | null} */ (null));

  const refresh = useCallback(async () => {
    const runs = await loadRuns();
    setSaved(runs.length);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (mode === 'slice') {
    if (sliceLog) {
      return (
        <View style={{ flex: 1, backgroundColor: '#141311' }}>
          <EndScreen
            log={sliceLog}
            onChange={setSliceLog}
            onAgain={() => {
              setSliceLog(null);
              setSliceBudget(null);
              refresh();
            }}
          />
        </View>
      );
    }
    if (sliceBudget == null) {
      return (
        <View style={{ flex: 1, backgroundColor: '#141311' }}>
          <SliceStart onStart={setSliceBudget} />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: '#141311' }}>
        <SliceScreen
          budget={sliceBudget}
          onText={() => {
            setMode('text');
            setSliceBudget(null);
          }}
          onFinish={(nextLog) => {
            setSliceLog(nextLog);
            refresh();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#141311' }}>
      {screen === 'start' ? (
        <StartScreen
          saved={saved}
          onSlice={() => setMode('slice')}
          onStart={(minutes) => {
            setBudget(minutes);
            setScreen('run');
          }}
        />
      ) : null}
      {screen === 'run' ? (
        <RunScreen
          budget={budget}
          onFinish={(nextLog) => {
            setLog(nextLog);
            setScreen('end');
            refresh();
          }}
        />
      ) : null}
      {screen === 'end' && log ? (
        <EndScreen
          log={log}
          onChange={setLog}
          onAgain={() => {
            setLog(null);
            setScreen('start');
            refresh();
          }}
        />
      ) : null}
    </View>
  );
}
