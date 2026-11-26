import { Pressable, ScrollView, Text, View } from 'react-native';

import { pathCells, sceneArt, torchArt } from '../../content/art.js';
import { MAX_HP } from '../../game/hero.js';
import { formatClock } from './format.js';
import { Sprite, TILE } from './sprites.js';
import { styles } from './styles.js';

/**
 * @param {{
 *   fuel: number,
 *   activeMinutes: number,
 *   budget: number,
 *   onPause: () => void,
 *   onLongPress: () => void,
 * }} props
 */
export function TorchBar({ fuel, activeMinutes, budget, onPause, onLongPress }) {
  const torch = torchArt(fuel);
  return (
    <View style={styles.torchRow}>
      <View style={styles.flameSlot}>
        <Sprite name={torch.sprite} size={torch.size} />
      </View>
      <View style={styles.torchMain}>
        <View style={styles.fuelTrack}>
          <View
            style={[
              styles.fuelFill,
              { width: `${Math.round(fuel * 100)}%`, backgroundColor: torch.color },
            ]}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Long press to show the seed and pace"
          delayLongPress={350}
          onLongPress={onLongPress}>
          <Text style={styles.torchTime}>
            {formatClock(activeMinutes)} / {formatClock(budget)}
          </Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onPause}
        style={({ pressed }) => [styles.button, pressed && styles.buttonSelected]}>
        <Text style={styles.buttonText}>Pause</Text>
      </Pressable>
    </View>
  );
}

/**
 * @param {{ beat: import('../../engine/beats.js').Beat, wounded: boolean }} props
 */
export function SceneBanner({ beat, wounded }) {
  const art = sceneArt(beat);
  return (
    <View style={styles.banner}>
      <View style={styles.bannerRow}>
        {art.backdrop.map((name, index) => (
          <Sprite key={`${beat.id}-${index}`} name={name} size={TILE} />
        ))}
      </View>
      <View style={styles.bannerSprite} pointerEvents="none">
        <Sprite
          name={wounded && art.sprite === 'knight' ? 'knightWounded' : art.sprite}
          size={TILE}
        />
      </View>
    </View>
  );
}

/**
 * @param {{
 *   completed: import('../../engine/beats.js').Beat[],
 *   current: import('../../engine/beats.js').Beat | null,
 * }} props
 */
export function PathStrip({ completed, current }) {
  const cells = pathCells(completed, current);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.artBleed}
      contentContainerStyle={styles.pathRow}>
      {cells.map((cell, index) => (
        <View
          key={`${cell.state}-${index}`}
          style={[
            styles.room,
            cell.state === 'current' && styles.roomCurrent,
            cell.state === 'done' && styles.roomDim,
          ]}>
          <Sprite name={cell.icon} size={TILE} />
          {cell.state === 'unknown' ? <Text style={styles.unknown}>?</Text> : null}
        </View>
      ))}
    </ScrollView>
  );
}

/**
 * @param {{ hero: { hp: number, loot: string[] } }} props
 */
export function HeroStrip({ hero }) {
  const wounded = hero.hp <= 0;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.artBleed}
      contentContainerStyle={styles.heroRow}>
      <View style={styles.heroFigure}>
        <Sprite name={wounded ? 'knightWounded' : 'knight'} size={TILE} />
        {wounded ? <Text style={styles.wounded}>Wounded</Text> : null}
      </View>
      {Array.from({ length: MAX_HP }, (_, index) => (
        <Sprite
          key={`heart-${index}`}
          name="heart"
          size={TILE}
          opacity={index < hero.hp ? 1 : 0.28}
        />
      ))}
      {hero.loot.map((id) => (
        <Sprite key={id} name={id} size={TILE} />
      ))}
    </ScrollView>
  );
}
