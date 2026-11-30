// @ts-check

/**
 * Runs the room validator on every template.
 * Run from the project root: node ./content/rooms.selftest.js
 */

import { COLS, ROWS } from '../game/constants.js';
import { LEGEND, ROOMS, monkClearanceErrors, parseTemplate, validateTemplate } from './rooms.js';

/** @type {string[]} */
const missed = [];

/**
 * @param {string} name
 * @param {boolean} ok
 * @param {string} detail
 */
function check(name, ok, detail) {
  if (ok) {
    console.log(`ok        ${name}  (${detail})`);
    return;
  }
  console.log(`FAIL      ${name}  (${detail})`);
  missed.push(name);
}

const CLEAR_OF_ENTRY = new Set([
  'combat_d',
  'combat_e',
  'combat_f',
  'combat_g',
  'combat_h',
  'combat_i',
]);

const spec = ['#', '.', 'S', '>', 'E', 'B', 'C', 'T', 'F', '~'];
check(
  'room size',
  COLS === 12 && ROWS === 12,
  `${COLS}x${ROWS}`,
);
check(
  'spec legend',
  spec.every((symbol) => typeof LEGEND[symbol] === 'string'),
  spec.map((symbol) => `${symbol}=${LEGEND[symbol]}`).join(' '),
);

/** @type {Record<string, { monks: number, chests?: number, signs?: number, fires?: number, bosses?: number }>} */
const expect = {
  start: { monks: 0, signs: 1 },
  combat_a: { monks: 4, signs: 1 },
  combat_b: { monks: 3 },
  combat_c: { monks: 4 },
  combat_d: { monks: 4 },
  combat_e: { monks: 4 },
  combat_f: { monks: 4 },
  combat_g: { monks: 4 },
  combat_h: { monks: 3 },
  combat_i: { monks: 3 },
  chest: { monks: 1, chests: 1, signs: 1 },
  campfire: { monks: 0, fires: 1, signs: 1 },
  boss: { monks: 0, bosses: 1, signs: 1 },
  exit: { monks: 0, signs: 1 },
  maiden: { monks: 0 },
};

/** @type {Set<string>} */
const layouts = new Set();
/** @type {Set<string>} */
const usedTexts = new Set();
for (const room of Object.values(ROOMS)) {
  const report = validateTemplate(room);
  const pillars = room.lines.flatMap((line, row) =>
    [...line].flatMap((symbol, col) => (symbol === 'P' ? [`${col},${row}`] : [])),
  );
  layouts.add(pillars.join('|'));
  const want = expect[room.name];
  const close = CLEAR_OF_ENTRY.has(room.name) ? monkClearanceErrors(room) : [];
  const countsOk =
    !!want &&
    room.monks.length === want.monks &&
    room.chests.length === (want.chests ?? 0) &&
    room.signs.length === (want.signs ?? 0) &&
    room.campfires.length === (want.fires ?? 0) &&
    room.bosses.length === (want.bosses ?? 0) &&
    room.signs.every((sign) => sign.text.length > 0);
  for (const sign of room.signs) usedTexts.add(sign.text);
  const doorOk = room.name === 'maiden' ? room.door.col < 0 : room.door.col === COLS - 1;
  const wallsOk = room.spawn.col === 0 && doorOk && room.lines.length === ROWS;
  check(
    room.name,
    report.errors.length === 0 && countsOk && wallsOk && close.length === 0,
    report.errors.length
      ? report.errors.join('; ')
      : close.length
        ? close.join('; ')
      : `monks=${room.monks.length} chests=${room.chests.length} signs=${room.signs.length} fires=${room.campfires.length} bosses=${room.bosses.length} pillars=${pillars.length} reachable=${report.reachable} floors=${report.floors} spawn=${room.spawn.col},${room.spawn.row} door=${room.door.col},${room.door.row}`,
  );
}

check('pillar layouts differ', layouts.size === Object.keys(ROOMS).length, `${layouts.size} layouts`);
check(
  'sign texts',
  usedTexts.size === 6 && [...usedTexts].every((text) => text.length > 10),
  `${usedTexts.size} lines`,
);

const blocked = parseTemplate('blocked', [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '###........#',
  '#..#.......#',
  '###........#',
  '#..........#',
  '#..........#',
  'S..........>',
  '#..........#',
  '############',
]);
const blockedReport = validateTemplate(blocked);
check(
  'validator rejects a blocked floor',
  blockedReport.errors.some((error) => error.includes('floor 1,5')),
  blockedReport.errors.join('; ') || 'no errors',
);

const twoEntries = parseTemplate('two-entries', [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  'S..........>',
  'S..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
]);
const twoReport = validateTemplate(twoEntries);
check(
  'validator rejects two entries',
  twoReport.errors.some((error) => error.includes('exactly one S')),
  twoReport.errors.join('; ') || 'no errors',
);

const walledMonk = parseTemplate('walled-monk', [
  '############',
  '#E#........#',
  '###........#',
  '#..........#',
  '#..........#',
  'S..........>',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
]);
const walledReport = validateTemplate(walledMonk);
check(
  'validator rejects a monk with no path',
  walledReport.errors.some((error) => error.includes('monk at 1,1 has no walkable path')),
  walledReport.errors.join('; ') || 'no errors',
);

if (missed.length > 0) {
  console.log(`FAIL  ${missed.length} check${missed.length === 1 ? '' : 's'}`);
  process.exitCode = 1;
} else {
  console.log('PASS');
}
