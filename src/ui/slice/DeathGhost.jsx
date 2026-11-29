import { Image, View } from 'react-native';

import { ditherKeeps, ghostVisual } from '../../../game/deathGhost.js';
import { TILE } from '../../../game/constants.js';
import { TileImage, archivistSprite, bearSprite, lizardSprite, monkSprite, spiderSprite, wardenSprite } from './sprites.jsx';

/**
 * The killed enemy, drawn again for a fraction of a second.
 * The flash is a white silhouette. The dissolve keeps whole source pixels.
 * @param {{
 *   ghost: { kind: string, x: number, y: number, facing: string, frame: number, age: number },
 *   scale: number,
 *   tilePoints: number,
 *   pixelRatio: number,
 * }} props
 */
export function DeathGhostView({ ghost, scale, tilePoints, pixelRatio }) {
  const source = spriteFor(ghost, scale);
  const kind =
    ghost.kind === 'warden' ||
    ghost.kind === 'archivist' ||
    ghost.kind === 'bear' ||
    ghost.kind === 'lizard' ||
    ghost.kind === 'spider'
      ? ghost.kind
      : 'monk';
  const look = ghostVisual(ghost.age, kind);
  const left = snapPoints(ghost.x, tilePoints, pixelRatio);
  const top = snapPoints(ghost.y, tilePoints, pixelRatio);
  if (look.phase === 'flash') {
    return (
      <View pointerEvents="none" style={{ position: 'absolute', left, top }}>
        <TileImage source={source} size={tilePoints} tint="#ffffff" />
      </View>
    );
  }
  const pixel = Math.round((tilePoints / 16) * pixelRatio) / pixelRatio;
  /** @type {import('react').ReactNode[]} */
  const cells = [];
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      if (!ditherKeeps(col, row, look.step)) continue;
      cells.push(
        <View
          key={`${col},${row}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: col * pixel,
            top: row * pixel,
            width: pixel,
            height: pixel,
            overflow: 'hidden',
          }}>
          <Image
            source={source}
            resizeMode="stretch"
            fadeDuration={0}
            style={{
              width: tilePoints,
              height: tilePoints,
              marginLeft: -col * pixel,
              marginTop: -row * pixel,
              imageRendering: 'pixelated',
            }}
          />
        </View>,
      );
    }
  }
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left, top: top - look.rise * pixel, width: tilePoints, height: tilePoints }}>
      {cells}
    </View>
  );
}

/**
 * @param {{ kind: string, facing: string, frame: number }} ghost
 * @param {number} scale
 */
function spriteFor(ghost, scale) {
  if (ghost.kind === 'warden') return wardenSprite(ghost.facing, scale, ghost.frame);
  if (ghost.kind === 'archivist') return archivistSprite(ghost.facing, scale, ghost.frame);
  if (ghost.kind === 'bear') return bearSprite(ghost.facing, scale, ghost.frame);
  if (ghost.kind === 'lizard') return lizardSprite(ghost.facing, scale, ghost.frame);
  if (ghost.kind === 'spider') return spiderSprite(ghost.facing, scale, ghost.frame);
  return monkSprite(ghost.facing, scale, ghost.frame);
}

/**
 * @param {number} gamePx
 * @param {number} tilePoints
 * @param {number} pixelRatio
 */
function snapPoints(gamePx, tilePoints, pixelRatio) {
  const points = (gamePx / TILE) * tilePoints;
  return Math.round(points * pixelRatio) / pixelRatio;
}
