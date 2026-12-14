// @ts-check

/**
 * Slice tile ids and the pixel scale.
 * License checked: assets/kenney/License.txt is CC0. Credit Kenney in the UI.
 * Sprites live in /assets/slice/{5,6}/. Other device scales draw the nearest of those
 * with nearest-neighbor sampling so the pixels stay sharp.
 */

/** Pre-scaled blits. 5 and 6 are the shipped sizes. */
export const ART_SCALES = [5, 6];

/**
 * Kenney Tiny Dungeon sheet. 12 columns, one source tile on a side, 1px gap.
 * Index is row * 12 + column, matching Tiles/tile_NNNN.png.
 *
 * Chosen indices:
 *   wall 40         blue-grey brick
 *   pillar 65       solid grey stone column, rounded top, one tile
 *   doorLocked 45   closed wooden door
 *   doorOpen 33     open doorway
 *   hero 96
 *   sword 104
 *   monk 111
 *   sign 66          upright stone marker
 *   chest 91         closed chest
 *   chestOpen 92     same chest, open, red inside
 *   campfire 107     standing torch; the sheet has no log pile
 *   warden 120       wide horned creature, one tile, bulkier than the monk
 *   loot 115         red bottle, the HUD loot icon
 *   shot 125         small blade, the warden's projectile
 *
 * Floor is drawn, not a sheet index. Tile 0 is flat but red (118, 59, 54).
 * Tile 24 is dark and covered in stone chips. Tile 48 is flat sand.
 * None of those is a quiet dark stone, so the floor is flat #2a2630.
 * floorVariant is the same color plus a few slightly lighter pixels.
 * The room paints that variant on about 10% of floor cells.
 * Tile 67 is a barrel and tile 81 is a ladder segment, so neither is the column.
 */
export const KENNEY_INDEX = {
  wall: 40,
  pillar: 65,
  doorLocked: 45,
  doorOpen: 33,
  hero: 96,
  sword: 104,
  monk: 111,
  sign: 66,
  chest: 91,
  chestOpen: 92,
  campfire: 107,
  warden: 120,
  loot: 115,
  shot: 125,
};

/**
 * Drawn sprites. The pack has no heart, so heartFull and heartEmpty
 * are drawn on the source-tile grid in scripts/scale-slice.js.
 */
export const SLICE_SPRITE_IDS = [
  'floor',
  'floorVariant',
  'wall',
  'pillar',
  'doorLocked',
  'doorOpen',
  'heroDown',
  'heroUp',
  'heroLeft',
  'heroRight',
  'monk',
  'sword',
  'heartFull',
  'heartEmpty',
  'sign',
  'chest',
  'chestOpen',
  'campfire',
  'warden',
  'loot',
  'shot',
];

/**
 * About one floor cell in ten. The same cell always picks the same tile.
 * @param {number} col
 * @param {number} row
 * @returns {boolean}
 */
export function floorVariantAt(col, row) {
  return (col * 17 + row * 31) % 10 === 0;
}

/**
 * @typedef {'up' | 'down' | 'left' | 'right'} Facing
 */

/**
 * True plays the walk strips. False draws the static
 * hero_down/up/right/left.png fallback. Nothing is flipped in code.
 */
export const USE_NEW_HERO = true;

/**
 * True plays the monk walk strips. False draws the current monk sprite.
 * Nothing is flipped in code.
 */
export const USE_NEW_MONK = true;

/**
 * True plays the Warden strips. False draws the current Warden sprite.
 * Nothing is flipped in code.
 */
export const USE_NEW_WARDEN = true;

/**
 * True plays the archivist strips. False draws the monk sprite.
 * There is no older archivist drawing. Nothing is flipped in code.
 */
export const USE_NEW_ARCHIVIST = true;

/**
 * True draws the new environment set. False keeps the Kenney tiles.
 * The Kenney indices above stay. Collision ids do not change.
 */
export const USE_NEW_TILES = true;

/**
 * Sprite id for each gameplay tile while USE_NEW_TILES is on.
 * Campfire frames are tile_campfire_0 and tile_campfire_1. The room
 * picks the frame. The sword is not in this set.
 * @type {Record<string, string>}
 */
export const NEW_TILE_IDS = {
  floor: 'tile_floor_a',
  floorVariant: 'tile_floor_b',
  wall: 'tile_wall',
  pillar: 'tile_pillar',
  doorLocked: 'tile_door_locked',
  doorOpen: 'tile_door_open',
  chest: 'tile_chest_closed',
  chestOpen: 'tile_chest_open',
  sign: 'tile_sign',
  heartFull: 'tile_heart_full',
  heartEmpty: 'tile_heart_empty',
  shot: 'tile_projectile',
  loot: 'tile_loot_potion',
};

/**
 * @param {string} id
 * @returns {string}
 */
export function tileSpriteId(id) {
  if (!USE_NEW_TILES) return id;
  return NEW_TILE_IDS[id] ?? id;
}

/**
 * floor_b on cells where (col * 7 + row * 3) % 11 === 0.
 * The same cell always picks the same tile.
 * @param {number} col
 * @param {number} row
 * @returns {boolean}
 */
export function floorBAt(col, row) {
  return (col * 7 + row * 3) % 11 === 0;
}

/** Static fallback while USE_NEW_HERO is false. @type {Record<Facing, string>} */
export const FACING_SPRITE = {
  down: 'hero_down',
  up: 'hero_up',
  left: 'hero_left',
  right: 'hero_right',
};

/**
 * Wall, pillar, water, a locked or sealed door, and a chest, sign, or campfire block movement.
 * An open chest stays solid.
 * @param {string | undefined} id
 * @returns {boolean}
 */
export function isSolid(id) {
  return (
    id === 'wall' ||
    id === 'pillar' ||
    id === 'water' ||
    id === 'doorLocked' ||
    id === 'doorSealed' ||
    id === 'chest' ||
    id === 'chestOpen' ||
    id === 'sign' ||
    id === 'campfire' ||
    id === 'ow_tree' ||
    id === 'ow_bush' ||
    id === 'ow_rock' ||
    id === 'ow_water' ||
    id === 'des_cactus' ||
    id === 'des_rock' ||
    id === 'mtn_pine' ||
    id === 'mtn_boulder' ||
    id === 'mtn_cliff' ||
    id === 'snw_pine' ||
    id === 'snw_boulder' ||
    id === 'snw_cliff' ||
    id === 'old_man'
  );
}

/**
 * Nearest shipped blit for a device scale. Exact for 5 and 6.
 * @param {number} k
 * @returns {number}
 */
export function nearestArtScale(k) {
  let best = ART_SCALES[0];
  for (const scale of ART_SCALES) {
    if (Math.abs(scale - k) < Math.abs(best - k)) best = scale;
  }
  return best;
}
