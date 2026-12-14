// @ts-check

/**
 * Every seed from 1 to 1000, at each overworld budget.
 * Run from the project root: npm run simulate:overworld
 */

import { isSolid } from '../content/tiles.js';
import { bearSpawns } from '../game/bear.js';
import { BIOME_LOOK, ENTRANCE_DISTANCE_SHARE, biomeSpawnChance, snowBand } from '../game/biomes.js';
import { COLS, ROWS, sliceBudgetSteps } from '../game/constants.js';
import { lizardSpawns } from '../game/lizard.js';
import { SPAWN_COL, SPAWN_ROW, generateOverworld } from '../game/overworld.js';
import { START_HEARTS, TILES_PER_SECOND } from '../game/sliceHero.js';
import { spiderSpawns } from '../game/spider.js';

const SEEDS = 1000;
const BUDGETS = sliceBudgetSteps();

/** @type {string[]} */
const failures = [];
let straightPickups = 0;
let sweepPickups = 0;
let heartRuns = 0;

for (const budget of BUDGETS) {
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    let world;
    try {
      world = generateOverworld(seed, budget);
    } catch (error) {
      failures.push(`${budget} min seed ${seed}  threw ${error instanceof Error ? error.message : error}`);
      continue;
    }
    const aligned = gapFault(world);
    if (aligned) failures.push(`${budget} min seed ${seed}  ${aligned}`);
    const linked = linkFault(world);
    if (linked) failures.push(`${budget} min seed ${seed}  ${linked}`);
    const biomes = biomeFault(world, budget);
    if (biomes) failures.push(`${budget} min seed ${seed}  ${biomes}`);
    const distance = entranceFault(world);
    if (distance) failures.push(`${budget} min seed ${seed}  ${distance}`);
    const gate = gateFault(world);
    if (gate) failures.push(`${budget} min seed ${seed}  ${gate}`);
    if (!canReachGate(world)) {
      failures.push(`${budget} min seed ${seed}  gate is not reachable from the spawn`);
    }
    const spawn = spawnFault(world);
    if (spawn) failures.push(`${budget} min seed ${seed}  ${spawn}`);
    const crowded = blockFault(world);
    if (crowded) failures.push(`${budget} min seed ${seed}  ${crowded}`);
    const enemies = enemyFault(world, seed);
    if (enemies) failures.push(`${budget} min seed ${seed}  ${enemies}`);
    const man = oldManFault(world);
    if (man) failures.push(`${budget} min seed ${seed}  ${man}`);
    if (!canReachEntrance(world)) {
      failures.push(`${budget} min seed ${seed}  entrance is not reachable from the spawn`);
    }
    heartRuns += 1;
    const from = { c: world.spawn.col, r: world.spawn.row, sc: world.start.col, sr: world.start.row };
    const goal = {
      c: world.entrance.col,
      r: world.entrance.row,
      sc: world.entrance.screenCol,
      sr: world.entrance.screenRow,
    };
    if (pathCrossesHeart(world, from, goal)) straightPickups += 1;
    if (sweepCrossesHeart(world)) sweepPickups += 1;
  }
}

console.log(
  `overworld hero starts at ${START_HEARTS} hearts; straight path picks up the container on ${straightPickups} of ${heartRuns}; sweep picks it up on ${sweepPickups}`,
);
if (failures.length > 0) {
  for (const line of failures) console.log(line);
  console.log(`FAIL  ${failures.length}`);
  process.exit(1);
}

console.log(`PASS  seeds 1..${SEEDS}  budgets ${BUDGETS.join(', ')}`);
console.log('Walks at four tiles a second. Shortest is a straight line. Sweep visits screens from the bottom until the cave.');
for (const budget of [10, 20]) {
  for (const seed of [1, 2, 3]) {
    const world = generateOverworld(seed, budget);
    const tiles = shortestTiles(world);
    const sweep = sweepTiles(world);
    const dist =
      Math.abs(world.entrance.screenCol - world.start.col) +
      Math.abs(world.entrance.screenRow - world.start.row);
    const straight = tiles == null ? 'none' : `${(tiles / TILES_PER_SECOND).toFixed(1)} s`;
    const looked = sweep == null ? 'none' : `${(sweep / TILES_PER_SECOND).toFixed(1)} s`;
    console.log(
      `${budget} min  seed ${seed}  grid ${world.width}x${world.height}  entrance (${world.entrance.screenCol},${world.entrance.screenRow})  manhattan ${dist}  straight ${straight}  sweep ${looked}`,
    );
  }
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function gapFault(world) {
  for (let row = 0; row < world.height; row += 1) {
    for (let col = 0; col < world.width; col += 1) {
      const screen = world.screens[row]?.[col];
      if (!screen) return `missing screen ${col},${row}`;
      const east = world.screens[row]?.[col + 1];
      if (col + 1 < world.width) {
        if (!east) return `missing east of ${col},${row}`;
        if (screen.gaps.east == null || screen.gaps.east !== east.gaps.west) {
          return `east gap of ${col},${row} does not match`;
        }
        if (!gapOpen(screen, 'east', screen.gaps.east) || !gapOpen(east, 'west', east.gaps.west)) {
          return `east gap of ${col},${row} is blocked`;
        }
      } else if (screen.gaps.east != null) {
        return `outside east gap on ${col},${row}`;
      }
      const south = world.screens[row + 1]?.[col];
      if (row + 1 < world.height) {
        if (!south) return `missing south of ${col},${row}`;
        if (screen.gaps.south == null || screen.gaps.south !== south.gaps.north) {
          return `south gap of ${col},${row} does not match`;
        }
        if (!gapOpen(screen, 'south', screen.gaps.south) || !gapOpen(south, 'north', south.gaps.north)) {
          return `south gap of ${col},${row} is blocked`;
        }
      } else if (screen.gaps.south != null) {
        return `outside south gap on ${col},${row}`;
      }
    }
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').OverworldScreen} screen
 * @param {'north' | 'south' | 'west' | 'east'} edge
 * @param {number | null} origin
 */
function gapOpen(screen, edge, origin) {
  if (origin == null) return false;
  for (let step = 0; step < 2; step += 1) {
    const col = edge === 'west' ? 0 : edge === 'east' ? COLS - 1 : origin + step;
    const row = edge === 'north' ? 0 : edge === 'south' ? ROWS - 1 : origin + step;
    if (isSolid(screen.tiles[row]?.[col])) return false;
  }
  return true;
}

/**
 * Every screen is reachable from the start by crossing an aligned gap.
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function linkFault(world) {
  /** @type {Set<string>} */
  const seen = new Set([`${world.start.col},${world.start.row}`]);
  /** @type {{ col: number, row: number }[]} */
  const queue = [{ col: world.start.col, row: world.start.row }];
  while (queue.length > 0) {
    const cell = queue.pop();
    if (!cell) continue;
    const screen = world.screens[cell.row]?.[cell.col];
    if (!screen) return `missing screen ${cell.col},${cell.row}`;
    /** @type {{ col: number, row: number }[]} */
    const next = [];
    if (screen.gaps.north != null) next.push({ col: cell.col, row: cell.row - 1 });
    if (screen.gaps.south != null) next.push({ col: cell.col, row: cell.row + 1 });
    if (screen.gaps.west != null) next.push({ col: cell.col - 1, row: cell.row });
    if (screen.gaps.east != null) next.push({ col: cell.col + 1, row: cell.row });
    for (const step of next) {
      const key = `${step.col},${step.row}`;
      if (seen.has(key)) continue;
      if (!world.screens[step.row]?.[step.col]) return `a gap leaves the grid at ${key}`;
      seen.add(key);
      queue.push(step);
    }
  }
  if (seen.size !== world.width * world.height) return `${seen.size} of ${world.width * world.height} screens connect`;
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @param {number} budget
 * @returns {string | null}
 */
function biomeFault(world, budget) {
  const home = world.screens[world.start.row]?.[world.start.col];
  if (!home) return 'start screen is missing';
  if (home.biome !== 'grass') return `start screen is ${home.biome}`;
  const neighbors = [
    { col: world.start.col, row: world.start.row - 1 },
    { col: world.start.col - 1, row: world.start.row },
    { col: world.start.col + 1, row: world.start.row },
  ];
  for (const cell of neighbors) {
    const screen = world.screens[cell.row]?.[cell.col];
    if (screen && screen.biome !== 'grass') return `neighbor ${cell.col},${cell.row} is ${screen.biome}`;
  }
  /** @type {Set<string>} */
  const present = new Set();
  for (const line of world.screens) {
    for (const screen of line) present.add(screen.biome);
  }
  if (!present.has('grass') || !present.has('desert') || !present.has('mountain') || !present.has('snow')) {
    return `${budget} min biomes are ${[...present].join(', ')}`;
  }
  const band = budget >= 10 ? snowBand(world.height) : 0;
  for (const line of world.screens) {
    for (const screen of line) {
      const northern = screen.row < band;
      if (northern && screen.biome !== 'snow') return `screen ${screen.col},${screen.row} should be snow`;
      if (!northern && screen.biome === 'snow') return `snow is south of the band at ${screen.col},${screen.row}`;
      if (screen.biome === 'snow') {
        for (const row of screen.tiles) {
          if (row?.includes('ow_water')) return `snow screen ${screen.col},${screen.row} has water`;
        }
      }
    }
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function entranceFault(world) {
  const screen = world.screens[world.entrance.screenRow]?.[world.entrance.screenCol];
  if (!screen) return 'entrance screen is missing';
  if (screen.biome !== 'snow') return `entrance is on ${screen.biome}`;
  let snowFar = 0;
  for (let row = 0; row < world.height; row += 1) {
    for (let col = 0; col < world.width; col += 1) {
      const away = Math.abs(col - world.start.col) + Math.abs(row - world.start.row);
      if (world.screens[row]?.[col]?.biome === 'snow' && away > snowFar) snowFar = away;
    }
  }
  const dist =
    Math.abs(world.entrance.screenCol - world.start.col) + Math.abs(world.entrance.screenRow - world.start.row);
  const need = Math.ceil(ENTRANCE_DISTANCE_SHARE * snowFar);
  if (dist >= need) return null;
  if (dist === snowFar) return null;
  return `entrance distance ${dist} is under ${need} and is not the farthest snow screen`;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function blockFault(world) {
  for (const line of world.screens) {
    for (const screen of line) {
      let count = 0;
      for (let row = 1; row < ROWS - 1; row += 1) {
        for (let col = 1; col < COLS - 1; col += 1) {
          if (
          world.gate &&
          screen.col === world.gate.screenCol &&
          screen.row === world.gate.screenRow &&
          col === world.gate.col &&
          row === world.gate.row
        ) {
          continue;
        }
        if (isSolid(screen.tiles[row]?.[col])) count += 1;
        }
      }
      const cap = Math.floor((COLS - 2) * (ROWS - 2) * BIOME_LOOK[screen.biome].blockShare);
      if (count > cap) return `${screen.col},${screen.row} blocks ${count} tiles, cap ${cap}`;
    }
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @param {number} seed
 * @returns {string | null}
 */
function enemyFault(world, seed) {
  const bears = bearSpawns(world, seed);
  const lizards = lizardSpawns(world, seed);
  const spiders = spiderSpawns(world, seed);
  const startKey = `${world.start.col},${world.start.row}`;
  if (bears[startKey] || lizards[startKey] || spiders[startKey]) return 'the start screen has an enemy';
  for (const [key, bear] of Object.entries(bears)) {
    const [col, row] = key.split(',').map(Number);
    const screen = world.screens[row]?.[col];
    if (!screen) return `spawn key ${key} has no screen`;
    const lizard = lizards[key];
    const spider = spiders[key];
    const count = (bear ? 1 : 0) + (lizard ? 1 : 0) + (spider ? 1 : 0);
    if (count > 2) return `${key} has ${count} enemies`;
    if (bear && biomeSpawnChance(screen.biome, 'bear') === 0) return `bear on ${screen.biome} ${key}`;
    if (lizard && biomeSpawnChance(screen.biome, 'lizard') === 0) return `lizard on ${screen.biome} ${key}`;
    if (spider && biomeSpawnChance(screen.biome, 'spider') === 0) return `spider on ${screen.biome} ${key}`;
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function spawnFault(world) {
  const screen = world.screens[world.start.row]?.[world.start.col];
  if (!screen) return 'start screen is missing';
  for (let row = SPAWN_ROW - 1; row <= SPAWN_ROW; row += 1) {
    for (let col = SPAWN_COL - 1; col <= SPAWN_COL + 1; col += 1) {
      if (isSolid(screen.tiles[row]?.[col])) return `spawn cell ${col},${row} is blocked`;
    }
  }
  for (let col = SPAWN_COL - 1; col <= SPAWN_COL + 1; col += 1) {
    if (!isSolid(screen.tiles[ROWS - 1]?.[col])) return `south border ${col} is open on the start screen`;
  }
  const mouth = world.screens[world.entrance.screenRow]?.[world.entrance.screenCol];
  if (!mouth) return 'entrance screen is missing';
  const below = mouth.tiles[world.entrance.row + 1]?.[world.entrance.col];
  if (below == null || isSolid(below)) return 'the tile under the entrance is blocked';
  if (mouth.tiles[world.entrance.row]?.[world.entrance.col] !== 'ow_entrance') {
    return 'the entrance tile is missing';
  }
  const rock = BIOME_LOOK[mouth.biome].entranceRock;
  const framed =
    mouth.tiles[world.entrance.row]?.[world.entrance.col - 1] === rock &&
    mouth.tiles[world.entrance.row]?.[world.entrance.col + 1] === rock &&
    mouth.tiles[world.entrance.row - 1]?.[world.entrance.col] === rock;
  if (!framed) return 'the entrance is not framed by snow boulders';
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function oldManFault(world) {
  const man = world.oldMan;
  if (!man) return 'the start screen has no old man';
  const screen = world.screens[world.start.row]?.[world.start.col];
  if (!screen) return 'start screen is missing';
  if (man.col < 1 || man.row < 1 || man.col >= COLS - 1 || man.row >= ROWS - 1) return 'the old man is not interior';
  if (isSolid(screen.tiles[man.row]?.[man.col])) return 'the old man tile is not free';
  if (Math.max(Math.abs(man.col - world.spawn.col), Math.abs(man.row - world.spawn.row)) < 3) {
    return 'the old man is within 3 tiles of the spawn';
  }
  /** @type {{ col: number, row: number }[]} */
  const gaps = [];
  if (screen.gaps.north != null) gaps.push({ col: screen.gaps.north, row: 0 }, { col: screen.gaps.north + 1, row: 0 });
  if (screen.gaps.south != null) {
    gaps.push({ col: screen.gaps.south, row: ROWS - 1 }, { col: screen.gaps.south + 1, row: ROWS - 1 });
  }
  if (screen.gaps.west != null) gaps.push({ col: 0, row: screen.gaps.west }, { col: 0, row: screen.gaps.west + 1 });
  if (screen.gaps.east != null) gaps.push({ col: COLS - 1, row: screen.gaps.east }, { col: COLS - 1, row: screen.gaps.east + 1 });
  for (const gap of gaps) {
    if (Math.max(Math.abs(man.col - gap.col), Math.abs(man.row - gap.row)) < 2) {
      return 'the old man is within 2 tiles of a gap';
    }
  }
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (!isSolid(screen.tiles[row]?.[col])) continue;
      if (Math.max(Math.abs(man.col - col), Math.abs(man.row - row)) < 2) {
        return 'the old man is within 2 tiles of a blocking tile';
      }
    }
  }
  if (!gapsJoined(screen, man)) return 'the old man splits the gaps';
  return null;
}

/**
 * @param {import('../game/overworld.js').OverworldScreen} screen
 * @param {{ col: number, row: number }} man
 */
function gapsJoined(screen, man) {
  /** @type {{ c: number, r: number }[]} */
  const goals = [];
  if (screen.gaps.north != null) {
    goals.push({ c: screen.gaps.north, r: 0 }, { c: screen.gaps.north + 1, r: 0 });
  }
  if (screen.gaps.south != null) {
    goals.push({ c: screen.gaps.south, r: ROWS - 1 }, { c: screen.gaps.south + 1, r: ROWS - 1 });
  }
  if (screen.gaps.west != null) {
    goals.push({ c: 0, r: screen.gaps.west }, { c: 0, r: screen.gaps.west + 1 });
  }
  if (screen.gaps.east != null) {
    goals.push({ c: COLS - 1, r: screen.gaps.east }, { c: COLS - 1, r: screen.gaps.east + 1 });
  }
  if (goals.length === 0) return true;
  const origin = goals[0];
  if (!origin) return false;
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {{ c: number, r: number }[]} */
  const queue = [origin];
  while (queue.length > 0) {
    const cell = queue.pop();
    if (!cell || cell.c < 0 || cell.r < 0 || cell.c >= COLS || cell.r >= ROWS) continue;
    const key = `${cell.c},${cell.r}`;
    if (seen.has(key)) continue;
    if (cell.c === man.col && cell.r === man.row) continue;
    if (isSolid(screen.tiles[cell.r]?.[cell.c])) continue;
    seen.add(key);
    queue.push(
      { c: cell.c + 1, r: cell.r },
      { c: cell.c - 1, r: cell.r },
      { c: cell.c, r: cell.r + 1 },
      { c: cell.c, r: cell.r - 1 },
    );
  }
  return goals.every((cell) => seen.has(`${cell.c},${cell.r}`));
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 */
function canReachEntrance(world) {
  return shortestTiles(world) != null;
}

/**
 * The tile under the locked gate. The door itself is solid until the key opens it.
 * @param {import('../game/overworld.js').Overworld} world
 */
function canReachGate(world) {
  return (
    distanceTo(
      world,
      { c: world.spawn.col, r: world.spawn.row, sc: world.start.col, sr: world.start.row },
      {
        c: world.gate.col,
        r: world.gate.row + 1,
        sc: world.gate.screenCol,
        sr: world.gate.screenRow,
      },
    ) != null
  );
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {string | null}
 */
function gateFault(world) {
  if (
    world.gate.screenCol === world.entrance.screenCol &&
    world.gate.screenRow === world.entrance.screenRow
  ) {
    return 'the gate shares the dungeon 1 screen';
  }
  const screen = world.screens[world.gate.screenRow]?.[world.gate.screenCol];
  if (!screen) return 'gate screen is missing';
  if (screen.biome !== 'mountain') return `gate is on ${screen.biome}`;
  if (screen.tiles[world.gate.row]?.[world.gate.col] !== 'doorLocked') return 'the gate is not a locked door';
  const below = screen.tiles[world.gate.row + 1]?.[world.gate.col];
  if (below == null || isSolid(below)) return 'the tile under the gate is blocked';
  const rock = BIOME_LOOK.mountain.entranceRock;
  const framed =
    screen.tiles[world.gate.row]?.[world.gate.col - 1] === rock &&
    screen.tiles[world.gate.row]?.[world.gate.col + 1] === rock &&
    screen.tiles[world.gate.row - 1]?.[world.gate.col] === rock;
  if (!framed) return 'the gate is not framed by mountain boulders';
  let far = 0;
  for (let row = 0; row < world.height; row += 1) {
    for (let col = 0; col < world.width; col += 1) {
      const away = Math.abs(col - world.start.col) + Math.abs(row - world.start.row);
      if (world.screens[row]?.[col]?.biome === 'mountain' && away > far) far = away;
    }
  }
  const dist =
    Math.abs(world.gate.screenCol - world.start.col) + Math.abs(world.gate.screenRow - world.start.row);
  const need = Math.ceil(ENTRANCE_DISTANCE_SHARE * far);
  if (dist >= need || dist === far) return null;
  return `gate distance ${dist} is under ${need} and is not the farthest mountain`;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {number | null}
 */
function shortestTiles(world) {
  return distanceTo(
    world,
    { c: world.spawn.col, r: world.spawn.row, sc: world.start.col, sr: world.start.row },
    {
      c: world.entrance.col,
      r: world.entrance.row,
      sc: world.entrance.screenCol,
      sr: world.entrance.screenRow,
    },
  );
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @returns {number | null}
 */
function sweepTiles(world) {
  /** @type {{ col: number, row: number }[]} */
  const order = [];
  for (let row = world.height - 1; row >= 0; row -= 1) {
    for (let col = 0; col < world.width; col += 1) order.push({ col, row });
  }
  let sc = world.start.col;
  let sr = world.start.row;
  let c = world.spawn.col;
  let r = world.spawn.row;
  let walked = 0;
  for (const screen of order) {
    const stand = standOn(world, screen.col, screen.row);
    const goal =
      screen.col === world.entrance.screenCol && screen.row === world.entrance.screenRow
        ? { c: world.entrance.col, r: world.entrance.row, sc: screen.col, sr: screen.row }
        : { c: stand.c, r: stand.r, sc: screen.col, sr: screen.row };
    const leg = distanceTo(world, { c, r, sc, sr }, goal);
    if (leg == null) return null;
    walked += leg;
    c = goal.c;
    r = goal.r;
    sc = goal.sc;
    sr = goal.sr;
    if (screen.col === world.entrance.screenCol && screen.row === world.entrance.screenRow) return walked;
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @param {number} sc
 * @param {number} sr
 */
function standOn(world, sc, sr) {
  const screen = world.screens[sr]?.[sc];
  if (screen && !occupied(world, screen, 5, 5)) return { c: 5, r: 5 };
  for (let row = 1; row <= 10; row += 1) {
    for (let col = 1; col <= 10; col += 1) {
      if (screen && !occupied(world, screen, col, row)) return { c: col, r: row };
    }
  }
  return { c: 5, r: 5 };
}

/**
 * A floor tile the hero cannot enter. The old man is solid only on the start screen.
 * @param {import('../game/overworld.js').Overworld} world
 * @param {import('../game/overworld.js').OverworldScreen} screen
 * @param {number} col
 * @param {number} row
 */
function occupied(world, screen, col, row) {
  if (isSolid(screen.tiles[row]?.[col])) return true;
  const man = world.oldMan;
  return Boolean(
    man &&
      screen.col === world.start.col &&
      screen.row === world.start.row &&
      man.col === col &&
      man.row === row,
  );
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 * @param {{ c: number, r: number, sc: number, sr: number }} from
 * @param {{ c: number, r: number, sc: number, sr: number }} goal
 * @returns {number | null}
 */
function distanceTo(world, from, goal) {
  /** @type {{ c: number, r: number, sc: number, sr: number, dist: number }[]} */
  const queue = [{ ...from, dist: 0 }];
  /** @type {Set<string>} */
  const seen = new Set();
  while (queue.length > 0) {
    const cell = queue.shift();
    if (!cell) continue;
    const key = `${cell.sc},${cell.sr},${cell.c},${cell.r}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const screen = world.screens[cell.sr]?.[cell.sc];
    if (!screen) continue;
    if (occupied(world, screen, cell.c, cell.r)) continue;
    if (cell.sc === goal.sc && cell.sr === goal.sr && cell.c === goal.c && cell.r === goal.r) {
      return cell.dist;
    }
    const next = [
      { c: cell.c + 1, r: cell.r, sc: cell.sc, sr: cell.sr },
      { c: cell.c - 1, r: cell.r, sc: cell.sc, sr: cell.sr },
      { c: cell.c, r: cell.r + 1, sc: cell.sc, sr: cell.sr },
      { c: cell.c, r: cell.r - 1, sc: cell.sc, sr: cell.sr },
    ];
    const hop = cross(screen, cell.c, cell.r);
    if (hop) next.push(hop);
    for (const step of next) {
      if (step.c < 0 || step.r < 0 || step.c >= COLS || step.r >= ROWS) continue;
      queue.push({ ...step, dist: cell.dist + 1 });
    }
  }
  return null;
}

/**
 * @param {import('../game/overworld.js').OverworldScreen} screen
 * @param {number} col
 * @param {number} row
 */
function cross(screen, col, row) {
  if (screen.gaps.west != null && col === 0 && row >= screen.gaps.west && row <= screen.gaps.west + 1) {
    return { c: COLS - 1, r: row, sc: screen.col - 1, sr: screen.row };
  }
  if (screen.gaps.east != null && col === COLS - 1 && row >= screen.gaps.east && row <= screen.gaps.east + 1) {
    return { c: 0, r: row, sc: screen.col + 1, sr: screen.row };
  }
  if (screen.gaps.north != null && row === 0 && col >= screen.gaps.north && col <= screen.gaps.north + 1) {
    return { c: col, r: ROWS - 1, sc: screen.col, sr: screen.row - 1 };
  }
  if (screen.gaps.south != null && row === ROWS - 1 && col >= screen.gaps.south && col <= screen.gaps.south + 1) {
    return { c: col, r: 0, sc: screen.col, sr: screen.row + 1 };
  }
  return null;
}

/**
 * The shortest walk from `from` to `goal`. True when that walk steps on the container.
 * @param {import('../game/overworld.js').Overworld} world
 * @param {{ c: number, r: number, sc: number, sr: number }} from
 * @param {{ c: number, r: number, sc: number, sr: number }} goal
 */
function pathCrossesHeart(world, from, goal) {
  const heart = world.heart;
  if (!heart) return false;
  const want = `${heart.screenCol},${heart.screenRow},${heart.col},${heart.row}`;
  /** @type {Map<string, string | null>} */
  const prev = new Map();
  const startKey = `${from.sc},${from.sr},${from.c},${from.r}`;
  prev.set(startKey, null);
  /** @type {{ c: number, r: number, sc: number, sr: number }[]} */
  const queue = [from];
  let found = false;
  while (queue.length > 0) {
    const cell = queue.shift();
    if (!cell) continue;
    const screen = world.screens[cell.sr]?.[cell.sc];
    if (!screen) continue;
    if (occupied(world, screen, cell.c, cell.r)) continue;
    if (cell.sc === goal.sc && cell.sr === goal.sr && cell.c === goal.c && cell.r === goal.r) {
      found = true;
      break;
    }
    const next = [
      { c: cell.c + 1, r: cell.r, sc: cell.sc, sr: cell.sr },
      { c: cell.c - 1, r: cell.r, sc: cell.sc, sr: cell.sr },
      { c: cell.c, r: cell.r + 1, sc: cell.sc, sr: cell.sr },
      { c: cell.c, r: cell.r - 1, sc: cell.sc, sr: cell.sr },
    ];
    const hop = cross(screen, cell.c, cell.r);
    if (hop) next.push(hop);
    for (const step of next) {
      if (step.c < 0 || step.r < 0 || step.c >= COLS || step.r >= ROWS) continue;
      const key = `${step.sc},${step.sr},${step.c},${step.r}`;
      if (prev.has(key)) continue;
      prev.set(key, `${cell.sc},${cell.sr},${cell.c},${cell.r}`);
      queue.push(step);
    }
  }
  if (!found) return false;
  let cursor = /** @type {string | null} */ (`${goal.sc},${goal.sr},${goal.c},${goal.r}`);
  while (cursor) {
    if (cursor === want) return true;
    cursor = prev.get(cursor) ?? null;
  }
  return false;
}

/**
 * @param {import('../game/overworld.js').Overworld} world
 */
function sweepCrossesHeart(world) {
  /** @type {{ col: number, row: number }[]} */
  const order = [];
  for (let row = world.height - 1; row >= 0; row -= 1) {
    for (let col = 0; col < world.width; col += 1) order.push({ col, row });
  }
  let sc = world.start.col;
  let sr = world.start.row;
  let c = world.spawn.col;
  let r = world.spawn.row;
  let hearts = START_HEARTS;
  for (const screen of order) {
    const stand = standOn(world, screen.col, screen.row);
    const goal =
      screen.col === world.entrance.screenCol && screen.row === world.entrance.screenRow
        ? { c: world.entrance.col, r: world.entrance.row, sc: screen.col, sr: screen.row }
        : { c: stand.c, r: stand.r, sc: screen.col, sr: screen.row };
    const from = { c, r, sc, sr };
    if (hearts === START_HEARTS && pathCrossesHeart(world, from, goal)) hearts = START_HEARTS + 1;
    c = goal.c;
    r = goal.r;
    sc = goal.sc;
    sr = goal.sr;
    if (screen.col === world.entrance.screenCol && screen.row === world.entrance.screenRow) return hearts > START_HEARTS;
  }
  return hearts > START_HEARTS;
}
