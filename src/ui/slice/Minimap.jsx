import { View } from 'react-native';

import {
  MAP_KNOWN,
  MAP_LINK,
  buildMinimap,
  spritePointFor,
} from '../../../game/minimap.js';

/**
 * Dungeon map. Rectangles and lines at the playfield's sprite scale.
 * @param {{
 *   maze: import('../../../game/maze.js').Maze | null,
 *   mazeId: string | null,
 *   visited: readonly string[],
 *   screenWidth: number,
 *   pixelRatio: number,
 *   magnify?: number,
 * }} props
 */
export function Minimap({ maze, mazeId, visited, screenWidth, pixelRatio, magnify = 1 }) {
  const spritePoint = spritePointFor(screenWidth, pixelRatio);
  const drawPoint = spritePoint * magnify;
  const model = buildMinimap(maze, mazeId, visited, screenWidth, spritePoint);
  if (model.hidden) return null;
  const snap = (spritePx) => Math.round(spritePx * drawPoint * pixelRatio) / pixelRatio;
  const cell = snap(model.cell);
  return (
    <View pointerEvents="none" style={{ width: snap(model.width), height: snap(model.height) }}>
      {model.links.map((link) => (
        <View
          key={`${link.from}|${link.to}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: snap(link.x),
            top: snap(link.y),
            width: snap(link.w),
            height: snap(link.h),
            backgroundColor: MAP_LINK,
          }}
        />
      ))}
      {model.rooms.map((room) => (
        <View
          key={room.id}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: snap(room.x),
            top: snap(room.y),
            width: cell,
            height: cell,
            backgroundColor: room.fill ?? 'transparent',
            borderWidth: room.outline ? drawPoint : 0,
            borderColor: MAP_KNOWN,
          }}
        />
      ))}
    </View>
  );
}
