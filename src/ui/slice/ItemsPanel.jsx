import { Pressable, Text, View } from 'react-native';

import { palette } from '../../../content/palette.js';
import { inventoryRows } from '../../../game/inventory.js';
import { MAP_PANEL, MAP_PANEL_EDGE } from '../../../game/minimap.js';
import { TileImage, spriteSource } from './sprites.jsx';

const SWORD_ICONS = {
  1: require('../../../assets/sprites/item_sword_1.png'),
  2: require('../../../assets/sprites/item_sword_2.png'),
  3: require('../../../assets/sprites/item_sword_3.png'),
};

/**
 * Full-screen item list. A tap anywhere closes it.
 * @param {{
 *   swordLevel: number,
 *   hp: number,
 *   maxHp: number,
 *   potions: number,
 *   hasKey: boolean,
 *   gateKey?: boolean,
 *   scale: number,
 *   borderWidth: number,
 *   onClose: () => void,
 * }} props
 */
export function ItemsPanel({ swordLevel, hp, maxHp, potions, hasKey, gateKey = false, scale, borderWidth, onClose }) {
  const rows = inventoryRows({ swordLevel, hp, maxHp, potions, hasKey, gateKey });
  const icon = tilePoints(scale);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close items"
      onPress={onClose}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MAP_PANEL,
        borderWidth,
        borderColor: MAP_PANEL_EDGE,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}>
      <Row>
        <TileImage source={SWORD_ICONS[rows.sword.icon] ?? SWORD_ICONS[1]} size={icon} />
        <Text style={labelStyle}>{rows.sword.name}</Text>
        <Text style={labelStyle}>{rows.sword.damage}</Text>
      </Row>
      <Row>
        <TileImage source={spriteSource('heartFull', scale)} size={icon} />
        <Text style={labelStyle}>{rows.hearts}</Text>
      </Row>
      <Row>
        <TileImage source={spriteSource('loot', scale)} size={icon} />
        <Text style={labelStyle}>{rows.potions}</Text>
      </Row>
      <Row>
        {rows.gateKey === 'held' ? (
          <TileImage source={require('../../../assets/sprites/item_key.png')} size={icon} />
        ) : null}
        <Text style={labelStyle}>{rows.gateKey === 'held' ? 'Gate key' : 'Gate key: none'}</Text>
      </Row>
      <Row>
        {rows.key === 'held' ? (
          <TileImage source={require('../../../assets/sprites/item_key.png')} size={icon} />
        ) : null}
        <Text style={labelStyle}>{rows.key === 'held' ? 'Boss key' : 'Boss key: none'}</Text>
      </Row>
    </Pressable>
  );
}

/**
 * @param {{ children: import('react').ReactNode }} props
 */
function Row({ children }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {children}
    </View>
  );
}

/**
 * The playfield's tile is already an integer count of sprite pixels.
 * @param {number} scale
 */
function tilePoints(scale) {
  return scale * 16;
}

const labelStyle = {
  color: palette.ui.text,
  fontSize: 15,
  fontWeight: '600',
};
