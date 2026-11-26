/**
 * Pre-renders the stepped light circles. One image per tier.
 * Run from the project root: node ./scripts/render-darkness.js
 * The game moves the image with the hero. It does not rebuild it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

import { LIGHT_BANDS, LIGHT_RADIUS_TILES } from '../game/tension.js';

const PIXELS_PER_TILE = 8;
const tiles = LIGHT_RADIUS_TILES * 2;
const size = tiles * PIXELS_PER_TILE;
const outDir = path.resolve('assets/slice/darkness');
fs.mkdirSync(outDir, { recursive: true });

for (const tier of [2, 3]) {
  const bands = LIGHT_BANDS[tier];
  const png = new PNG({ width: size, height: size });
  const cx = size / 2;
  const cy = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / PIXELS_PER_TILE;
      const band = bands.find((item) => dist <= item.within) ?? bands[bands.length - 1];
      const alpha = Math.round((1 - band.brightness) * 255);
      const at = (y * size + x) << 2;
      png.data[at] = 0;
      png.data[at + 1] = 0;
      png.data[at + 2] = 0;
      png.data[at + 3] = alpha;
    }
  }
  fs.writeFileSync(path.join(outDir, `tier${tier}.png`), PNG.sync.write(png));
  console.log(`tier${tier} ${size}x${size}`);
}
