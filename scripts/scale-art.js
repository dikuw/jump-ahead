/**
 * Nearest-neighbor scale for Kenney Tiny Dungeon tiles.
 * React Native blurs pixel art if it scales a 16px PNG at runtime,
 * so the app only loads these integer-scaled files.
 *
 *   node ./scripts/scale-art.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const root = path.join(__dirname, '..');
const sourceDir = path.join(root, 'assets', 'kenney');
const outDir = path.join(root, 'assets', 'art');

/** @type {[string, number, number, string?][]} name, tile index, integer scale, optional recolor */
const OUTPUTS = [
  ['floor', 0, 4],
  ['bossDoor', 8, 4],
  ['doorOpen', 22, 4],
  ['wall', 28, 4],
  ['flame', 107, 4, 'FFD36A'],
  ['flame-3', 107, 3, 'F08A3E'],
  ['flame-2', 107, 2, 'C93838'],
  ['door', 33, 4],
  ['stairs', 36, 4],
  ['floorSand', 48, 4],
  ['floorPale', 51, 4],
  ['rune', 61, 4],
  ['table', 72, 4],
  ['chest', 89, 4],
  ['knight', 96, 4],
  ['knightWounded', 96, 4, 'E15B5B'],
  ['scout', 97, 4],
  ['hood', 99, 4],
  ['sword', 104, 4],
  ['slime', 108, 4],
  ['demon', 110, 4],
  ['draught', 114, 4],
  ['heart', 115, 4],
  ['flask', 116, 4],
  ['skull', 121, 4],
];

/**
 * Recolor by luminance so shading stays and the tile does not become a flat block.
 * @param {PNG} src
 * @param {string} hex RRGGBB
 * @returns {PNG}
 */
function recolor(src, hex) {
  const target = [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
  const out = new PNG({ width: src.width, height: src.height });
  for (let i = 0; i < src.data.length; i += 4) {
    const lum = (0.299 * src.data[i] + 0.587 * src.data[i + 1] + 0.114 * src.data[i + 2]) / 255;
    out.data[i] = Math.round(target[0] * lum);
    out.data[i + 1] = Math.round(target[1] * lum);
    out.data[i + 2] = Math.round(target[2] * lum);
    out.data[i + 3] = src.data[i + 3];
  }
  return out;
}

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

fs.mkdirSync(outDir, { recursive: true });

for (const [name, index, factor, tint] of OUTPUTS) {
  if (!Number.isInteger(factor) || factor < 1) {
    throw new Error(`Scale for ${name} must be a positive integer`);
  }
  const file = path.join(sourceDir, `tile_${String(index).padStart(4, '0')}.png`);
  const src = PNG.sync.read(fs.readFileSync(file));
  if (src.width !== 16 || src.height !== 16) {
    throw new Error(`${file} is ${src.width}x${src.height}, expected 16x16`);
  }
  const scaled = scaleNearest(tint ? recolor(src, tint) : src, factor);
  const dest = path.join(outDir, `${name}.png`);
  fs.writeFileSync(dest, PNG.sync.write(scaled));
  if (scaled.width !== 16 * factor || scaled.height !== 16 * factor) {
    throw new Error(`${name} scaled to ${scaled.width}x${scaled.height}`);
  }
}

console.log(`Wrote ${OUTPUTS.length} sprites to ${outDir}`);
