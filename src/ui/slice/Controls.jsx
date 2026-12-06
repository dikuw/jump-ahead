import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { stickVector } from '../../../game/input.js';
import { colors, styles } from '../styles.js';

/** 20% larger than the original 132-point base and 28-point knob. */
const PAD = 158;
const RADIUS = PAD / 2;
const BUTTON = 64;
const KNOB = 34;
const KNOB_LIMIT = RADIUS - KNOB / 2;
const CROSS = 10;
const CROSS_SPAN = PAD - 44;

/**
 * One analog pad, plus A and B as their own gesture handlers.
 * The React Native responder system allows only one responder, so the old
 * onStartShouldSetResponder pad kept a second finger on A from starting.
 * These handlers are marked simultaneous so the sword can swing while the
 * pad is held. B opens a chest or a sign on press, and a campfire fills while B is held.
 * @param {{
 *   onMove: (vector: { x: number, y: number }) => void,
 *   onAttack: () => void,
 *   onInteract: () => void,
 *   onInteractHeld: (held: boolean) => void,
 *   suspended?: boolean,
 * }} props
 */
export function SliceControls({ onMove, onAttack, onInteract, onInteractHeld, suspended = false }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [held, setHeld] = useState(false);
  const onMoveRef = useRef(onMove);
  const onAttackRef = useRef(onAttack);
  const onInteractRef = useRef(onInteract);
  const onInteractHeldRef = useRef(onInteractHeld);
  const suspendedRef = useRef(suspended);
  onMoveRef.current = onMove;
  onAttackRef.current = onAttack;
  onInteractRef.current = onInteract;
  onInteractHeldRef.current = onInteractHeld;
  suspendedRef.current = suspended;

  const aimRef = useRef(/** @type {(x: number, y: number) => void} */ (() => {}));
  const releaseRef = useRef(() => {});
  aimRef.current = (x, y) => {
    if (suspendedRef.current) {
      releaseRef.current();
      return;
    }
    const dx = x - RADIUS;
    const dy = y - RADIUS;
    setHeld(true);
    setKnob(clampKnob(dx, dy));
    onMoveRef.current(stickVector(dx, dy, RADIUS));
  };
  releaseRef.current = () => {
    setHeld(false);
    setKnob({ x: 0, y: 0 });
    onMoveRef.current({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (suspended) releaseRef.current();
  }, [suspended]);

  const pad = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .maxPointers(1)
        .onBegin((event) => aimRef.current(event.x, event.y))
        .onUpdate((event) => aimRef.current(event.x, event.y))
        .onFinalize(() => releaseRef.current()),
    [],
  );

  return (
    <View
      style={{
        width: '100%',
        paddingHorizontal: 16,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
      }}>
      <GestureDetector gesture={pad}>
        <View
          accessibilityRole="button"
          accessibilityLabel="Move"
          collapsable={false}
          style={{
            width: PAD,
            height: PAD,
            borderRadius: 28,
            backgroundColor: held ? colors.selected : colors.button,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', width: CROSS, height: CROSS_SPAN, borderRadius: 4, backgroundColor: '#141311' }}
          />
          <View
            pointerEvents="none"
            style={{ position: 'absolute', width: CROSS_SPAN, height: CROSS, borderRadius: 4, backgroundColor: '#141311' }}
          />
          <View
            pointerEvents="none"
            style={{
              width: KNOB,
              height: KNOB,
              borderRadius: KNOB / 2,
              backgroundColor: colors.text,
              transform: [{ translateX: knob.x }, { translateY: knob.y }],
            }}
          />
        </View>
      </GestureDetector>
      <View style={{ width: BUTTON + 52, height: BUTTON + 52 }}>
        <ActionButton
          label="A"
          style={{ position: 'absolute', top: 0, right: 0 }}
          simultaneousWith={pad}
          onPress={() => onAttackRef.current()}
          suspendedRef={suspendedRef}
        />
        <ActionButton
          label="B"
          style={{ position: 'absolute', left: 0, bottom: 0 }}
          simultaneousWith={pad}
          onPress={() => onInteractRef.current()}
          onRelease={() => onInteractHeldRef.current(false)}
          onHold={() => onInteractHeldRef.current(true)}
          suspendedRef={suspendedRef}
        />
      </View>
    </View>
  );
}

/**
 * @param {{
 *   label: string,
 *   style: object,
 *   onPress: () => void,
 *   onHold?: () => void,
 *   onRelease?: () => void,
 *   simultaneousWith: ReturnType<typeof Gesture.Pan>,
 *   suspendedRef: { current: boolean },
 * }} props
 */
function ActionButton({ label, style, onPress, onHold, onRelease, simultaneousWith, suspendedRef }) {
  const [down, setDown] = useState(false);
  const onPressRef = useRef(onPress);
  const onHoldRef = useRef(onHold);
  const onReleaseRef = useRef(onRelease);
  onPressRef.current = onPress;
  onHoldRef.current = onHold;
  onReleaseRef.current = onRelease;
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .maxPointers(1)
        .simultaneousWithExternalGesture(simultaneousWith)
        .onBegin(() => {
          if (suspendedRef.current) return;
          setDown(true);
          onPressRef.current();
          onHoldRef.current?.();
        })
        .onFinalize(() => {
          setDown(false);
          onReleaseRef.current?.();
        }),
    [simultaneousWith],
  );
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityRole="button"
        accessibilityLabel={label}
        collapsable={false}
        style={[
          style,
          {
            width: BUTTON,
            height: BUTTON,
            borderRadius: BUTTON / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: down ? colors.selected : colors.button,
          },
        ]}>
        <Text style={styles.buttonText}>{label}</Text>
      </View>
    </GestureDetector>
  );
}

/**
 * Keep the knob inside the pad, on the touch itself.
 * @param {number} dx
 * @param {number} dy
 */
function clampKnob(dx, dy) {
  const dist = Math.hypot(dx, dy);
  if (dist <= KNOB_LIMIT || dist === 0) return { x: dx, y: dy };
  const scale = KNOB_LIMIT / dist;
  return { x: dx * scale, y: dy * scale };
}
