// @ts-check

/**
 * Two most common non-black colors on the enemy frame that died.
 * Sampled from the walk strips. Transparent pixels and pure black are skipped.
 */
/** @type {Record<string, [string, string]>} */
export const DEATH_COLORS = {
  monk_down_0: ['#008888', '#00fcfc'],
  monk_down_1: ['#008888', '#00fcfc'],
  monk_down_2: ['#008888', '#00fcfc'],
  monk_down_3: ['#008888', '#00fcfc'],
  monk_up_0: ['#008888', '#004058'],
  monk_up_1: ['#008888', '#004058'],
  monk_up_2: ['#008888', '#004058'],
  monk_up_3: ['#008888', '#004058'],
  monk_left_0: ['#008888', '#00fcfc'],
  monk_left_1: ['#008888', '#00fcfc'],
  monk_left_2: ['#008888', '#00fcfc'],
  monk_left_3: ['#008888', '#00fcfc'],
  monk_right_0: ['#008888', '#00fcfc'],
  monk_right_1: ['#008888', '#00fcfc'],
  monk_right_2: ['#008888', '#00fcfc'],
  monk_right_3: ['#008888', '#00fcfc'],
  archivist_down_0: ['#f8d878', '#f8f8f8'],
  archivist_down_1: ['#f8d878', '#f8f8f8'],
  archivist_down_2: ['#f8d878', '#f8f8f8'],
  archivist_down_3: ['#f8d878', '#f8f8f8'],
  archivist_up_0: ['#f8d878', '#f8f8f8'],
  archivist_up_1: ['#f8d878', '#f8f8f8'],
  archivist_up_2: ['#f8d878', '#f8f8f8'],
  archivist_up_3: ['#f8d878', '#f8f8f8'],
  archivist_left_0: ['#f8f8f8', '#ac7c00'],
  archivist_left_1: ['#f8f8f8', '#ac7c00'],
  archivist_left_2: ['#f8f8f8', '#ac7c00'],
  archivist_left_3: ['#f8f8f8', '#ac7c00'],
  archivist_right_0: ['#f8f8f8', '#ac7c00'],
  archivist_right_1: ['#f8f8f8', '#ac7c00'],
  archivist_right_2: ['#f8f8f8', '#ac7c00'],
  archivist_right_3: ['#f8f8f8', '#ac7c00'],
  warden_down_0: ['#8c8c88', '#5a5a58'],
  warden_down_1: ['#8c8c88', '#5a5a58'],
  warden_down_2: ['#8c8c88', '#5a5a58'],
  warden_down_3: ['#8c8c88', '#5a5a58'],
  warden_up_0: ['#8c8c88', '#5a5a58'],
  warden_up_1: ['#8c8c88', '#5a5a58'],
  warden_up_2: ['#8c8c88', '#5a5a58'],
  warden_up_3: ['#8c8c88', '#5a5a58'],
  warden_left_0: ['#8c8c88', '#5a5a58'],
  warden_left_1: ['#8c8c88', '#5a5a58'],
  warden_left_2: ['#8c8c88', '#5a5a58'],
  warden_left_3: ['#8c8c88', '#5a5a58'],
  warden_right_0: ['#5a5a58', '#8c8c88'],
  warden_right_1: ['#8c8c88', '#5a5a58'],
  warden_right_2: ['#5a5a58', '#8c8c88'],
  warden_right_3: ['#8c8c88', '#5a5a58'],
  bear_down_still: ['#885010', '#503000'],
  bear_down_0: ['#885010', '#503000'],
  bear_down_1: ['#885010', '#503000'],
  bear_down_2: ['#885010', '#503000'],
  bear_down_3: ['#885010', '#503000'],
  bear_up_still: ['#885010', '#503000'],
  bear_up_0: ['#885010', '#503000'],
  bear_up_1: ['#885010', '#503000'],
  bear_up_2: ['#885010', '#503000'],
  bear_up_3: ['#885010', '#503000'],
  bear_left_still: ['#885010', '#503000'],
  bear_left_0: ['#885010', '#503000'],
  bear_left_1: ['#885010', '#503000'],
  bear_left_2: ['#885010', '#503000'],
  bear_left_3: ['#885010', '#503000'],
  bear_right_still: ['#885010', '#503000'],
  bear_right_0: ['#885010', '#503000'],
  bear_right_1: ['#885010', '#503000'],
  bear_right_2: ['#885010', '#503000'],
  bear_right_3: ['#885010', '#503000'],
  lizard_down_still: ['#187854', '#004838'],
  lizard_down_0: ['#187854', '#004838'],
  lizard_down_1: ['#187854', '#004838'],
  lizard_down_2: ['#187854', '#004838'],
  lizard_down_3: ['#187854', '#004838'],
  lizard_up_still: ['#187854', '#004838'],
  lizard_up_0: ['#187854', '#004838'],
  lizard_up_1: ['#187854', '#004838'],
  lizard_up_2: ['#187854', '#004838'],
  lizard_up_3: ['#187854', '#004838'],
  lizard_left_still: ['#187854', '#004838'],
  lizard_left_0: ['#187854', '#004838'],
  lizard_left_1: ['#187854', '#004838'],
  lizard_left_2: ['#187854', '#004838'],
  lizard_left_3: ['#187854', '#004838'],
  lizard_right_still: ['#187854', '#004838'],
  lizard_right_0: ['#187854', '#004838'],
  lizard_right_1: ['#187854', '#004838'],
  lizard_right_2: ['#187854', '#004838'],
  lizard_right_3: ['#187854', '#004838'],
  spider_down_still: ['#343448', '#646484'],
  spider_down_0: ['#343448', '#646484'],
  spider_down_1: ['#343448', '#646484'],
  spider_down_2: ['#343448', '#646484'],
  spider_down_3: ['#343448', '#646484'],
  spider_up_still: ['#343448', '#f8f8f8'],
  spider_up_0: ['#343448', '#f8f8f8'],
  spider_up_1: ['#343448', '#f8f8f8'],
  spider_up_2: ['#343448', '#f8f8f8'],
  spider_up_3: ['#343448', '#f8f8f8'],
  spider_left_still: ['#343448', '#f8f8f8'],
  spider_left_0: ['#343448', '#f8f8f8'],
  spider_left_1: ['#343448', '#f8f8f8'],
  spider_left_2: ['#343448', '#f8f8f8'],
  spider_left_3: ['#343448', '#f8f8f8'],
  spider_right_still: ['#343448', '#f8f8f8'],
  spider_right_0: ['#343448', '#f8f8f8'],
  spider_right_1: ['#343448', '#f8f8f8'],
  spider_right_2: ['#343448', '#f8f8f8'],
  spider_right_3: ['#343448', '#f8f8f8'],
};

/**
 * @param {string} kind
 * @param {string} facing
 * @param {number} frame
 * @returns {[string, string]}
 */
export function dustColors(kind, facing, frame) {
  if (frame < 0) {
    const still = DEATH_COLORS[`${kind}_${facing}_still`] ?? DEATH_COLORS[`${kind}_down_still`];
    if (still) return still;
  }
  const key = `${kind}_${facing}_${((frame % 4) + 4) % 4}`;
  const found = DEATH_COLORS[key] ?? DEATH_COLORS[`${kind}_down_0`];
  if (!found) return ['#ffffff', '#ffffff'];
  return found;
}

