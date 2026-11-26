// @ts-check

/**
 * Slice colors. Room tiles are tinted with these. Hero and monk sprites are not.
 */

export const palette = {
  /** Dark stone behind the tiles. */
  floor: '#2a241c',
  /** Multiply tint over the whole room. */
  wallTint: '#d9cec0',
  ui: {
    background: '#110f0d',
    text: '#e8e1d6',
    muted: '#8f867b',
    button: '#2a241e',
    buttonPressed: '#3c342c',
  },
  /** Playfield tint for two frames when the hero takes damage. */
  hurtFlash: '#e23d32',
  /** Reserved for a heal. Nothing spends it yet. */
  healGlow: '#74c896',
  /** Fades end on this. It is a dark brown, not black. */
  darkest: '#16130f',
  /** Monk hit flash. Near white so it reads on the dim room. */
  hitFlash: '#f7f4ee',
};

/** How hard the room tiles are pushed toward the ruin. Sprites skip this. */
export const ROOM_TINT = 'saturate(0.4) sepia(0.26) brightness(0.78)';
