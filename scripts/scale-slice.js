/**
 * Nearest-neighbor scales for the Zelda slice.
 * React Native blurs a source tile if it scales it, so the app blits
 * the shipped scales at 1:1 device pixels. Other device scales reuse the
 * nearest blit and sample it with nearest-neighbor.
 *
 *   node ./scripts/scale-slice.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const root = path.join(__dirname, '..');
const sourceDir = path.join(root, 'assets', 'kenney');
const outRoot = path.join(root, 'assets', 'slice');

/**
 * @param {string} file
 * @param {string} name
 * @returns {number}
 */
function readNumber(file, name) {
  const src = fs.readFileSync(file, 'utf8');
  const match = src.match(new RegExp(`export const ${name} = (\\d+)`));
  if (!match) throw new Error(`${name} is missing from ${file}`);
  return Number(match[1]);
}

/**
 * @returns {number[]}
 */
function readScales() {
  const src = fs.readFileSync(path.join(root, 'content', 'tiles.js'), 'utf8');
  const match = src.match(/export const ART_SCALES = \[([^\]]+)\]/);
  if (!match) throw new Error('ART_SCALES is missing from content/tiles.js');
  return match[1].split(',').map((part) => Number(part.trim()));
}

const TILE = readNumber(path.join(root, 'game', 'constants.js'), 'TILE');
const SCALES = readScales();

/**
 * @param {number} index
 * @returns {PNG}
 */
function readTile(index) {
  const file = path.join(sourceDir, `tile_${String(index).padStart(4, '0')}.png`);
  const src = PNG.sync.read(fs.readFileSync(file));
  if (src.width !== TILE || src.height !== TILE) {
    throw new Error(`${file} is ${src.width}x${src.height}, expected ${TILE}x${TILE}`);
  }
  return src;
}

/**
 * @param {PNG} src
 * @returns {PNG}
 */
function clone(src) {
  const out = new PNG({ width: src.width, height: src.height });
  src.data.copy(out.data);
  return out;
}

/**
 * @param {PNG} src
 * @param {number} factor
 * @returns {PNG}
 */
function scaleNearest(src, factor) {
  const out = new PNG({ width: src.width * factor, height: src.height * factor });
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const from = (src.width * y + x) << 2;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const to = (out.width * (y * factor + dy) + (x * factor + dx)) << 2;
          out.data[to] = src.data[from];
          out.data[to + 1] = src.data[from + 1];
          out.data[to + 2] = src.data[from + 2];
          out.data[to + 3] = src.data[from + 3];
        }
      }
    }
  }
  return out;
}

/**
 * @param {PNG} src
 * @returns {PNG}
 */
function flipHorizontal(src) {
  const out = new PNG({ width: src.width, height: src.height });
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const from = (src.width * y + x) << 2;
      const to = (src.width * y + (src.width - 1 - x)) << 2;
      out.data[to] = src.data[from];
      out.data[to + 1] = src.data[from + 1];
      out.data[to + 2] = src.data[from + 2];
      out.data[to + 3] = src.data[from + 3];
    }
  }
  return out;
}

/**
 * @param {PNG} src
 * @param {number} dx
 * @returns {PNG}
 */
function shift(src, dx) {
  const out = new PNG({ width: src.width, height: src.height });
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const nx = x + dx;
      if (nx < 0 || nx >= src.width) continue;
      const from = (src.width * y + x) << 2;
      const to = (src.width * y + nx) << 2;
      out.data[to] = src.data[from];
      out.data[to + 1] = src.data[from + 1];
      out.data[to + 2] = src.data[from + 2];
      out.data[to + 3] = src.data[from + 3];
    }
  }
  return out;
}

/**
 * The pack's hero faces the camera. Cover the visor with the helmet band
 * so the up-facing reads as the back of the head.
 * @param {PNG} src
 * @returns {PNG}
 */
function backView(src) {
  const out = clone(src);
  for (const y of [7, 8]) {
    for (let x = 0; x < src.width; x += 1) {
      const to = (src.width * y + x) << 2;
      if (src.data[to + 3] === 0) continue;
      const from = (src.width * 6 + x) << 2;
      out.data[to] = src.data[from];
      out.data[to + 1] = src.data[from + 1];
      out.data[to + 2] = src.data[from + 2];
      out.data[to + 3] = src.data[from + 3];
    }
  }
  return out;
}

/**
 * The Tiny Dungeon pack has no heart tile. These stay on the source-tile grid
 * and use the pack's red so the HUD matches the rest of the pixels.
 * @param {boolean} filled
 * @returns {PNG}
 */
function heartSprite(filled) {
  const rows = [
    '                ',
    '                ',
    '   ##      ##   ',
    '  ####    ####  ',
    ' ######  ###### ',
    '################',
    ' ############## ',
    '  ############  ',
    '   ##########   ',
    '    ########    ',
    '     ######     ',
    '      ####      ',
    '       ##       ',
    '                ',
    '                ',
    '                ',
  ];
  rows.forEach((row) => {
    if (row.length !== TILE) throw new Error(`Heart row is ${row.length} wide`);
  });
  const png = new PNG({ width: TILE, height: TILE });
  const fill = [196, 48, 58, 255];
  const edge = [92, 18, 28, 255];
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      if (rows[y][x] !== '#') continue;
      const outline = [x - 1, x + 1, y - 1, y + 1].some((value, index) => {
        const nx = index < 2 ? value : x;
        const ny = index < 2 ? y : value;
        return rows[ny]?.[nx] !== '#';
      });
      if (!filled && !outline) continue;
      const color = outline ? edge : fill;
      const to = (y * TILE + x) << 2;
      png.data[to] = color[0];
      png.data[to + 1] = color[1];
      png.data[to + 2] = color[2];
      png.data[to + 3] = color[3];
    }
  }
  return png;
}

/**
 * The indices live in content/tiles.js so the sheet check has one source.
 * @returns {Record<string, number>}
 */
function kenneyIndex() {
  const src = fs.readFileSync(path.join(root, 'content', 'tiles.js'), 'utf8');
  const block = src.match(/export const KENNEY_INDEX = \{([\s\S]*?)\};/);
  if (!block) throw new Error('KENNEY_INDEX is missing from content/tiles.js');
  /** @type {Record<string, number>} */
  const index = {};
  for (const match of block[1].matchAll(/(\w+):\s*(\d+)/g)) {
    index[match[1]] = Number(match[2]);
  }
  for (const name of ['wall', 'pillar', 'doorLocked', 'doorOpen', 'hero', 'sword', 'monk', 'sign', 'chest', 'chestOpen', 'campfire', 'warden', 'loot', 'shot']) {
    if (!Number.isInteger(index[name])) throw new Error(`KENNEY_INDEX.${name} is missing`);
  }
  return index;
}

const tiles = kenneyIndex();

/**
 * No sheet floor is both dark and quiet, so this is flat #2a2630.
 * The variant keeps that color and adds a few slightly lighter pixels.
 * @param {boolean} variant
 * @returns {PNG}
 */
function floorSprite(variant) {
  const png = new PNG({ width: TILE, height: TILE });
  const base = [42, 38, 48, 255];
  const chip = [54, 50, 62, 255];
  for (let i = 0; i < TILE * TILE; i += 1) {
    const to = i << 2;
    png.data[to] = base[0];
    png.data[to + 1] = base[1];
    png.data[to + 2] = base[2];
    png.data[to + 3] = base[3];
  }
  if (!variant) return png;
  for (const [x, y] of [
    [3, 4],
    [4, 4],
    [11, 10],
  ]) {
    const to = (y * TILE + x) << 2;
    png.data[to] = chip[0];
    png.data[to + 1] = chip[1];
    png.data[to + 2] = chip[2];
    png.data[to + 3] = chip[3];
  }
  return png;
}

/** @type {Record<string, PNG>} */
const sprites = {
  floor: floorSprite(false),
  floorVariant: floorSprite(true),
  wall: readTile(tiles.wall),
  pillar: readTile(tiles.pillar),
  doorLocked: readTile(tiles.doorLocked),
  doorOpen: readTile(tiles.doorOpen),
  monk: readTile(tiles.monk),
  sword: readTile(tiles.sword),
  heartFull: heartSprite(true),
  heartEmpty: heartSprite(false),
  sign: readTile(tiles.sign),
  chest: readTile(tiles.chest),
  chestOpen: readTile(tiles.chestOpen),
  campfire: readTile(tiles.campfire),
  warden: readTile(tiles.warden),
  loot: readTile(tiles.loot),
  shot: readTile(tiles.shot),
};

const hero = readTile(tiles.hero);
sprites.heroDown = hero;
sprites.heroUp = backView(hero);
sprites.heroLeft = shift(flipHorizontal(hero), -1);
sprites.heroRight = shift(hero, 1);

if (fs.existsSync(outRoot)) {
  for (const entry of fs.readdirSync(outRoot)) {
    if (
      entry === 'tiles' ||
      entry === 'decor' ||
      entry === 'darkness' ||
      entry.startsWith('hero_') ||
      entry.startsWith('monk_walk_') ||
      entry.startsWith('warden_walk_') ||
      entry.startsWith('archivist_walk_')
    ) {
      continue;
    }
    if (!SCALES.includes(Number(entry))) {
      fs.rmSync(path.join(outRoot, entry), { recursive: true, force: true });
    }
  }
}

for (const factor of SCALES) {
  const dir = path.join(outRoot, String(factor));
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, src] of Object.entries(sprites)) {
    const scaled = scaleNearest(src, factor);
    if (scaled.width !== TILE * factor || scaled.height !== TILE * factor) {
      throw new Error(`${name} scaled to ${scaled.width}x${scaled.height}`);
    }
    fs.writeFileSync(path.join(dir, `${name}.png`), PNG.sync.write(scaled));
  }
}

console.log(`Wrote ${Object.keys(sprites).length * SCALES.length} slice sprites to ${outRoot}`);
