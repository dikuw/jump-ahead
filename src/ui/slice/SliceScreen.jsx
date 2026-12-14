import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, PixelRatio, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { DEV_TIME_SCALE } from '../../../content/config.js';
import { palette } from '../../../content/palette.js';
import { roomByName } from '../../../content/rooms.js';
import { ARCHIVIST_FRAME_SECONDS } from '../../../game/enemies.js';
import { soundIdFor } from '../../../content/sounds.js';
import { placeDecor, tierFor } from '../../../game/tension.js';
import { nextSliceBeat, sliceBeatById } from '../../../content/sliceBeats.js';
import { COLS, ROWS, TILE, playfieldScale } from '../../../game/constants.js';
import { normalize } from '../../../game/input.js';
import { motePlace, moteVisible } from '../../../game/dust.js';
import { HERO_FLASH_SECONDS } from '../../../game/heroDeath.js';
import { MAIDEN_COL, MAIDEN_FRAME_SECONDS, MAIDEN_ROW } from '../../../game/maiden.js';
import { buildSmallMaze, dungeon1RoomCount } from '../../../game/dungeon1.js';
import { buildMaze } from '../../../game/maze.js';
import { OVERWORLD_SHARE } from '../../../game/overworld.js';
import {
  MAP_PANEL,
  MAP_PANEL_EDGE,
  MAP_TAP_MARGIN,
  buildMinimap,
  enlargedScale,
  releasedInputs,
  spritePointFor,
  toggleMinimap,
} from '../../../game/minimap.js';
import { CAMPFIRE_SECONDS, FADE_SECONDS, ROOM_FADE_SECONDS, createWorld, stepWorld } from '../../../game/sliceWorld.js';
import { START_HEARTS } from '../../../game/sliceHero.js';
import { swordSwingFile } from '../../../game/sword.js';
import { advance, createClock } from '../../../game/loop.js';
import { createRunState, recordBeat } from '../../../engine/director.js';
import { formatClock, roundMinutes } from '../format.js';
import { saveRun } from '../logs.js';
import { styles } from '../styles.js';
import { playSound, setSoundPaused, soundAppState } from '../sounds.js';
import { useActiveClock } from '../useActiveClock.js';
import { SliceControls } from './Controls.jsx';
import { DeathGhostView } from './DeathGhost.jsx';
import { clearSliceResume, writeSliceResume, SLICE_RESUME_VERSION } from './resume.js';
import { RoomLayer } from './RoomLayer.jsx';
import { itemsBlocked } from '../../../game/inventory.js';
import { Minimap } from './Minimap.jsx';
import { ItemsPanel } from './ItemsPanel.jsx';
import { TileImage, archivistSprite, heroSprite, maidenSprite, monkSprite, spriteSource, wardenSprite } from './sprites.jsx';

const KEY_TO_DIR = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** 8 frames a second. The walk timer uses fixed step time, so pause freezes it. */
const WALK_FRAME_SECONDS = 0.125;

/** 4 frames a second. The monk is slow. His timer is the time he has been walking. */
const MONK_FRAME_SECONDS = 0.25;

/** 3 frames a second. Breathing only advances while the Warden is idle. */
const WARDEN_FRAME_SECONDS = 1 / 3;

/** 4 frames a second. The campfire timer uses fixed step time, so pause freezes it. */
const FIRE_FRAME_SECONDS = 0.25;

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
 * Analog pad, sword, hearts, and a run the director schedules.
 * @param {{
 *   budget: number,
 *   onQuit: () => void,
 *   onFinish: (log: object) => void,
 *   resume?: Record<string, any> | null,
 *   handoff?: Record<string, any> | null,
 *   onLeave?: (next: object) => void,
 * }} props
 */
export function SliceScreen({ budget, onQuit, onFinish, resume = null, handoff = null, onLeave = null }) {
  const { width, height } = useWindowDimensions();
  const pixelRatio = PixelRatio.get();
  const scale = playfieldScale(Math.round(width * pixelRatio));
  const tilePoints = (TILE * scale) / pixelRatio;
  const fieldWidth = tilePoints * COLS;
  const fieldHeight = tilePoints * ROWS;

  const session = useRef(
    /** @type {{ seed: number, startedAt: string, beat: import('../../../content/sliceBeats.js').SliceBeat, maze: import('../../../game/maze.js').Maze, mazeId: string, entryElapsed: number, entryPace: number } | null} */ (
      null
    ),
  );
  if (!session.current) session.current = openingSession(budget, resume, handoff);
  const opened = session.current;

  const [world, setWorld] = useState(() =>
    createWorld({
      maze: opened.maze,
      mazeId: opened.mazeId,
      roomName: opened.beat.room,
      tier: opened.maze.rooms[opened.mazeId]?.tier ?? 0,
      hp: handoff ? handoff.hearts : resume ? resume.hearts : undefined,
      maxHearts: handoff
        ? handoff.maxHearts
        : resume && typeof resume.maxHearts === 'number'
          ? resume.maxHearts
          : undefined,
      heartOverworld: handoff ? handoff.heartOverworld === true : resume ? resume.heartOverworld === true : false,
      heartDungeon: handoff
        ? handoff.dungeon === 1
          ? handoff.dungeon1?.heartDungeon === true
          : handoff.heartDungeon === true
        : resume
          ? resume.heartDungeon === true
          : false,
      potions: handoff ? handoff.potions : resume ? resume.potions : undefined,
      potionsUsed: handoff ? handoff.potionsUsed : resume ? resume.potionsUsed : undefined,
      potionsFound: resume ? resume.potionsFound : undefined,
      heartsPickedUp: resume ? resume.heartsPickedUp : undefined,
      lootTaken: resume ? resume.lootTaken === true : false,
      bossHp: resume ? (resume.wardenHp ?? resume.bossHp) : undefined,
      deaths: resume ? resume.deaths : undefined,
      bossDeaths: resume ? resume.bossDeaths : undefined,
      bossHpAtEachDeath: resume ? resume.bossHpAtEachDeath : undefined,
      damageTaken: resume ? resume.damageTaken : undefined,
      wrapUp: handoff ? handoff.forceFinale === true : resume ? resume.wrapUp === true : false,
      wrapPending: resume ? resume.wrapPending === true : false,
      cleared: handoff?.dungeon === 1 ? handoff.dungeon1?.cleared : resume ? resume.cleared : undefined,
      visited: handoff?.dungeon === 1 ? handoff.dungeon1?.visited : resume ? resume.visited : undefined,
      openedChests: handoff?.dungeon === 1 ? handoff.dungeon1?.openedChests : resume ? resume.openedChests : undefined,
      hasKey: handoff ? handoff.hasKey === true : resume ? resume.hasKey === true : false,
      gateKey: handoff ? handoff.gateKey === true : resume ? resume.gateKey === true : false,
      swordPickupTaken: handoff?.dungeon === 1
        ? handoff.dungeon1?.swordTaken === true
        : resume?.swordPickupTaken === true,
      swordLevel:
        handoff && typeof handoff.swordLevel === 'number'
          ? handoff.swordLevel
          : resume && typeof resume.swordLevel === 'number'
            ? resume.swordLevel
            : 1,
      keyChestOpened: handoff?.dungeon === 1
        ? handoff.dungeon1?.chestOpened === true
        : resume
          ? resume.keyChestOpened === true
          : false,
      bossDoorUnlocked: resume ? resume.bossDoorUnlocked === true : false,
      doorUnlock:
        resume && (resume.doorUnlock === 'key' || resume.doorUnlock === 'wrap_it_up') ? resume.doorUnlock : null,
      archivistsKilled: resume ? resume.archivistsKilled : undefined,
      inkHitsTaken: resume ? resume.inkHitsTaken : undefined,
    }),
  );
  const [hurtOn, setHurtOn] = useState(false);
  const [mapGap, setMapGap] = useState(/** @type {{ x: number, y: number, width: number, height: number } | null} */ (null));
  const mapGapRef = useRef(/** @type {{ x: number, y: number, width: number, height: number } | null} */ (null));
  const mapEnlargedRef = useRef(false);
  const [mapOpen, setMapOpen] = useState(false);
  const itemsRef = useRef(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const collapseMapRef = useRef(/** @type {(pauseAfter: boolean) => void} */ (() => {}));
  const mapSprite = spritePointFor(width, pixelRatio);
  const active = useActiveClock(
    handoff
      ? {
          paused: false,
          activeMinutes: /** @type {number} */ (handoff.activeMinutes),
          pausedMinutes: /** @type {number} */ (handoff.pausedMinutes),
        }
      : resume
        ? {
            paused: true,
            activeMinutes: /** @type {number} */ (resume.activeMinutes),
            pausedMinutes: /** @type {number} */ (resume.pausedMinutes),
          }
        : null,
  );
  const worldRef = useRef(world);
  const runRef = useRef(
    handoff
      ? /** @type {import('../../../engine/director.js').RunState} */ (handoff.director)
      : resume
        ? /** @type {import('../../../engine/director.js').RunState} */ (resume.director)
        : createRunState(budget, opened.seed),
  );
  const beatRef = useRef(opened.beat);
  const entriesRef = useRef(
    /** @type {object[]} */ (handoff ? [handoff.entry] : resume ? resume.entries.slice() : []),
  );
  const markRef = useRef(
    handoff
      ? { active: /** @type {number} */ (handoff.activeMinutes), paused: /** @type {number} */ (handoff.pausedMinutes) }
      : resume
        ? { active: /** @type {number} */ (resume.markActive), paused: /** @type {number} */ (resume.markPaused) }
        : { active: 0, paused: 0 },
  );
  const wrapUsedRef = useRef(
    handoff?.forceFinale === true || resume?.wrapUp === true || resume?.director?.forceFinale === true,
  );
  const keyFoundRef = useRef(
    resume && typeof resume.keyFoundMinutes === 'number' ? resume.keyFoundMinutes : null,
  );
  const ironFoundRef = useRef(
    handoff && typeof handoff.ironFoundMinutes === 'number'
      ? handoff.ironFoundMinutes
      : resume && typeof resume.ironFoundMinutes === 'number'
        ? resume.ironFoundMinutes
        : null,
  );
  const steelFoundRef = useRef(
    handoff && typeof handoff.steelFoundMinutes === 'number'
      ? handoff.steelFoundMinutes
      : resume && typeof resume.steelFoundMinutes === 'number'
        ? resume.steelFoundMinutes
        : null,
  );
  const dungeonLogRef = useRef({
    enteredAt:
      handoff?.dungeon === 1
        ? /** @type {number} */ (handoff.activeMinutes)
        : handoff?.dungeon1EnteredAt ?? resume?.dungeon1EnteredAt ?? null,
    clearedAt: handoff?.dungeon1ClearedAt ?? resume?.dungeon1ClearedAt ?? null,
    gateAt: handoff?.gateUnlockedAt ?? resume?.gateUnlockedAt ?? null,
    rooms1:
      handoff?.dungeon === 1
        ? opened.maze.count
        : handoff?.dungeon1?.rooms ?? resume?.dungeon1?.rooms ?? null,
    rooms2: handoff?.dungeon === 2 || resume?.dungeon === 2 ? opened.maze.count : handoff?.dungeon2Rooms ?? null,
  });
  const leftOnceRef = useRef(false);
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  const overworldLogRef = useRef({
    seconds: handoff ? /** @type {number} */ (handoff.overworldSeconds) : 0,
    screens: handoff ? /** @type {number} */ (handoff.overworldScreensVisited) : 0,
    biomes: handoff && Array.isArray(handoff.overworldBiomesVisited) ? handoff.overworldBiomesVisited.slice() : [],
  });
  const doneRef = useRef(false);
  const loopRef = useRef(/** @type {import('../../../game/loop.js').Clock | null} */ (null));
  const onFinishRef = useRef(onFinish);
  const snapshotRef = useRef(active.snapshot);
  onFinishRef.current = onFinish;
  snapshotRef.current = active.snapshot;
  const moveRef = useRef(/** @type {{ x: number, y: number } | null} */ ({ x: 0, y: 0 }));
  const walkRef = useRef(0);
  const walkFrameRef = useRef(0);
  const [walkFrame, setWalkFrame] = useState(0);
  const maidenTimeRef = useRef(0);
  const maidenFrameRef = useRef(0);
  const [maidenFrame, setMaidenFrame] = useState(0);
  const fireRef = useRef(0);
  const fireFrameRef = useRef(0);
  const [fireFrame, setFireFrame] = useState(0);
  const attackRef = useRef(false);
  const potionRef = useRef(false);
  const tensionRef = useRef(
    resume
      ? {
          mazeId: /** @type {string} */ (resume.mazeId ?? ''),
          roomName: /** @type {string} */ (resume.roomName),
          index: /** @type {number} */ (resume.roomIndex),
          tier: /** @type {0 | 1 | 2 | 3} */ (resume.tier),
        }
      : { mazeId: '', roomName: '', index: 0, tier: /** @type {0 | 1 | 2 | 3} */ (0) },
  );
  const leftRef = useRef(/** @type {Set<string>} */ (new Set(resume?.cleared ?? [])));
  const interactRef = useRef(false);
  const interactHeldRef = useRef(false);
  const dismissRef = useRef(false);
  const pausedRef = useRef(resume != null);
  const holdClockRef = useRef(active.setHeld);
  holdClockRef.current = active.setHeld;
  const decorRef = useRef(/** @type {{ col: number, row: number, id: string }[]} */ ([]));
  const persistRef = useRef(() => {});
  const appActiveRef = useRef(AppState.currentState !== 'background');
  const orderRef = useRef(/** @type {string[]} */ ([]));
  const hurtLeft = useRef(0);
  const hurtShown = useRef(false);
  const shake = useSharedValue(0);
  const playfieldStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value * 2 }, { translateY: shake.value * -1 }],
  }));

  const setMove = useCallback((vector) => {
    if (mapEnlargedRef.current || itemsRef.current) {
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
    interactHeldRef.current = dropped.interactHeld;
    potionRef.current = dropped.usePotion;
    dismissRef.current = dropped.dismiss;
    orderRef.current = [];
  }, []);

  const setSlicePaused = useCallback(
    (value) => {
      pausedRef.current = value;
      setSoundPaused(value);
      active.setPaused(value);
    },
    [active.setPaused],
  );

  const closeItems = useCallback(() => {
    if (!itemsRef.current) return;
    dropHeldInputs();
    itemsRef.current = false;
    setItemsOpen(false);
    if (!pausedRef.current && worldRef.current.phase !== 'dying') active.setPaused(false);
    setSoundPaused(pausedRef.current);
  }, [active.setPaused, dropHeldInputs]);

  const openItems = useCallback(() => {
    const current = worldRef.current;
    if (
      itemsBlocked({
        text: Boolean(current.sign || current.note),
        paused: pausedRef.current,
        map: mapEnlargedRef.current,
        ended: current.runComplete === true || doneRef.current,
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

  const openMap = useCallback(() => {
    if (itemsRef.current) return;
    const current = worldRef.current;
    const model = buildMinimap(current.maze, current.mazeId, current.visited ?? [], width, mapSprite);
    const fit = model.hidden ? 0 : enlargedScale(model.width, model.height, mapSprite, width, height);
    const decision = toggleMinimap({
      shown: !model.hidden && fit >= 1,
      enlarged: false,
      paused: pausedRef.current,
      inventory: false,
      text: Boolean(current.sign || current.note),
      ended: current.runComplete === true || doneRef.current,
    });
    if (!decision.accepted) return;
    dropHeldInputs();
    mapEnlargedRef.current = true;
    setMapOpen(true);
    setSoundPaused(true);
    active.setMapHeld(true);
  }, [active.setMapHeld, dropHeldInputs, height, mapSprite, width]);

  collapseMapRef.current = (pauseAfter) => {
    const wasOpen = mapEnlargedRef.current;
    if (wasOpen) {
      dropHeldInputs();
      mapEnlargedRef.current = false;
      setMapOpen(false);
      active.setMapHeld(false);
    }
    if (pauseAfter) setSlicePaused(true);
    else if (wasOpen) setSoundPaused(pausedRef.current);
  };

  useEffect(() => {
    if (resume) setSlicePaused(true);
    else setSoundPaused(false);
  }, [resume, setSlicePaused]);

  useEffect(() => {
    if (world.phase === 'dying') {
      if (!itemsRef.current) active.setPaused(true);
      return;
    }
    if (!pausedRef.current && !itemsRef.current) active.setPaused(false);
  }, [world.phase, active.setPaused]);

  useEffect(() => {
    soundAppState(AppState.currentState);
    const subscription = AppState.addEventListener('change', (next) => {
      appActiveRef.current = next !== 'background';
      soundAppState(next);
      if (next !== 'active') {
        if (mapEnlargedRef.current) collapseMapRef.current(true);
        persistRef.current();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const clock = createClock();
    loopRef.current = clock;
    let raf = 0;

    const takeBeat = () => {
      const snap = snapshotRef.current();
      const beat = beatRef.current;
      const actualMinutes = roundMinutes(Math.max(0, snap.activeMinutes - markRef.current.active));
      const pausedMinutes = roundMinutes(Math.max(0, snap.pausedMinutes - markRef.current.paused));
      runRef.current = recordBeat(runRef.current, beat, actualMinutes, pausedMinutes);
      entriesRef.current.push({
        id: beat.id,
        type: beat.type,
        phase: beat.phase[0] ?? '',
        typicalMinutes: beat.typicalMinutes,
        actualMinutes,
        pausedMinutes,
        room: beat.room,
        tier: tensionRef.current.tier,
      });
      markRef.current = { active: snap.activeMinutes, paused: snap.pausedMinutes };
      return snap;
    };

    const publish = (snap) => {
      if (doneRef.current) return;
      doneRef.current = true;
      pausedRef.current = true;
      const frames = clock.frames;
      const slow = clock.slowFrames;
      const log = {
        version: 1,
        startedAt: opened.startedAt,
        seed: opened.seed,
        budgetMinutes: budget,
        devTimeScale: DEV_TIME_SCALE,
        invalid: DEV_TIME_SCALE !== 1,
        activeMinutes: roundMinutes(snap.activeMinutes),
        wallMinutes: roundMinutes(snap.wallMinutes),
        pausedMinutes: roundMinutes(snap.pausedMinutes),
        wrapUpUsed: wrapUsedRef.current,
        beats: entriesRef.current.slice(),
        paceFactorFinal: runRef.current.paceFactor,
        deaths: worldRef.current.deaths,
        roomsCleared: entriesRef.current.length,
        damageTaken: worldRef.current.damageTaken ?? 0,
        potions_found: worldRef.current.potionsFound ?? 0,
        potions_used: worldRef.current.potionsUsed ?? 0,
        hearts_picked_up: worldRef.current.heartsPickedUp ?? 0,
        archivists_killed: worldRef.current.archivistsKilled ?? 0,
        ink_hits_taken: worldRef.current.inkHitsTaken ?? 0,
        boss_deaths: worldRef.current.bossDeaths ?? 0,
        boss_hp_at_each_death: (worldRef.current.bossHpAtEachDeath ?? []).slice(),
        overworld_seconds: overworldLogRef.current.seconds,
        overworld_screens_visited: overworldLogRef.current.screens,
        overworld_biomes_visited: overworldLogRef.current.biomes.slice(),
        flawless_boss:
          (worldRef.current.bossDeaths ?? 0) === 0 &&
          entriesRef.current.some((entry) => /** @type {{ room?: string }} */ (entry).room === 'boss'),
        maiden_seconds: (() => {
          const maidenBeat = [...entriesRef.current].reverse().find((entry) => entry.room === 'maiden');
          return maidenBeat ? Math.round(maidenBeat.actualMinutes * 60) : 0;
        })(),
        rescued: worldRef.current.rescued === true,
        key_found: worldRef.current.keyChestOpened === true,
        key_found_seconds:
          keyFoundRef.current == null ? 0 : Math.round(keyFoundRef.current * 60),
        door_unlocked: worldRef.current.bossDoorUnlocked === true,
        door_unlocked_by: worldRef.current.doorUnlock ?? null,
        sword_level_final: worldRef.current.swordLevel ?? 1,
        iron_sword_found_seconds:
          ironFoundRef.current == null ? null : Math.round(ironFoundRef.current * 60),
        steel_sword_found_seconds:
          steelFoundRef.current == null ? null : Math.round(steelFoundRef.current * 60),
        dungeon1_entered_at: dungeonLogRef.current.enteredAt,
        dungeon1_cleared_at: dungeonLogRef.current.clearedAt,
        gate_unlocked_at: dungeonLogRef.current.gateAt,
        dungeon1_rooms: dungeonLogRef.current.rooms1,
        dungeon2_rooms: dungeonLogRef.current.rooms2,
        rooms_total: worldRef.current.maze?.count ?? 0,
        rooms_visited: (worldRef.current.visited ?? []).filter((id) => {
          const kind = worldRef.current.maze?.rooms[id]?.kind;
          return kind != null && kind !== 'boss' && kind !== 'exit' && kind !== 'maiden';
        }).length,
        dead_ends_visited: (worldRef.current.visited ?? []).filter((id) => {
          const room = worldRef.current.maze?.rooms[id];
          return room?.offPath === true && room?.deadEnd === true;
        }).length,
        slowFramePct: frames === 0 ? 0 : Math.round((slow / frames) * 1000) / 10,
        feedback: {
          feltComplete: null,
          endingCame: null,
          pacing: null,
          note: '',
        },
      };
      clearSliceResume().finally(() => {
        saveRun(log).finally(() => onFinishRef.current(log));
      });
    };

    const scheduleNextRoom = () => {
      const current = worldRef.current;
      if (doneRef.current) return false;
      if (current.runComplete) {
        if (current.mazeId && leftRef.current.has(current.mazeId)) publish(snapshotRef.current());
        else publish(takeBeat());
        return true;
      }
      if (current.maze) {
        if (current.phase !== 'roomOut' || !current.nextMazeId || current.exitLogged) return false;
        const snap = snapshotRef.current();
        if (current.mazeId && !leftRef.current.has(current.mazeId)) {
          takeBeat();
          leftRef.current.add(current.mazeId);
        } else {
          markRef.current = { active: snap.activeMinutes, paused: snap.pausedMinutes };
        }
        const next = current.maze.rooms[current.nextMazeId];
        const beat = next ? sliceBeatById(next.beatId) : undefined;
        if (!beat) {
          publish(snap);
          return true;
        }
        beatRef.current = beat;
        worldRef.current = { ...current, exitLogged: true };
        return true;
      }
      if (current.phase !== 'roomOut' || current.nextRoom != null) return false;
      const snap = takeBeat();
      const upcoming = nextSliceBeat(runRef.current);
      const next = upcoming ? sliceBeatById(upcoming.id) : undefined;
      if (!next) {
        publish(snap);
        return true;
      }
      beatRef.current = next;
      worldRef.current = { ...current, nextRoom: next.room, nextTier: tierFor(next, runRef.current) };
      return true;
    };

    const tick = (now) => {
      holdClockRef.current(worldRef.current.note != null && worldRef.current.phase === 'play');
      const frozen =
        pausedRef.current || itemsRef.current || mapEnlargedRef.current || !appActiveRef.current || doneRef.current;
      if (frozen) {
        clock.last = now;
        clock.acc = 0;
        raf = requestAnimationFrame(tick);
        return;
      }
      /** @type {string[]} */
      const events = [];
      let changed = false;
      advance(clock, now, (dt) => {
        const reading = worldRef.current.note != null;
        const stick = moveRef.current;
        const walking =
          !reading &&
          worldRef.current.phase === 'play' &&
          !worldRef.current.runComplete &&
          !!stick &&
          (stick.x !== 0 || stick.y !== 0);
        walkRef.current = walking ? walkRef.current + dt : 0;
        if (!reading) fireRef.current += dt;
        const attack = attackRef.current;
        const interact = interactRef.current;
        const dismiss = dismissRef.current;
        const usePotion = potionRef.current;
        attackRef.current = false;
        interactRef.current = false;
        dismissRef.current = false;
        potionRef.current = false;
        const result = stepWorld(
          worldRef.current,
          {
            move: moveRef.current,
            attack,
            interact,
            interactHeld: interactHeldRef.current,
            dismiss,
            usePotion,
            decor: decorRef.current,
          },
          dt,
        );
        if (result.world !== worldRef.current) {
          worldRef.current = result.world;
          changed = true;
        }
        if (worldRef.current.roomName === 'maiden' && worldRef.current.phase === 'play' && worldRef.current.note == null) {
          maidenTimeRef.current += dt;
        }
        events.push(...result.events);
      });
      if (worldRef.current.leftDungeon && !leftOnceRef.current) {
        leftOnceRef.current = true;
        const back = handoff?.returnSpot ?? null;
        const current = worldRef.current;
        const snap = snapshotRef.current();
        onLeaveRef.current?.({
          live: true,
          mode: 'overworld',
          version: SLICE_RESUME_VERSION,
          seed: opened.seed,
          budget,
          startedAt: opened.startedAt,
          hearts: current.hero.hp,
          maxHearts: current.maxHearts ?? START_HEARTS,
          heartOverworld: current.heartOverworld === true,
          heartDungeon: current.heartDungeon === true,
          potions: current.potions ?? 0,
          potionsUsed: current.potionsUsed ?? 0,
          swordLevel: current.swordLevel ?? 1,
          ironChestOpened: false,
          ironFoundMinutes: ironFoundRef.current,
          steelFoundMinutes: steelFoundRef.current,
          gateKey: current.gateKey === true,
          gateUnlocked: handoff?.gateUnlocked === true,
          gateUnlockedAt: dungeonLogRef.current.gateAt,
          screenCol: back?.screenCol ?? handoff?.screenCol,
          screenRow: back?.screenRow ?? handoff?.screenRow,
          entryX: back?.x ?? handoff?.entryX,
          entryY: back?.y ?? handoff?.entryY,
          facing: back?.facing ?? 'up',
          activeMinutes: snap.activeMinutes,
          pausedMinutes: snap.pausedMinutes,
          wrapUp: false,
          screensVisited: handoff?.screensVisited ?? [],
          bearsKilled: handoff?.bearsKilled ?? [],
          lizardsKilled: handoff?.lizardsKilled ?? [],
          spidersKilled: handoff?.spidersKilled ?? [],
          dungeon1EnteredAt: dungeonLogRef.current.enteredAt,
          dungeon1ClearedAt: dungeonLogRef.current.clearedAt,
          dungeon1: {
            seed: opened.seed,
            rooms: opened.maze.count,
            chestOpened: current.keyChestOpened === true,
            cleared: (current.cleared ?? []).slice(),
            visited: (current.visited ?? []).slice(),
            openedChests: (current.openedChests ?? []).slice(),
            swordTaken: current.swordPickupTaken === true,
            exitOpen: current.keyChestOpened === true,
            heartDungeon: current.heartDungeon === true,
            clearedAt: dungeonLogRef.current.clearedAt,
          },
        });
      }
      if (scheduleNextRoom()) changed = true;
      if (changed) setWorld(worldRef.current);
      holdClockRef.current(worldRef.current.note != null && worldRef.current.phase === 'play');
      const frame = walkRef.current > 0 ? Math.floor(walkRef.current / WALK_FRAME_SECONDS) % 4 : 0;
      if (frame !== walkFrameRef.current) {
        walkFrameRef.current = frame;
        setWalkFrame(frame);
      }
      const nextMaiden = Math.floor(maidenTimeRef.current / MAIDEN_FRAME_SECONDS) % 4;
      if (nextMaiden !== maidenFrameRef.current) {
        maidenFrameRef.current = nextMaiden;
        setMaidenFrame(nextMaiden);
      }
      const nextFire = Math.floor(fireRef.current / FIRE_FRAME_SECONDS) % 2;
      if (nextFire !== fireFrameRef.current) {
        fireFrameRef.current = nextFire;
        setFireFrame(nextFire);
      }
      for (const event of events) {
        if (event && typeof event === 'object' && event.type === 'key_found' && keyFoundRef.current == null) {
          keyFoundRef.current = snapshotRef.current().activeMinutes;
        }
        if (event && typeof event === 'object' && event.type === 'sword_found' && event.which === 'steel' && steelFoundRef.current == null) {
          steelFoundRef.current = snapshotRef.current().activeMinutes;
        }
        if (event && typeof event === 'object' && event.type === 'sword_found' && event.which === 'iron' && ironFoundRef.current == null) {
          ironFoundRef.current = snapshotRef.current().activeMinutes;
        }
        if (
          worldRef.current.maze?.small &&
          worldRef.current.keyChestOpened === true &&
          dungeonLogRef.current.clearedAt == null
        ) {
          dungeonLogRef.current.clearedAt = snapshotRef.current().activeMinutes;
        }
        const sound = soundIdFor(event);
        if (sound) playSound(sound);
      }
      if (events.includes('swing')) buzz('swing');
      if (events.includes('potion')) buzz('potion');
      if (events.includes('hurt')) {
        hurtLeft.current = 2;
        shake.value = withSequence(
          withTiming(1, { duration: 20, easing: Easing.linear }),
          withTiming(-1, { duration: 20, easing: Easing.linear }),
          withTiming(0.5, { duration: 20, easing: Easing.linear }),
          withTiming(0, { duration: 20, easing: Easing.linear }),
        );
        buzz('hurt');
      }
      const showHurt = hurtLeft.current > 0;
      if (showHurt !== hurtShown.current) {
        hurtShown.current = showHurt;
        setHurtOn(showHurt);
      }
      if (hurtLeft.current > 0) hurtLeft.current -= 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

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
      if (mapEnlargedRef.current || itemsRef.current) {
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
      if ((event.key === 'b' || event.key === 'B') && !event.repeat) {
        interactRef.current = true;
        interactHeldRef.current = true;
      }
    };
    const up = (event) => {
      if (mapEnlargedRef.current || itemsRef.current) {
        interactHeldRef.current = false;
        return;
      }
      if (event.key === 'b' || event.key === 'B') interactHeldRef.current = false;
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

  const hero = world.hero;
  const blinking = hero.invuln > 0 && Math.floor(hero.invuln * 10) % 2 === 0;
  const sword = swordSpot(hero);
  const boss = world.boss;
  const telegraph = boss?.phase === 'telegraph' && Math.floor(boss.phaseTime * 10) % 2 === 0;
  const wardenFrame =
    boss && boss.phase === 'idle' ? Math.floor((boss.breath ?? 0) / WARDEN_FRAME_SECONDS) % 4 : 0;
  const wardenSource = boss ? wardenSprite(boss.facing ?? 'down', scale, wardenFrame) : null;
  const fire = campfireCell(world.tiles);
  const spawn = roomByName(world.roomName).spawn;
  const mazeRoom = world.maze && world.mazeId ? world.maze.rooms[world.mazeId] : null;
  if (world.maze) {
    if (tensionRef.current.mazeId !== world.mazeId) {
      tensionRef.current = {
        mazeId: world.mazeId ?? '',
        roomName: world.roomName,
        index: runRef.current.completed.length,
        tier: /** @type {0 | 1 | 2 | 3} */ (world.tier),
      };
    }
  } else if (tensionRef.current.roomName !== world.roomName) {
    tensionRef.current = {
      mazeId: '',
      roomName: world.roomName,
      index: runRef.current.completed.length,
      tier: tierFor(beatRef.current, runRef.current),
    };
  }
  const tension = tensionRef.current;
  persistRef.current = () => {
    if (doneRef.current) return;
    const snap = snapshotRef.current();
    const current = worldRef.current;
    if (current.hero.hp < 1) return;
    const director = runRef.current;
    void writeSliceResume({
      version: SLICE_RESUME_VERSION,
      seed: opened.seed,
      budget,
      roomIndex: tension.index,
      roomName: current.roomName,
      beatId: beatRef.current.id,
      tier: tension.tier,
      hearts: current.hero.hp,
      maxHearts: current.maxHearts ?? START_HEARTS,
      heartOverworld: current.heartOverworld === true,
      heartDungeon: current.heartDungeon === true,
      potions: current.potions ?? 0,
      potionsFound: current.potionsFound ?? 0,
      potionsUsed: current.potionsUsed ?? 0,
      heartsPickedUp: current.heartsPickedUp ?? 0,
      archivistsKilled: current.archivistsKilled ?? 0,
      inkHitsTaken: current.inkHitsTaken ?? 0,
      director,
      activeMinutes: snap.activeMinutes,
      pausedMinutes: snap.pausedMinutes,
      markActive: markRef.current.active,
      markPaused: markRef.current.paused,
      entries: entriesRef.current.slice(),
      bossHp: current.boss ? current.boss.hp : null,
      bossDeaths: current.bossDeaths ?? 0,
      bossHpAtEachDeath: (current.bossHpAtEachDeath ?? []).slice(),
      deaths: current.deaths ?? 0,
      damageTaken: current.damageTaken ?? 0,
      lootTaken: current.lootTaken === true,
      wrapUp: wrapUsedRef.current || director.forceFinale === true,
      wrapPending: current.wrapPending === true,
      startedAt: opened.startedAt,
      mazeElapsed: opened.entryElapsed,
      mazePace: opened.entryPace,
      mazeId: current.mazeId,
      visited: (current.visited ?? []).slice(),
      cleared: (current.cleared ?? []).slice(),
      openedChests: (current.openedChests ?? []).slice(),
      wardenHp: current.savedBossHp ?? null,
      hasKey: current.hasKey === true,
      gateKey: current.gateKey === true,
      swordPickupTaken: current.swordPickupTaken === true,
      dungeon: opened.maze.small ? 1 : 2,
      dungeon1EnteredAt: dungeonLogRef.current.enteredAt,
      dungeon1ClearedAt: dungeonLogRef.current.clearedAt,
      gateUnlockedAt: dungeonLogRef.current.gateAt,
      dungeon1: opened.maze.small
        ? {
            seed: opened.seed,
            rooms: opened.maze.count,
            chestOpened: current.keyChestOpened === true,
            cleared: (current.cleared ?? []).slice(),
            visited: (current.visited ?? []).slice(),
            openedChests: (current.openedChests ?? []).slice(),
            swordTaken: current.swordPickupTaken === true,
            exitOpen: current.keyChestOpened === true,
            heartDungeon: current.heartDungeon === true,
            clearedAt: dungeonLogRef.current.clearedAt,
          }
        : handoff?.dungeon1 ?? resume?.dungeon1 ?? null,
      dungeon2Rooms: opened.maze.small ? dungeonLogRef.current.rooms2 : opened.maze.count,
      keyChestOpened: current.keyChestOpened === true,
      bossDoorUnlocked: current.bossDoorUnlocked === true,
      doorUnlock: current.doorUnlock ?? null,
      keyFoundMinutes: keyFoundRef.current,
      swordLevel: current.swordLevel ?? 1,
      ironChestOpened: ironFoundRef.current != null,
      ironFoundMinutes: ironFoundRef.current,
      steelFoundMinutes: steelFoundRef.current,
    });
  };
  const decorIndex = mazeRoom ? mazeRoom.decorIndex : tension.index;
  const heartSpot = world.maze?.heart;
  const decor = useMemo(() => {
    const placed = placeDecor(roomByName(world.roomName), opened.seed, decorIndex, tension.tier);
    if (!heartSpot || world.mazeId !== heartSpot.roomId) return placed;
    return placed.filter((item) => item.col !== heartSpot.col || item.row !== heartSpot.row);
  }, [world.roomName, world.mazeId, opened.seed, decorIndex, tension.tier, heartSpot]);
  decorRef.current = decor;
  const line = world.sign || world.note;
  const mapModel = buildMinimap(world.maze, world.mazeId, world.visited ?? [], width, mapSprite);
  const pauseMenu = active.paused && !itemsOpen && world.phase !== 'dying' && !world.runComplete;
  const mapInteractive = !mapModel.hidden && !mapOpen && !pauseMenu && !line && !world.runComplete;
  const mapMagnify =
    mapOpen && !mapModel.hidden ? enlargedScale(mapModel.width, mapModel.height, mapSprite, width, height) : 1;
  const torchLeft = budget > 0 ? Math.max(0, (budget - active.activeMinutes) / budget) : 0;

  useEffect(() => {
    persistRef.current();
  }, [world.roomName, world.mazeId, world.hasKey, world.keyChestOpened, world.bossDoorUnlocked, world.doorUnlock]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaView style={[styles.screen, { paddingHorizontal: 0, backgroundColor: palette.ui.background }]}>
      <View style={{ width: '100%', paddingHorizontal: 16, paddingTop: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 2 }}>
            {Array.from({ length: world.maxHearts ?? START_HEARTS }, (_, index) => (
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
            {(world.potions ?? 0) > 0 ? (
              <>
                <TileImage source={spriteSource('loot', scale)} size={tilePoints - 2} />
                <Text style={{ color: palette.ui.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>
                  {`x${world.potions}`}
                </Text>
              </>
            ) : null}
            {world.hasKey === true ? (
              <TileImage source={require('../../../assets/sprites/item_key.png')} size={tilePoints - 2} />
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
          <Animated.View style={[{ width: fieldWidth, height: fieldHeight }, playfieldStyle]}>
          <RoomLayer
            tiles={world.tiles}
            scale={scale}
            tilePoints={tilePoints}
            entryCol={world.maze ? -1 : spawn.col}
            entryRow={world.maze ? -1 : spawn.row}
            entrySealed={world.sealed}
            campfireFrame={fireFrame}
            decor={decor}
          />
          {(world.dust ?? []).flatMap((cloud, cloudIndex) =>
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
          {world.monks.map((monk) => {
            if (!monk.alive) return null;
            const frame = (monk.walk ?? 0) > 0 ? Math.floor((monk.walk ?? 0) / MONK_FRAME_SECONDS) % 4 : 0;
            const source = monkSprite(monk.facing ?? 'down', scale, frame);
            return (
              <View
                key={monk.id}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(monk.x, tilePoints, pixelRatio),
                  top: snapPoints(monk.y, tilePoints, pixelRatio),
                }}>
                <TileImage source={source} size={tilePoints} />
                {monk.flash > 0 ? (
                  <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                    <TileImage source={source} size={tilePoints} tint="#ffffff" />
                  </View>
                ) : null}
            </View>
          );
          })}
          {(world.ghosts ?? []).map((ghost, index) =>
            ghost.kind === 'monk' ? (
              <DeathGhostView
                key={`ghost-monk-${index}`}
                ghost={ghost}
                scale={scale}
                tilePoints={tilePoints}
                pixelRatio={pixelRatio}
              />
            ) : null,
          )}
          {(world.archivists ?? []).map((archivist) => {
            if (!archivist.alive) return null;
            const winding = archivist.phase === 'telegraph';
            const frame =
              winding || (archivist.walk ?? 0) <= 0
                ? 0
                : Math.floor((archivist.walk ?? 0) / ARCHIVIST_FRAME_SECONDS) % 4;
            const source = archivistSprite(archivist.facing ?? 'down', scale, frame);
            const flash = archivist.flash > 0 || winding;
            return (
              <View
                key={`archivist-${archivist.id}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: snapPoints(archivist.x, tilePoints, pixelRatio),
                  top: snapPoints(archivist.y, tilePoints, pixelRatio),
                }}>
                <TileImage source={source} size={tilePoints} />
                {flash ? (
                  <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                    <TileImage source={source} size={tilePoints} tint="#ffffff" />
                  </View>
                ) : null}
              </View>
            );
          })}
          {(world.ghosts ?? []).map((ghost, index) =>
            ghost.kind === 'archivist' ? (
              <DeathGhostView
                key={`ghost-archivist-${index}`}
                ghost={ghost}
                scale={scale}
                tilePoints={tilePoints}
                pixelRatio={pixelRatio}
              />
            ) : null,
          )}
          {boss?.alive ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(boss.x, tilePoints, pixelRatio),
                top: snapPoints(boss.y, tilePoints, pixelRatio),
              }}>
              <TileImage source={wardenSource} size={tilePoints} />
              {boss.flash > 0 || telegraph ? (
                <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                  <TileImage source={wardenSource} size={tilePoints} tint="#ffffff" />
                </View>
              ) : null}
            </View>
          ) : null}
          {(world.ghosts ?? []).map((ghost, index) =>
            ghost.kind === 'warden' ? (
              <DeathGhostView
                key={`ghost-warden-${index}`}
                ghost={ghost}
                scale={scale}
                tilePoints={tilePoints}
                pixelRatio={pixelRatio}
              />
            ) : null,
          )}
          {world.maze?.sword && !world.swordPickupTaken && world.mazeId === world.maze.sword.roomId ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: world.maze.sword.col * tilePoints,
                top: world.maze.sword.row * tilePoints,
              }}>
              <TileImage
                source={
                  world.maze.sword.level >= 3
                    ? require('../../../assets/sprites/item_sword_3.png')
                    : require('../../../assets/sprites/item_sword_2.png')
                }
                size={tilePoints}
              />
            </View>
          ) : null}
          {heartSpot && !world.heartDungeon && world.mazeId === heartSpot.roomId ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: heartSpot.col * tilePoints,
                top: heartSpot.row * tilePoints,
              }}>
              <TileImage source={require('../../../assets/sprites/item_heart_container.png')} size={tilePoints} />
            </View>
          ) : null}
          {(world.pickups ?? []).map((drop, index) => (
            <View
              key={`${drop.x},${drop.y},${index}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(drop.x, tilePoints, pixelRatio),
                top: snapPoints(drop.y, tilePoints, pixelRatio),
              }}>
              <TileImage source={spriteSource('heartFull', scale)} size={tilePoints} />
            </View>
          ))}
          {(world.inks ?? []).map((ink, index) => (
            <View
              key={`ink-${index}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(ink.x, tilePoints, pixelRatio),
                top: snapPoints(ink.y, tilePoints, pixelRatio),
              }}>
              <TileImage source={spriteSource('decor_projectile_ink', scale)} size={tilePoints} />
            </View>
          ))}
          {world.shot ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(world.shot.x, tilePoints, pixelRatio),
                top: snapPoints(world.shot.y, tilePoints, pixelRatio),
              }}>
              <TileImage source={spriteSource('shot', scale)} size={tilePoints} />
            </View>
          ) : null}
          {fire && world.campfireHold > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: fire.col * tilePoints,
                top: fire.row * tilePoints - 6,
                width: tilePoints,
                height: 4,
                backgroundColor: palette.ui.button,
              }}>
              <View
                style={{
                  width: tilePoints * Math.min(1, world.campfireHold / CAMPFIRE_SECONDS),
                  height: 4,
                  backgroundColor: palette.ui.text,
                }}
              />
            </View>
          ) : null}
          {world.roomName === 'maiden' ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(MAIDEN_COL * TILE, tilePoints, pixelRatio),
                top: snapPoints(MAIDEN_ROW * TILE, tilePoints, pixelRatio),
              }}>
              <TileImage source={maidenSprite(scale, maidenFrame)} size={tilePoints} />
            </View>
          ) : null}
          {world.phase === 'dying' && (world.deathTime ?? 0) < HERO_FLASH_SECONDS ? (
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
          {world.phase === 'dying' || world.phase === 'fadeOut' ? null : (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: snapPoints(hero.x, tilePoints, pixelRatio),
              top: snapPoints(hero.y, tilePoints, pixelRatio),
              opacity: blinking ? 0.25 : 1,
            }}>
            <TileImage source={heroSprite(hero.facing, scale, walkFrame)} size={tilePoints} />
          </View>
          )}
          {(world.bones ?? []).map((bone) => {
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
          {hero.swordLeft > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: snapPoints(sword.x, tilePoints, pixelRatio),
                top: snapPoints(sword.y, tilePoints, pixelRatio),
                transform: [{ rotate: SWORD_TURN[hero.swordFacing] ?? '0deg' }],
              }}>
              <TileImage source={SWORD_SWING[swordSwingFile(world.swordLevel)]} size={tilePoints} />
            </View>
          ) : null}
          {hurtOn ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: fieldWidth,
                height: fieldHeight,
                backgroundColor: palette.hurtFlash,
                opacity: 0.45,
              }}
            />
          ) : null}
          {world.phase === 'fadeOut' || world.phase === 'fadeIn' || world.phase === 'roomOut' || world.phase === 'roomIn' ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: fieldWidth,
                height: fieldHeight,
                backgroundColor: palette.darkest,
                opacity: fadeOpacity(world.phase, world.fade),
              }}
            />
          ) : null}
          </Animated.View>
          {line ? (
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
              <Text
                style={{ color: palette.ui.text, fontSize: 14, lineHeight: 18, textAlign: 'center' }}>
                {line}
              </Text>
            </View>
          ) : null}
          {mapOpen ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: fieldWidth,
                height: fieldHeight,
                backgroundColor: MAP_PANEL,
                borderWidth: Math.round(mapSprite * pixelRatio) / pixelRatio,
                borderColor: MAP_PANEL_EDGE,
              }}
            />
          ) : null}
        </View>
      </View>
      <View
        style={{ flex: 1 }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout;
          const prev = mapGapRef.current;
          if (
            prev &&
            prev.x === next.x &&
            prev.y === next.y &&
            prev.width === next.width &&
            prev.height === next.height
          ) {
            return;
          }
          mapGapRef.current = next;
          setMapGap(next);
        }}
      />
      <View style={{ alignItems: 'center', gap: 6, paddingBottom: 4, width: '100%' }}>
        <SliceControls
          suspended={mapOpen || itemsOpen}
          onMove={setMove}
          onAttack={() => {
            if (mapEnlargedRef.current || itemsRef.current) return;
            attackRef.current = true;
          }}
          onInteract={() => {
            if (mapEnlargedRef.current || itemsRef.current) return;
            interactRef.current = true;
          }}
          onInteractHeld={(held) => {
            if (mapEnlargedRef.current || itemsRef.current) {
              interactHeldRef.current = false;
              return;
            }
            interactHeldRef.current = held;
          }}
        />
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, width: '100%' }}>
          <HudButton
            label="Items"
            fill
            onPress={openItems}
          />
          <HudButton
            label="Inventory"
            disabled={(world.potions ?? 0) < 1}
            fill
            icon={(world.potions ?? 0) > 0 ? spriteSource('loot', scale) : undefined}
            count={(world.potions ?? 0) > 0 ? world.potions : undefined}
            onPress={() => {
              if (mapEnlargedRef.current || itemsRef.current) return;
              potionRef.current = true;
            }}
          />
          <HudButton
            label="Wrap it up"
            fill
            onPress={() => {
              if (mapEnlargedRef.current || itemsRef.current || wrapUsedRef.current) return;
              wrapUsedRef.current = true;
              runRef.current = { ...runRef.current, forceFinale: true };
              const current = worldRef.current;
              const unlock =
                current.doorUnlock === 'key' || current.doorUnlock === 'wrap_it_up' ? current.doorUnlock : 'wrap_it_up';
              worldRef.current = {
                ...current,
                wrapUp: true,
                wrapPending: current.wrapUp ? current.wrapPending === true : true,
                bossDoorUnlocked: true,
                doorUnlock: unlock,
              };
              setWorld(worldRef.current);
            }}
          />
          <HudButton
            label="Pause"
            fill
            onPress={() => {
              if (mapEnlargedRef.current || itemsRef.current) return;
              setSlicePaused(true);
            }}
          />
        </View>
      </View>
      {line ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={() => {
            dismissRef.current = true;
          }}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
        />
      ) : null}
      {active.paused && !itemsOpen && world.phase !== 'dying' && !world.runComplete ? (
        <View style={overlayStyle}>
          <HudButton label="Resume" onPress={() => setSlicePaused(false)} />
          <HudButton label="Quit" onPress={onQuit} />
        </View>
      ) : null}
      {mapGap && world.maze && !mapOpen ? (
        <View
          pointerEvents={mapInteractive ? 'box-none' : 'none'}
          style={{
            position: 'absolute',
            left: mapGap.x,
            top: mapGap.y,
            width: mapGap.width,
            height: mapGap.height,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {mapInteractive ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Map"
              onPress={openMap}
              style={{ padding: MAP_TAP_MARGIN * mapSprite }}>
              <Minimap
                maze={world.maze}
                mazeId={world.mazeId}
                visited={world.visited ?? []}
                screenWidth={width}
                pixelRatio={pixelRatio}
              />
            </Pressable>
          ) : (
            <Minimap
              maze={world.maze}
              mazeId={world.mazeId}
              visited={world.visited ?? []}
              screenWidth={width}
              pixelRatio={pixelRatio}
            />
          )}
        </View>
      ) : null}
    </SafeAreaView>
    {itemsOpen ? (
      <ItemsPanel
        swordLevel={world.swordLevel ?? 1}
        hp={world.hero.hp}
        maxHp={world.maxHearts ?? START_HEARTS}
        potions={world.potions ?? 0}
        hasKey={world.hasKey === true}
        gateKey={world.gateKey === true}
        scale={scale}
        borderWidth={mapSprite}
        onClose={closeItems}
      />
    ) : null}
    {mapOpen && mapMagnify >= 1 ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close map"
        onPress={() => collapseMapRef.current(false)}
        style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
        <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Minimap
            maze={world.maze}
            mazeId={world.mazeId}
            visited={world.visited ?? []}
            screenWidth={width}
            pixelRatio={pixelRatio}
            magnify={mapMagnify}
          />
        </View>
      </Pressable>
    ) : null}
    </GestureHandlerRootView>
  );
}

/**
 * Death fades over 350ms. A room change fades over 150ms.
 * @param {string} phase
 * @param {number} fade
 */
function fadeOpacity(phase, fade) {
  const limit = phase === 'roomOut' || phase === 'roomIn' ? ROOM_FADE_SECONDS : FADE_SECONDS;
  if (phase === 'fadeOut' || phase === 'roomOut') return fade / limit;
  return 1 - fade / limit;
}

/**
 * @param {'swing' | 'hurt' | 'potion'} kind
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
 * The sword tile points up. Park it one tile ahead of the hero and rotate it.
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

/**
 * @param {number} budget
 * @param {Record<string, any> | null} resume
 */
/**
 * @param {import('../../../game/maze.js').Maze} maze
 * @param {string} mazeId
 * @param {number} seed
 * @param {string} startedAt
 * @param {number} entryElapsed
 * @param {number} entryPace
 */
function sessionFromMaze(maze, mazeId, seed, startedAt, entryElapsed, entryPace) {
  const room = maze.rooms[mazeId];
  const beat = room ? sliceBeatById(room.beatId) : undefined;
  if (!beat) throw new Error(`Missing slice beat for ${mazeId}`);
  return { seed, startedAt, beat, maze, mazeId, entryElapsed, entryPace };
}

/**
 * @param {number} budget
 * @param {Record<string, any> | null} resume
 */
function openingSession(budget, resume, handoff) {
  if (handoff) {
    const director = /** @type {import('../../../engine/director.js').RunState} */ (handoff.director);
    if (handoff.dungeon === 1) {
      const stored = handoff.dungeon1?.rooms;
      const rooms =
        typeof stored === 'number'
          ? stored
          : dungeon1RoomCount(Math.max(0, budget - director.elapsedMinutes));
      const maze = buildSmallMaze(/** @type {number} */ (handoff.seed), rooms);
      const mazeId = handoff.forceFinale === true ? maze.specialId : maze.startId;
      return sessionFromMaze(
        maze,
        mazeId,
        /** @type {number} */ (handoff.seed),
        /** @type {string} */ (handoff.startedAt),
        director.elapsedMinutes,
        director.paceFactor,
      );
    }
    const maze = buildMaze(director);
    const mazeId = handoff.forceFinale === true ? maze.anteId : maze.startId;
    return sessionFromMaze(
      maze,
      mazeId,
      /** @type {number} */ (handoff.seed),
      /** @type {string} */ (handoff.startedAt),
      director.elapsedMinutes,
      director.paceFactor,
    );
  }
  if (resume) {
    if (resume.dungeon === 1) {
      const stored = resume.dungeon1?.rooms;
      const rooms =
        typeof stored === 'number'
          ? stored
          : dungeon1RoomCount(Math.max(0, budget * (1 - OVERWORLD_SHARE)));
      const maze = buildSmallMaze(/** @type {number} */ (resume.seed), rooms);
      return sessionFromMaze(
        maze,
        /** @type {string} */ (resume.mazeId),
        /** @type {number} */ (resume.seed),
        /** @type {string} */ (resume.startedAt),
        /** @type {number} */ (resume.mazeElapsed),
        /** @type {number} */ (resume.mazePace),
      );
    }
    const maze = buildMaze({
      budgetMinutes: /** @type {number} */ (resume.budget),
      seed: /** @type {number} */ (resume.seed),
      elapsedMinutes: /** @type {number} */ (resume.mazeElapsed),
      completed: [],
      paceFactor: /** @type {number} */ (resume.mazePace),
      forceFinale: false,
    });
    return sessionFromMaze(
      maze,
      /** @type {string} */ (resume.mazeId),
      /** @type {number} */ (resume.seed),
      /** @type {string} */ (resume.startedAt),
      /** @type {number} */ (resume.mazeElapsed),
      /** @type {number} */ (resume.mazePace),
    );
  }
  const seed = Math.floor(Math.random() * 0x100000000) >>> 0;
  const startedAt = new Date().toISOString();
  const run = createRunState(budget, seed);
  const maze = buildMaze(run);
  return sessionFromMaze(maze, maze.startId, seed, startedAt, run.elapsedMinutes, run.paceFactor);
}

/**
 * @param {string[][]} tiles
 * @returns {{ col: number, row: number } | null}
 */
function campfireCell(tiles) {
  for (let row = 0; row < tiles.length; row += 1) {
    const col = tiles[row].indexOf('campfire');
    if (col >= 0) return { col, row };
  }
  return null;
}
