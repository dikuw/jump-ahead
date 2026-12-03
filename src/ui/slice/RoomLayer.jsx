import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { palette, ROOM_TINT } from '../../../content/palette.js';
import { COLS, ROWS } from '../../../game/constants.js';
import { USE_NEW_TILES, floorBAt, floorVariantAt } from '../../../content/tiles.js';
import { TileImage, spriteSource } from './sprites.jsx';

/**
 * Room background. Memoized so the hero's frame does not redraw the tiles.
 * The grid reference changes when the door opens, the entry seals, or the room changes.
 * The campfire frame and the entry door are separate so the flicker does not rebuild the world.
 * @param {{
 *   tiles: string[][],
 *   scale: number,
 *   tilePoints: number,
 *   entryCol?: number,
 *   entryRow?: number,
 *   entrySealed?: boolean,
 *   campfireFrame?: number,
 *   decor?: { col: number, row: number, id: string }[],
 * }} props
 */
export const RoomLayer = memo(function RoomLayer({
  tiles,
  scale,
  tilePoints,
  entryCol = -1,
  entryRow = -1,
  entrySealed = false,
  campfireFrame = 0,
  decor = [],
}) {
  const floor = spriteSource('floor', scale);
  const variant = spriteSource('floorVariant', scale);
  /** @type {Map<string, string>} */
  const decorAt = new Map(decor.map((item) => [`${item.col},${item.row}`, item.id]));
  const width = tilePoints * COLS;
  const height = tilePoints * ROWS;
  return (
    <View style={[styles.room, { width, height }]}>
      <View style={USE_NEW_TILES ? undefined : styles.tiles}>
        {tiles.map((row, y) => (
          <View key={y} style={{ flexDirection: 'row' }}>
            {row.map((id, x) => {
              const varied = USE_NEW_TILES ? floorBAt(x, y) : id === 'floor' && floorVariantAt(x, y);
              const overlay = overlayId(id, x, y, entryCol, entryRow, entrySealed, campfireFrame);
              const decorId = decorAt.get(`${x},${y}`);
              const turn = overlay === 'doorOpen' || overlay === 'doorLocked' ? doorTurn(x, y) : 0;
              return (
                <View key={x} style={{ width: tilePoints, height: tilePoints }}>
                  <TileImage source={varied ? variant : floor} size={tilePoints} />
                  {overlay ? (
                    <View style={{ position: 'absolute', left: 0, top: 0 }}>
                      <TileImage source={spriteSource(overlay, scale)} size={tilePoints} rotate={turn} />
                    </View>
                  ) : null}
                  {decorId ? (
                    <View style={{ position: 'absolute', left: 0, top: 0 }}>
                      <TileImage source={spriteSource(decorId, scale)} size={tilePoints} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
      </View>
      {USE_NEW_TILES ? null : <View pointerEvents="none" style={styles.tint} />}
    </View>
  );
});

/**
 * East stays upright. South, west, and north are 90, 180, and 270 degrees.
 * The door art is square, so the turn stays on the same tile.
 * @param {number} x
 * @param {number} y
 */
function doorTurn(x, y) {
  if (x === 0) return 180;
  if (x === COLS - 1) return 0;
  if (y === 0) return 270;
  if (y === ROWS - 1) return 90;
  return 0;
}

/**
 * What sits on the floor. Walls and doors are full tiles. Pillar, chest, sign,
 * and campfire are transparent and stay on top of the floor.
 * The entry stays a floor or a wall in the grid. With the new set it is drawn as a door.
 * @param {string} id
 * @param {number} x
 * @param {number} y
 * @param {number} entryCol
 * @param {number} entryRow
 * @param {boolean} entrySealed
 * @param {number} campfireFrame
 * @returns {string | null}
 */
function overlayId(id, x, y, entryCol, entryRow, entrySealed, campfireFrame) {
  if (USE_NEW_TILES && x === entryCol && y === entryRow) {
    return entrySealed ? 'doorLocked' : 'doorOpen';
  }
  if (id === 'floor') return null;
  if (USE_NEW_TILES && id === 'campfire') {
    return campfireFrame === 0 ? 'tile_campfire_0' : 'tile_campfire_1';
  }
  return id;
}

const styles = StyleSheet.create({
  room: {
    backgroundColor: palette.floor,
    isolation: 'isolate',
  },
  tiles: {
    filter: ROOM_TINT,
  },
  tint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: palette.wallTint,
    mixBlendMode: 'multiply',
  },
});
