import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';

import { finishTitle } from '../../game/maiden.js';
import { formatClock } from './format.js';
import { saveRun } from './logs.js';
import { styles } from './styles.js';

const ENDING = ['too early', 'right', 'too late'];
const PACING = ['dragged', 'right', 'rushed'];

/**
 * @param {{ log: object, onChange: (log: object) => void, onAgain: () => void }} props
 */
export function EndScreen({ log, onChange, onAgain }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const latest = useRef(log);
  latest.current = log;
  const feedback = log.feedback ?? {
    feltComplete: null,
    endingCame: null,
    pacing: null,
    note: '',
  };

  async function update(patch) {
    const current = latest.current;
    const next = {
      ...current,
      feedback: { ...current.feedback, ...patch },
    };
    latest.current = next;
    onChange(next);
    await saveRun(next);
  }

  function withNote(note) {
    const current = latest.current;
    return {
      ...current,
      feedback: { ...current.feedback, note },
    };
  }

  async function copyLog() {
    const current = latest.current;
    await saveRun(current);
    try {
      await Clipboard.setStringAsync(JSON.stringify(current, null, 2));
      setCopyError(false);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={styles.title}>{finishTitle(log)}</Text>
          {log.flawless_boss ? <Text style={styles.result}>Flawless boss</Text> : null}
          {log.invalid ? (
            <Text style={styles.warn}>
              Invalid log. DEV_TIME_SCALE is {log.devTimeScale}, and a real
              playtest needs 1.
            </Text>
          ) : null}
          <View style={styles.summary}>
            <Summary label="Budget" value={`${log.budgetMinutes} min`} />
            <Summary label="Active" value={formatClock(log.activeMinutes)} />
            <Summary label="Wall" value={formatClock(log.wallMinutes)} />
            <Summary label="Paused" value={formatClock(log.pausedMinutes)} />
            <Summary label="Beats" value={String(log.beats.length)} />
            <Summary label="Wrap-up" value={log.wrapUpUsed ? 'Yes' : 'No'} />
            {typeof log.potions_found === 'number' ? (
              <Summary label="Potions found" value={String(log.potions_found)} />
            ) : null}
            {typeof log.potions_used === 'number' ? (
              <Summary label="Potions used" value={String(log.potions_used)} />
            ) : null}
            {typeof log.hearts_picked_up === 'number' ? (
              <Summary label="Hearts picked up" value={String(log.hearts_picked_up)} />
            ) : null}
            {typeof log.archivists_killed === 'number' ? (
              <Summary label="Archivists killed" value={String(log.archivists_killed)} />
            ) : null}
            {typeof log.ink_hits_taken === 'number' ? (
              <Summary label="Ink hits" value={String(log.ink_hits_taken)} />
            ) : null}
          </View>

          {log.beats.map((beat, index) => (
            <View key={`${beat.id}-${index}`} style={styles.row}>
              <Text style={styles.rowText}>
                {beat.id}
                {'\n'}
                <Text style={styles.muted}>
                  {beat.type} · {Number(beat.typicalMinutes).toFixed(1)} min
                </Text>
              </Text>
              <Text style={styles.rowText}>{formatClock(beat.actualMinutes)}</Text>
            </View>
          ))}

          <View style={styles.feedback}>
            <Text style={styles.label}>Felt complete</Text>
            <View style={styles.choiceRow}>
              {[1, 2, 3, 4, 5].map((score) => (
                <Pressable
                  key={score}
                  accessibilityRole="button"
                  onPress={() => update({ feltComplete: score })}
                  style={[
                    styles.chip,
                    feedback.feltComplete === score && styles.buttonSelected,
                  ]}>
                  <Text style={styles.buttonText}>{score}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Ending came</Text>
            <View style={styles.choiceRow}>
              {ENDING.map((choice) => (
                <Pressable
                  key={choice}
                  accessibilityRole="button"
                  onPress={() => update({ endingCame: choice })}
                  style={[
                    styles.chip,
                    feedback.endingCame === choice && styles.buttonSelected,
                  ]}>
                  <Text style={styles.buttonText}>{choice}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Pacing</Text>
            <View style={styles.choiceRow}>
              {PACING.map((choice) => (
                <Pressable
                  key={choice}
                  accessibilityRole="button"
                  onPress={() => update({ pacing: choice })}
                  style={[
                    styles.chip,
                    feedback.pacing === choice && styles.buttonSelected,
                  ]}>
                  <Text style={styles.buttonText}>{choice}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={feedback.note}
              onChangeText={(note) => {
                const next = withNote(note);
                latest.current = next;
                onChange(next);
              }}
              onEndEditing={() => saveRun(latest.current)}
              placeholder="Optional note"
              placeholderTextColor="#7C766C"
              multiline
              style={styles.input}
            />
          </View>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={copyLog}
              style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
              <Text style={styles.buttonText}>
                {copied ? 'Copied' : copyError ? 'Copy failed' : 'Copy log'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => saveRun(latest.current).finally(onAgain)}
              style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
              <Text style={styles.buttonText}>Play again</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * @param {{ label: string, value: string }} props
 */
function Summary({ label, value }) {
  return (
    <View style={styles.row}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.rowText}>{value}</Text>
    </View>
  );
}
