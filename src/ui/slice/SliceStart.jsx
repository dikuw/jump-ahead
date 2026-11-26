import { Pressable, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SLICE_BUDGETS } from '../../../game/constants.js';
import { styles } from '../styles.js';

/**
 * Two budgets. 5 minutes is first and is the one acceptance is judged on.
 * @param {{ onStart: (minutes: number) => void }} props
 */
export function SliceStart({ onStart }) {
  return (
    <SafeAreaView style={[styles.screen, styles.grow, { justifyContent: 'center', gap: 12 }]}>
      {SLICE_BUDGETS.map((minutes) => (
        <Pressable
          key={minutes}
          accessibilityRole="button"
          onPress={() => onStart(minutes)}
          style={({ pressed }) => [
            styles.button,
            styles.buttonLarge,
            pressed && styles.buttonSelected,
          ]}>
          <Text style={[styles.buttonText, styles.buttonTextLarge]}>{minutes} min</Text>
        </Pressable>
      ))}
    </SafeAreaView>
  );
}
