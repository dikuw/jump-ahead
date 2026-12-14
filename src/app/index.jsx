import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { EndScreen } from '../ui/EndScreen.jsx';
import { loadRuns } from '../ui/logs.js';
import { RunScreen } from '../ui/RunScreen.jsx';
import { OverworldScreen } from '../ui/slice/OverworldScreen.jsx';
import { SliceScreen } from '../ui/slice/SliceScreen.jsx';
import { SliceStart } from '../ui/slice/SliceStart.jsx';
import { sliceLaunch } from '../../game/sliceSave.js';
import { abandonSliceRun, allowSliceResume, loadSliceResume } from '../ui/slice/resume.js';
import { StartScreen } from '../ui/StartScreen.jsx';

export default function App() {
  const [mode, setMode] = useState('slice');
  const [screen, setScreen] = useState('start');
  const [budget, setBudget] = useState(15);
  const [saved, setSaved] = useState(0);
  const [log, setLog] = useState(/** @type {object | null} */ (null));
  const [sliceBudget, setSliceBudget] = useState(/** @type {number | null} */ (null));
  const [sliceLog, setSliceLog] = useState(/** @type {object | null} */ (null));
  const [sliceChecking, setSliceChecking] = useState(true);
  const [resume, setResume] = useState(/** @type {Record<string, any> | null} */ (null));
  const [handoff, setHandoff] = useState(/** @type {Record<string, any> | null} */ (null));
  const [returned, setReturned] = useState(/** @type {Record<string, any> | null} */ (null));

  const refresh = useCallback(async () => {
    const runs = await loadRuns();
    setSaved(runs.length);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (mode !== 'slice' || sliceLog || sliceBudget != null) return undefined;
    let cancel = false;
    setSliceChecking(true);
    loadSliceResume().then((savedRun) => {
      if (cancel) return;
      if (savedRun) {
        setResume(savedRun);
        setSliceBudget(/** @type {number} */ (savedRun.budget));
      } else {
        setResume(null);
      }
      setSliceChecking(false);
    });
    return () => {
      cancel = true;
    };
  }, [mode, sliceBudget, sliceLog]);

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
              setResume(null);
              setHandoff(null);
              setReturned(null);
              setSliceChecking(true);
              refresh();
            }}
          />
        </View>
      );
    }
    if (sliceChecking || sliceBudget == null) {
      return (
        <View style={{ flex: 1, backgroundColor: '#141311' }}>
          {sliceChecking ? null : (
            <SliceStart
              onStart={(minutes) => {
                allowSliceResume();
                setResume(null);
                setSliceBudget(minutes);
              }}
            />
          )}
        </View>
      );
    }
    const launch = sliceLaunch(resume);
    const quit = () => {
      void abandonSliceRun().then(() => {
        setMode('slice');
        setSliceBudget(null);
        setResume(null);
        setHandoff(null);
        setReturned(null);
        setSliceLog(null);
        setSliceChecking(false);
      });
    };
    if (handoff || launch === 'dungeon') {
      return (
        <View style={{ flex: 1, backgroundColor: '#141311' }}>
          <SliceScreen
            budget={sliceBudget}
            resume={launch === 'dungeon' ? resume : null}
            handoff={handoff}
            onQuit={quit}
            onLeave={(next) => {
              setHandoff(null);
              setReturned(next);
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
        <OverworldScreen
          budget={sliceBudget}
          resume={returned ?? (launch === 'overworld' ? resume : null)}
          onQuit={quit}
          onEnter={(next) => {
            setResume(null);
            setReturned(null);
            setHandoff(next);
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
