import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeepAwake } from 'expo-keep-awake';

import { DEV_TIME_SCALE } from '../../content/config.js';
import { getBeatById } from '../../engine/beats.js';
import { createRunState, nextBeat, recordBeat } from '../../engine/director.js';
import { applyChoice, createHero, resolutionTone } from '../../game/hero.js';
import { formatClock, roundMinutes } from './format.js';
import { HeroStrip, PathStrip, SceneBanner, TorchBar } from './RunArt.jsx';
import { saveRun } from './logs.js';
import { styles } from './styles.js';
import { stepsForBeat } from './steps.js';
import { useActiveClock } from './useActiveClock.js';

/**
 * @param {{ budget: number, onFinish: (log: object) => void }} props
 */
export function RunScreen({ budget, onFinish }) {
  useKeepAwake('jump-ahead-run', { suppressDeactivateWarnings: true });
  const clock = useActiveClock();
  const session = useRef(null);
  if (!session.current) {
    const seed = Math.floor(Math.random() * 0x100000000) >>> 0;
    const startedAt = new Date().toISOString();
    const state = createRunState(budget, seed);
    const beat = nextBeat(state);
    const hero = createHero(seed);
    session.current = { seed, startedAt, state, beat, hero };
  }

  const [runState, setRunState] = useState(session.current.state);
  const [hero, setHero] = useState(session.current.hero);
  const [beat, setBeat] = useState(session.current.beat);
  const [stepIndex, setStepIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [wrapNote, setWrapNote] = useState(false);
  const [devOpen, setDevOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const forceRef = useRef(false);
  const finishing = useRef(false);
  const markRef = useRef({ active: 0, paused: 0 });
  const entriesRef = useRef(/** @type {object[]} */ ([]));

  const tone = beat && beat.phase.includes('resolution') ? resolutionTone(hero) : null;
  const steps = beat ? stepsForBeat(beat, tone) : [];
  const step = steps[stepIndex];

  function armWrap() {
    if (forceRef.current) return;
    forceRef.current = true;
    setArmed(true);
    setWrapNote(true);
    setRunState((state) => ({ ...state, forceFinale: true }));
  }

  function finishBeat(line) {
    if (!beat || finishing.current) return;
    finishing.current = true;
    const snap = clock.snapshot();
    const actualMinutes = roundMinutes(
      Math.max(0, snap.activeMinutes - markRef.current.active),
    );
    const pausedMinutes = roundMinutes(
      Math.max(0, snap.pausedMinutes - markRef.current.paused),
    );
    const base = forceRef.current ? { ...runState, forceFinale: true } : runState;
    const nextState = recordBeat(base, beat, actualMinutes, pausedMinutes);
    const entry = {
      id: beat.id,
      type: beat.type,
      phase: beat.phase[0] ?? beat.phase.join(','),
      typicalMinutes: beat.typicalMinutes,
      actualMinutes,
      pausedMinutes,
      stepsServed: steps.length,
    };
    const nextEntries = [...entriesRef.current, entry];
    entriesRef.current = nextEntries;
    markRef.current = {
      active: snap.activeMinutes,
      paused: snap.pausedMinutes,
    };

    const upcoming = nextBeat(nextState);
    if (!upcoming) {
      const endSnap = clock.snapshot();
      const log = {
        version: 1,
        startedAt: session.current.startedAt,
        seed: session.current.seed,
        budgetMinutes: budget,
        devTimeScale: DEV_TIME_SCALE,
        invalid: DEV_TIME_SCALE !== 1,
        activeMinutes: roundMinutes(endSnap.activeMinutes),
        wallMinutes: roundMinutes(endSnap.wallMinutes),
        pausedMinutes: roundMinutes(endSnap.pausedMinutes),
        wrapUpUsed: forceRef.current,
        beats: nextEntries,
        paceFactorFinal: nextState.paceFactor,
        feedback: {
          feltComplete: null,
          endingCame: null,
          pacing: null,
          note: '',
        },
      };
      saveRun(log).finally(() => onFinish(log));
      return;
    }

    setRunState(nextState);
    setBeat(upcoming);
    setStepIndex(0);
    setResult(line ?? null);
    setWrapNote(false);
    finishing.current = false;
  }

  function onChoice(choice) {
    const applied = applyChoice(hero, choice.outcome);
    setHero(applied.hero);
    const line = applied.line ?? choice.result ?? null;
    if (stepIndex < steps.length - 1) {
      setResult(line);
      setStepIndex(stepIndex + 1);
      return;
    }
    finishBeat(line);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topBar}>
        <TorchBar
          fuel={
            budget > 0
              ? Math.max(0, budget - clock.activeMinutes) / budget
              : 0
          }
          activeMinutes={clock.activeMinutes}
          budget={budget}
          onPause={() => clock.setPaused(true)}
          onLongPress={() => setDevOpen((open) => !open)}
        />
        {devOpen ? (
          <View style={styles.dev}>
            <Text style={styles.muted}>seed {session.current.seed}</Text>
            <Text style={styles.muted}>
              paceFactor {runState.paceFactor.toFixed(2)}
            </Text>
            <Text style={styles.muted}>
              phase {beat ? beat.phase.join(', ') : '—'}
            </Text>
            <Text style={styles.muted}>
              hp {hero.hp}
              {tone ? ` · ${tone}` : ''}
            </Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}>
        {beat ? <SceneBanner beat={beat} wounded={hero.hp <= 0} /> : null}
        <PathStrip
          completed={runState.completed
            .map((entry) => getBeatById(entry.beatId))
            .filter((entry) => entry != null)}
          current={beat}
        />
        <HeroStrip hero={hero} />
        {result ? <Text style={styles.result}>{result}</Text> : null}
        <Text style={styles.body}>{step ? step.text : 'No scene.'}</Text>
        <View style={styles.choices}>
          {(step?.choices ?? []).map((choice) => (
            <Pressable
              key={choice.label}
              accessibilityRole="button"
              onPress={() => onChoice(choice)}
              style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonSelected,
              ]}>
              <Text style={styles.buttonText}>{choice.label}</Text>
              {choice.outcome === 'risky' ? (
                <Text style={styles.risky}>Risky</Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {wrapNote ? (
        <Text style={styles.note}>Wrapping up after this scene.</Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={armWrap}
        disabled={armed}
        style={styles.wrap}>
        <Text style={styles.wrapText}>{armed ? 'Wrapping up' : 'Wrap it up'}</Text>
      </Pressable>

      {clock.paused ? (
        <View style={styles.overlay}>
          <Text style={styles.title}>Paused</Text>
          <Text style={styles.clock}>{formatClock(clock.activeMinutes)}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => clock.setPaused(false)}
            style={({ pressed }) => [
              styles.button,
              styles.buttonLarge,
              pressed && styles.buttonSelected,
            ]}>
            <Text style={[styles.buttonText, styles.buttonTextLarge]}>Resume</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
