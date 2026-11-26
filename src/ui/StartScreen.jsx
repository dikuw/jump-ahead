import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';

import { ART_CREDIT } from '../../content/art.js';
import { SUPPORTED_BUDGETS } from '../../content/config.js';
import { loadRuns } from './logs.js';
import { styles } from './styles.js';

/**
 * @param {{ saved: number, onStart: (minutes: number) => void, onSlice?: () => void }} props
 */
export function StartScreen({ saved, onStart, onSlice }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  async function copyAll() {
    const runs = await loadRuns();
    try {
      await Clipboard.setStringAsync(JSON.stringify(runs, null, 2));
      setCopyError(false);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.grow}>
        <Text style={styles.title}>Jump Ahead</Text>
        {SUPPORTED_BUDGETS.map((minutes) => (
          <Pressable
            key={minutes}
            accessibilityRole="button"
            onPress={() => onStart(minutes)}
            style={({ pressed }) => [
              styles.button,
              styles.buttonLarge,
              pressed && styles.buttonSelected,
            ]}>
            <Text style={[styles.buttonText, styles.buttonTextLarge]}>
              {minutes} min
            </Text>
          </Pressable>
        ))}
        {__DEV__ ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onStart(5)}
            style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
            <Text style={styles.buttonText}>5 min</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.footer}>
        <Text style={styles.credit}>{ART_CREDIT}</Text>
        <Text style={styles.muted}>
          {saved} {saved === 1 ? 'run' : 'runs'} saved
          {copied ? '  ·  Copied' : ''}
          {copyError ? '  ·  Copy failed' : ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={copyAll}
          style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
          <Text style={styles.buttonText}>Copy all logs</Text>
        </Pressable>
        {onSlice ? (
          <Pressable
            accessibilityRole="button"
            onPress={onSlice}
            style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
            <Text style={styles.buttonText}>Zelda slice</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
