import { useRef, useState } from 'react';
import { PanResponder, PixelRatio, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { palette } from '../../../content/palette.js';
import { TILE } from '../../../game/constants.js';
import { styles } from '../styles.js';
import { BUDGET_STEPS } from './resume.js';
import { TileImage, spriteSource } from './sprites.jsx';

/** 12 times the 16px source, which is 2 times the shipped 6x blit. */
const HERO_SCALE = 12;
const THUMB = 48;

/**
 * Shown when a slice run is not waiting in storage.
 * @param {{ onStart: (minutes: number) => void }} props
 */
export function SliceStart({ onStart }) {
  const [minutes, setMinutes] = useState(10);
  const pixelRatio = PixelRatio.get();
  const heroSize = (TILE * HERO_SCALE) / pixelRatio;

  return (
    <SafeAreaView style={[styles.screen, { flex: 1, backgroundColor: palette.ui.background }]}>
      <Text style={[styles.title, { color: palette.ui.text }]}>Jump Ahead</Text>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <TileImage source={spriteSource('hero_down', 6)} size={heroSize} />
      </View>
      <Text
        style={{
          color: palette.ui.text,
          fontSize: 22,
          textAlign: 'center',
          marginBottom: 12,
        }}>
        {`${minutes} min`}
      </Text>
      <BudgetSlider minutes={minutes} onChange={setMinutes} />
      <Pressable
        accessibilityRole="button"
        onPress={() => onStart(minutes)}
        style={({ pressed }) => [
          styles.button,
          styles.buttonLarge,
          { backgroundColor: pressed ? palette.ui.buttonPressed : palette.ui.button, marginTop: 20, marginBottom: 12 },
        ]}>
        <Text style={[styles.buttonText, styles.buttonTextLarge, { color: palette.ui.text }]}>Begin</Text>
      </Pressable>
    </SafeAreaView>
  );
}

/**
 * Five-minute steps from 5 to 30. The track is the touch target.
 * @param {{ minutes: number, onChange: (minutes: number) => void }} props
 */
function BudgetSlider({ minutes, onChange }) {
  const widthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [width, setWidth] = useState(0);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (event) => {
        onChangeRef.current(minutesFromX(event.nativeEvent.locationX, widthRef.current));
      },
      onPanResponderMove: (event) => {
        onChangeRef.current(minutesFromX(event.nativeEvent.locationX, widthRef.current));
      },
    }),
  ).current;
  const index = Math.max(0, BUDGET_STEPS.indexOf(minutes));
  const travel = Math.max(0, width - THUMB);
  const left = BUDGET_STEPS.length <= 1 ? 0 : (index / (BUDGET_STEPS.length - 1)) * travel;

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={`${minutes} min`}
      {...responder.panHandlers}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        widthRef.current = next;
        setWidth(next);
      }}
      style={{ height: THUMB, justifyContent: 'center' }}>
      <View
        pointerEvents="none"
        style={{ height: 12, borderRadius: 6, backgroundColor: palette.ui.muted }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left,
          width: THUMB,
          height: THUMB,
          borderRadius: THUMB / 2,
          backgroundColor: palette.ui.text,
        }}
      />
    </View>
  );
}

/**
 * @param {number} x
 * @param {number} width
 */
function minutesFromX(x, width) {
  if (!(width > 0)) return 10;
  const ratio = Math.min(1, Math.max(0, x / width));
  const index = Math.round(ratio * (BUDGET_STEPS.length - 1));
  return BUDGET_STEPS[index] ?? 10;
}
