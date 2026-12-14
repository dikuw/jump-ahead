import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, PixelRatio, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { palette } from '../../../content/palette.js';
import { soundIdFor } from '../../../content/sounds.js';
import { bearFrame, bearRearOffset, bearSpawns, bearSwipeFrame, bearSwipeRect } from '../../../game/bear.js';
import { lizardFrame, lizardMouth, lizardSpawns, lizardTonguePixels } from '../../../game/lizard.js';
import { spiderCrouchPx, spiderFrame, spiderLift, spiderSpawns } from '../../../game/spider.js';
import { COLS, ROWS, TILE, playfieldScale } from '../../../game/constants.js';
import { motePlace, moteVisible } from '../../../game/dust.js';
import { HERO_FLASH_SECONDS } from '../../../game/heroDeath.js';
import { normalize } from '../../../game/input.js';
import { advance, createClock } from '../../../game/loop.js';
import { itemsBlocked } from '../../../game/inventory.js';
import { releasedInputs, spritePointFor } from '../../../game/minimap.js';
import {
  beginOverworld,
  dungeon1ReturnTile,
  generateOverworld,
  handoffDirector,
  stepOverworld,
  visibleTiles,
} from '../../../game/overworld.js';
import { START_HEARTS } from '../../../game/sliceHero.js';
import { swordSwingFile } from '../../../game/sword.js';
import { formatClock, roundMinutes } from '../format.js';
import { styles } from '../styles.js';
import { playSound, setSoundPaused, soundAppState } from '../sounds.js';
import { useActiveClock } from '../useActiveClock.js';
import { SliceControls } from './Controls.jsx';
import { DeathGhostView } from './DeathGhost.jsx';
import { ItemsPanel } from './ItemsPanel.jsx';
import { OverworldLayer } from './OverworldLayer.jsx';
import { writeSliceResume, SLICE_RESUME_VERSION } from './resume.js';
import { ClawSwipe, Tongue } from './attacks.jsx';
import { TileImage, bearSprite, heroSprite, lizardSprite, spiderSprite, spriteSource } from './sprites.jsx';

const KEY_TO_DIR = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const WALK_FRAME_SECONDS = 0.125;

const SWORD_TURN = {
  up: '0deg',
  right: '90deg',
  down: '180deg',
  left: '-90deg',
};

const SWORD_SWING = {
  'sword_swing_1.png': require('../../../assets/sprites/sword_swing_1.png'),
  'sword_swing_2.png': require('../../../assets/sprites/sword_swing_2.png'),
  'sword_swing_3.png': require('../../../assets/sprites/sword_swing_3.png'),
};

/**
 * The walk before the dungeon. Same hearts, potions, pause, and clock.
 * @param {{
 *   budget: number,
 *   onQuit: () => void,
 *   onEnter: (handoff: object) => void,
 *   resume?: Record<string, any> | null,
 * }} props
 */
export function OverworldScreen({ budget, onQuit, onEnter, resume = null }) {
  const { width } = useWindowDimensions();
  const pixelRatio = PixelRatio.get();
  const scale = playfieldScale(Math.round(width * pixelRatio));
  const tilePoints = (TILE * scale) / pixelRatio;
  const fieldWidth = tilePoints * COLS;
  const fieldHeight = tilePoints * ROWS;

  const session = useRef(
    /** @type {{ seed: number, startedAt: string, world: import('../../../game/overworld.js').Overworld } | null} */ (
      null
    ),
  );
  if (!session.current) {
    const seed = resume ? /** @type {number} */ (resume.seed) : (Math.floor(Math.random() * 0x100000000) >>> 0);
    const startedAt = resume ? /** @type {string} */ (resume.startedAt) : new Date().toISOString();
    const world = generateOverworld(seed, budget);
    session.current = { seed, startedAt, world };
    logOverworldBears(seed, world);
  }
  const opened = session.current;
  const map = opened.world;

  const [state, setState] = useState(() =>
    beginOverworld(
      map,
      resume
        ? {
            seed: opened.seed,
            hp: resume.hearts,
            potions: resume.potions,
            potionsUsed: resume.potionsUsed,
            screenCol: resume.screenCol,
            screenRow: resume.screenRow,
            x: resume.entryX,
            y: resume.entryY,
            facing: resume.facing,
            killed: Array.isArray(resume.bearsKilled) ? resume.bearsKilled : [],
            lizardsKilled: Array.isArray(resume.lizardsKilled) ? resume.lizardsKilled : [],
            spidersKilled: Array.isArray(resume.spidersKilled) ? resume.spidersKilled : [],
            swordLevel: typeof resume.swordLevel === 'number' ? resume.swordLevel : 1,
            ironChestOpened: resume.ironChestOpened === true,
            gateKey: resume.gateKey === true,
            gateUnlocked: resume.gateUnlocked === true,
            maxHearts: typeof resume.maxHearts === 'number' ? resume.maxHearts : undefined,
            heartOverworld: resume.heartOverworld === true,
          }
        : { seed: opened.seed },
    ),
  );
  const liveReturn = resume?.live === true;
  const active = useActiveClock(
    resume
      ? {
          paused: !liveReturn,
          activeMinutes: /** @type {number} */ (resume.activeMinutes),
          pausedMinutes: /** @type {number} */ (resume.pausedMinutes),
        }
      : null,
  );
  const stateRef = useRef(state);
  const visitedRef = useRef(
    new Set(resume && Array.isArray(resume.screensVisited) ? resume.screensVisited : [`${map.start.col},${map.start.row}`]),
  );
  const wrapUsedRef = useRef(resume?.wrapUp === true);
  const pausedRef = useRef(resume != null && resume.live !== true);
  const itemsRef = useRef(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const ironFoundRef = useRef(
    resume && typeof resume.ironFoundMinutes === 'number' ? resume.ironFoundMinutes : null,
  );
  const dungeon1Ref = useRef(resume && resume.dungeon1 && typeof resume.dungeon1 === 'object' ? resume.dungeon1 : null);
  const gateUnlockedAtRef = useRef(
    resume && typeof resume.gateUnlockedAt === 'number' ? resume.gateUnlockedAt : null,
  );
  const enteredRef = useRef(false);
  const persistRef = useRef(() => {});
  const onEnterRef = useRef(onEnter);
  const snapshotRef = useRef(active.snapshot);
  onEnterRef.current = onEnter;
  snapshotRef.current = active.snapshot;
  const moveRef = useRef(/** @type {{ x: number, y: number } | null} */ ({ x: 0, y: 0 }));
  const walkRef = useRef(0);
  const walkFrameRef = useRef(0);
  const [walkFrame, setWalkFrame] = useState(0);
  const attackRef = useRef(false);
  const potionRef = useRef(false);
  const interactRef = useRef(false);
  const dismissRef = useRef(false);
  const holdClockRef = useRef(active.setHeld);
  holdClockRef.current = active.setHeld;
  const appActiveRef = useRef(AppState.currentState !== 'background');
  const orderRef = useRef(/** @type {string[]} */ ([]));

  const setMove = useCallback((vector) => {
    if (itemsRef.current) {
      moveRef.current = { x: 0, y: 0 };
      return;
    }
    moveRef.current = vector;
  }, []);

  const dropHeldInputs = useCallback(() => {
    const dropped = releasedInputs();
    moveRef.current = dropped.move;
    attackRef.current = dropped.attack;
    interactRef.current = dropped.interact;
    potionRef.current = dropped.usePotion;
    dismissRef.current = dropped.dismiss;
    orderRef.current = [];
  }, []);

  const closeItems = useCallback(() => {
    if (!itemsRef.current) return;
    dropHeldInputs();
    itemsRef.current = false;
    setItemsOpen(false);
    if (!pausedRef.current && stateRef.current.phase !== 'dying') active.setPaused(false);
    setSoundPaused(pausedRef.current);
  }, [active.setPaused, dropHeldInputs]);

  const openItems = useCallback(() => {
    const current = stateRef.current;
    if (
      itemsBlocked({
        text: current.note != null,
        paused: pausedRef.current,
        map: false,
        ended: enteredRef.current,
      })
    ) {
      return;
    }
    dropHeldInputs();
    itemsRef.current = true;
    setItemsOpen(true);
    setSoundPaused(true);
    active.setPaused(true);
  }, [active.setPaused, dropHeldInputs]);

  const setSlicePaused = useCallback(
    (value) => {
      pausedRef.current = value;
      setSoundPaused(value);
      active.setPaused(value);
    },
    [active.setPaused],
  );

  useEffect(() => {
    if (resume) setSlicePaused(true);
    else setSoundPaused(false);
  }, [resume, setSlicePaused]);

  useEffect(() => {
    if (state.phase === 'dying') {
      if (!itemsRef.current) active.setPaused(true);
      return;
    }
    if (!pausedRef.current && !itemsRef.current) active.setPaused(false);
  }, [state.phase, active.setPaused]);

  useEffect(() => {
    soundAppState(AppState.currentState);
    const subscription = AppState.addEventListener('change', (next) => {
      appActiveRef.current = next !== 'background';
      soundAppState(next);
      if (next !== 'active') persistRef.current();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const clock = createClock();
    let raf = 0;
    const tick = (now) => {
      holdClockRef.current(stateRef.current.note != null);
      const frozen = pausedRef.current || itemsRef.current || !appActiveRef.current || enteredRef.current;
      if (frozen) {
        clock.last = now;
        clock.acc = 0;
        raf = requestAnimationFrame(tick);
        return;
      }
      /** @type {import('../../../game/sliceWorld.js').WorldEvent[]} */
      const events = [];
      let changed = false;
      advance(clock, now, (dt) => {
        const stick = moveRef.current;
        const walking = !!stick && (stick.x !== 0 || stick.y !== 0);
        walkRef.current = walking ? walkRef.current + dt : 0;
        const attack = attackRef.current;
        const usePotion = potionRef.current;
        const interact = interactRef.current;
        const dismiss = dismissRef.current;
        attackRef.current = false;
        potionRef.current = false;
        interactRef.current = false;
        dismissRef.current = false;
        const result = stepOverworld(
          map,
          stateRef.current,
          { move: moveRef.current, attack, usePotion, interact, dismiss },
          dt,
        );
        if (result.state !== stateRef.current) {
          stateRef.current = result.state;
          changed = true;
        }
        events.push(...result.events);
      });
      if (stateRef.current.enteredDungeon && !enteredRef.current) {
        enteredRef.current = true;
        const snap = snapshotRef.current();
        const actual = roundMinutes(snap.activeMinutes);
        const paused = roundMinutes(snap.pausedMinutes);
        const handed = handoffDirector(budget, opened.seed, actual, paused, wrapUsedRef.current);
        onEnterRef.current({
          seed: opened.seed,
          startedAt: opened.startedAt,
          hearts: stateRef.current.hero.hp,
          maxHearts: stateRef.current.maxHearts ?? START_HEARTS,
          heartOverworld: stateRef.current.heartOverworld === true,
          potions: stateRef.current.potions,
          potionsUsed: stateRef.current.potionsUsed,
          activeMinutes: actual,
          pausedMinutes: paused,
          director: handed.director,
          opening: handed.opening,
          forceFinale: wrapUsedRef.current,
          overworldSeconds: Math.round(actual * 60),
          overworldScreensVisited: visitedRef.current.size,
          overworldBiomesVisited: visitedBiomes(map, visitedRef.current),
          swordLevel: stateRef.current.swordLevel ?? 1,
          ironChestOpened: stateRef.current.ironChestOpened === true,
          ironFoundMinutes: ironFoundRef.current,
          steelFoundMinutes: null,
          gateKey: stateRef.current.gateKey === true,
          gateUnlocked: stateRef.current.gateUnlocked === true,
          gateUnlockedAt: gateUnlockedAtRef.current,
          dungeon: stateRef.current.dungeonEntered,
          dungeon1: dungeon1Ref.current,
          returnSpot: dungeon1ReturnTile(map),
          screenCol: stateRef.current.screenCol,
          screenRow: stateRef.current.screenRow,
          entryX: stateRef.current.hero.x,
          entryY: stateRef.current.hero.y,
          facing: stateRef.current.hero.facing,
          bearsKilled: stateRef.current.killed,
          lizardsKilled: stateRef.current.lizardsKilled ?? [],
          spidersKilled: stateRef.current.spidersKilled ?? [],
          screensVisited: [...visitedRef.current],
          wrapUp: wrapUsedRef.current,
          entry: {
            id: handed.beat.id,
            type: handed.beat.type,
            phase: handed.beat.phase[0] ?? 'setup',
            typicalMinutes: handed.beat.typicalMinutes,
            actualMinutes: actual,
            pausedMinutes: paused,
            room: 'overworld',
            tier: 0,
          },
        });
      }
      if (changed) setState(stateRef.current);
      const frame = walkRef.current > 0 ? Math.floor(walkRef.current / WALK_FRAME_SECONDS) % 4 : 0;
      if (frame !== walkFrameRef.current) {
        walkFrameRef.current = frame;
        setWalkFrame(frame);
      }
      for (const event of events) {
        if (event && typeof event === 'object' && event.type === 'sword_found' && event.which === 'iron' && ironFoundRef.current == null) {
          ironFoundRef.current = snapshotRef.current().activeMinutes;
        }
        if (event && typeof event === 'object' && event.type === 'door_open' && gateUnlockedAtRef.current == null) {
          gateUnlockedAtRef.current = snapshotRef.current().activeMinutes;
        }
        const sound = soundIdFor(event);
        if (sound) playSound(sound);
      }
      if (events.includes('swing')) buzz('swing');
      if (events.includes('potion')) buzz('potion');
      if (events.includes('hurt')) buzz('hurt');
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [budget, map, opened.seed, opened.startedAt]);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const applyKeys = (order) => {
      let x = 0;
      let y = 0;
      for (const dir of order) {
        if (dir === 'left') x -= 1;
        else if (dir === 'right') x += 1;
        else if (dir === 'up') y -= 1;
        else if (dir === 'down') y += 1;
      }
      setMove(normalize(x, y));
    };
    const down = (event) => {
      if (itemsRef.current) {
        orderRef.current = [];
        setMove({ x: 0, y: 0 });
        return;
      }
      const dir = KEY_TO_DIR[event.key];
      if (dir) {
        event.preventDefault();
        const order = orderRef.current.filter((item) => item !== dir).concat(dir);
        orderRef.current = order;
        applyKeys(order);
        return;
      }
      if ((event.key === 'a' || event.key === 'A') && !event.repeat) attackRef.current = true;
      if ((event.key === 'b' || event.key === 'B') && !event.repeat) interactRef.current = true;
    };
    const up = (event) => {
      const dir = KEY_TO_DIR[event.key];
      if (!dir) return;
      const order = orderRef.current.filter((item) => item !== dir);
      orderRef.current = order;
      applyKeys(order);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [setMove]);

  const hero = state.hero;
  const screen = map.screens[state.screenRow]?.[state.screenCol] ?? map.screens[map.start.row]?.[map.start.col];
  const sword = swordSpot(hero);
  visitedRef.current.add(`${state.screenCol},${state.screenRow}`);
  persistRef.current = () => {
    if (enteredRef.current) return;
    const snap = snapshotRef.current();
    const current = stateRef.current;
    if (current.phase === 'dying' || current.hero.hp < 1) return;
    void writeSliceResume({
      version: SLICE_RESUME_VERSION,
      mode: 'overworld',
      seed: opened.seed,
      budget,
      startedAt: opened.startedAt,
      gridWidth: map.width,
      gridHeight: map.height,
      screenCol: current.screenCol,
      screenRow: current.screenRow,
      entryX: current.entry.x,
      entryY: current.entry.y,
      facing: current.entry.facing,
      hearts: current.hero.hp,
      maxHearts: current.maxHearts ?? START_HEARTS,
      heartOverworld: current.heartOverworld === true,
      potions: current.potions,
      potionsUsed: current.potionsUsed,
      activeMinutes: snap.activeMinutes,
      pausedMinutes: snap.pausedMinutes,
      wrapUp: wrapUsedRef.current,
      screensVisited: [...visitedRef.current],
      bearsKilled: current.killed,
      lizardsKilled: current.lizardsKilled ?? [],
      spidersKilled: current.spidersKilled ?? [],
      swordLevel: current.swordLevel ?? 1,
      ironChestOpened: current.ironChestOpened === true,
      ironFoundMinutes: ironFoundRef.current,
      steelFoundMinutes: null,
      gateKey: current.gateKey === true,
      gateUnlocked: current.gateUnlocked === true,
      gateUnlockedAt: gateUnlockedAtRef.current,
      dungeon1: dungeon1Ref.current,
    });
  };
  const torchLeft = budget > 0 ? Math.max(0, (budget - active.activeMinutes) / budget) : 0;

  useEffect(() => {
    persistRef.current();
  }, [state.screenCol, state.screenRow, state.potions, state.hero.hp, state.killed, state.lizardsKilled, state.spidersKilled, state.phase]);

  if (!screen) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={[styles.screen, { paddingHorizontal: 0, backgroundColor: palette.ui.background }]}>
        <View style={{ width: '100%', paddingHorizontal: 16, paddingTop: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 2 }}>
              {Array.from({ length: state.maxHearts ?? START_HEARTS }, (_, index) => (
                <TileImage
                  key={index}
                  source={spriteSource(index < hero.hp ? 'heartFull' : 'heartEmpty', scale)}
                  size={tilePoints}
                />
              ))}
            </View>
            <View
              style={{
                minWidth: tilePoints,
                height: tilePoints,
                marginLeft: 8,
                paddingHorizontal: 2,
                borderWidth: 1,
                borderColor: palette.ui.muted,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
              }}>
              {state.potions > 0 ? (
                <>
                  <TileImage source={spriteSource('loot', scale)} size={tilePoints - 2} />
                  <Text style={{ color: palette.ui.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>
                    {`x${state.potions}`}
                  </Text>
                </>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={{
                marginLeft: 'auto',
                color: palette.ui.text,
                fontSize: 16,
                lineHeight: 20,
                fontVariant: ['tabular-nums'],
                textAlign: 'right',
                flexShrink: 0,
              }}>
              {formatClock(active.activeMinutes)}
            </Text>
          </View>
          <View
            style={{
              height: 8,
              marginTop: 4,
              backgroundColor: palette.ui.muted,
              borderRadius: 2,
              overflow: 'hidden',
            }}>
            <View style={{ width: `${torchLeft * 100}%`, height: 8, backgroundColor: palette.ui.text }} />
          </View>
        </View>
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: fieldWidth, height: fieldHeight, overflow: 'hidden', backgroundColor: palette.darkest }}>
            <OverworldLayer tiles={visibleTiles(screen, map, state.gateUnlocked === true)} scale={scale} tilePoints={tilePoints} />
            {map.oldMan && state.screenCol === map.start.col && state.screenRow === map.start.row ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: map.oldMan.col * tilePoints,
                  top: map.oldMan.row * tilePoints,
                }}>
                <TileImage source={spriteSource('old_man', scale)} size={tilePoints} />
              </View>
            ) : null}
            {map.ironChest &&
            map.ironChest.screenCol === state.screenCol &&
            map.ironChest.screenRow === state.screenRow ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(map.ironChest.col * TILE, tilePoints, pixelRatio),
                  top: snapPoints(map.ironChest.row * TILE, tilePoints, pixelRatio),
                }}>
                <TileImage
                  source={spriteSource(state.ironChestOpened ? 'chestOpen' : 'chest', scale)}
                  size={tilePoints}
                />
              </View>
            ) : null}
            {(state.dust ?? []).flatMap((cloud, cloudIndex) =>
              cloud.motes.map((mote) => {
                if (!moteVisible(cloud, mote)) return null;
                const place = motePlace(cloud, mote);
                const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
                return (
                  <View
                    key={`dust-${cloudIndex}-${cloud.kind}-${cloud.id}-${mote.index}`}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: snapPoints(place.x, tilePoints, pixelRatio),
                      top: snapPoints(place.y, tilePoints, pixelRatio),
                      width: pixel,
                      height: pixel,
                      backgroundColor: mote.color,
                    }}
                  />
                );
              }),
            )}
            {map.heart &&
            !state.heartOverworld &&
            map.heart.screenCol === state.screenCol &&
            map.heart.screenRow === state.screenRow ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: map.heart.col * tilePoints,
                  top: map.heart.row * tilePoints,
                }}>
                <TileImage source={require('../../../assets/sprites/item_heart_container.png')} size={tilePoints} />
              </View>
            ) : null}
            {(state.pickups ?? []).map((drop, index) => (
              <View
                key={`heart-${drop.x},${drop.y},${index}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(drop.x, tilePoints, pixelRatio),
                  top: snapPoints(drop.y, tilePoints, pixelRatio),
                }}>
                <TileImage source={spriteSource('heartFull', scale)} size={tilePoints} />
              </View>
            ))}
            {(state.bears ?? []).map((bear) => {
              if (!bear.alive) return null;
              const frame = bearFrame(bear);
              const source = bearSprite(bear.facing, scale, frame);
              const rear = bearRearOffset(bear);
              const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
              const swipeFrame = bearSwipeFrame(bear);
              const swipe = bearSwipeRect(bear);
              return (
                <View
                  key={bear.id}
                  pointerEvents="none"
                  style={{ position: 'absolute', left: 0, top: 0, width: fieldWidth, height: fieldHeight }}>
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: snapPoints(bear.x, tilePoints, pixelRatio) + rear.x * pixel,
                      top: snapPoints(bear.y, tilePoints, pixelRatio) + rear.y * pixel,
                    }}>
                    <TileImage source={source} size={tilePoints} />
                    {bear.flash > 0 ? (
                      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                        <TileImage source={source} size={tilePoints} tint="#ffffff" />
                      </View>
                    ) : null}
                  </View>
                  {swipe && swipeFrame >= 0 ? (
                    <ClawSwipe
                      facing={bear.facing}
                      frame={swipeFrame}
                      left={snapPoints(swipe.x, tilePoints, pixelRatio)}
                      top={snapPoints(swipe.y, tilePoints, pixelRatio)}
                      pixel={pixel}
                    />
                  ) : null}
                </View>
              );
            })}
            {(state.lizards ?? []).map((lizard) => {
              if (!lizard.alive) return null;
              const frame = lizardFrame(lizard);
              const source = lizardSprite(lizard.facing, scale, frame);
              return (
                <View
                  key={`lizard-${lizard.id}`}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: snapPoints(lizard.x, tilePoints, pixelRatio),
                    top: snapPoints(lizard.y, tilePoints, pixelRatio),
                  }}>
                  <TileImage source={source} size={tilePoints} />
                  {lizard.flash > 0 ? (
                    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                      <TileImage source={source} size={tilePoints} tint="#ffffff" />
                    </View>
                  ) : null}
                </View>
              );
            })}
            {(state.spiders ?? []).map((spider) => {
              if (!spider.alive) return null;
              const frame = spiderFrame(spider);
              const source = spiderSprite(spider.facing, scale, frame);
              const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
              return (
                <View
                  key={`spider-${spider.id}`}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: snapPoints(spider.x, tilePoints, pixelRatio),
                    top:
                      snapPoints(spider.y, tilePoints, pixelRatio) -
                      spiderLift(spider) * pixel +
                      spiderCrouchPx(spider) * pixel,
                  }}>
                  <TileImage source={source} size={tilePoints} />
                  {spider.flash > 0 ? (
                    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                      <TileImage source={source} size={tilePoints} tint="#ffffff" />
                    </View>
                  ) : null}
                </View>
              );
            })}
            {(state.lizards ?? []).map((lizard) => {
              if (!lizard.alive) return null;
              const length = lizardTonguePixels(lizard, screen.tiles);
              if (length <= 0) return null;
              const mouth = lizardMouth(lizard.x, lizard.y, lizard.facing);
              const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
              return (
                <Tongue
                  key={`tongue-${lizard.id}`}
                  facing={lizard.facing}
                  length={length}
                  left={snapPoints(mouth.x, tilePoints, pixelRatio)}
                  top={snapPoints(mouth.y, tilePoints, pixelRatio)}
                  pixel={pixel}
                />
              );
            })}
            {(state.ghosts ?? []).map((ghost, index) => (
              <DeathGhostView
                key={`ghost-${index}`}
                ghost={ghost}
                scale={scale}
                tilePoints={tilePoints}
                pixelRatio={pixelRatio}
              />
            ))}
            {state.phase === 'dying' && state.deathTime < HERO_FLASH_SECONDS ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(hero.x, tilePoints, pixelRatio),
                  top: snapPoints(hero.y, tilePoints, pixelRatio),
                }}>
                <TileImage source={heroSprite(hero.facing, scale, walkFrame)} size={tilePoints} tint="#ffffff" />
              </View>
            ) : null}
            {state.phase === 'dying' ? null : (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(hero.x, tilePoints, pixelRatio),
                  top: snapPoints(hero.y, tilePoints, pixelRatio),
                  opacity: hero.invuln > 0 && Math.floor(hero.invuln * 10) % 2 === 0 ? 0.25 : 1,
                }}>
                <TileImage source={heroSprite(hero.facing, scale, walkFrame)} size={tilePoints} />
              </View>
            )}
            {(state.bones ?? []).map((bone) => {
              const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
              return (
                <View
                  key={bone.id}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: snapPoints(bone.x, tilePoints, pixelRatio),
                    top: snapPoints(bone.y - bone.height, tilePoints, pixelRatio),
                    width: bone.w * pixel,
                    height: bone.h * pixel,
                    overflow: 'hidden',
                  }}>
                  <Image
                    source={spriteSource(bone.id, scale)}
                    resizeMode="stretch"
                    fadeDuration={0}
                    style={{ width: bone.w * pixel, height: bone.h * pixel, imageRendering: 'pixelated' }}
                  />
                </View>
              );
            })}
            {state.phase !== 'dying' && hero.swordLeft > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(sword.x, tilePoints, pixelRatio),
                  top: snapPoints(sword.y, tilePoints, pixelRatio),
                  transform: [{ rotate: SWORD_TURN[hero.swordFacing] ?? '0deg' }],
                }}>
                <TileImage source={SWORD_SWING[swordSwingFile(state.swordLevel)]} size={tilePoints} />
              </View>
            ) : null}
            {state.note ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  minHeight: 44,
                  justifyContent: 'center',
                  backgroundColor: palette.darkest,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                }}>
                <Text style={{ color: palette.ui.text, fontSize: 14, lineHeight: 18, textAlign: 'center' }}>
                  {state.note}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'center', gap: 6, paddingBottom: 4, width: '100%' }}>
          <SliceControls
            suspended={itemsOpen}
            onMove={setMove}
            onAttack={() => {
              if (itemsRef.current) return;
              attackRef.current = true;
            }}
            onInteract={() => {
              if (itemsRef.current) return;
              interactRef.current = true;
            }}
            onInteractHeld={() => {}}
          />
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, width: '100%' }}>
            <HudButton label="Items" fill onPress={openItems} />
            <HudButton
              label="Inventory"
              disabled={state.potions < 1}
              fill
              icon={state.potions > 0 ? spriteSource('loot', scale) : undefined}
              count={state.potions > 0 ? state.potions : undefined}
              onPress={() => {
                if (itemsRef.current) return;
                potionRef.current = true;
              }}
            />
            <HudButton
              label="Wrap it up"
              fill
              onPress={() => {
                if (itemsRef.current) return;
                wrapUsedRef.current = true;
              }}
            />
            <HudButton
              label="Pause"
              fill
              onPress={() => {
                if (itemsRef.current) return;
                setSlicePaused(true);
              }}
            />
          </View>
        </View>
        {state.note ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            onPress={() => {
              dismissRef.current = true;
            }}
            style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
          />
        ) : null}
        {active.paused && !itemsOpen && state.phase !== 'dying' && !enteredRef.current ? (
          <View style={overlayStyle}>
            <HudButton label="Resume" onPress={() => setSlicePaused(false)} />
            <HudButton label="Quit" onPress={onQuit} />
          </View>
        ) : null}
      </SafeAreaView>
      {itemsOpen ? (
        <ItemsPanel
          swordLevel={state.swordLevel ?? 1}
          hp={state.hero.hp}
          maxHp={state.maxHearts ?? START_HEARTS}
          potions={state.potions}
          hasKey={false}
          gateKey={state.gateKey === true}
          scale={scale}
          borderWidth={spritePointFor(width, pixelRatio)}
          onClose={closeItems}
        />
      ) : null}
    </GestureHandlerRootView>
  );
}

/**
 * Biome names in the order the hero reached those screens.
 * @param {import('../../../game/overworld.js').Overworld} world
 * @param {Set<string>} keys
 */
function visitedBiomes(world, keys) {
  /** @type {string[]} */
  const names = [];
  for (const key of keys) {
    const [col, row] = key.split(',').map(Number);
    const biome = world.screens[row]?.[col]?.biome;
    if (biome && !names.includes(biome)) names.push(biome);
  }
  return names;
}

/**
 * One console line per screen, so a run shows the biome and the enemies.
 * @param {number} seed
 * @param {import('../../../game/overworld.js').Overworld} world
 */
function logOverworldBears(seed, world) {
  const spawns = bearSpawns(world, seed);
  const lizards = lizardSpawns(world, seed);
  const spiders = spiderSpawns(world, seed);
  const lines = [`overworld seed ${seed} grid ${world.width}x${world.height}`];
  for (let row = 0; row < world.screens.length; row += 1) {
    const line = world.screens[row] ?? [];
    for (let col = 0; col < line.length; col += 1) {
      const tile = spawns[`${col},${row}`];
      const lizard = lizards[`${col},${row}`];
      const spider = spiders[`${col},${row}`];
      const screen = line[col];
      const bearText = tile ? `bears 1 at ${tile.col},${tile.row}` : 'bears 0';
      const lizardText = lizard ? `lizards 1 at ${lizard.col},${lizard.row}` : 'lizards 0';
      const spiderText = spider ? `spiders 1 at ${spider.col},${spider.row}` : 'spiders 0';
      lines.push(`screen ${col},${row} ${screen?.biome ?? ''} ${bearText} ${lizardText} ${spiderText}`);
    }
  }
  console.log(lines.join('\n'));
}

/**
 * @param {'swing' | 'potion' | 'hurt'} kind
 */
function buzz(kind) {
  const style =
    kind === 'hurt'
      ? Haptics.ImpactFeedbackStyle.Heavy
      : kind === 'potion'
        ? Haptics.ImpactFeedbackStyle.Light
        : Haptics.ImpactFeedbackStyle.Medium;
  Promise.resolve(Haptics.impactAsync(style)).catch(() => {});
}

/**
 * @param {{ x: number, y: number, swordFacing: string }} hero
 */
function swordSpot(hero) {
  const reach = (TILE * 3) / 4;
  if (hero.swordFacing === 'right') return { x: hero.x + reach, y: hero.y };
  if (hero.swordFacing === 'left') return { x: hero.x - reach, y: hero.y };
  if (hero.swordFacing === 'down') return { x: hero.x, y: hero.y + reach };
  return { x: hero.x, y: hero.y - reach };
}

/**
 * @param {number} gamePx
 * @param {number} tilePoints
 * @param {number} pixelRatio
 */
function snapPoints(gamePx, tilePoints, pixelRatio) {
  const points = (gamePx / TILE) * tilePoints;
  return Math.round(points * pixelRatio) / pixelRatio;
}

const overlayStyle = {
  position: 'absolute',
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  backgroundColor: 'rgba(22, 19, 15, 0.92)',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
};

/**
 * @param {{ label: string, onPress?: () => void, disabled?: boolean, fill?: boolean, icon?: number, count?: number }} props
 */
function HudButton({ label, onPress, disabled, fill, icon, count }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: fill ? 1 : undefined,
        minHeight: 44,
        minWidth: fill ? 0 : 160,
        paddingHorizontal: 10,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        backgroundColor: pressed && !disabled ? palette.ui.buttonPressed : palette.ui.button,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {icon ? <TileImage source={icon} size={24} /> : null}
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ color: palette.ui.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>
          {count != null ? `x${count}` : label}
        </Text>
      </View>
    </Pressable>
  );
}
