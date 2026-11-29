import { memo } from 'react';
import { View } from 'react-native';

import { COLS, ROWS } from '../../../game/constants.js';
import { TileImage, spriteSource } from './sprites.jsx';

/**
 * One overworld screen. Each cell is its own tile. No dungeon floor underneath.
 * @param {{ tiles: string[][], scale: number, tilePoints: number }} props
 */
export const OverworldLayer = memo(function OverworldLayer({ tiles, scale, tilePoints }) {
  const width = tilePoints * COLS;
  const height = tilePoints * ROWS;
  return (
    <View style={{ width, height }}>
      {tiles.map((row, y) => (
        <View key={y} style={{ flexDirection: 'row' }}>
          {row.map((id, x) => (
            <TileImage key={x} source={spriteSource(id, scale)} size={tilePoints} />
          ))}
        </View>
      ))}
    </View>
  );
});
