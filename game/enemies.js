// @ts-check

/**
 * Drowned monks for the current room.
 * Plain ESM: do not import React, React Native, or Expo.
 */

import { inkRect } from './combat.js';
import { moveBody, overlapsSolid, solidAt, TILE } from './collision.js';
import { facingFromVector } from './input.js';

export const MONK_HP = 2;
export const MONK_TILES_PER_SECOND = 1.5;
export const MONK_AGGRO_TILES = 4;

/**
 * @typedef {import('./input.js').Facing} Facing
 * @typedef {{
 *   id: string,
 *   x: number,
 *   y: number,
 *   homeX: number,
 *   homeY: number,
 *   hp: number,
 *   flash: number,
 *   alive: boolean,
 *   facing: Facing,
 *   walk: number,
 * }} Monk
 */

/**
 * @param {{ col: number, row: number }[]} spawns
 * @returns {Monk[]}
 */
export function createMonks(spawns) {
  return spawns.map((spawn) => createMonk(spawn.col * TILE, spawn.row * TILE));
}

/**
 * @param {number} x
 * @param {number} y
 * @returns {Monk}
 */
export function createMonk(x, y) {
  return {
    id: `${x},${y}`,
    x,
    y,
    homeX: x,
    homeY: y,
    hp: MONK_HP,
    flash: 0,
    alive: true,
    facing: 'down',
    walk: 0,
  };
}

/**
 * Walk toward the hero on one axis when the centers are within 4 tiles.
 * A blocked axis tries the other one, so a pillar does not freeze the monk.
 * @param {Monk} monk
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Monk}
 */
export function stepMonk(monk, hero, dtSeconds, tiles) {
  const flash = Math.max(0, monk.flash - dtSeconds);
  if (!monk.alive) {
    if (flash === monk.flash) return monk;
    return { ...monk, flash };
  }
  const dx = hero.x - monk.x;
  const dy = hero.y - monk.y;
  const base = flash === monk.flash ? monk : { ...monk, flash };
  const walk = monk.walk ?? 0;
  if (Math.hypot(dx, dy) / TILE > MONK_AGGRO_TILES) {
    if (walk === 0) return base;
    return { ...base, walk: 0 };
  }
  const step = MONK_TILES_PER_SECOND * TILE * dtSeconds;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const primary = axisStep(dx, dy, step, horizontal);
  const secondary = axisStep(dx, dy, step, !horizontal);
  let moved = moveBody(base.x, base.y, primary.x, primary.y, tiles);
  if (moved.x === base.x && moved.y === base.y) {
    moved = moveBody(base.x, base.y, secondary.x, secondary.y, tiles);
  }
  const moving = moved.x !== monk.x || moved.y !== monk.y;
  if (!moving && base === monk && walk === 0) return monk;
  return {
    ...base,
    x: moved.x,
    y: moved.y,
    facing: moving ? facingFromVector(dx, dy, monk.facing ?? 'down') : (monk.facing ?? 'down'),
    walk: moving ? walk + dtSeconds : 0,
  };
}

/**
 * @param {number} dx
 * @param {number} dy
 * @param {number} step
 * @param {boolean} horizontal
 * @returns {{ x: number, y: number }}
 */
function axisStep(dx, dy, step, horizontal) {
  if (horizontal) return { x: Math.sign(dx) * step, y: 0 };
  return { x: 0, y: Math.sign(dy) * step };
}

export const BOSS_HP = 8;
/** Idle between lunges. The spec calls this "every few seconds". */
export const BOSS_IDLE = 3;
export const BOSS_TELEGRAPH = 0.5;
export const BOSS_DASH = 0.4;
export const BOSS_DASH_TILES_PER_SECOND = 6;
export const BOSS_RECOVER = 0.8;
export const BOSS_SHOT_EVERY = 2.5;
export const SHOT_TILES_PER_SECOND = 2;

/**
 * @typedef {'idle' | 'telegraph' | 'dash' | 'recover'} BossPhase
 * @typedef {{ x: number, y: number, vx: number, vy: number }} Shot
 * @typedef {{
 *   x: number,
 *   y: number,
 *   hp: number,
 *   flash: number,
 *   alive: boolean,
 *   phase: BossPhase,
 *   phaseTime: number,
 *   dashX: number,
 *   dashY: number,
 *   shotTime: number,
 *   facing: Facing,
 *   breath: number,
 * }} Boss
 */

/**
 * @param {{ col: number, row: number }} spawn
 * @returns {Boss}
 */
export function createBoss(spawn) {
  return {
    x: spawn.col * TILE,
    y: spawn.row * TILE,
    hp: BOSS_HP,
    flash: 0,
    alive: true,
    phase: 'idle',
    phaseTime: 0,
    dashX: 0,
    dashY: 0,
    shotTime: 0,
    facing: 'down',
    breath: 0,
  };
}

/**
 * @param {Boss} boss
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @param {Shot | null} shot
 * @returns {{ boss: Boss, shot: Shot | null }}
 */
export function stepBoss(boss, hero, dtSeconds, tiles, shot) {
  const flash = Math.max(0, boss.flash - dtSeconds);
  let nextShot = moveShot(shot, dtSeconds, tiles);
  if (!boss.alive) {
    if (flash === boss.flash && nextShot === shot) return { boss, shot: nextShot };
    return { boss: flash === boss.flash ? boss : { ...boss, flash }, shot: nextShot };
  }

  let phase = boss.phase;
  let phaseTime = boss.phaseTime + dtSeconds;
  let dashX = boss.dashX;
  let dashY = boss.dashY;
  let x = boss.x;
  let y = boss.y;
  let shotTime = boss.shotTime + dtSeconds;

  if (phase === 'idle' && phaseTime + 1e-4 >= BOSS_IDLE) {
    phase = 'telegraph';
    phaseTime = 0;
  } else if (phase === 'telegraph' && phaseTime + 1e-4 >= BOSS_TELEGRAPH) {
    const aim = aimAt(boss.x, boss.y, hero);
    dashX = aim.x;
    dashY = aim.y;
    phase = 'dash';
    phaseTime = 0;
  } else if (phase === 'dash' && phaseTime + 1e-4 >= BOSS_DASH) {
    phase = 'recover';
    phaseTime = 0;
  } else if (phase === 'recover' && phaseTime + 1e-4 >= BOSS_RECOVER) {
    phase = 'idle';
    phaseTime = 0;
  }

  if (phase === 'dash') {
    const dist = BOSS_DASH_TILES_PER_SECOND * TILE * dtSeconds;
    const moved = moveBody(x, y, dashX * dist, dashY * dist, tiles);
    x = moved.x;
    y = moved.y;
  }

  if (shotTime + 1e-4 >= BOSS_SHOT_EVERY && !nextShot) {
    const aim = aimAt(x, y, hero);
    const speed = SHOT_TILES_PER_SECOND * TILE;
    nextShot = { x, y, vx: aim.x * speed, vy: aim.y * speed };
    shotTime = 0;
  }

  let facing = boss.facing ?? 'down';
  let breath = boss.breath ?? 0;
  if (phase === 'dash') facing = facingFromVector(dashX, dashY, facing);
  else if (phase !== 'recover') facing = facingFromVector(hero.x - x, hero.y - y, facing);
  if (phase === 'idle') breath += dtSeconds;

  const same =
    flash === boss.flash &&
    phase === boss.phase &&
    phaseTime === boss.phaseTime &&
    x === boss.x &&
    y === boss.y &&
    dashX === boss.dashX &&
    dashY === boss.dashY &&
    shotTime === boss.shotTime &&
    facing === (boss.facing ?? 'down') &&
    breath === (boss.breath ?? 0) &&
    nextShot === shot;
  if (same) return { boss, shot };
  return {
    boss: { ...boss, flash, phase, phaseTime, x, y, dashX, dashY, shotTime, facing, breath },
    shot: nextShot,
  };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number }} hero
 * @returns {{ x: number, y: number }}
 */
function aimAt(x, y, hero) {
  const dx = hero.x - x;
  const dy = hero.y - y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/**
 * @param {Shot | null} shot
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Shot | null}
 */
function moveShot(shot, dtSeconds, tiles) {
  if (!shot) return null;
  const x = shot.x + shot.vx * dtSeconds;
  const y = shot.y + shot.vy * dtSeconds;
  if (overlapsWall(x, y, tiles)) return null;
  if (x === shot.x && y === shot.y) return shot;
  return { ...shot, x, y };
}

/**
 * The projectile uses the same body inset as the hero.
 * @param {number} x
 * @param {number} y
 * @param {string[][]} tiles
 * @returns {boolean}
 */
function overlapsWall(x, y, tiles) {
  return overlapsSolid(x, y, tiles);
}

export const ARCHIVIST_HP = 2;
export const ARCHIVIST_TILES_PER_SECOND = 1.2;
/** Closer than this, he backs away. Farther than ARCHIVIST_FAR, he walks in. */
export const ARCHIVIST_NEAR = 3;
export const ARCHIVIST_FAR = 5;
/** He only starts a throw while the hero is this close. */
export const ARCHIVIST_RANGE = 6;
export const ARCHIVIST_ATTACK = 3;
export const ARCHIVIST_TELEGRAPH = 0.4;
export const INK_TILES_PER_SECOND = 2.5;
/** Walk loop. The screen reads this so the frames stay on the step clock. */
export const ARCHIVIST_FRAME_SECONDS = 0.25;

/**
 * @typedef {'wait' | 'telegraph'} ArchivistPhase
 * @typedef {{
 *   id: string,
 *   x: number,
 *   y: number,
 *   homeX: number,
 *   homeY: number,
 *   hp: number,
 *   flash: number,
 *   alive: boolean,
 *   facing: Facing,
 *   walk: number,
 *   phase: ArchivistPhase,
 *   wait: number,
 *   telegraph: number,
 * }} Archivist
 */

/**
 * How many E markers become archivists. Tier 0 stays all monks.
 * A room keeps at least one monk. Two markers never yield two archivists.
 * The boss room does not use this.
 * @param {number} enemyCount
 * @param {number} tier
 * @returns {number}
 */
export function archivistCount(enemyCount, tier) {
  if (tier !== 1 && tier !== 2) return 0;
  if (enemyCount <= 1) return 0;
  const want = tier === 1 ? 1 : 2;
  const cap = enemyCount === 2 ? 1 : enemyCount - 1;
  return Math.min(want, cap);
}

/**
 * The farthest markers from the entry become archivists. The rest stay monks.
 * Distance is Manhattan. A tie prefers the higher row, then the higher column.
 * @param {{ col: number, row: number }[]} spawns
 * @param {{ col: number, row: number }} entry
 * @param {number} tier
 * @returns {{ monks: { col: number, row: number }[], archivists: { col: number, row: number }[] }}
 */
export function assignEnemyRoles(spawns, entry, tier) {
  const count = archivistCount(spawns.length, tier);
  if (count <= 0) return { monks: spawns.slice(), archivists: [] };
  const ranked = spawns.map((spawn, index) => ({
    spawn,
    index,
    dist: Math.abs(spawn.col - entry.col) + Math.abs(spawn.row - entry.row),
  }));
  ranked.sort(
    (a, b) => b.dist - a.dist || b.spawn.row - a.spawn.row || b.spawn.col - a.spawn.col || a.index - b.index,
  );
  /** @type {Set<number>} */
  const chosen = new Set(ranked.slice(0, count).map((item) => item.index));
  /** @type {{ col: number, row: number }[]} */
  const monks = [];
  /** @type {{ col: number, row: number }[]} */
  const archivists = [];
  spawns.forEach((spawn, index) => {
    if (chosen.has(index)) archivists.push(spawn);
    else monks.push(spawn);
  });
  return { monks, archivists };
}

/**
 * @param {{ col: number, row: number }[]} spawns
 * @returns {Archivist[]}
 */
export function createArchivists(spawns) {
  return spawns.map((spawn) => createArchivist(spawn.col * TILE, spawn.row * TILE));
}

/**
 * @param {number} x
 * @param {number} y
 * @returns {Archivist}
 */
export function createArchivist(x, y) {
  return {
    id: `${x},${y}`,
    x,
    y,
    homeX: x,
    homeY: y,
    hp: ARCHIVIST_HP,
    flash: 0,
    alive: true,
    facing: 'down',
    walk: 0,
    phase: 'wait',
    wait: 0,
    telegraph: 0,
  };
}

/**
 * Keep between 3 and 5 tiles. Back away on a cardinal that still gains
 * distance, or stand if every such step is blocked. Throw on a 3 second
 * clock once the hero is within 6 tiles.
 * @param {Archivist} archivist
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {{ archivist: Archivist, ink: Shot | null }}
 */
export function stepArchivist(archivist, hero, dtSeconds, tiles) {
  const flash = Math.max(0, archivist.flash - dtSeconds);
  if (!archivist.alive) {
    if (flash === archivist.flash) return { archivist, ink: null };
    return { archivist: { ...archivist, flash }, ink: null };
  }
  const dx = hero.x - archivist.x;
  const dy = hero.y - archivist.y;
  const dist = Math.hypot(dx, dy) / TILE;
  const step = ARCHIVIST_TILES_PER_SECOND * TILE * dtSeconds;
  let moved = { x: archivist.x, y: archivist.y };
  if (dist < ARCHIVIST_NEAR) moved = retreat(archivist.x, archivist.y, hero, step, tiles);
  else if (dist > ARCHIVIST_FAR) moved = approach(archivist.x, archivist.y, dx, dy, step, tiles);
  const moving = moved.x !== archivist.x || moved.y !== archivist.y;

  let phase = archivist.phase ?? 'wait';
  let wait = archivist.wait ?? 0;
  let telegraph = archivist.telegraph ?? 0;
  /** @type {Shot | null} */
  let ink = null;
  if (phase === 'telegraph') {
    telegraph += dtSeconds;
    if (telegraph + 1e-4 >= ARCHIVIST_TELEGRAPH) {
      const aim = aimAt(moved.x, moved.y, hero);
      const speed = INK_TILES_PER_SECOND * TILE;
      ink = { x: moved.x, y: moved.y, vx: aim.x * speed, vy: aim.y * speed };
      phase = 'wait';
      wait = ARCHIVIST_TELEGRAPH;
      telegraph = 0;
    }
  } else if (wait < ARCHIVIST_ATTACK) {
    wait += dtSeconds;
  }
  const distNow = Math.hypot(hero.x - moved.x, hero.y - moved.y) / TILE;
  if (phase === 'wait' && wait + 1e-4 >= ARCHIVIST_ATTACK && distNow <= ARCHIVIST_RANGE) {
    phase = 'telegraph';
    telegraph = 0;
  }

  let walk = archivist.walk ?? 0;
  if (!moving) walk = 0;
  else if (phase !== 'telegraph') walk += dtSeconds;
  const facing = facingFromVector(dx, dy, archivist.facing ?? 'down');
  const same =
    flash === archivist.flash &&
    moved.x === archivist.x &&
    moved.y === archivist.y &&
    phase === (archivist.phase ?? 'wait') &&
    wait === (archivist.wait ?? 0) &&
    telegraph === (archivist.telegraph ?? 0) &&
    walk === (archivist.walk ?? 0) &&
    facing === (archivist.facing ?? 'down') &&
    !ink;
  if (same) return { archivist, ink: null };
  return {
    archivist: { ...archivist, flash, x: moved.x, y: moved.y, phase, wait, telegraph, walk, facing },
    ink,
  };
}

/**
 * @param {Archivist[]} archivists
 * @param {{ x: number, y: number }} hero
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @param {Shot[]} inks
 * @returns {{ archivists: Archivist[], inks: Shot[] }}
 */
export function stepArchivists(archivists, hero, dtSeconds, tiles, inks) {
  let same = true;
  /** @type {Shot[]} */
  const fired = [];
  const next = archivists.map((archivist) => {
    const stepped = stepArchivist(archivist, hero, dtSeconds, tiles);
    if (stepped.archivist !== archivist) same = false;
    if (stepped.ink) fired.push(stepped.ink);
    return stepped.archivist;
  });
  const moved = moveInks(inks, dtSeconds, tiles);
  if (same && moved === inks && fired.length === 0) return { archivists, inks };
  return {
    archivists: same ? archivists : next,
    inks: fired.length === 0 ? moved : [...moved, ...fired],
  };
}

/**
 * Ink stops on a wall or a pillar. The sword does not touch it.
 * @param {Shot[]} inks
 * @param {number} dtSeconds
 * @param {string[][]} tiles
 * @returns {Shot[]}
 */
function moveInks(inks, dtSeconds, tiles) {
  if (inks.length === 0) return inks;
  let same = true;
  /** @type {Shot[]} */
  const next = [];
  for (const ink of inks) {
    const x = ink.x + ink.vx * dtSeconds;
    const y = ink.y + ink.vy * dtSeconds;
    if (inkHitsSolid(x, y, tiles)) {
      same = false;
      continue;
    }
    if (x === ink.x && y === ink.y) next.push(ink);
    else {
      same = false;
      next.push({ ...ink, x, y });
    }
  }
  return same ? inks : next;
}

/**
 * The 6x6 ink hitbox, not the hero's body.
 * @param {number} x
 * @param {number} y
 * @param {string[][]} tiles
 * @returns {boolean}
 */
function inkHitsSolid(x, y, tiles) {
  const rect = inkRect(x, y);
  const x0 = Math.floor(rect.x / TILE);
  const y0 = Math.floor(rect.y / TILE);
  const x1 = Math.floor((rect.x + rect.w - 1e-9) / TILE);
  const y1 = Math.floor((rect.y + rect.h - 1e-9) / TILE);
  for (let row = y0; row <= y1; row += 1) {
    for (let col = x0; col <= x1; col += 1) {
      if (solidAt(tiles, col, row)) return true;
    }
  }
  return false;
}

/**
 * One cardinal step that increases the distance. A blocked step is skipped.
 * If none of them fit, he stays put.
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number }} hero
 * @param {number} step
 * @param {string[][]} tiles
 * @returns {{ x: number, y: number }}
 */
function retreat(x, y, hero, step, tiles) {
  const awayX = x - hero.x;
  const awayY = y - hero.y;
  const options = [
    { dx: step, dy: 0, score: awayX },
    { dx: -step, dy: 0, score: -awayX },
    { dx: 0, dy: step, score: awayY },
    { dx: 0, dy: -step, score: -awayY },
  ];
  options.sort((a, b) => b.score - a.score || Math.abs(b.dx) - Math.abs(a.dx));
  for (const option of options) {
    if (option.score <= 0) break;
    const moved = moveBody(x, y, option.dx, option.dy, tiles);
    if (moved.x !== x || moved.y !== y) return moved;
  }
  return { x, y };
}

/**
 * Close the gap on one axis, then the other, the same slide a monk uses.
 * @param {number} x
 * @param {number} y
 * @param {number} dx
 * @param {number} dy
 * @param {number} step
 * @param {string[][]} tiles
 * @returns {{ x: number, y: number }}
 */
function approach(x, y, dx, dy, step, tiles) {
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const primary = axisStep(dx, dy, step, horizontal);
  const secondary = axisStep(dx, dy, step, !horizontal);
  const moved = moveBody(x, y, primary.x, primary.y, tiles);
  if (moved.x !== x || moved.y !== y) return moved;
  return moveBody(x, y, secondary.x, secondary.y, tiles);
}
