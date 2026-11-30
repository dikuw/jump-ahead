import { Image, View } from 'react-native';

const CLAW_FRAME = 24;
const CLAW_FRAMES = 3;
const TIP_ALONG = 4;
const TIP_ACROSS = 5;
const BODY_ALONG = 8;
const BODY_THICK = 3;

export const CLAW_SWIPE = {
  up: require('../../../assets/sprites/effects/claw_swipe_up.png'),
  down: require('../../../assets/sprites/effects/claw_swipe_down.png'),
  left: require('../../../assets/sprites/effects/claw_swipe_left.png'),
  right: require('../../../assets/sprites/effects/claw_swipe_right.png'),
};

const TONGUE_BODY = {
  h: require('../../../assets/sprites/effects/tongue_body_h.png'),
  v: require('../../../assets/sprites/effects/tongue_body_v.png'),
};

const TONGUE_TIP = {
  up: require('../../../assets/sprites/effects/tongue_tip_up.png'),
  down: require('../../../assets/sprites/effects/tongue_tip_down.png'),
  left: require('../../../assets/sprites/effects/tongue_tip_left.png'),
  right: require('../../../assets/sprites/effects/tongue_tip_right.png'),
};

/**
 * One frame of the 72×24 claw strip, at an integer source-pixel scale.
 * @param {{ facing: string, frame: number, left: number, top: number, pixel: number }} props
 */
export function ClawSwipe({ facing, frame, left, top, pixel }) {
  const size = CLAW_FRAME * pixel;
  const source = CLAW_SWIPE[facing] ?? CLAW_SWIPE.down;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left, top, width: size, height: size, overflow: 'hidden' }}>
      <Image
        source={source}
        resizeMode="stretch"
        fadeDuration={0}
        style={{
          width: CLAW_FRAME * CLAW_FRAMES * pixel,
          height: size,
          marginLeft: -frame * size,
          imageRendering: 'pixelated',
        }}
      />
    </View>
  );
}

/**
 * Body tiles plus the tip, clipped to the current length. The origin is the mouth.
 * @param {{ facing: string, length: number, left: number, top: number, pixel: number }} props
 */
export function Tongue({ facing, length, left, top, pixel }) {
  if (!(length > 0)) return null;
  const horizontal = facing === 'left' || facing === 'right';
  const pieces = tonguePieces(length);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top, width: 0, height: 0 }}>
      {pieces.map((piece, index) => {
        const place = pieceBox(facing, piece);
        const fullW = (piece.kind === 'tip' ? (horizontal ? TIP_ALONG : TIP_ACROSS) : horizontal ? BODY_ALONG : BODY_THICK) * pixel;
        const fullH = (piece.kind === 'tip' ? (horizontal ? TIP_ACROSS : TIP_ALONG) : horizontal ? BODY_THICK : BODY_ALONG) * pixel;
        const clipW = place.w * pixel;
        const clipH = place.h * pixel;
        const shift = tipShift(facing, piece);
        return (
          <View
            key={`${piece.kind}-${index}`}
            style={{
              position: 'absolute',
              left: place.x * pixel,
              top: place.y * pixel,
              width: clipW,
              height: clipH,
              overflow: 'hidden',
            }}>
            <Image
              source={piece.kind === 'tip' ? (TONGUE_TIP[facing] ?? TONGUE_TIP.down) : horizontal ? TONGUE_BODY.h : TONGUE_BODY.v}
              resizeMode="stretch"
              fadeDuration={0}
              style={{
                width: fullW,
                height: fullH,
                marginLeft: shift.x * pixel,
                marginTop: shift.y * pixel,
                imageRendering: 'pixelated',
              }}
            />
          </View>
        );
      })}
    </View>
  );
}

/**
 * @param {number} length
 */
function tonguePieces(length) {
  const bodyLen = Math.max(0, length - TIP_ALONG);
  /** @type {{ kind: 'body' | 'tip', along: number, span: number, thick: number }[]} */
  const pieces = [];
  let covered = 0;
  while (covered < bodyLen - 1e-6) {
    const span = Math.min(BODY_ALONG, bodyLen - covered);
    pieces.push({ kind: 'body', along: covered, span, thick: BODY_THICK });
    covered += span;
  }
  const tipSpan = Math.min(TIP_ALONG, length);
  if (tipSpan > 0) pieces.push({ kind: 'tip', along: Math.max(0, length - tipSpan), span: tipSpan, thick: TIP_ACROSS });
  return pieces;
}

/**
 * @param {string} facing
 * @param {{ along: number, span: number, thick: number }} piece
 */
function pieceBox(facing, piece) {
  const back = piece.along;
  const span = piece.span;
  const thick = piece.thick;
  if (facing === 'right') return { x: back, y: -thick / 2, w: span, h: thick };
  if (facing === 'left') return { x: -(back + span), y: -thick / 2, w: span, h: thick };
  if (facing === 'down') return { x: -thick / 2, y: back, w: thick, h: span };
  return { x: -thick / 2, y: -(back + span), w: thick, h: span };
}

/**
 * Left and up tips keep their base against the mouth when the picture is clipped.
 * @param {string} facing
 * @param {{ kind: string, span: number }} piece
 */
function tipShift(facing, piece) {
  if (piece.kind !== 'tip') return { x: 0, y: 0 };
  if (facing === 'left') return { x: -(TIP_ALONG - piece.span), y: 0 };
  if (facing === 'up') return { x: 0, y: -(TIP_ALONG - piece.span) };
  return { x: 0, y: 0 };
}
